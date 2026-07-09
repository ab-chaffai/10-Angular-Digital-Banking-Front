import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  inject,
  OnInit,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  catchError,
  map,
  Observable,
  of,
  scan,
  startWith,
  Subject,
  switchMap,
} from 'rxjs';
import {
  AccountHistory,
  BankAccount,
  CreditDto,
  DebitDto,
  TransferDto,
} from '../models/BankAccount';
import { NotificationService } from '../services/notification.service';
import {BankAccountService} from "../services/account.service";
import {ActivatedRoute} from "@angular/router";

/**
 * ViewModel de la liste des comptes.
 * Même pattern que CustomersViewModel : loading / error / hasLoadedOnce.
 */
interface AccountsViewModel {
  accounts: BankAccount[];
  loading: boolean;
  error: string | null;
  hasLoadedOnce: boolean;
}

/**
 * Événements internes du pipeline (pattern reducer avec scan).
 */
type AccountsEvent =
  | { type: 'loading' }
  | { type: 'success'; accounts: BankAccount[] }
  | { type: 'error'; message: string };

/**
 * Types d'opérations bancaires disponibles dans le modal.
 *
 * Union type strict : TypeScript garantit qu'on ne peut pas
 * avoir une valeur autre que ces trois-là (contrairement à un string libre).
 * → protection contre les fautes de frappe, autocomplétion IDE.
 */
type OperationType = 'credit' | 'debit' | 'transfer';

