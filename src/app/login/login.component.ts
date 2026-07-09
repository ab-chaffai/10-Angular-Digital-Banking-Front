import {ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal,} from '@angular/core';
import {HttpErrorResponse} from '@angular/common/http';
import {FormBuilder, Validators} from '@angular/forms';
import {ActivatedRoute, Router} from '@angular/router';
import {finalize} from 'rxjs';
import {AuthService} from '../services/auth.service';
import {NotificationService} from '../services/notification.service';

/**
 * ═══════════════════════════════════════════════════════════════
 * PAGE DE CONNEXION
 * ═══════════════════════════════════════════════════════════════
 *
 * Fonctionnalités :
 *   - Formulaire réactif (username + password)
 *   - Validation client (required, minLength)
 *   - Toggle œil pour afficher le mot de passe
 *   - Loading state + désactivation pendant l'envoi
 *   - Bandeau d'erreur persistant + toast
 *   - Support du returnUrl (retour à la page demandée avant login)
 *   - Message contextuel si arrivée après expiration de session
 */
@Component({
  selector: 'app-login',
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginComponent implements OnInit {
  // ─────────────────────────────────────────────────────────────
  // DÉPENDANCES
  // ─────────────────────────────────────────────────────────────

  private fb = inject(FormBuilder);
  private authService = inject(AuthService);
  private notification = inject(NotificationService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);

  // ─────────────────────────────────────────────────────────────
  // FORMULAIRE
  // ─────────────────────────────────────────────────────────────

  /**
   * Formulaire login avec validation.
   * nonNullable : garantit qu'aucune valeur ne peut être null
   * → simplification du code (pas de .value! partout).
   */
  loginForm = this.fb.nonNullable.group({
    username: ['', [Validators.required, Validators.minLength(3)]],
    password: ['', [Validators.required, Validators.minLength(4)]],
  });

  // ─────────────────────────────────────────────────────────────
  // ÉTAT UI (Signals → réactivité auto avec OnPush)
  // ─────────────────────────────────────────────────────────────

  /** true pendant l'envoi de la requête login. */
  submitting = signal(false);

  /** Message d'erreur affiché en bandeau persistant. */
  errorMessage = signal<string | null>(null);

  /** Toggle affichage du mot de passe. */
  showPassword = signal(false);

  /** URL de retour après login (défaut : accueil). */
  private returnUrl = '/';

  // ─────────────────────────────────────────────────────────────
  // CYCLE DE VIE
  // ─────────────────────────────────────────────────────────────

  ngOnInit(): void {
    // Récupération du returnUrl : URL demandée avant redirection vers /login.
    // Ex : user va sur /accounts → guard le redirige vers /login?returnUrl=/accounts
    // → après login réussi, on le renvoie sur /accounts.
    this.returnUrl = this.route.snapshot.queryParamMap.get('returnUrl') ?? '/';

    // Message contextuel si arrivée suite à une expiration de session.
    // L'intercepteur déclenche logout('expired') qui redirige vers /login?reason=expired.
    const reason = this.route.snapshot.queryParamMap.get('reason');
    if (reason === 'expired') {
      this.errorMessage.set(
        'Votre session a expiré. Veuillez vous reconnecter.',
      );
    }
  }

  // ─────────────────────────────────────────────────────────────
  // ACTIONS
  // ─────────────────────────────────────────────────────────────

  onSubmit(): void {
    if (this.loginForm.invalid) {
      this.loginForm.markAllAsTouched();
      return;
    }

    this.submitting.set(true);
    this.errorMessage.set(null);

    const credentials = this.loginForm.getRawValue();

    this.authService.login(credentials)
      .pipe(
        // finalize s'exécute TOUJOURS (succès OU erreur) → garantit
        // que submitting revient à false même en cas d'exception.
        finalize(() => this.submitting.set(false)),
      )
      .subscribe({
        next: () => {
          this.notification.success(`Bienvenue ${credentials.username} !`);
          // navigateByUrl accepte une URL relative avec query params
          // → parfait pour retourner à la page demandée initialement.
          this.router.navigateByUrl(this.returnUrl);
        },
        error: (err: HttpErrorResponse) => {
          this.errorMessage.set(this.buildErrorMessage(err));
        },
      });
  }

  togglePassword(): void {
    this.showPassword.update((v) => !v);
  }

  // ─────────────────────────────────────────────────────────────
  // GETTERS RACCOURCIS POUR LE TEMPLATE
  // ─────────────────────────────────────────────────────────────

  get username() {
    return this.loginForm.controls.username;
  }

  get password() {
    return this.loginForm.controls.password;
  }

  // ─────────────────────────────────────────────────────────────
  // MESSAGES D'ERREUR
  // ─────────────────────────────────────────────────────────────

  private buildErrorMessage(err: HttpErrorResponse): string {
    switch (err.status) {
      case 0:
        return 'Impossible de joindre le serveur. Vérifiez votre connexion.';
      case 401:
      case 403:
        return 'Identifiant ou mot de passe incorrect.';
      case 429:
        return 'Trop de tentatives. Réessayez dans quelques minutes.';
      default:
        if (err.status >= 500) {
          return 'Erreur serveur. Veuillez réessayer plus tard.';
        }
        return 'Une erreur est survenue. Veuillez réessayer.';
    }
  }
}
