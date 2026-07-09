import {inject} from '@angular/core';
import {CanActivateFn, Router} from '@angular/router';
import {AuthService} from '../services/auth.service';

/**
 * ═══════════════════════════════════════════════════════════════
 * AUTHENTICATION GUARD (AuthN)
 * ═══════════════════════════════════════════════════════════════
 *
 * Question : "Qui es-tu ?"
 *
 * Vérifie SI l'utilisateur est connecté (token présent et non expiré).
 * Ne s'intéresse PAS aux permissions.
 *
 * En cas d'échec :
 *   → Redirection vers /login
 *   → Ajout d'un query param `returnUrl` pour retour post-login
 *
 * Utilisation :
 *   { canActivate: [authenticationGuard] }
 */
export const authenticationGuard: CanActivateFn = (route, state) => {
  const authService = inject(AuthService);
  const router = inject(Router);

  if (authService.isAuthenticated()) {
    return true;
  }

  router.navigate(['/auth/login'], {   // ⚠️ /auth/login (pas /login)
    queryParams: { returnUrl: state.url },
  });
  return false;
};
/**
 * ═══════════════════════════════════════════════════════════════
 * GUEST GUARD (inverse)
 * ═══════════════════════════════════════════════════════════════
 *
 * Bloque les utilisateurs DÉJÀ connectés d'accéder à /login.
 * Aucun intérêt de se re-login → redirection vers l'accueil.
 */
export const guestGuard: CanActivateFn = () => {
  const authService = inject(AuthService);
  const router = inject(Router);

  if (!authService.isAuthenticated()) {
    return true;
  }

  router.navigate(['/']);
  return false;
};
