import {ChangeDetectionStrategy, Component, inject} from '@angular/core';
import {AuthService} from '../services/auth.service';

/**
 * Navbar principale (dans MainLayoutComponent).
 *
 * Affiche :
 *   - Le logo et les liens de navigation
 *   - L'avatar + nom de l'utilisateur connecté
 *   - Un menu dropdown avec déconnexion
 *
 * Utilise les Signals du AuthService → mise à jour automatique
 * au login/logout, aucune souscription manuelle nécessaire.
 */
@Component({
  selector: 'app-navbar',
  templateUrl: './navbar.component.html',
  styleUrls: ['./navbar.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NavbarComponent {
  private authService = inject(AuthService);

  /** Signals exposés au template pour affichage réactif. */
  username = this.authService.currentUsername;
  isAuthenticated = this.authService.isAuthenticated;

  /**
   * Déconnexion utilisateur.
   * Le service se charge de nettoyer le token + rediriger vers /login.
   */
  logout(): void {
    this.authService.logout('manual');
  }
}
