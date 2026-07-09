/**
 * Regex de validation partagées à travers l'application.
 *
 * Centraliser les regex ici évite la duplication et facilite les évolutions :
 *   - un seul endroit à modifier si une règle change
 *   - testables indépendamment
 *   - documentées avec des commentaires
 */

/**
 * Nom de personne :
 *   - Lettres latines simples et accentuées (À-ÿ inclut Â, é, ç, ñ, ...)
 *   - Espaces (prénoms composés : "Jean Pierre")
 *   - Tirets (noms composés : "Jean-Pierre")
 *   - Apostrophes (particules : "D'Artagnan", "O'Brien")
 *   - Au moins 1 caractère
 *
 * Exclut : chiffres, symboles ($, @, #, ...), emojis
 */
export const NAME_PATTERN = /^[a-zA-ZÀ-ÿ\s'-]+$/;

/**
 * Email de format standard :
 *   - Partie locale : lettres, chiffres, . _ % + -
 *   - Un seul @
 *   - Domaine : lettres, chiffres, . -
 *   - TLD : au moins 2 lettres (.fr, .com, .co, ...)
 *
 * Plus strict que Validators.email d'Angular (qui accepte "a@b").
 */
export const EMAIL_PATTERN = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

/**
 * Numéro de téléphone français (national ou international) :
 *   - Optionnel : + suivi de 33 (international)
 *   - Puis 9 chiffres (sans le 0 initial en format international)
 *   - OU 0 suivi de 9 chiffres (format national)
 *
 * Exemples valides : 0612345678, +33612345678, +33 6 12 34 56 78
 */
export const PHONE_FR_PATTERN = /^(?:\+33\s?|0)[1-9](?:[\s.-]?\d{2}){4}$/;
