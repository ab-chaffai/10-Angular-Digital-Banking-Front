import {
  Directive,
  effect,
  inject,
  Input,
  OnInit,
  TemplateRef,
  ViewContainerRef,
} from '@angular/core';
import { AuthService } from '../services/auth.service';

/**
 * ═══════════════════════════════════════════════════════════════
 * DIRECTIVE STRUCTURELLE *appHasRole
 * ═══════════════════════════════════════════════════════════════
 *
 * Affiche un élément UNIQUEMENT si l'utilisateur possède au moins
 * un des rôles spécifiés.
 *
 * ─── Utilisation ─────────────────────────────────────────────
 *
 *   <button *appHasRole="['SCOPE_ADMIN']">Supprimer</button>
 *
 *   <a *appHasRole="['SCOPE_ADMIN', 'SCOPE_MANAGER']"
 *      [routerLink]="['/customers', id, 'edit']">
 *     Modifier
 *   </a>
 *
 * ─── Réactivité ─────────────────────────────────────────────
 *
 * La vue est mise à jour dans DEUX cas :
 *   1. Quand @Input change (rôles requis modifiés dans le template)
 *   2. Quand les rôles de l'utilisateur changent (login/logout)
 *      → via effect() qui écoute le signal currentRoles()
 */
@Directive({
  selector: '[appHasRole]',
})
export class HasRoleDirective {
  private templateRef = inject(TemplateRef<unknown>);
  private viewContainer = inject(ViewContainerRef);
  private authService = inject(AuthService);

  /**
   * Rôles requis pour afficher l'élément (au moins un doit matcher).
   * Initialisé à un tableau vide pour éviter les erreurs de type.
   */
  private requiredRoles: string[] = [];

  /**
   * Setter du @Input : appelé par Angular quand le template
   * assigne la valeur (ex: *appHasRole="['SCOPE_ADMIN']").
   *
   * ⚠️ CRUCIAL : on appelle updateView() ici pour rafraîchir
   * après réception des rôles. Sinon la première évaluation dans
   * le constructor s'exécute AVANT que @Input soit assigné
   * → requiredRoles est vide → vue vide à jamais.
   */
  @Input({ required: true })
  set appHasRole(roles: string[]) {
    this.requiredRoles = roles;
    this.updateView();
  }

  constructor() {
    /*
      effect() : réagit aux changements du signal currentRoles().
      Utile pour :
        - Login : les rôles arrivent → les éléments *appHasRole apparaissent
        - Logout : les rôles disparaissent → les éléments se cachent

      NB : l'appel initial de cet effect() se fait avec requiredRoles
      = [] car @Input n'est pas encore assigné. C'est ok, updateView()
      renverra just false (rien à afficher). Le setter du @Input
      viendra ensuite avec la vraie valeur.
    */
    effect(() => {
      // Lecture du signal → crée la dépendance réactive
      this.authService.currentRoles();
      this.updateView();
    });
  }

  /**
   * Reconstruit la vue selon les rôles courants de l'utilisateur.
   * Appelée depuis :
   *   - Le setter du @Input (rôles requis changés)
   *   - L'effect (rôles utilisateur changés)
   */
  private updateView(): void {
    const hasRole = this.authService.hasAnyRole(this.requiredRoles);

    // Reset complet du container à chaque évaluation.
    // Plus simple qu'un état hasView à maintenir manuellement,
    // et Angular optimise déjà ce genre de manipulation DOM.
    this.viewContainer.clear();

    if (hasRole) {
      this.viewContainer.createEmbeddedView(this.templateRef);
    }
  }
}
