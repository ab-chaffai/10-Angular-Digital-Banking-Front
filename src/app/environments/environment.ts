/**
 * Configuration de l'environnement de développement.
 *
 * Angular utilise le mécanisme de "file replacement" : en production,
 * ce fichier est remplacé automatiquement par environment.prod.ts
 * lors du build (`ng build --configuration=production`).
 *
 * → tu utilises `environment.apiUrl` partout dans ton code, sans te soucier
 *   du contexte (dev / staging / prod).
 *
 * Pour vérifier la config, ouvre angular.json et cherche "fileReplacements".
 */
export const environment = {
  production: false,
  apiUrl: 'http://localhost:8085/api/v1',
};
