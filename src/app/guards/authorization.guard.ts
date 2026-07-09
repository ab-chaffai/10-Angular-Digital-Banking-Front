import {inject} from '@angular/core';
import {ActivatedRouteSnapshot, CanActivateFn, Router} from '@angular/router';
import {AuthService} from '../services/auth.service';
import {NotificationService} from '../services/notification.service';

/**
 * ═══════════════════════════════════════════════════════════════
 * AUTHORIZATION GUARD (AuthZ)
 * ═══════════════════════════════════════════════════════════════
 *
 * Question : "As-tu les droits ?"
 *
 * Vérifie si l'utilisateur (déjà authentifié) possède les rôles
 * requis pour accéder à cette route.
 *
 * Les rôles requis sont passés dans `data.roles` de la route :
 *
 *   {
 *     path: 'customers/new',
 *     component: CustomerFormComponent,
 *     canActivate: [authorizationGuard],
 *     data: { roles: ['SCOPE_ADMIN'] }
 *   }
 *
 * Logique OR par défaut : l'utilisateur doit avoir AU MOINS UN
 * des rôles listés (plus permissif et courant que AND).
 *
 * ⚠️ Ce guard suppose que authenticationGuard a déjà été validé
 * en amont (soit sur la même route, soit sur le layout parent).
 * → toujours mettre authenticationGuard AVANT dans canActivate,
 *   ou l'appliquer sur le layout parent.
 */
export const authorizationGuard: CanActivateFn = (
  route: ActivatedRouteSnapshot,
) => {
  const authService = inject(AuthService);
  const router = inject(Router);
  const notification = inject(NotificationService);

  // Récupère les rôles requis depuis les données de la route
  const requiredRoles = (route.data?.['roles'] as string[] | undefined) ?? [];

  // Pas de rôles spécifiés = pas d'exigence particulière → OK
  if (requiredRoles.length === 0) {
    return true;
  }

  // Vérifie que l'utilisateur possède au moins un des rôles requis
  if (authService.hasAnyRole(requiredRoles)) {
    return true;
  }

  // Refus : notification + redirection vers page "accès refusé"
  notification.error("Vous n'avez pas les droits pour accéder à cette page.");
  router.navigate(['/forbidden']);
  return false;
};
