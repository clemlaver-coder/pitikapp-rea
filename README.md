# Pitikapp Rea

**Description courte (pour la case « About » de GitHub) :**
Refonte React de Pitikapp Remote Dashboard : un tableau de bord PC sur votre téléphone avec les vraies valeurs (utilisation, températures, ventilateur, mémoire, réseau), personnalisable, en plein écran, avec luminosité réglable et mises à jour GitHub.

Pitikapp Rea transforme un vieux téléphone ou une tablette Android en écran de surveillance pour votre PC.
Un petit serveur tourne sur le PC, lit les vraies valeurs (processeur, carte graphique, mémoire, températures, ventilateur, réseau, disque) et les envoie en Wi-Fi.
L'application Android (ou le navigateur) affiche des widgets clairs et faciles à lire.

## Fonctionnalités

- **Vraies valeurs du PC** : au premier lancement, l'application demande l'adresse du PC et affiche uniquement ses vraies valeurs (processeur, carte graphique, mémoire, températures, ventilateur, réseau, disque). Aucune valeur simulée par défaut.
- **Tableau de bord clair** : widgets avec jauge, valeur et mini-graphique.
- **Températures** : température du processeur, température de la carte graphique, ventilateur GPU et carte « Températures » qui regroupe tout.
- **Onglet Personnaliser** : aperçu en direct du tableau de bord, valeur réelle affichée sur chaque widget, ajout, retrait, taille (petit ou large) et ordre des widgets. Nouveaux widgets : ventilateur GPU et mémoire GPU.
- **Plein écran** : masque les barres Android pour un affichage propre.
- **Luminosité réglable** : curseur de 10 % à 100 %, appliqué à l'écran du téléphone.
- **Écran noir en veille** : quand le PC se met en veille, s'éteint ou reste injoignable, l'application n'affiche plus rien (même si le PC dort déjà au lancement). Elle se reconnecte seule au réveil. Touchez l'écran noir pour revenir aux menus.
- **Mode démo** : valeurs simulées, uniquement si vous le choisissez (bouton « Essayer sans PC »).
- **Thème sombre et thème clair**.
- **Mises à jour GitHub** : l'application lit la dernière publication GitHub (GitHub Releases) et propose de télécharger le nouvel APK.

## Installation

1. Sur le PC : lancez `server/start-server.bat`. Pour voir aussi la température du processeur, lancez plutôt `server/start-server-admin.bat` (Windows demande l'accord administrateur). La fenêtre affiche une adresse, par exemple `192.168.1.20:45800`.
2. Sur le téléphone : installez `Pitikapp-Rea.apk` (Android 8 ou plus récent).
3. Ouvrez l'application. Au premier lancement, elle demande l'adresse du PC : saisissez l'adresse affichée sur le PC, puis touchez **Connecter**.
   Vous pouvez aussi la changer plus tard dans l'onglet **Réglages**.
   Le PC et le téléphone doivent être sur le même Wi-Fi.

> L'APK signé est joint à la [publication GitHub v1.2.0](https://github.com/clemlaver-coder/pitikapp-rea/releases/tag/v1.2.0). Le fichier local `Pitikapp-Rea.apk` est ignoré par Git ; le dépôt contient tout le code pour le reconstruire.

## Températures : ce qu'il faut savoir

- La température, l'utilisation, la mémoire et le ventilateur de la carte graphique sont lus automatiquement (pilote NVIDIA via `nvidia-smi`, ou via `systeminformation`).
- La température du processeur est lue par Windows (zone thermique ACPI). Windows exige les droits administrateur : lancez `server/start-server-admin.bat` (une demande d'accord Windows s'affiche).
  - Avec `server/start-server.bat` sans droits administrateur, les autres valeurs restent disponibles et la température du processeur affiche `--`.
  - Pour une lecture plus fine (cœurs, pic), installez et lancez **LibreHardwareMonitor** sur le PC : le serveur lit aussi ses capteurs.
- Si une température n'est pas disponible, le widget affiche `--`.

## Mises à jour avec GitHub

L'application compare sa version (`version` dans `package.json`, reprise dans `src/config.js`) à la dernière publication du dépôt GitHub configuré.

1. Le projet est publié sur GitHub : [clemlaver-coder/pitikapp-rea](https://github.com/clemlaver-coder/pitikapp-rea).
   Ce dépôt est déjà renseigné par défaut dans l'application (`DEFAULT_UPDATE_REPO` dans `src/config.js`).
2. Dans l'application, onglet **Réglages → Mises à jour**, le dépôt `clemlaver-coder/pitikapp-rea` est déjà proposé : touchez **Vérifier**.
   Vous pouvez aussi saisir un autre dépôt (format `compte/nom-du-depot`).
3. Pour publier une nouvelle version :
   - augmentez `version` dans `package.json` (exemple : de `1.2.0` à `1.3.0`) ;
   - augmentez `versionName` (même numéro) et `versionCode` dans `android/app/build.gradle` ;
   - faites un commit, puis poussez une étiquette : `git tag v1.3.0 && git push origin v1.3.0`.
4. Le workflow GitHub Actions construit l'APK signé et crée la publication GitHub avec `Pitikapp-Rea.apk` et les notes de version.
5. Sur le téléphone, **Vérifier** affiche « Version 1.3.0 disponible » et le bouton **Télécharger l'APK**.

Le workflow peut aussi être lancé à la main (onglet **Actions → Build APK et publication → Run workflow**).

### Signature de l'APK

Les mises à jour Android ne s'installent que si le nouvel APK est signé avec la même clé que la version installée.
Le dépôt contient donc une clé stable, `android/pitikapp-release.keystore` (mot de passe `pitikapp123`, alias `pitikapp`), utilisée par le build local et par GitHub Actions.
Pour une diffusion publique large, remplacez-la par votre propre clé et gardez-la secrète (secrets GitHub).

## Projet sur GitHub

Le projet est publié ici : <https://github.com/clemlaver-coder/pitikapp-rea>

Pour récupérer le projet sur un autre PC :

```bash
git clone https://github.com/clemlaver-coder/pitikapp-rea.git
```

Pour envoyer une modification :

```bash
git add .
git commit -m "Description courte du changement"
git push
```

La version 1.2.0 est publiée : [release v1.2.0](https://github.com/clemlaver-coder/pitikapp-rea/releases/tag/v1.2.0) avec l'APK signé. GitHub Actions reconstruit et publie la version à chaque étiquette `v*` poussée (onglet **Actions**, puis **Releases**).

## Développement

```bash
npm install
npm run server        # serveur PC (port 45800, sert aussi l'interface web)
npm run dev           # interface en mode développement (http://127.0.0.1:5173)
npm run build         # construit l'interface dans dist/
npx cap sync android  # copie l'interface dans le projet Android
cd android && ./gradlew assembleRelease   # construit l'APK signé
```

L'APK signé se trouve dans `android/app/build/outputs/apk/release/app-release.apk`.
Pour installer une version sur un téléphone qui a déjà l'ancien APK de test (signé avec la clé de debug), désinstallez-le une fois.

## Technique

- Interface : React 19 + Vite.
- Serveur : Node.js, `systeminformation`, `ws` (WebSocket sur le port 45800).
- Mobile : Capacitor 9. Le pont natif `PitikNav` (Java) gère le plein écran, la luminosité et l'ouverture des liens.
- Mises à jour : API GitHub `releases/latest` (aucune clé nécessaire).
- Aucune donnée ne quitte le réseau local, sauf la vérification de version qui interroge GitHub.
