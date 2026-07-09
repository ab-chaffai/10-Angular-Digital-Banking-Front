import { computed, inject, Injectable, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, tap } from 'rxjs';
import { jwtDecode } from 'jwt-decode';
import {
  JwtPayload,
  LoginRequest,
  LoginResponse,
  ProfileResponse,
} from '../models/Auth';
import {environment} from "../environments/environment";

/**
 * ═══════════════════════════════════════════════════════════════
 * SERVICE D'AUTHENTIFICATION
 * ═══════════════════════════════════════════════════════════════
 *
 * Responsabilités :
 *   1. Communiquer avec les endpoints /auth/login et /auth/profile
 *   2. Stocker le JWT dans sessionStorage (choix sécurité)
 *   3. Décoder le JWT pour extraire username, rôles, expiration
 *   4. Exposer l'état d'authentification via des Signals (réactif)
 *   5. Gérer le logout et l'auto-logout à l'expiration
 *
 * ─── Pourquoi sessionStorage plutôt que localStorage ? ───────────
 * sessionStorage disparaît à la fermeture de l'onglet
 * → réduit la fenêtre d'exploitation en cas de faille XSS.
 * Pour un back-office bancaire, on préfère un re-login à la
 * réouverture plutôt qu'un token qui traîne indéfiniment.
 *
 * ─── Pourquoi les Signals ? ───────────────────────────────────
 * Angular 16+ propose les Signals : état réactif natif, très
 * performant avec OnPush. Le template se met à jour AUTOMATIQUEMENT
 * quand isAuthenticated() ou currentUsername() change → pas besoin
 * de manuellement gérer des BehaviorSubject ou markForCheck().
 */
