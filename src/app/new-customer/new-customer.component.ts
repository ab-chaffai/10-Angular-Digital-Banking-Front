import {ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, inject, OnInit} from '@angular/core';
import {CustomerService} from "../services/customer.service";
import {FormBuilder, FormGroup, Validators} from "@angular/forms";
import {HttpErrorResponse} from "@angular/common/http";
import {takeUntilDestroyed} from "@angular/core/rxjs-interop";
import {ActivatedRoute, Router} from "@angular/router";
import {EMAIL_PATTERN, NAME_PATTERN} from "../shared/validators";
import {NotificationService} from "../services/notification.service";

/**
 * Modes de fonctionnement du composant.
 *
 * Un type union restreint garantit qu'on ne peut PAS avoir une valeur
 * autre que 'create' ou 'edit' (contrairement à un string libre).
 *
 * → TypeScript vérifie la cohérence de tous les switch/if sur ce type.
 */
type FormMode = 'create' | 'edit';

/**
 * Composant polyvalent création + édition d'un client.
 *
 * PATTERN : "un composant, deux modes"
 *
 * Utilisé sur DEUX routes :
 *   - /customers/new       → mode 'create' (formulaire vide)
 *   - /customers/:id/edit  → mode 'edit'   (formulaire pré-rempli)
 *
 * Le mode est détecté au démarrage :
 *   - Si la route contient un paramètre `id` → mode 'edit'
 *   - Sinon → mode 'create'
 *
 * Le template est UNIQUE, avec des libellés dynamiques (titre, bouton,
 * breadcrumb) qui s'adaptent au mode.
 *
 * AVANTAGES DE CETTE APPROCHE :
 *   - Un seul composant à maintenir (pas de duplication)
 *   - Un seul formulaire, une seule validation
 *   - Facile à faire évoluer (ex: ajouter un champ = 1 modification)
 *   - Cohérence visuelle création/édition garantie
 */

