import {NgModule} from '@angular/core';
import {RouterModule, Routes} from '@angular/router';

import {AuthLayoutComponent} from './layouts/auth-layout/auth-layout.component';
import {MainLayoutComponent} from './layouts/main-layout/main-layout.component';

import {LoginComponent} from './login/login.component';
import {ForbiddenComponent} from './forbidden/forbidden.component';

import {HomeComponent} from './home/home.component';
import {CustomersComponent} from './customers/customers.component';
import {CustomerAccountsComponent} from './customer-accounts/customer-accounts.component';
import {AccountsComponent} from './accounts/accounts.component';
import {NewCustomerComponent} from './new-customer/new-customer.component';

import {authenticationGuard, guestGuard} from './guards/authentication.guard';
import {authorizationGuard} from './guards/authorization.guard';

/**
 * ═══════════════════════════════════════════════════════════════
 * ROUTING PROFESSIONNEL AVEC LAYOUTS
 * ═══════════════════════════════════════════════════════════════
 *
 * ─── Règle d'or ──────────────────────────────────────────────
 * On NE MET PAS deux routes avec path: '' au même niveau racine.
 * Angular ne saurait pas laquelle utiliser → bugs de navigation.
 *
 * Solution : chaque layout a son propre CHEMIN DISTINCT :
 *   - AuthLayout   → path: 'auth'   (URLs /auth/login, etc.)
 *   - MainLayout   → path: ''       (URLs /, /customers, etc.)
 *
 * Le layout principal reste à la racine ('') pour des URLs
 * propres sur les pages métier. Le layout auth est préfixé
 * pour éviter le conflit.
 *
 * ─── Rôles côté back ─────────────────────────────────────────
 *   - SCOPE_USER  → tout user connecté (lecture)
 *   - SCOPE_ADMIN → admin uniquement (création, modification, opérations)
 */
const routes: Routes = [

  // ═════════════════════════════════════════════════════════════
  //  ZONE PUBLIQUE — path 'auth/*'
  //  URLs finales : /auth/login (et futurs /auth/register, etc.)
  // ═════════════════════════════════════════════════════════════
  {
    path: 'auth',
    component: AuthLayoutComponent,
    canActivate: [guestGuard],  // Bloque les users déjà connectés
    children: [
      {
        path: 'login',
        component: LoginComponent,
      },
      // Redirection auth/ → auth/login (URL par défaut du layout)
      {
        path: '',
        redirectTo: 'login',
        pathMatch: 'full',
      },
    ],
  },

  // ═════════════════════════════════════════════════════════════
  //  PAGE 403 — Accessible sans conditions
  // ═════════════════════════════════════════════════════════════
  {
    path: 'forbidden',
    component: ForbiddenComponent,
  },

  // ═════════════════════════════════════════════════════════════
  //  ZONE PRIVÉE — path '' (racine)
  //  URLs finales : /, /customers, /accounts, etc.
  // ═════════════════════════════════════════════════════════════
  {
    path: '',
    component: MainLayoutComponent,
    canActivate: [authenticationGuard],  // Redirect vers /auth/login si pas auth
    children: [

      // Accueil / Dashboard
      {
        path: '',
        component: HomeComponent,
        pathMatch: 'full',
      },

      // ─── Module CLIENTS ──────────────────────────────────────

      {
        path: 'customers',
        component: CustomersComponent,
      },
      {
        path: 'new-customer',
        component: NewCustomerComponent,
        canActivate: [authorizationGuard],
        data: {roles: ['SCOPE_ADMIN']},
      },
      {
        path: 'customers/:id/edit',
        component: NewCustomerComponent,
        canActivate: [authorizationGuard],
        data: {roles: ['SCOPE_ADMIN']},
      },
      {
        path: 'customers/:id/accounts',
        component: CustomerAccountsComponent,
      },

      // ─── Module COMPTES ──────────────────────────────────────
      {
        path: 'accounts',
        component: AccountsComponent,
      },
    ],
  },

  // ═════════════════════════════════════════════════════════════
  //  WILDCARD — toujours en dernier
  // ═════════════════════════════════════════════════════════════
  {path: '**', redirectTo: ''},
];

@NgModule({
  imports: [RouterModule.forRoot(routes)],
  exports: [RouterModule],
})
export class AppRoutingModule {
}
