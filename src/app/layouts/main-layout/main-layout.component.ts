import {ChangeDetectionStrategy, Component} from '@angular/core';

/**
 * ═══════════════════════════════════════════════════════════════
 * MAIN LAYOUT — Zone privée (post-connexion)
 * ═══════════════════════════════════════════════════════════════
 *
 * Contient :
 *   - La navbar en haut
 *   - Un <router-outlet> pour toutes les pages métier (home,
 *     customers, accounts, etc.)
 *
 * Ce layout est protégé au niveau du ROUTING PARENT par
 * authenticationGuard → toutes les routes enfants héritent
 * automatiquement de cette protection. Impossible d'ajouter
 * une page privée qui ne serait pas protégée : c'est du
 * fail-safe by design.
 */
@Component({
  selector: 'app-main-layout',
  templateUrl: './main-layout.component.html',
  styleUrls: ['./main-layout.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MainLayoutComponent {
}
