import {inject, Injectable} from '@angular/core';
import {ToastrService} from "ngx-toastr";

/**
 * Service centralisé de notifications utilisateur (toasts).
 *
 * WRAPPER autour de ngx-toastr :
 *   - Si on change de librairie plus tard (ex: ng-bootstrap toasts),
 *     seul ce fichier change. Les composants n'ont pas à savoir
 *     quelle librairie est utilisée en dessous.
 *   - On peut y ajouter du logging, tracking analytics, etc.
 *   - L'API est adaptée à notre domaine (ex: notification.customerCreated()).
 *
 * Usage dans un composant :
 *   private notification = inject(NotificationService);
 *   this.notification.success('Client créé avec succès');
 */
@Injectable({
  providedIn: 'root'
})
export class NotificationService {

  private toastr = inject(ToastrService);

  /**
   * Notification de succès (verte).
   * À utiliser après une action réussie : création, mise à jour, suppression.
   */
  success(message: string, title = 'Succès'): void {
    this.toastr.success(message, title);
  }

  /**
   * Notification d'erreur (rouge).
   * À utiliser quand une action échoue : erreur serveur, validation KO.
   */
  error(message: string, title = 'Erreur'): void {
    this.toastr.error(message, title);
  }

  /**
   * Notification d'information (bleue).
   * À utiliser pour des messages neutres : nouveau contenu, rappels.
   */
  info(message: string, title = 'Information'): void {
    this.toastr.info(message, title);
  }

  /**
   * Notification d'avertissement (orange).
   * À utiliser pour attirer l'attention sans bloquer : session bientôt expirée.
   */
  warning(message: string, title = 'Attention'): void {
    this.toastr.warning(message, title);
  }
}