@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);

  private readonly apiUrl = `${environment.apiUrl}/auth`;

  /**
   * Clé de stockage du token dans sessionStorage.
   * Constante privée : centralise la clé, évite les fautes de frappe.
   */
  private readonly TOKEN_KEY = 'banking_access_token';

  // ─────────────────────────────────────────────────────────────
  // ÉTAT RÉACTIF (Signals)
  // ─────────────────────────────────────────────────────────────

  /**
   * Signal privé du token. Modifié UNIQUEMENT en interne via
   * storeToken() et clearToken() pour garantir la cohérence
   * entre sessionStorage et le signal.
   */
  private readonly _token = signal<string | null>(this.readTokenFromStorage());

  /**
   * Payload décodé du JWT.
   * computed = recalculé automatiquement quand _token change.
   *
   * try/catch : jwtDecode lève si le token est malformé
   * → on renvoie null plutôt que crasher.
   */
  readonly payload = computed<JwtPayload | null>(() => {
    const token = this._token();
    if (!token) return null;
    try {
      return jwtDecode<JwtPayload>(token);
    } catch {
      return null;
    }
  });

  /**
   * true si l'utilisateur est connecté ET son token n'est pas expiré.
   *
   * exp est en secondes UNIX, Date.now() en millisecondes → * 1000
   * pour comparer sur la même échelle.
   */
  readonly isAuthenticated = computed<boolean>(() => {
    const payload = this.payload();
    if (!payload) return false;
    const isExpired = Date.now() >= payload.exp * 1000;
    return !isExpired;
  });

  /**
   * Username de l'utilisateur connecté (null sinon).
   * Vient du claim "sub" du JWT.
   */
  readonly currentUsername = computed<string | null>(
    () => this.payload()?.sub ?? null,
  );

  /**
   * Liste des rôles/autorités de l'utilisateur connecté.
   *
   * ─── Alignement avec Spring OAuth2 Resource Server ─────────────
   * Côté back, quand Spring valide un JWT entrant, il PRÉFIXE
   * AUTOMATIQUEMENT chaque valeur du claim "scope" par "SCOPE_"
   * pour construire les autorités Spring Security.
   *
   * Exemple : JWT avec scope="ADMIN USER"
   *   → autorités Spring côté back : [SCOPE_ADMIN, SCOPE_USER]
   *   → d'où @PreAuthorize("hasAuthority('SCOPE_ADMIN')") côté back
   *
   * ⚠️ Côté front, jwt-decode nous donne la valeur BRUTE du claim
   * ("ADMIN USER") sans préfixage. Pour utiliser le MÊME vocabulaire
   * partout (guards, directives, templates), on ajoute manuellement
   * le préfixe "SCOPE_" ici.
   *
   * Bénéfices :
   *   ✅ Cohérence front/back (même noms de rôles partout)
   *   ✅ Les templates *appHasRole="['SCOPE_ADMIN']" fonctionnent
   *   ✅ Un seul endroit à modifier si le back change de convention
   */
  readonly currentRoles = computed<string[]>(() => {
    const scope = this.payload()?.scope;
    if (!scope) return [];

    return scope
      .split(' ')
      .filter(Boolean)
      .map(role => `SCOPE_${role}`);   // ⭐ Préfixe pour aligner avec le back
  });

  // ─────────────────────────────────────────────────────────────
  // INITIALISATION
  // ─────────────────────────────────────────────────────────────

  constructor() {
    // Au démarrage : si un token existe mais qu'il est expiré,
    // on nettoie sessionStorage pour repartir d'un état propre.
    // Évite des bugs subtils : signal dit "pas auth" mais storage
    // contient encore un vieux token qui pollue les prochaines
    // vérifications.
    if (this._token() && !this.isAuthenticated()) {
      this.clearToken();
    }
  }

  // ─────────────────────────────────────────────────────────────
  // API PUBLIQUE
  // ─────────────────────────────────────────────────────────────

  /**
   * Authentifie l'utilisateur auprès du back.
   * En cas de succès, stocke le token et met à jour les signals.
   *
   * @param credentials username + password
   * @returns Observable de la réponse (le composant peut agir dessus)
   */
  login(credentials: LoginRequest): Observable<LoginResponse> {
    return this.http.post<LoginResponse>(`${this.apiUrl}/login`, credentials).pipe(
      // tap = side effect : on stocke le token sans modifier le flux
      tap((response) => this.storeToken(response.accessToken)),
    );
  }

  /**
   * Récupère le profil de l'utilisateur connecté depuis le back.
   * Utile pour :
   *   - Vérifier que le token est toujours valide côté serveur
   *   - Page "Mon profil" (future)
   */
  getProfile(): Observable<ProfileResponse> {
    return this.http.get<ProfileResponse>(`${this.apiUrl}/profile`);
  }

  /**
   * Déconnecte l'utilisateur : supprime le token, redirige vers login.
   *
   * @param reason Si spécifié, ajoute un query param pour afficher
   *               un message contextuel sur la page login.
   *               Utilisé notamment par l'intercepteur sur 401.
   */
  logout(reason: 'expired' | 'manual' | null = null): void {
    this.clearToken();
    const queryParams = reason === 'expired' ? { reason: 'expired' } : {};
    this.router.navigate(['/auth/login'], { queryParams });  // ⚠️ /auth/login
  }

  /**
   * Retourne le token brut pour l'intercepteur HTTP.
   * PUBLIC mais destiné uniquement à l'AuthInterceptor.
   */
  getToken(): string | null {
    return this._token();
  }

  /**
   * Vérifie si l'utilisateur possède au moins un des rôles donnés.
   * Utilitaire pour les guards, directives, etc.
   */
  hasAnyRole(roles: string[]): boolean {
    const userRoles = this.currentRoles();
    return roles.some((role) => userRoles.includes(role));
  }

  // ─────────────────────────────────────────────────────────────
  // GESTION DU STOCKAGE (privé)
  // ─────────────────────────────────────────────────────────────

  /**
   * Stocke le token dans sessionStorage ET met à jour le signal.
   * Toute méthode recevant un nouveau token DOIT passer par ici
   * pour garantir la synchronisation.
   */
  private storeToken(token: string): void {
    sessionStorage.setItem(this.TOKEN_KEY, token);
    this._token.set(token);
  }

  /**
   * Supprime le token de sessionStorage ET du signal.
   */
  private clearToken(): void {
    sessionStorage.removeItem(this.TOKEN_KEY);
    this._token.set(null);
  }

  /**
   * Lit le token depuis sessionStorage au démarrage.
   *
   * try/catch : sessionStorage peut être bloqué en mode privé strict
   * (Safari surtout) → on renvoie null plutôt que crasher l'app.
   */
  private readTokenFromStorage(): string | null {
    try {
      return sessionStorage.getItem(this.TOKEN_KEY);
    } catch {
      return null;
    }
  }
}
