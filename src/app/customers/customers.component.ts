import {ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, inject, OnInit,} from '@angular/core';
import {HttpErrorResponse} from '@angular/common/http';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {
  BehaviorSubject,
  catchError,
  combineLatest,
  debounceTime,
  distinctUntilChanged,
  map,
  Observable,
  of,
  scan,
  startWith,
  Subject,
  switchMap,
} from 'rxjs';
import {Customer} from '../models/Customer';
import {CustomerService} from '../services/customer.service';
import {NotificationService} from "../services/notification.service";

/**
 * ViewModel : représente l'état COMPLET de la vue à un instant T.
 *
 * NOTE : `keyword` n'est PAS inclus ici. Il est géré côté template par
 * [(ngModel)]="keyword" pour éviter que le re-render de vm$ ne réécrive
 * la valeur de l'input pendant la saisie (ce qui cause la perte de focus).
 *
 * `hasLoadedOnce` permet de distinguer :
 *   - le TOUT PREMIER chargement (gros spinner pleine page justifié)
 *   - les chargements SUIVANTS (mini-spinner inline, résultats précédents
 *     préservés → focus de l'input conservé)
 */
interface CustomersViewModel {
  customers: Customer[];
  loading: boolean;
  error: string | null;
  hasLoadedOnce: boolean;
}

/**
 * Événements internes du pipeline data.
 *
 * On utilise un type union discriminé (par le champ `type`) : TypeScript
 * peut ainsi vérifier qu'on gère bien tous les cas dans le switch.
 *
 * Ce pattern est le pendant RxJS des "actions" Redux/NgRx :
 *     événement → reducer (scan) → nouvel état
 */
type CustomersEvent =
  | { type: 'loading' }
  | { type: 'success'; customers: Customer[] }
  | { type: 'error'; message: string };

