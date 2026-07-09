/**
 * ═══════════════════════════════════════════════════════════════
 * MODÈLES D'AUTHENTIFICATION
 * ═══════════════════════════════════════════════════════════════
 *
 * Ces interfaces correspondent 1:1 aux records Java du AuthController.
 * Toute modification côté back doit être répercutée ici.
 */

/**
 * Payload envoyé à POST /api/v1/auth/login.
 * Correspond au record LoginRequest côté Spring.
 */
export interface LoginRequest {
  username: string;
  password: string;
}

/**
 * Réponse renvoyée par POST /api/v1/auth/login.
 * Correspond au record LoginResponse côté Spring.
 *
 * ⚠️ expiresIn est en SECONDES (le back multiplie 30 minutes × 60).
 */
export interface LoginResponse {
  accessToken: string;
  tokenType: string;      // Toujours "Bearer"
  expiresIn: number;      // Durée de validité en secondes (1800 = 30 min)
}

/**
 * Réponse renvoyée par GET /api/v1/auth/profile.
 * Correspond au record ProfileResponse côté Spring.
 *
 * `roles` est un string avec les autorités séparées par un espace
 * (ex: "SCOPE_USER SCOPE_ADMIN"). C'est la façon dont Spring OAuth2
 * expose les autorités depuis le claim "scope" du JWT.
 */
export interface ProfileResponse {
  username: string;
  roles: string;
}

/**
 * Payload décodé du JWT (claims standards RFC 7519 + custom).
 *
 * Ces claims correspondent à ce que ton back Spring met dans le token
 * via JwtClaimsSet.builder() dans AuthController.login().
 *
 *   - sub  = subject → username de l'utilisateur
 *   - iss  = issuer → "banking-app" (constante côté back)
 *   - iat  = issued at → timestamp UNIX en secondes
 *   - exp  = expiration → timestamp UNIX en secondes
 *   - scope = claim custom avec les autorités séparées par espace
 *
 * ⚠️ IMPORTANT : Spring OAuth2 préfixe automatiquement chaque autorité
 * du claim "scope" par "SCOPE_". Donc si le back met scope="USER ADMIN"
 * dans le JWT, Spring convertit ça en autorités [SCOPE_USER, SCOPE_ADMIN]
 * côté serveur. C'est pour ça que tu utilises @PreAuthorize("hasAuthority('SCOPE_USER')").
 *
 * Côté front, on lit directement la valeur brute du claim (ex: "USER ADMIN")
 * MAIS on ajoutera le préfixe "SCOPE_" pour rester cohérent avec le back.
 * Voir AuthService.currentRoles().
 */
export interface JwtPayload {
  sub: string;
  iss: string;
  iat: number;
  exp: number;
  scope: string;
}
