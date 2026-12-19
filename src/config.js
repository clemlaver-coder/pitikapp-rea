import pkg from '../package.json';

// Version affichée dans l'application et comparée aux versions publiées sur GitHub.
// Elle vient de "version" dans package.json (une seule source pour le web et le serveur).
export const APP_VERSION = pkg.version;

// Dépôt GitHub utilisé par défaut pour les mises à jour (format "compte/nom-du-depot").
// Il peut aussi être changé directement dans l'onglet Réglages de l'application.
export const DEFAULT_UPDATE_REPO = 'clemlaver-coder/pitikapp-rea';
