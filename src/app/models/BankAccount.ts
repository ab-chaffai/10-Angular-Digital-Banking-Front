/**
 * Client propriétaire d'un compte (embedded dans BankAccount).
 *
 * ⚠️ Le back Spring nomme ce champ `customerDto` (camelCase). On conserve
 * ce nom côté front pour rester aligné avec l'API sans mapping intermédiaire.
 */
export interface CustomerEmbedded {
  id: number;
  name: string;
  email: string;
}

/**
 * Champs COMMUNS à tous les comptes bancaires.
 *
 * Sert de "base" pour l'héritage TypeScript. Chaque sous-type
 * (CurrentAccount, SavingAccount) l'étend en ajoutant ses propres champs
 * spécifiques + le discriminant `type`.
 */
interface BankAccountBase {
  id: string;
  balance: number;
  createdDate: string;               // ISO 8601, ex: "2026-07-03T07:36:36.245Z"
  customerDto: CustomerEmbedded;
  status: string | null;             // Peut être null selon le back
}

/**
 * Compte courant : dispose d'un découvert autorisé (`overDraft`).
 * Le champ `type` sert de DISCRIMINANT pour TypeScript.
 */
export interface CurrentAccount extends BankAccountBase {
  type: 'CurrentAccount';
  overDraft: number;
}

/**
 * Compte épargne : dispose d'un taux d'intérêt (`interestRate`).
 */
export interface SavingAccount extends BankAccountBase {
  type: 'SavingAccount';
  interestRate: number;
}

/**
 * Union discriminée : un BankAccount est SOIT un CurrentAccount,
 * SOIT un SavingAccount.
 *
 * Avantage TypeScript : après un test sur `type`, le compilateur SAIT
 * quel type de compte c'est et donne accès aux bons champs.
 *
 *   if (account.type === 'CurrentAccount') {
 *     account.overDraft      // ✅ OK
 *     account.interestRate   // ❌ Erreur de compilation
 *   }
 */
export type BankAccount = CurrentAccount | SavingAccount;

/**
 * Une opération bancaire (crédit ou débit).
 *
 * ⚠️ `operationDate` est typée `string` (ISO 8601), pas `Date`, pour
 * refléter la réalité de ce que renvoie l'API. TypeScript ne convertit
 * pas magiquement le JSON en objets Date.
 *
 * Le pipe `date` d'Angular accepte les strings ISO et fait la conversion
 * automatiquement pour l'affichage : {{ op.operationDate | date:'...' }}
 *
 * Pour manipuler la date en code TS : `new Date(op.operationDate)`.
 */
export interface AccountOperation {
  id: number;
  operationDate: string;
  amount: number;
  operationType: 'CREDIT' | 'DEBIT';   // Union type strict
  description: string;
}

/**
 * Historique paginé des opérations d'un compte.
 * Correspond à AccountHistoryDto renvoyé par
 * GET /accounts/:id/pageOperations
 *
 * Le nom `accountOperationDtoList` vient du back Spring : on garde tel
 * quel pour rester aligné avec l'API sans mapping.
 */
export interface AccountHistory {
  accountId: string;
  balance: number;
  accountOperationDtoList: AccountOperation[];
  currentPage: number;
  pageSize: number;
  totalPages: number;
}

// ═════════════════════════════════════════════════════════════════
// DTOs POUR LES OPÉRATIONS BANCAIRES (crédit / débit / virement)
// ═════════════════════════════════════════════════════════════════

/**
 * DTO pour une opération de CRÉDIT (dépôt sur un compte).
 * Correspond au CreditDto côté Spring.
 *
 * Envoyé au back via POST /accounts/credit
 */
export interface CreditDto {
  accountId: string;
  amount: number;
  description: string;
}

/**
 * DTO pour une opération de DÉBIT (retrait depuis un compte).
 * Correspond au DebitDto côté Spring.
 *
 * Envoyé au back via POST /accounts/debit
 * Peut échouer avec BalanceNotSufficientException (solde insuffisant).
 */
export interface DebitDto {
  accountId: string;
  amount: number;
  description: string;
}

/**
 * DTO pour un VIREMENT entre deux comptes.
 * Correspond au TransferDto côté Spring.
 *
 * Envoyé au back via POST /accounts/transfer
 *
 * ⚠️ NOTE : le TransferDto Java a un champ `description` mais la route
 * actuelle ne l'utilise pas dans le service. On inclut description
 * côté front pour préparer l'évolution future du back.
 */
export interface TransferDto {
  accountSource: string;
  accountDestination: string;
  amount: number;
  description: string;
}
