import {inject, Injectable} from '@angular/core';
import {HttpClient, HttpErrorResponse, HttpParams} from '@angular/common/http';
import {catchError, map, Observable, throwError} from 'rxjs';
import {AccountHistory, BankAccount, CreditDto, DebitDto, TransferDto,} from '../models/BankAccount';
import {environment} from "../environments/environment";

/**
 * Service responsable de tous les appels HTTP vers l'API des comptes bancaires.
 *
 * Séparation stricte des responsabilités :
 *   - Ce service ne connaît que le protocole HTTP
 *   - Il ne fait aucune transformation métier
 *   - Il retourne les DTOs bruts de l'API
 */
@Injectable({
  providedIn: 'root',
})
export class BankAccountService {
  private http = inject(HttpClient);
  private apiUrl = `${environment.apiUrl}/accounts`;

  // ─────────────────────────────────────────────────────────────
  // LECTURE (GET)
  // ─────────────────────────────────────────────────────────────

  /**
   * Récupère la liste complète des comptes.
   *
   * ⚠️ Le back ne propose pas encore de route avec keyword pour les comptes.
   * Le filtrage se fait donc côté client (voir composant).
   * Si le nombre de comptes explose (>1000), il faudra ajouter :
   *   GET /accounts?keyword=... (comme pour les customers).
   */
  getAccounts(): Observable<BankAccount[]> {
    return this.http.get<BankAccount[]>(this.apiUrl);
  }

  /**
   * Récupère les détails d'un compte par son ID.
   * Non utilisée dans cette feature mais utile pour un futur écran détails.
   */
  getAccountById(id: string): Observable<BankAccount> {
    return this.http.get<BankAccount>(`${this.apiUrl}/${id}`);
  }

  /**
   * Récupère l'historique paginé des opérations d'un compte.
   *
   * @param accountId ID du compte
   * @param page Numéro de page (0-indexed côté Spring)
   * @param size Nombre d'opérations par page
   */
  getAccountHistory(
    accountId: string,
    page: number = 0,
    size: number = 5,
  ): Observable<AccountHistory> {
    // HttpParams accepte des nombres directement, il les stringify.
    const params = new HttpParams()
      .set('page', page)
      .set('size', size);

    return this.http.get<AccountHistory>(
      `${this.apiUrl}/${accountId}/pageOperations`,
      {params},
    );
  }

  // ─────────────────────────────────────────────────────────────
  // OPÉRATIONS BANCAIRES (POST)
  // ─────────────────────────────────────────────────────────────

  /**
   * Crédite un compte (ajoute des fonds).
   *
   * Ne peut normalement pas échouer côté métier (pas de plafond fixe),
   * mais on gère quand même les erreurs HTTP (0, 404, 500) côté appelant.
   *
   * @param credit Données du crédit : compte, montant, description
   * @returns Le DTO tel que renvoyé par le back (pour confirmation visuelle)
   */
  credit(credit: CreditDto): Observable<CreditDto> {
    return this.http.post<CreditDto>(`${this.apiUrl}/credit`, credit);
  }

  /**
   * Débite un compte (retire des fonds).
   *
   * Peut échouer avec :
   *   - BankAccountNotFoundException (404) : compte introuvable
   *   - BalanceNotSufficientException (400) : solde insuffisant
   *
   * @param debit Données du débit : compte, montant, description
   * @returns Le DTO tel que renvoyé par le back
   */
  debit(debit: DebitDto): Observable<DebitDto> {
    return this.http.post<DebitDto>(`${this.apiUrl}/debit`, debit);
  }

  /**
   * Effectue un virement entre deux comptes (débit + crédit atomique).
   *
   * Peut échouer si :
   *   - Compte source introuvable
   *   - Compte destination introuvable
   *   - Solde insuffisant sur le compte source
   *
   * @param transfer Données du virement : source, destination, montant, motif
   * @returns Observable<void> : le back ne renvoie pas de corps
   */
  transfer(transfer: TransferDto): Observable<void> {
    return this.http.post<void>(`${this.apiUrl}/transfer`, transfer);
  }

  /**
   * Récupère la liste des comptes d'un client donné.
   *
   * STRATÉGIE :
   * 1. Essaie d'abord GET /customers/:id/accounts (endpoint REST propre)
   * 2. Si le back renvoie 404 (endpoint pas encore implémenté),
   *    fallback sur GET /accounts + filtre côté client
   *
   * Pourquoi cette approche hybride ?
   *   - On respecte la bonne pratique REST (relation parent → enfants)
   *   - Le jour où le back implémente la route dédiée, ZÉRO changement côté front
   *   - En attendant, ça marche quand même
   *
   * @param customerId ID du client
   * @returns Liste des comptes appartenant à ce client
   */
  getAccountsByCustomerId(customerId: number): Observable<BankAccount[]> {
    const url = `${environment.apiUrl}/customers/${customerId}/accounts`;

    return this.http.get<BankAccount[]>(url).pipe(
      // Si l'endpoint n'existe pas côté back (404), on fallback élégamment
      catchError((err: HttpErrorResponse) => {
        if (err.status === 404) {
          console.warn(
            `[BankAccountService] GET ${url} indisponible, fallback sur GET /accounts + filtre client.`,
          );
          return this.getAccounts().pipe(
            map((accounts) =>
              accounts.filter((a) => a.customerDto.id === customerId),
            ),
          );
        }
        // Autres erreurs : on les propage
        return throwError(() => err);
      }),
    );
  }
}
