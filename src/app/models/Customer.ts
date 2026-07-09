/**
 * Représente un client tel qu'il est renvoyé par l'API backend.
 *
 * Les propriétés correspondent EXACTEMENT aux champs JSON envoyés
 * par le back (côté Spring : CustomerDto).
 *
 * Pourquoi `interface` et pas `class` ?
 * → Une interface n'existe qu'à la compilation TypeScript :
 *   elle ne génère AUCUN code à l'exécution. Parfaite pour décrire
 *   la "forme" d'un objet venant d'une API JSON.
 *   Pas de constructeur, pas de `new Customer()`, juste du typage.
 */
export interface Customer {
  id: number;
  name: string;
  email: string;
}
