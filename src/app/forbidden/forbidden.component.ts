import {ChangeDetectionStrategy, Component} from '@angular/core';

/**
 * Page 403 - Accès refusé.
 *
 * Différente de /login : l'utilisateur EST connecté, il n'a juste
 * pas les bons droits (rôles). Se re-connecter ne changerait rien.
 *
 * Accessible sans guard : doit rester atteignable en toutes
 * circonstances (notamment après un refus de authorizationGuard).
 */
@Component({
  selector: 'app-forbidden',
  templateUrl: './forbidden.component.html',
  styleUrls: ['./forbidden.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ForbiddenComponent {
}
