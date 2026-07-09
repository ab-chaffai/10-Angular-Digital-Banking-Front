import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { Customer } from '../models/Customer';
import {environment} from "../environments/environment";

/**
 * DTO pour la création d'un client.
 * Différent de Customer : pas d'`id` (généré par le serveur).
 */
export interface CreateCustomerDto {
  name: string;
  email: string;
}

/**
 * DTO pour la mise à jour d'un client.
 *
 * Séparé de CreateCustomerDto pour plusieurs raisons :
 *   - Sémantiquement clair : "je crée" vs "je mets à jour"
 *   - Peut évoluer différemment (ex: un champ optionnel à la création
 *     mais requis à la mise à jour, ou l'inverse)
 *   - Certaines apps permettent PATCH partiel : Partial<UpdateCustomerDto>
 *
 * Ici les deux ont les mêmes champs, mais on garde la séparation
 * pour la maintenabilité future.
 */
export interface UpdateCustomerDto {
  name: string;
  email: string;
}

/**
 * Service responsable de tous les appels HTTP vers l'API des clients.
 *
 * RÔLE (Single Responsibility) :
 *   - Encapsuler la couche réseau
 *   - Le composant ne doit JAMAIS connaître HttpClient ni les URLs
 *   - Si demain on passe à GraphQL ou WebSocket, on ne touche qu'à ce fichier
 *
 * `providedIn: 'root'` :
 *   - Instance UNIQUE (singleton) partagée dans toute l'application
 *   - Pas besoin de déclarer le service dans un module
 *   - Angular l'injecte automatiquement où on l'appelle via inject()
 *   - Tree-shakable : si personne ne l'utilise, il n'est pas dans le bundle
 */
@Injectable({
  providedIn: 'root',
})
export class CustomerService {
  // Injection moderne via inject() (Angular 14+, recommandée depuis v16).
  // Avantages vs constructeur :
  //   - Plus simple à hériter (pas besoin de répéter les dépendances du parent)
  //   - Permet la composition (fonctions d'injection réutilisables)
  //   - Code plus court
  private http = inject(HttpClient);

  // URL de base extraite dans un champ privé.
  // Avantages :
  //   - Une seule source de vérité pour l'endpoint
  //   - Facilement réutilisable pour getById(), create(), update(), delete()
  //   - environment.ts permet de changer d'URL selon dev/prod sans toucher au code
  private apiUrl = `${environment.apiUrl}/customers`;

  /**
   * Récupère la liste des clients depuis l'API.
   *
   * @param keyword Mot-clé optionnel pour filtrer côté serveur.
   *                - Si absent ou vide → renvoie tous les clients
   *                - Si fourni → renvoie uniquement ceux dont le nom contient le keyword
   * @returns Observable qui émettra le tableau de Customer reçu de l'API.
   *
   * Le générique <Customer[]> est ESSENTIEL :
   * sans lui, http.get() retourne Observable<Object> et TypeScript ne peut pas
   * vérifier les propriétés (.name, .email, etc.) dans le composant.
   */
  getCustomers(keyword?: string): Observable<Customer[]> {
    // HttpParams est IMMUTABLE : chaque appel à .set() retourne une NOUVELLE
    // instance. Il faut donc REASSIGNER la variable.
    // C'est volontaire pour éviter les mutations accidentelles.
    let params = new HttpParams();

    // On n'ajoute le paramètre que s'il a une valeur utile.
    // .trim() supprime les espaces pour éviter d'envoyer "?keyword=   "
    if (keyword && keyword.trim()) {
      params = params.set('keyword', keyword.trim());
    }

    // L'URL finale ressemblera à :
    //   - http://localhost:8085/api/v1/customers                  (sans keyword)
    //   - http://localhost:8085/api/v1/customers?keyword=jean     (avec keyword)
    //
    // HttpParams gère automatiquement l'encodage des caractères spéciaux
    // (accents, espaces, &, etc.) — pas besoin de s'en occuper soi-même.
    return this.http.get<Customer[]>(this.apiUrl, { params });
  }

  /**
   * Crée un nouveau client.
   *
   * @param customer Données du client à créer (sans ID, généré par le back)
   * @returns Le client créé, avec son ID attribué par le serveur
   */
  createCustomer(customer: CreateCustomerDto): Observable<Customer> {
    return this.http.post<Customer>(this.apiUrl, customer);
  }

  /**
   * Supprime un client par son ID.
   *
   * @param id L'identifiant du client à supprimer
   * @returns Observable<void> : la requête HTTP DELETE ne renvoie pas de corps.
   *
   * Notes métier (à valider avec le back) :
   *   - Si le client a des comptes bancaires associés, le back peut renvoyer
   *     un 409 Conflict → on gère ce cas dans le composant.
   *   - Certaines apps font un "soft delete" (marquer deleted_at) au lieu
   *     de vraiment supprimer. C'est une décision côté back, transparente ici.
   */
  deleteCustomer(id: number): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${id}`);
  }

  /**
   * Récupère un client par son ID.
   *
   * @param id L'identifiant du client
   * @returns Observable qui émettra le Customer trouvé.
   *
   * Cas d'erreur possibles :
   *   - 404 Not Found : ID inexistant → géré côté composant (redirection)
   *   - 403 Forbidden : pas les droits → géré côté composant (message)
   *   - 0 (offline)   : pas de réseau → géré côté composant (message)
   */
  getCustomerById(id: number): Observable<Customer> {
    return this.http.get<Customer>(`${this.apiUrl}/${id}`);
  }

  /**
   * Met à jour un client existant.
   *
   * Utilise PUT (remplacement complet) plutôt que PATCH (mise à jour
   * partielle). C'est cohérent avec notre back qui reçoit tous les champs.
   *
   * @param id L'identifiant du client à modifier
   * @param customer Les nouvelles données du client
   * @returns Le client mis à jour, tel que renvoyé par le back
   */
  updateCustomer(id: number, customer: UpdateCustomerDto): Observable<Customer> {
    return this.http.put<Customer>(`${this.apiUrl}/${id}`, customer);
  }
}