@Component({
  selector: 'app-new-customer',
  templateUrl: './new-customer.component.html',
  styleUrls: ['./new-customer.component.css'],
  // OnPush : performance + prévisibilité (compatible avec Reactive Forms)
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewCustomerComponent implements OnInit{
  // ─────────────────────────────────────────────────────────────
  // DÉPENDANCES (injection moderne via inject())
  // ─────────────────────────────────────────────────────────────

  private fb = inject(FormBuilder);
  private customerService = inject(CustomerService);
  private notification = inject(NotificationService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);

  // ─────────────────────────────────────────────────────────────
  // FORMULAIRE
  // ─────────────────────────────────────────────────────────────

  /**
   * FormGroup principal du formulaire.
   * Le ! (non-null assertion) est OK : initialisé dans ngOnInit()
   * qui est appelé avant tout rendu du template.
   */
  customerForm!: FormGroup;

  // ─────────────────────────────────────────────────────────────
  // ÉTAT DU COMPOSANT
  // ─────────────────────────────────────────────────────────────

  /**
   * Mode actuel du formulaire (création ou édition).
   * Détecté au démarrage via ActivatedRoute.
   */
  mode: FormMode = 'create';

  /**
   * ID du client à éditer (uniquement en mode 'edit').
   * `null` en mode 'create'.
   */
  customerId: number | null = null;

  /** true pendant le chargement initial du client (mode 'edit'). */
  loading = false;

  /** true pendant l'envoi (POST ou PUT). */
  submitting = false;

  /** Message d'erreur serveur affiché en bandeau haut du formulaire. */
  serverError: string | null = null;

  /** Erreur bloquante au chargement (ex: 404, 403) → affichage différent. */
  loadError: string | null = null;

  // ─────────────────────────────────────────────────────────────
  // CYCLE DE VIE
  // ─────────────────────────────────────────────────────────────

  ngOnInit(): void {
    // Initialise le FormGroup (mêmes règles que la création)
    this.customerForm = this.fb.nonNullable.group({
      name: [
        '',
        [
          Validators.required,
          Validators.minLength(2),
          Validators.maxLength(80),
          Validators.pattern(/^[a-zA-ZÀ-ÿ\s'-]+$/),
        ],
      ],
      email: [
        '',
        [
          Validators.required,
          Validators.pattern(/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/),
          Validators.maxLength(120),
        ],
      ],
    });

    // Détecte le mode selon la présence du paramètre `id` dans l'URL.
    //
    // route.snapshot.paramMap.get('id') :
    //   - Retourne la valeur du param sous forme de string ou null
    //   - snapshot suffit ici car la route n'est PAS réutilisée (on ne passe
    //     jamais de /customers/1/edit à /customers/2/edit sans quitter le
    //     composant). Sinon, il faudrait utiliser route.paramMap.subscribe().
    const idParam = this.route.snapshot.paramMap.get('id');

    if (idParam) {
      // Mode ÉDITION : on doit charger le client existant
      this.mode = 'edit';
      this.customerId = Number(idParam);

      // Vérification : si l'ID n'est pas un nombre valide, on annule
      // (évite un appel /customers/abc côté back).
      if (Number.isNaN(this.customerId)) {
        this.loadError = 'Identifiant client invalide.';
        return;
      }

      this.loadCustomer(this.customerId);
    }
    // Mode CRÉATION : rien de plus à faire, le formulaire est déjà vide
  }

  // ─────────────────────────────────────────────────────────────
  // GETTERS (raccourcis pour le template)
  // ─────────────────────────────────────────────────────────────

  get name() {
    return this.customerForm.controls['name'];
  }

  get email() {
    return this.customerForm.controls['email'];
  }

  /** true si on est en mode édition (raccourci lisible pour le template). */
  get isEditMode(): boolean {
    return this.mode === 'edit';
  }

  // ─────────────────────────────────────────────────────────────
  // CHARGEMENT DU CLIENT (mode édition uniquement)
  // ─────────────────────────────────────────────────────────────

  /**
   * Charge le client existant et pré-remplit le formulaire.
   * Appelé uniquement en mode 'edit', au démarrage.
   */
  private loadCustomer(id: number): void {
    this.loading = true;
    this.loadError = null;

    this.customerService.getCustomerById(id).subscribe({
      next: (customer) => {
        // patchValue pré-remplit UNIQUEMENT les champs présents dans l'objet
        // (contrairement à setValue qui exige TOUS les champs).
        // → Sûr si l'API évolue et renvoie plus de champs qu'attendu.
        this.customerForm.patchValue({
          name: customer.name,
          email: customer.email,
        });

        this.loading = false;

        // markForCheck : OnPush ne détecte pas les changements async
        this.cdr.markForCheck();
      },
      error: (err: HttpErrorResponse) => {
        this.loading = false;
        this.loadError = this.buildLoadErrorMessage(err);
        this.cdr.markForCheck();
      },
    });
  }

  // ─────────────────────────────────────────────────────────────
  // SOUMISSION DU FORMULAIRE
  // ─────────────────────────────────────────────────────────────

  /**
   * Soumission du formulaire.
   * Dispatch vers create ou update selon le mode.
   */
  onSubmit(): void {
    if (this.customerForm.invalid) {
      this.customerForm.markAllAsTouched();
      return;
    }

    this.serverError = null;
    this.submitting = true;
    this.customerForm.disable({ emitEvent: false });

    const payload = this.customerForm.getRawValue();

    // Dispatch selon le mode : le composant orchestre, le service exécute.
    const request$ = this.isEditMode
      ? this.customerService.updateCustomer(this.customerId!, payload)
      : this.customerService.createCustomer(payload);

    request$.subscribe({
      next: (customer) => {
        // Message adapté au mode
        const message = this.isEditMode
          ? `Le client ${customer.name} a été modifié avec succès.`
          : `Le client ${customer.name} a été créé avec succès.`;

        this.notification.success(message);

        // Retour à la liste (le pipeline réactif la rafraîchira au montage)
        this.router.navigate(['/customers']);
      },
      error: (err: HttpErrorResponse) => {
        this.customerForm.enable({ emitEvent: false });
        this.submitting = false;
        this.serverError = this.buildSubmitErrorMessage(err);
        this.notification.error(this.serverError);
        this.cdr.markForCheck();
      },
    });
  }

  // ─────────────────────────────────────────────────────────────
  // ANNULATION
  // ─────────────────────────────────────────────────────────────

  /**
   * Retour à la liste sans sauvegarder.
   *
   * TODO (bonus) : ajouter un CanDeactivate guard qui demande confirmation
   * si le formulaire a été modifié (customerForm.dirty === true).
   */
  onCancel(): void {
    this.router.navigate(['/customers']);
  }

  // ─────────────────────────────────────────────────────────────
  // MESSAGES D'ERREUR (helpers privés)
  // ─────────────────────────────────────────────────────────────

  /**
   * Construit un message user-friendly pour une erreur au CHARGEMENT
   * (mode édition uniquement).
   */
  private buildLoadErrorMessage(err: HttpErrorResponse): string {
    switch (err.status) {
      case 0:
        return 'Impossible de joindre le serveur. Vérifiez votre connexion.';
      case 401:
        return 'Vous n\'êtes plus authentifié. Reconnectez-vous.';
      case 403:
        return 'Vous n\'avez pas les droits pour consulter ce client.';
      case 404:
        return 'Ce client n\'existe pas ou a été supprimé.';
      default:
        return 'Une erreur est survenue lors du chargement du client.';
    }
  }

  /**
   * Construit un message user-friendly pour une erreur à la SOUMISSION.
   */
  private buildSubmitErrorMessage(err: HttpErrorResponse): string {
    switch (err.status) {
      case 0:
        return 'Impossible de joindre le serveur. Vérifiez votre connexion.';
      case 400:
        return 'Les données saisies sont invalides.';
      case 401:
        return 'Vous n\'êtes plus authentifié. Reconnectez-vous.';
      case 403:
        return this.isEditMode
          ? 'Vous n\'avez pas les droits pour modifier ce client.'
          : 'Vous n\'avez pas les droits pour créer un client.';
      case 404:
        return 'Ce client n\'existe plus. Il a peut-être été supprimé.';
      case 409:
        return 'Un client avec cet email existe déjà.';
      default:
        if (err.status >= 500) {
          return 'Erreur serveur. Veuillez réessayer plus tard.';
        }
        return err.message || 'Une erreur inattendue est survenue.';
    }
  }
}
