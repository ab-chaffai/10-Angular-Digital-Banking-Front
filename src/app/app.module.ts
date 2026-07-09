import {LOCALE_ID, NgModule} from '@angular/core';
import {BrowserModule} from '@angular/platform-browser';
import {FormsModule, ReactiveFormsModule} from '@angular/forms';
import {HTTP_INTERCEPTORS, HttpClientModule} from '@angular/common/http';

import {AppRoutingModule} from './app-routing.module';
import {AppComponent} from './app.component';
import {AccountsComponent} from './accounts/accounts.component';
import {CustomersComponent} from './customers/customers.component';
import {HomeComponent} from './home/home.component';
import {NavbarComponent} from './navbar/navbar.component';
import {NewCustomerComponent} from './new-customer/new-customer.component';
import {BrowserAnimationsModule} from "@angular/platform-browser/animations";
import {ToastrModule} from "ngx-toastr";
import {registerLocaleData} from '@angular/common';
import localeFr from '@angular/common/locales/fr';
import {CustomerAccountsComponent} from './customer-accounts/customer-accounts.component';
import {HasRoleDirective} from './directives/has-role.directive';
import {AuthLayoutComponent} from './layouts/auth-layout/auth-layout.component';
import {MainLayoutComponent} from './layouts/main-layout/main-layout.component';
import {LoginComponent} from './login/login.component';
import {ForbiddenComponent} from './forbidden/forbidden.component';
import {AuthInterceptor} from "./interceptors/auth.interceptor";

// Enregistre la locale française pour toute l'application.
// Nécessaire pour que les pipes currency, date, number, decimal, percent
// fonctionnent avec le paramètre 'fr'.
registerLocaleData(localeFr, 'fr');

@NgModule({
  declarations: [
    AppComponent,
    AccountsComponent,
    CustomersComponent,
    HomeComponent,
    NavbarComponent,
    NewCustomerComponent,
    CustomerAccountsComponent,
    HasRoleDirective,
    AuthLayoutComponent,
    MainLayoutComponent,
    LoginComponent,
    ForbiddenComponent,
  ],
  imports: [
    BrowserModule,
    FormsModule,          // ← AJOUTER (nécessaire pour [(ngModel)])
    AppRoutingModule,
    ReactiveFormsModule,
    HttpClientModule,
    BrowserAnimationsModule, // requis pour les animations des toasts
    // Configuration globale de ngx-toastr (une seule fois pour toute l'app)
    ToastrModule.forRoot({
      timeOut: 4000,                               // fermeture auto après 4s
      positionClass: 'toast-top-right',            // en haut à droite
      preventDuplicates: true,                     // évite les doublons
      progressBar: true,                           // barre qui décompte
      closeButton: true,                           // croix pour fermer
      newestOnTop: true,                           // nouveaux en haut
    }),
  ],
  providers: [
    {provide: LOCALE_ID, useValue: 'fr'},
    /*
      ⚠️ multi: true est OBLIGATOIRE pour les intercepteurs.
      Angular accepte plusieurs intercepteurs qui s'enchaînent.
    */
    {
      provide: HTTP_INTERCEPTORS,
      useClass: AuthInterceptor,
      multi: true,
    },
  ],
  bootstrap: [AppComponent],
})
export class AppModule {
}