@Component({
  selector: 'app-customers',
  templateUrl: './customers.component.html',
  styleUrls: ['./customers.component.css'],
  // OnPush : Angular ne relance la détection de changement que quand
  //   - une @Input change de référence
  //   - un Observable émet via `| async`
  //   - un event handler est appelé
  //   → Perf énormément améliorée sur les grosses apps
  //   → Compatible avec notre pipeline observable
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomersComponent implements OnInit {
  // ─────────────────────────────────────────────────────────────
  // DÉPENDANCES (injection moderne avec inject())
  // ─────────────────────────────────────────────────────────────

  private customerService = inject(CustomerService);
  private destroyRef = inject(DestroyRef);
  private notification = inject(NotificationService);
  private cdr = inject(ChangeDetectorRef);

  // ─────────────────────────────────────────────────────────────
  // MODÈLE LOCAL DE L'INPUT (piloté par ngModel)
  // ─────────────────────────────────────────────────────────────

  /**
   * Valeur AFFICHÉE dans la barre de recherche.
   * Pilotée par [(ngModel)]="keyword" côté template.
   *
   * ⚠️ IMPORTANT : cette variable est la SEULE source de vérité pour
   * l'affichage de l'input. On ne la synchronise PAS avec vm$ pour éviter
   * que le re-render RxJS ne réécrive l'input pendant que l'utilisateur tape
   * (ce qui causerait une perte de focus / de position du curseur).
   */
  keyword = '';

  // ─────────────────────────────────────────────────────────────
  // FLUX D'ENTRÉE (subjects RxJS pour la logique réactive)
  // ─────────────────────────────────────────────────────────────

  /**
   * Émet à chaque frappe utilisateur (via onKeywordChange).
   *
   * BehaviorSubject : contient une valeur COURANTE et l'émet
   * immédiatement à chaque nouveau subscriber → utile pour combineLatest.
   */
  private keyword$ = new BehaviorSubject<string>('');

  /** Émet quand l'utilisateur clique sur "Réessayer". */
  private reload$ = new Subject<void>();

  // ─────────────────────────────────────────────────────────────
  // ÉTAT DE LA SUPPRESSION
  // ─────────────────────────────────────────────────────────────

// ─────────────────────────────────────────────────────────────
// ÉTAT DE LA SUPPRESSION
// ─────────────────────────────────────────────────────────────

  /** Client actuellement sélectionné pour suppression. */
  customerToDelete: Customer | null = null;

  /** true pendant l'appel HTTP DELETE. */
  deleting = false;

  /** Message d'erreur à afficher DANS le modal (null = pas d'erreur). */
  deleteError: string | null = null;

  // ─────────────────────────────────────────────────────────────
  // ÉTAT INITIAL DU VIEWMODEL
  // ─────────────────────────────────────────────────────────────

  /**
   * État initial du ViewModel (avant la toute première réponse HTTP).
   * `readonly` = ne sera jamais réassignée ni mutée.
   */
  private readonly initialState: CustomersViewModel = {
    customers: [],
    loading: true,
    error: null,
    hasLoadedOnce: false,
  };

  // ─────────────────────────────────────────────────────────────
  // VIEWMODEL (unique source pour le template)
  // ─────────────────────────────────────────────────────────────

  /** Observable exposé au template via `vm$ | async as vm`. */
  vm$!: Observable<CustomersViewModel>;

  // ─────────────────────────────────────────────────────────────
  // CYCLE DE VIE
  // ─────────────────────────────────────────────────────────────

  ngOnInit(): void {
    // combineLatest : ré-émet dès qu'UN des Observables sources émet.
    //   - keyword$ : émet après chaque frappe (avec debounce et dédup)
    //   - reload$  : émet à chaque clic "Réessayer"
    //                (startWith(undefined) pour déclencher au démarrage)
    this.vm$ = combineLatest([
      this.keyword$.pipe(
        debounceTime(300),         // attends 300ms d'inactivité clavier
        distinctUntilChanged(),    // ignore les valeurs identiques consécutives
      ),
      this.reload$.pipe(startWith(undefined)),
    ]).pipe(
      // 1) Chaque nouvelle recherche produit un flux d'ÉVÉNEMENTS typés.
      //    switchMap annule automatiquement la requête précédente si une
      //    nouvelle arrive → protection contre les race conditions.
      switchMap(([kw]) =>
        this.customerService.getCustomers(kw).pipe(
          map((customers): CustomersEvent => ({type: 'success', customers})),
          startWith({type: 'loading'} as CustomersEvent),
          catchError((err: HttpErrorResponse) =>
            of<CustomersEvent>({
              type: 'error',
              message: err?.message ?? 'Erreur de connexion au serveur',
            }),
          ),
        ),
      ),

      // 2) scan() = reducer : accumule l'état à partir des événements.
      //    → PRÉSERVE les customers PRÉCÉDENTS pendant le loading
      //    → le contentBlock n'est jamais détruit → l'input garde le focus
      //
      //    C'est le pattern (state, event) => newState (comme Redux/NgRx),
      //    mais avec du RxJS pur, sans lib externe.
      scan(
        (state: CustomersViewModel, event: CustomersEvent): CustomersViewModel => {
          switch (event.type) {
            case 'loading':
              // 🔑 On garde les customers actuels affichés pendant le loading
              return {...state, loading: true, error: null};

            case 'success':
              return {
                customers: event.customers,
                loading: false,
                error: null,
                hasLoadedOnce: true,
              };

            case 'error':
              // Sur erreur : on garde les customers actuels mais on affiche l'erreur
              return {
                ...state,
                loading: false,
                error: event.message,
                hasLoadedOnce: true,
              };
          }
        },
        this.initialState,
      ),

      // 3) Se désabonne automatiquement à la destruction du composant.
      //    Remplace le vieux pattern ngOnDestroy + Subject destroy$.
      takeUntilDestroyed(this.destroyRef),
    );
  }

  // ─────────────────────────────────────────────────────────────
// ACTIONS DE SUPPRESSION
// ─────────────────────────────────────────────────────────────

  /**
   * Ouvre le modal de confirmation de suppression pour un client.
   * Appelé par le clic sur l'icône poubelle d'une ligne.
   *
   * @param customer Le client à supprimer
   */
  openDeleteModal(customer: Customer): void {
    this.customerToDelete = customer;
  }

  /**
   * Ferme le modal sans supprimer.
   * Bloqué pendant une requête en cours (évite les états incohérents).
   */
  cancelDelete(): void {
    if (this.deleting) return;
    this.customerToDelete = null;
    this.deleteError = null;              // ← cleanup au cas où
  }

  /**
   * Confirme la suppression du client sélectionné.
   *
   * Envoie une requête HTTP DELETE au back et gère les 3 issues possibles :
   *
   * 1. SUCCÈS :
   *    - Ferme le modal (customerToDelete = null)
   *    - Affiche un toast vert pour confirmer l'action
   *    - Déclenche reload$ → la liste est automatiquement rafraîchie
   *      via le pipeline combineLatest + switchMap du composant
   *
   * 2. ERREUR :
   *    - Garde le modal OUVERT pour permettre à l'utilisateur de réessayer
   *      sans avoir à re-cliquer sur la poubelle dans la liste
   *    - Affiche l'erreur à DEUX endroits :
   *        a) Bandeau rouge PERSISTANT dans le modal (deleteError)
   *           → reste visible tant que l'utilisateur ne ferme pas
   *        b) Toast rouge TEMPORAIRE en haut à droite (notification.error)
   *           → attire l'attention immédiate
   *    - Le bouton "Supprimer" se transforme en "Réessayer" avec icône ↻
   *      pour signaler visuellement le mode "retry"
   *
   * 3. ANNULATION UTILISATEUR :
   *    - Gérée par cancelDelete() (bouton Annuler, croix, clic backdrop)
   *
   * ⚠️ Note technique : PAS de takeUntilDestroyed ici.
   * takeUntilDestroyed ne doit être utilisé QUE depuis un contexte
   * d'injection (constructor, champ de classe, factory). Une requête
   * HTTP ponctuelle se termine naturellement à la réception de la
   * réponse (complete automatique) → pas de risque de memory leak.
   *
   * ⚠️ Note OnPush : dans le callback `error`, on appelle markForCheck()
   * car Angular ne détecte pas seul les changements provenant d'un
   * subscribe async (contrairement au callback `next` qui déclenche
   * reload$ → observable → change detection automatique via | async).
   */
  confirmDelete(): void {
    // ─── GARDE-FOUS ─────────────────────────────────────────────
    // Deux vérifications pour éviter des états incohérents :
    //   - Pas de client sélectionné : la méthode est appelée par
    //     erreur (ex: raccourci clavier alors que le modal est fermé)
    //   - Suppression déjà en cours : double-clic ou double-tap
    //     empêché en amont par [disabled]="deleting", mais on double
    //     la protection au niveau logique (defense in depth)
    if (!this.customerToDelete || this.deleting) return;

    // ─── SAUVEGARDE DE LA RÉFÉRENCE ─────────────────────────────
    // On stocke le client dans une variable locale car :
    //   1. En cas de succès, customerToDelete sera remis à null AVANT
    //      qu'on n'ait fini d'utiliser son nom dans le toast
    //   2. TypeScript ne peut pas garantir que customerToDelete reste
    //      non-null tout au long du callback asynchrone
    // La const `customer` est capturée dans les closures next/error
    // et reste toujours accessible.
    const customer = this.customerToDelete;

    // ─── PASSAGE EN MODE "REQUÊTE EN COURS" ─────────────────────
    // Activation immédiate du loading pour :
    //   - Afficher le spinner sur le bouton (feedback visuel)
    //   - Désactiver les boutons Annuler/Supprimer/× (anti double-clic)
    //   - Empêcher la fermeture par backdrop pendant la requête
    this.deleting = true;

    // Reset de l'éventuelle erreur précédente d'une tentative antérieure.
    // Sans ça, si un utilisateur réessaie et que ça réussit cette fois,
    // le bandeau d'erreur resterait visible pendant la transition.
    this.deleteError = null;

    // ─── APPEL HTTP ─────────────────────────────────────────────
    // Le service encapsule l'appel HTTP : le composant ne sait pas
    // qu'il y a HttpClient derrière, ni quelle URL est appelée.
    this.customerService.deleteCustomer(customer.id).subscribe({

      // ─── CAS SUCCÈS ──────────────────────────────────────────
      next: () => {
        // Réinitialise l'état du modal
        // → le *ngIf="customerToDelete as customer" devient false
        // → le modal disparaît du DOM automatiquement
        this.deleting = false;
        this.customerToDelete = null;
        this.deleteError = null;

        // Notification "toast" verte via le NotificationService.
        // On personnalise avec le nom du client pour rassurer :
        // "J'ai bien supprimé le bon client, pas un autre".
        this.notification.success(
          `Le client ${customer.name} a été supprimé.`
        );

        // Rafraîchit la liste sans avoir à naviguer.
        // reload$ est un Subject écouté par combineLatest dans ngOnInit.
        // Émettre .next() déclenche :
        //   combineLatest → switchMap → getCustomers() → vm$ émet
        //   → template met à jour le tableau automatiquement.
        //
        // Pas besoin de markForCheck ici : le | async dans le template
        // déclenche la change detection quand vm$ émet.
        this.reload$.next();
      },

      // ─── CAS ERREUR ──────────────────────────────────────────
      error: (err: HttpErrorResponse) => {
        // Le formulaire reste accessible pour un nouveau essai.
        // On ne remet PAS customerToDelete à null → le modal reste ouvert.
        this.deleting = false;

        // Construit un message adapté au code HTTP (401, 403, 404, 409, 500...)
        // via un helper privé, pour ne pas polluer cette méthode.
        const message = this.buildDeleteErrorMessage(err, customer.name);

        // DOUBLE FEEDBACK :
        //   1. deleteError → bandeau rouge dans le modal, PERSISTE
        //      tant que l'utilisateur ne ferme pas ou ne réussit pas.
        //   2. notification.error → toast rouge en haut, éphémère (4s)
        //      pour attirer l'attention immédiate.
        // Cette redondance est intentionnelle : c'est le pattern
        // "transient + persistent" utilisé par Slack, Gmail, Stripe...
        this.deleteError = message;
        this.notification.error(message);

        // 🔑 IMPORTANT (OnPush) :
        // Ce callback est appelé de manière asynchrone après un subscribe.
        // OnPush ne détecte pas ce type de changement automatiquement,
        // contrairement à :
        //   - Un event handler (click, input, submit)
        //   - Un observable qui émet via | async
        //   - Une nouvelle référence d'@Input
        // Sans markForCheck, deleting = false et deleteError seraient
        // bien mis à jour dans la mémoire de la classe MAIS le template
        // ne serait pas re-rendu → spinner qui tourne à l'infini.
        this.cdr.markForCheck();
      },
    });
  }

  // ─────────────────────────────────────────────────────────────
  // ACTIONS UTILISATEUR
  // ─────────────────────────────────────────────────────────────

  /**
   * Appelé par (ngModelChange) à chaque frappe.
   * On propage vers keyword$ pour déclencher le pipeline debounce → HTTP.
   *
   * NE PAS modifier `this.keyword` ici : ngModel s'en charge tout seul.
   */
  onKeywordChange(value: string): void {
    this.keyword$.next(value);
  }

  /**
   * Vide le champ de recherche.
   * On reset la variable locale (affichage) ET le BehaviorSubject (logique).
   */
  clearSearch(): void {
    this.keyword = '';
    this.keyword$.next('');
  }

  /**
   * Relance la dernière requête (bouton "Réessayer" après une erreur).
   * Émet sur reload$ → combineLatest se déclenche → nouvelle requête.
   */
  reload(): void {
    this.reload$.next();
  }

  // ─────────────────────────────────────────────────────────────
  // TRACK BY (obligatoire avec *ngFor pour la performance)
  // ─────────────────────────────────────────────────────────────

  /**
   * Fonction d'identification pour *ngFor.
   *
   * Sans trackBy, Angular re-crée TOUS les <tr> à chaque re-render de la liste.
   * Avec, il ne touche qu'aux lignes qui ont réellement changé.
   *
   * → Toujours utiliser un IDENTIFIANT UNIQUE (id de BDD), JAMAIS l'index.
   */
  trackByCustomerId(_index: number, customer: Customer): number {
    return customer.id;
  }

  /**
   * Construit un message d'erreur user-friendly pour la suppression.
   * Adapte le message selon le code HTTP renvoyé par le back.
   *
   * @param err L'erreur HTTP interceptée
   * @param customerName Nom du client pour personnaliser le message
   */
  private buildDeleteErrorMessage(err: HttpErrorResponse, customerName: string): string {
    switch (err.status) {
      case 0:
        return `Impossible de joindre le serveur. Vérifiez votre connexion.`;
      case 401:
        return `Vous n'êtes plus authentifié. Reconnectez-vous pour continuer.`;
      case 403:
        return `Vous n'avez pas les droits pour supprimer ce client.`;
      case 404:
        return `Ce client n'existe plus. La liste a peut-être été mise à jour.`;
      case 409:
        return `Impossible de supprimer ${customerName} : des comptes bancaires lui sont associés. Supprimez-les d'abord.`;
      default:
        if (err.status >= 500) {
          return `Erreur serveur. Nos équipes ont été notifiées. Réessayez dans quelques instants.`;
        }
        return `Impossible de supprimer ${customerName}. Veuillez réessayer.`;
    }
  }
}
