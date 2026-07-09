import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  inject,
  OnInit,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, forkJoin, of } from 'rxjs';
import { BankAccount } from '../models/BankAccount';
import { Customer } from '../models/Customer';
import { CustomerService } from '../services/customer.service';
import {BankAccountService} from "../services/account.service";

/**
 * Statistiques agrégées à afficher dans les KPI cards du dashboard.
 * Toutes les valeurs sont calculées côté client à partir des données brutes.
 */
interface DashboardStats {
  customersCount: number;
  accountsCount: number;
  totalBalance: number;
  currentAccountsCount: number;
  savingAccountsCount: number;
}

@Component({
  selector: 'app-home',
  templateUrl: './home.component.html',
  styleUrls: ['./home.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomeComponent implements OnInit {
  // ─────────────────────────────────────────────────────────────
  // DÉPENDANCES
  // ─────────────────────────────────────────────────────────────

  private customerService = inject(CustomerService);
  private bankAccountService = inject(BankAccountService);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);

  // ─────────────────────────────────────────────────────────────
  // ÉTAT DU COMPOSANT
  // ─────────────────────────────────────────────────────────────

  /** true pendant le chargement initial des données. */
  loading = true;

  /** true si une des requêtes a échoué. */
  hasError = false;

  /** Statistiques agrégées à afficher dans les KPI cards. */
  stats: DashboardStats | null = null;

  /** 5 derniers clients ajoutés (triés par ID décroissant côté client). */
  recentCustomers: Customer[] = [];

  /** 5 derniers comptes créés. */
  recentAccounts: BankAccount[] = [];

  // ─────────────────────────────────────────────────────────────
  // CYCLE DE VIE
  // ─────────────────────────────────────────────────────────────

  ngOnInit(): void {
    this.loadDashboardData();
  }

  // ─────────────────────────────────────────────────────────────
  // CHARGEMENT DES DONNÉES
  // ─────────────────────────────────────────────────────────────

  /**
   * Charge en PARALLÈLE les clients et les comptes via forkJoin.
   *
   * Avantages de forkJoin :
   *   - Un seul subscribe pour attendre TOUTES les requêtes
   *   - Les deux appels HTTP partent EN MÊME TEMPS (pas en série)
   *   - Le loading est cohérent (une seule fin, pas d'affichage partiel)
   *
   * Chaque requête a son propre catchError pour tolérer un échec :
   *   → si le back /customers plante, on affiche quand même les comptes
   *   → et vice-versa
   */
  private loadDashboardData(): void {
    this.loading = true;
    this.hasError = false;

    forkJoin({
      customers: this.customerService.getCustomers().pipe(
        catchError((err: HttpErrorResponse) => {
          console.error('Erreur clients:', err);
          this.hasError = true;
          return of([] as Customer[]);
        }),
      ),
      accounts: this.bankAccountService.getAccounts().pipe(
        catchError((err: HttpErrorResponse) => {
          console.error('Erreur comptes:', err);
          this.hasError = true;
          return of([] as BankAccount[]);
        }),
      ),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ customers, accounts }) => {
        // Calcul des stats agrégées
        this.stats = this.computeStats(customers, accounts);

        // Extraction des 5 derniers éléments.
        // slice(-5) prend les 5 derniers du tableau original (ordre BDD),
        // reverse() les met du plus récent au plus ancien pour l'affichage.
        this.recentCustomers = [...customers].slice(-5).reverse();
        this.recentAccounts = [...accounts].slice(-5).reverse();

        this.loading = false;
        // OnPush : nécessaire car subscribe async
        this.cdr.markForCheck();
      });
  }

  /**
   * Calcule les métriques agrégées à partir des données brutes.
   * Extrait dans une méthode pour rester testable indépendamment.
   */
  private computeStats(
    customers: Customer[],
    accounts: BankAccount[],
  ): DashboardStats {
    return {
      customersCount: customers.length,
      accountsCount: accounts.length,
      // reduce pour sommer les soldes de tous les comptes
      totalBalance: accounts.reduce((sum, acc) => sum + acc.balance, 0),
      currentAccountsCount: accounts.filter(a => a.type === 'CurrentAccount').length,
      savingAccountsCount: accounts.filter(a => a.type === 'SavingAccount').length,
    };
  }

  // ─────────────────────────────────────────────────────────────
  // HELPERS D'AFFICHAGE
  // ─────────────────────────────────────────────────────────────

  /**
   * Retourne l'initiale d'un nom en majuscule (pour l'avatar).
   * Gère le cas d'une chaîne vide sans planter.
   */
  getInitial(name: string | undefined): string {
    if (!name) return '?';
    return name.charAt(0).toUpperCase();
  }

  /**
   * Traduit le type de compte en libellé user-friendly.
   * Mêmes valeurs que dans AccountsComponent pour cohérence.
   */
  getAccountTypeLabel(type: BankAccount['type']): string {
    switch (type) {
      case 'CurrentAccount': return 'Compte courant';
      case 'SavingAccount': return 'Compte épargne';
    }
  }

  /**
   * Trackby pour *ngFor sur les clients.
   */
  trackByCustomerId(_i: number, customer: Customer): number {
    return customer.id;
  }

  /**
   * Trackby pour *ngFor sur les comptes.
   */
  trackByAccountId(_i: number, account: BankAccount): string {
    return account.id;
  }
}
