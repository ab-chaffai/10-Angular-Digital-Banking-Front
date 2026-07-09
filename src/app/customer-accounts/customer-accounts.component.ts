import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  inject,
  OnInit,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, forkJoin, map, Observable, of, scan, startWith, Subject, switchMap } from 'rxjs';

import { BankAccount } from '../models/BankAccount';
import { Customer } from '../models/Customer';
import { CustomerService } from '../services/customer.service';
import { NotificationService } from '../services/notification.service';
import {BankAccountService} from "../services/account.service";

/**
 * ViewModel de la page "comptes d'un client".
 * Regroupe le client + ses comptes + état async.
 */
interface CustomerAccountsViewModel {
  customer: Customer | null;
  accounts: BankAccount[];
  loading: boolean;
  error: string | null;
  hasLoadedOnce: boolean;
}

/**
 * Événements internes du pipeline (pattern reducer avec scan).
 */
type CustomerAccountsEvent =
  | { type: 'loading' }
  | { type: 'success'; customer: Customer; accounts: BankAccount[] }
  | { type: 'error'; message: string };

/**
 * Page "Comptes d'un client".
 *
 * Route : /customers/:id/accounts
 *
 * Affiche :
 *   - Un header avec les infos du client (avatar, nom, email)
 *   - La liste de ses comptes bancaires (cartes cliquables)
 *   - Actions rapides : chaque compte redirige vers /accounts?keyword=<email>
 *     avec le compte trouvé et surligné dans la liste globale
 */
@Component({
  selector: 'app-customer-accounts',
  templateUrl: './customer-accounts.component.html',
  styleUrls: ['./customer-accounts.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomerAccountsComponent implements OnInit {
  // ─────────────────────────────────────────────────────────────
  // DÉPENDANCES
  // ─────────────────────────────────────────────────────────────

  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private customerService = inject(CustomerService);
  private bankAccountService = inject(BankAccountService);
  private notification = inject(NotificationService);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);

  // ─────────────────────────────────────────────────────────────
  // ÉTAT
  // ─────────────────────────────────────────────────────────────

  /** Émet à chaque "Réessayer" pour recharger. */
  private reload$ = new Subject<void>();

  /** ViewModel souscrit via | async. */
  vm$!: Observable<CustomerAccountsViewModel>;

  private readonly initialState: CustomerAccountsViewModel = {
    customer: null,
    accounts: [],
    loading: true,
    error: null,
    hasLoadedOnce: false,
  };

  // ─────────────────────────────────────────────────────────────
  // CYCLE DE VIE
  // ─────────────────────────────────────────────────────────────

  ngOnInit(): void {
    // Récupère l'ID du client depuis l'URL (:id).
    // snapshot suffit car on ne change pas d'ID sur cette page
    // (chaque changement = nouvelle navigation = nouveau composant).
    const customerIdParam = this.route.snapshot.paramMap.get('id');

    if (!customerIdParam) {
      // Ne devrait jamais arriver grâce au routing, mais safety first
      this.notification.error('ID client manquant.');
      this.router.navigate(['/customers']);
      return;
    }

    const customerId = Number(customerIdParam);

    if (isNaN(customerId)) {
      this.notification.error('ID client invalide.');
      this.router.navigate(['/customers']);
      return;
    }

    // Pipeline principal : charge le client ET ses comptes en parallèle.
    // forkJoin attend les deux appels avant d'émettre → une seule mise à jour UI.
    this.vm$ = this.reload$.pipe(
      startWith(undefined),
      switchMap(() =>
        forkJoin({
          customer: this.customerService.getCustomerById(customerId),
          accounts: this.bankAccountService.getAccountsByCustomerId(customerId),
        }).pipe(
          map(({ customer, accounts }): CustomerAccountsEvent => ({
            type: 'success',
            customer,
            accounts,
          })),
          startWith({ type: 'loading' } as CustomerAccountsEvent),
          catchError((err: HttpErrorResponse) =>
            of<CustomerAccountsEvent>({
              type: 'error',
              message: this.buildErrorMessage(err),
            }),
          ),
        ),
      ),
      scan(
        (state, event): CustomerAccountsViewModel => {
          switch (event.type) {
            case 'loading':
              return { ...state, loading: true, error: null };
            case 'success':
              return {
                customer: event.customer,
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
  }

  // ─────────────────────────────────────────────────────────────
  // ACTIONS
  // ─────────────────────────────────────────────────────────────

  /**
   * Navigation vers la page globale des comptes, avec pré-filtre.
   *
   * On passe l'email du client comme keyword pour que la recherche
   * client-side isole automatiquement les comptes de ce client.
   *
   * @param customer Le client dont on veut voir les comptes dans la liste globale
   */
  goToAccountsPage(customer: Customer): void {
    this.router.navigate(['/accounts'], {
      queryParams: { keyword: customer.email },
    });
  }

  /**
   * Retour à la liste des clients.
   */
  goBack(): void {
    this.router.navigate(['/customers']);
  }

  /**
   * Recharge les données après une erreur.
   */
  reload(): void {
    this.reload$.next();
  }

  trackByAccountId(_i: number, account: BankAccount): string {
    return account.id;
  }

  // ─────────────────────────────────────────────────────────────
  // HELPERS D'AFFICHAGE
  // ─────────────────────────────────────────────────────────────

  getAccountTypeLabel(type: BankAccount['type']): string {
    switch (type) {
      case 'CurrentAccount': return 'Compte courant';
      case 'SavingAccount': return 'Compte épargne';
    }
  }

  /**
   * Calcule le solde total de tous les comptes du client.
   * Utile pour l'affichage résumé en tête de page.
   */
  totalBalance(accounts: BankAccount[]): number {
    return accounts.reduce((sum, a) => sum + a.balance, 0);
  }

  // ─────────────────────────────────────────────────────────────
  // MESSAGES D'ERREUR
  // ─────────────────────────────────────────────────────────────

  private buildErrorMessage(err: HttpErrorResponse): string {
    switch (err.status) {
      case 0:
        return 'Impossible de joindre le serveur.';
      case 404:
        return 'Ce client n\'existe pas ou a été supprimé.';
      case 403:
        return 'Vous n\'avez pas accès à ce client.';
      default:
        if (err.status >= 500) {
          return 'Erreur serveur. Veuillez réessayer plus tard.';
        }
        return err.message || 'Une erreur est survenue.';
    }
  }
}