@Component({
  selector: 'app-accounts',
  templateUrl: './accounts.component.html',
  styleUrls: ['./accounts.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountsComponent implements OnInit {
  // ─────────────────────────────────────────────────────────────
  // DÉPENDANCES
  // ─────────────────────────────────────────────────────────────

  private bankAccountService = inject(BankAccountService);
  private notification = inject(NotificationService);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);
  private fb = inject(FormBuilder);
  private route = inject(ActivatedRoute);

  // ─────────────────────────────────────────────────────────────
  // ÉTAT DE LA RECHERCHE (filtrage côté client)
  // ─────────────────────────────────────────────────────────────

  /** Valeur de la barre de recherche, pilotée par [(ngModel)]. */
  keyword = '';

  /**
   * Cache local de la liste courante, utilisé par le getter filteredAccounts.
   * Mis à jour à chaque émission réussie du vm$.
   */
  private currentAccounts: BankAccount[] = [];

  // ─────────────────────────────────────────────────────────────
  // FLUX DE LA LISTE
  // ─────────────────────────────────────────────────────────────

  /** Émet à chaque clic "Réessayer" pour recharger la liste. */
  private reload$ = new Subject<void>();

  /** ViewModel principal, souscrit dans le template via | async. */
  vm$!: Observable<AccountsViewModel>;

  private readonly initialState: AccountsViewModel = {
    accounts: [],
    loading: true,
    error: null,
    hasLoadedOnce: false,
  };

  // ─────────────────────────────────────────────────────────────
  // ÉTAT DU MODAL D'HISTORIQUE (visualisation des opérations)
  // ─────────────────────────────────────────────────────────────

  /** Compte sélectionné pour afficher ses opérations. `null` = modal fermé. */
  selectedAccount: BankAccount | null = null;

  /** Historique paginé actuellement affiché dans le modal. */
  history: AccountHistory | null = null;

  /** true pendant le chargement d'une page d'opérations. */
  loadingHistory = false;

  /** Message d'erreur affiché DANS le modal (pattern "persistent + transient"). */
  historyError: string | null = null;

  /** Taille de page fixe pour cette version. `readonly` = immuable. */
  readonly pageSize = 5;

  // ─────────────────────────────────────────────────────────────
  // ÉTAT DU MODAL D'OPÉRATIONS BANCAIRES (crédit / débit / virement)
  // ─────────────────────────────────────────────────────────────

  /**
   * Compte sur lequel effectuer une nouvelle opération.
   * `null` = modal fermé.
   *
   * ⚠️ Distinct de `selectedAccount` (qui sert au modal d'historique) :
   * les deux modals peuvent théoriquement coexister en état, mais
   * l'UI n'en affiche qu'un à la fois via *ngIf.
   */
  operationAccount: BankAccount | null = null;

  /**
   * Onglet actif dans le modal d'opérations.
   * Détermine quel formulaire est affiché (crédit / débit / virement).
   */
  activeOperationTab: OperationType = 'credit';

  /**
   * FormGroups séparés pour chaque type d'opération.
   *
   * Pourquoi séparés plutôt qu'un seul FormGroup polyvalent ?
   *   - Validations différentes (le virement a un champ en plus)
   *   - État isolé : changer d'onglet ne perd pas les saisies des autres
   *   - Plus simple à tester unitairement
   *
   * Le ! (non-null assertion) est OK car initialisés dans ngOnInit()
   * avant tout rendu du template.
   */
  creditForm!: FormGroup;
  debitForm!: FormGroup;
  transferForm!: FormGroup;

  /** true pendant l'envoi de la requête HTTP (crédit/débit/virement). */
  submittingOperation = false;

  /**
   * Message d'erreur affiché en bandeau DANS le modal d'opération.
   * Complète le toast pour un feedback persistant.
   */
  operationError: string | null = null;

  // ─────────────────────────────────────────────────────────────
  // CYCLE DE VIE
  // ─────────────────────────────────────────────────────────────

  ngOnInit(): void {
    // ─────────────────────────────────────────────────────────
    // LECTURE DES QUERY PARAMS
    // ─────────────────────────────────────────────────────────

    // Si on arrive depuis /customers/:id/accounts via le bouton
    // "Voir dans la liste globale", l'URL contient ?keyword=<email>
    // → on pré-remplit la barre de recherche automatiquement.
    //
    // On lit UNE fois au chargement (snapshot). Si on voulait réagir
    // aux changements d'URL sans re-monter le composant, il faudrait
    // souscrire à route.queryParams (Observable).
    const keywordParam = this.route.snapshot.queryParamMap.get('keyword');
    if (keywordParam) {
      this.keyword = keywordParam;
    }

    // Pipeline principal de la liste des comptes.
    // Similaire à la liste des customers, mais sans recherche côté serveur :
    // uniquement reload$ pour rafraîchir.
    this.vm$ = this.reload$.pipe(
      startWith(undefined),
      switchMap(() =>
        this.bankAccountService.getAccounts().pipe(
          map((accounts): AccountsEvent => ({ type: 'success', accounts })),
          startWith({ type: 'loading' } as AccountsEvent),
          catchError((err: HttpErrorResponse) =>
            of<AccountsEvent>({
              type: 'error',
              message: err?.message ?? 'Erreur de connexion au serveur',
            }),
          ),
        ),
      ),
      scan(
        (state: AccountsViewModel, event: AccountsEvent): AccountsViewModel => {
          switch (event.type) {
            case 'loading':
              return { ...state, loading: true, error: null };
            case 'success':
              this.currentAccounts = event.accounts;
              return {
                accounts: event.accounts,
                loading: false,
                error: null,
                hasLoadedOnce: true,
              };
            case 'error':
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
      takeUntilDestroyed(this.destroyRef),
    );

    // ─────────────────────────────────────────────────────────
    // INITIALISATION DES FORMULAIRES D'OPÉRATIONS
    // ─────────────────────────────────────────────────────────

    // Formulaire de CRÉDIT (ajout de fonds).
    // - amount : positif, min 0.01€ (évite les crédits nuls), max 1M€
    // - description : 2 à 200 caractères
    this.creditForm = this.fb.nonNullable.group({
      amount: [
        null as number | null,
        [Validators.required, Validators.min(0.01), Validators.max(1_000_000)],
      ],
      description: [
        '',
        [Validators.required, Validators.minLength(2), Validators.maxLength(200)],
      ],
    });

    // Formulaire de DÉBIT (retrait de fonds).
    // Mêmes règles que crédit — la validation "solde suffisant"
    // est faite par le back (renvoie 400 si insuffisant).
    this.debitForm = this.fb.nonNullable.group({
      amount: [
        null as number | null,
        [Validators.required, Validators.min(0.01), Validators.max(1_000_000)],
      ],
      description: [
        '',
        [Validators.required, Validators.minLength(2), Validators.maxLength(200)],
      ],
    });

    // Formulaire de VIREMENT.
    // Ajoute un champ accountDestination (ID du compte cible).
    // La vérification "source ≠ destination" est faite dans onSubmitTransfer().
    this.transferForm = this.fb.nonNullable.group({
      accountDestination: [
        '',
        [Validators.required, Validators.minLength(3)],
      ],
      amount: [
        null as number | null,
        [Validators.required, Validators.min(0.01), Validators.max(1_000_000)],
      ],
      description: [
        '',
        [Validators.required, Validators.minLength(2), Validators.maxLength(200)],
      ],
    });
  }

  // ─────────────────────────────────────────────────────────────
  // FILTRAGE CÔTÉ CLIENT (via getter)
  // ─────────────────────────────────────────────────────────────

  /**
   * Retourne la liste FILTRÉE selon le keyword saisi.
   * Recherche sur 3 champs : ID (UUID), nom du client, email du client.
   *
   * Pourquoi côté CLIENT ?
   *   - Le back ne propose pas encore de route ?keyword=...
   *   - Le nombre de comptes est probablement faible (< 100)
   *   - Filtrage instantané, sans nouvel appel HTTP
   *
   * ⚠️ Si la liste devient volumineuse (> 1000), passer côté serveur.
   */
  get filteredAccounts(): BankAccount[] {
    if (!this.keyword.trim()) {
      return this.currentAccounts;
    }
    const kw = this.keyword.trim().toLowerCase();
    return this.currentAccounts.filter((account) =>
      account.id.toLowerCase().includes(kw) ||
      account.customerDto.name.toLowerCase().includes(kw) ||
      account.customerDto.email.toLowerCase().includes(kw),
    );
  }

  // ─────────────────────────────────────────────────────────────
  // ACTIONS DE LA LISTE
  // ─────────────────────────────────────────────────────────────

  clearSearch(): void {
    this.keyword = '';
  }

  reload(): void {
    this.reload$.next();
  }

  trackByAccountId(_i: number, account: BankAccount): string {
    return account.id;
  }

  // ─────────────────────────────────────────────────────────────
  // ACTIONS DU MODAL D'HISTORIQUE
  // ─────────────────────────────────────────────────────────────

  /**
   * Ouvre le modal d'historique pour un compte et charge sa première page.
   */
  openOperationsModal(account: BankAccount): void {
    this.selectedAccount = account;
    this.history = null;
    this.historyError = null;
    this.loadHistory(0);
  }

  /**
   * Ferme le modal d'historique et nettoie l'état.
   * Bloqué si un chargement est en cours (évite les états incohérents).
   */
  closeOperationsModal(): void {
    if (this.loadingHistory) return;
    this.selectedAccount = null;
    this.history = null;
    this.historyError = null;
  }

  /**
   * Change de page dans le modal d'historique.
   */
  goToPage(page: number): void {
    if (!this.selectedAccount || this.loadingHistory) return;

    // Garde-fous sur les bornes
    if (page < 0) return;
    if (this.history && page >= this.history.totalPages) return;
    if (this.history && page === this.history.currentPage) return; // pas de refetch inutile

    this.loadHistory(page);
  }

  /**
   * Charge une page d'opérations pour le compte sélectionné.
   */
  private loadHistory(page: number): void {
    if (!this.selectedAccount) return;

    const accountId = this.selectedAccount.id;
    this.loadingHistory = true;
    this.historyError = null;

    this.bankAccountService
      .getAccountHistory(accountId, page, this.pageSize)
      .subscribe({
        next: (history) => {
          this.history = history;
          this.loadingHistory = false;
          this.cdr.markForCheck();
        },
        error: (err: HttpErrorResponse) => {
          this.loadingHistory = false;
          this.historyError = this.buildHistoryErrorMessage(err);
          this.notification.error(this.historyError);
          this.cdr.markForCheck();
        },
      });
  }

  // ─────────────────────────────────────────────────────────────
  // ACTIONS DU MODAL D'OPÉRATIONS BANCAIRES
  // ─────────────────────────────────────────────────────────────

  /**
   * Ouvre le modal d'opération pour un compte.
   * Réinitialise les formulaires pour repartir d'un état propre à chaque ouverture.
   *
   * @param account Compte source de l'opération
   * @param initialTab Onglet à afficher par défaut (défaut : 'credit')
   */
  openOperationModal(account: BankAccount, initialTab: OperationType = 'credit'): void {
    this.operationAccount = account;
    this.activeOperationTab = initialTab;
    this.operationError = null;

    // Reset des formulaires : évite que d'anciennes valeurs restent
    // affichées si l'utilisateur avait déjà ouvert le modal auparavant.
    this.creditForm.reset({ amount: null, description: '' });
    this.debitForm.reset({ amount: null, description: '' });
    this.transferForm.reset({
      accountDestination: '',
      amount: null,
      description: '',
    });
  }

  /**
   * Ferme le modal d'opération.
   * Bloqué pendant une soumission en cours (évite état incohérent).
   */
  closeOperationModal(): void {
    if (this.submittingOperation) return;
    this.operationAccount = null;
    this.operationError = null;
  }

  /**
   * Change l'onglet actif dans le modal.
   *
   * Réinitialise l'erreur pour ne pas afficher une erreur d'un autre onglet.
   * NE réinitialise PAS les formulaires : l'utilisateur peut vouloir revenir
   * sur un onglet précédent avec ses valeurs.
   */
  switchOperationTab(tab: OperationType): void {
    if (this.submittingOperation) return;
    this.activeOperationTab = tab;
    this.operationError = null;
  }

  /**
   * Soumission de l'onglet CRÉDIT.
   * Construit le payload puis délègue à executeOperation().
   */
  onSubmitCredit(): void {
    if (!this.operationAccount || this.creditForm.invalid) {
      this.creditForm.markAllAsTouched();
      return;
    }

    const raw = this.creditForm.getRawValue();
    const payload: CreditDto = {
      accountId: this.operationAccount.id,
      amount: raw.amount!,   // non-null assurée par Validators.required
      description: raw.description,
    };

    this.executeOperation(
      this.bankAccountService.credit(payload),
      `Crédit de ${payload.amount}€ effectué avec succès.`,
    );
  }

  /**
   * Soumission de l'onglet DÉBIT.
   */
  onSubmitDebit(): void {
    if (!this.operationAccount || this.debitForm.invalid) {
      this.debitForm.markAllAsTouched();
      return;
    }

    const raw = this.debitForm.getRawValue();
    const payload: DebitDto = {
      accountId: this.operationAccount.id,
      amount: raw.amount!,
      description: raw.description,
    };

    this.executeOperation(
      this.bankAccountService.debit(payload),
      `Débit de ${payload.amount}€ effectué avec succès.`,
    );
  }

  /**
   * Soumission de l'onglet VIREMENT.
   * Vérifie en amont que source ≠ destination (garde-fou client).
   */
  onSubmitTransfer(): void {
    if (!this.operationAccount || this.transferForm.invalid) {
      this.transferForm.markAllAsTouched();
      return;
    }

    const raw = this.transferForm.getRawValue();

    // Garde-fou : impossible de virer vers le même compte que la source.
    // Le back le rejetterait aussi, mais autant l'attraper avant l'appel HTTP.
    if (raw.accountDestination.trim() === this.operationAccount.id) {
      this.operationError = 'Le compte destinataire doit être différent du compte source.';
      return;
    }

    const payload: TransferDto = {
      accountSource: this.operationAccount.id,
      accountDestination: raw.accountDestination.trim(),
      amount: raw.amount!,
      description: raw.description,
    };

    this.executeOperation(
      this.bankAccountService.transfer(payload),
      `Virement de ${payload.amount}€ effectué avec succès.`,
    );
  }

  /**
   * Méthode utilitaire commune pour exécuter n'importe quelle opération.
   *
   * Factorise la logique de :
   *   - Passage en état "loading"
   *   - Toast de succès + rafraîchissement de la liste + fermeture du modal
   *   - Toast d'erreur + bandeau persistant dans le modal
   *   - markForCheck() pour OnPush
   *
   * Retourne void car les 3 opérations ont des types de retour différents
   * (CreditDto, DebitDto, void) — on n'exploite pas la valeur ici, juste
   * le fait qu'elle soit reçue = succès.
   *
   * @param request$ L'observable HTTP à exécuter (credit/debit/transfer)
   * @param successMessage Le message toast à afficher en cas de succès
   */
  private executeOperation(
    request$: Observable<unknown>,
    successMessage: string,
  ): void {
    this.submittingOperation = true;
    this.operationError = null;

    request$.subscribe({
      next: () => {
        this.submittingOperation = false;
        this.notification.success(successMessage);

        // Ferme le modal (les valeurs des formulaires sont préservées
        // en mémoire mais le modal est retiré du DOM par *ngIf).
        this.operationAccount = null;

        // Rafraîchit la liste des comptes : les soldes ont changé,
        // il faut refetch pour afficher les valeurs à jour.
        this.reload$.next();

        this.cdr.markForCheck();
      },
      error: (err: HttpErrorResponse) => {
        this.submittingOperation = false;

        // Bandeau persistant dans le modal + toast pour attirer l'attention
        this.operationError = this.buildOperationErrorMessage(err);
        this.notification.error(this.operationError);

        this.cdr.markForCheck();
      },
    });
  }

  // ─────────────────────────────────────────────────────────────
  // HELPERS PAGINATION (utilisés par le template)
  // ─────────────────────────────────────────────────────────────

  /**
   * Retourne les numéros de page à afficher.
   * Exemple : totalPages = 5 → [0, 1, 2, 3, 4]
   *
   * Pour de très grandes paginations (>10), afficher une "fenêtre"
   * autour de la page courante serait plus élégant.
   */
  get pageNumbers(): number[] {
    if (!this.history) return [];
    return Array.from({ length: this.history.totalPages }, (_, i) => i);
  }

  get hasPreviousPage(): boolean {
    return !!this.history && this.history.currentPage > 0;
  }

  get hasNextPage(): boolean {
    return !!this.history && this.history.currentPage < this.history.totalPages - 1;
  }

  // ─────────────────────────────────────────────────────────────
  // HELPERS D'AFFICHAGE (mapping type → libellé + couleur)
  // ─────────────────────────────────────────────────────────────

  /**
   * Traduit le type de compte en libellé user-friendly.
   * Le back utilise des noms de classes Java (CurrentAccount, SavingAccount),
   * on affiche des termes métier compréhensibles pour l'utilisateur.
   */
  getAccountTypeLabel(type: BankAccount['type']): string {
    switch (type) {
      case 'CurrentAccount': return 'Courant';
      case 'SavingAccount': return 'Épargne';
    }
  }

  /**
   * Traduit le type en classe CSS Bootstrap pour le badge coloré.
   * Aide à distinguer visuellement les types d'un coup d'œil.
   */
  getAccountTypeBadgeClass(type: BankAccount['type']): string {
    switch (type) {
      case 'CurrentAccount': return 'bg-primary';
      case 'SavingAccount': return 'bg-info';
    }
  }

  // ─────────────────────────────────────────────────────────────
  // GETTERS RACCOURCIS POUR LES CONTRÔLES DE FORMULAIRE
  // ─────────────────────────────────────────────────────────────

  /**
   * Ces getters permettent d'écrire dans le template :
   *   creditAmount.hasError('required')
   * au lieu de :
   *   creditForm.controls['amount'].hasError('required')
   *
   * → templates plus lisibles, moins verbeux.
   */
  get creditAmount() { return this.creditForm.controls['amount']; }
  get creditDescription() { return this.creditForm.controls['description']; }
  get debitAmount() { return this.debitForm.controls['amount']; }
  get debitDescription() { return this.debitForm.controls['description']; }
  get transferDestination() { return this.transferForm.controls['accountDestination']; }
  get transferAmount() { return this.transferForm.controls['amount']; }
  get transferDescription() { return this.transferForm.controls['description']; }

  // ─────────────────────────────────────────────────────────────
  // MESSAGES D'ERREUR (helpers privés)
  // ─────────────────────────────────────────────────────────────

  /**
   * Message adapté pour les erreurs de chargement d'historique.
   */
  private buildHistoryErrorMessage(err: HttpErrorResponse): string {
    switch (err.status) {
      case 0:
        return 'Impossible de joindre le serveur. Vérifiez votre connexion.';
      case 404:
        return 'Ce compte n\'existe pas ou a été supprimé.';
      case 403:
        return 'Vous n\'avez pas accès aux opérations de ce compte.';
      default:
        if (err.status >= 500) {
          return 'Erreur serveur. Veuillez réessayer plus tard.';
        }
        return err.message || 'Impossible de charger les opérations.';
    }
  }

  /**
   * Message adapté pour les erreurs d'exécution d'opération bancaire.
   *
   * Côté Spring :
   *   - BalanceNotSufficientException → 400 Bad Request (à confirmer selon
   *     ton @ControllerAdvice / @ExceptionHandler)
   *   - BankAccountNotFoundException → 404 Not Found (idem)
   *
   * Ces mappings dépendent de comment TU gères les exceptions côté back.
   * Adapte si nécessaire.
   */
  private buildOperationErrorMessage(err: HttpErrorResponse): string {
    switch (err.status) {
      case 0:
        return 'Impossible de joindre le serveur. Vérifiez votre connexion.';
      case 400:
        return 'Solde insuffisant ou données invalides.';
      case 403:
        return 'Vous n\'avez pas les droits pour effectuer cette opération.';
      case 404:
        return 'Compte introuvable. Il a peut-être été supprimé.';
      default:
        if (err.status >= 500) {
          return 'Erreur serveur. Veuillez réessayer plus tard.';
        }
        return err.message || 'Une erreur est survenue lors de l\'opération.';
    }
  }
}
