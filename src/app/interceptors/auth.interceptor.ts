import {inject, Injectable} from '@angular/core';
import {HttpErrorResponse, HttpEvent, HttpHandler, HttpInterceptor, HttpRequest,} from '@angular/common/http';
import {catchError, Observable, throwError} from 'rxjs';
import {AuthService} from '../services/auth.service';

/**
 * ═══════════════════════════════════════════════════════════════
 * INTERCEPTEUR HTTP GLOBAL
 * ═══════════════════════════════════════════════════════════════
 *
 * Rôles de cet intercepteur :
 *   1. Ajouter automatiquement "Authorization: Bearer <token>" à
 *      chaque requête sortante si un token est présent.
 *   2. Détecter les 401 (token expiré/invalide) et déclencher un
 *      auto-logout avec message contextuel.
 *   3. Ignorer l'endpoint /auth/login pour ne pas envoyer un vieux
 *      token dans une requête de reconnexion.
 *
 * ⚠️ Doit être enregistré dans app.module.ts avec HTTP_INTERCEPTORS
 * et multi: true (toujours obligatoire pour les intercepteurs).
 */
@Injectable()
export class AuthInterceptor implements HttpInterceptor {
  private authService = inject(AuthService);

  /**
   * Endpoints publics qui NE doivent PAS recevoir le token.
   *
   * On matche via .includes() sur l'URL complète pour être robuste
   * au préfixe apiUrl (localhost:8085/api/v1/auth/login).
   */
  private readonly PUBLIC_ENDPOINTS = ['/auth/login'];

  intercept(
    request: HttpRequest<unknown>,
    next: HttpHandler,
  ): Observable<HttpEvent<unknown>> {
    // Étape 1 : ajouter le token si nécessaire
    const authenticatedRequest = this.addTokenIfNeeded(request);

    // Étape 2 : passer la requête et gérer les erreurs 401
    return next.handle(authenticatedRequest).pipe(
      catchError((error: HttpErrorResponse) => {
        /*
          401 = token expiré ou invalide côté serveur.
          → auto-logout avec redirection vers /login avec message.

          Exception : sur /auth/login lui-même, un 401 signifie
          "mauvais credentials" (pas "token expiré") → on laisse
          le composant login gérer l'affichage de l'erreur.
        */
        if (error.status === 401 && !this.isPublicEndpoint(request.url)) {
          this.authService.logout('expired');
        }

        // Toujours propager l'erreur pour que le composant appelant
        // puisse aussi la gérer (afficher un toast, etc.).
        return throwError(() => error);
      }),
    );
  }

  /**
   * Ajoute le header Authorization si :
   *   - la requête n'est PAS sur un endpoint public
   *   - ET un token est présent
   *
   * ⚠️ HttpRequest est IMMUTABLE en Angular. On DOIT utiliser .clone()
   * pour créer une nouvelle instance avec les headers modifiés.
   */
  private addTokenIfNeeded(request: HttpRequest<unknown>): HttpRequest<unknown> {
    if (this.isPublicEndpoint(request.url)) {
      return request;
    }

    const token = this.authService.getToken();
    if (!token) {
      return request;
    }

    return request.clone({
      setHeaders: {
        Authorization: `Bearer ${token}`,
      },
    });
  }

  private isPublicEndpoint(url: string): boolean {
    return this.PUBLIC_ENDPOINTS.some((endpoint) => url.includes(endpoint));
  }
}
