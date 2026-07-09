import {ChangeDetectionStrategy, Component} from '@angular/core';

/**
 * Composant racine.
 *
 * Volontairement ULTRA minimaliste : toute la logique de layout
 * (navbar, gradient auth, etc.) est déléguée aux composants layout
 * choisis par le routing selon l'URL courante.
 *
 * → séparation nette des responsabilités
 * → AppComponent = un simple orchestrateur
 */
@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppComponent {
}
