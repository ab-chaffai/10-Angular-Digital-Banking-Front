import {ChangeDetectionStrategy, Component} from '@angular/core';

/**
 * ═══════════════════════════════════════════════════════════════
 * AUTH LAYOUT — Zone publique (pré-connexion)
 * ═══════════════════════════════════════════════════════════════
 *
 * Contient un simple <router-outlet> pour rendre les pages
 * d'authentification : /login, et plus tard /register, /forgot-password.
 *
 * Pas de navbar : les pages auth prennent tout l'écran pour un
 * impact visuel maximum (gradient plein écran, glassmorphism).
 *
 * Protégé par guestGuard côté routing → un utilisateur DÉJÀ
 * connecté ne peut pas accéder à ces pages (redirection /).
 */
@Component({
  selector: 'app-auth-layout',
  templateUrl: './auth-layout.component.html',
  styleUrls: ['./auth-layout.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuthLayoutComponent {
}
