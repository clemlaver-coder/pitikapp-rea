# Pitikapp Rea

Refonte React de Pitikapp Remote Dashboard : un tableau de bord PC sur votre téléphone avec les vraies valeurs (utilisation, températures, ventilateur, mémoire, réseau), personnalisable, en plein écran, avec luminosité réglable et mises à jour GitHub.

Pitikapp Rea transforme un vieux téléphone ou une tablette Android en écran de surveillance pour votre PC.
Un petit serveur tourne sur le PC, lit les vraies valeurs (processeur, carte graphique, mémoire, températures, ventilateur, réseau, disque) et les envoie en Wi-Fi ou par le câble USB.
L'application Android (ou le navigateur) affiche des widgets clairs et faciles à lire.
Pensé pour un téléphone ou une tablette installé dans le boîtier du PC : on le configure une fois au premier lancement, puis il reste sur le tableau de bord, plein écran, et se met à jour tout seul.

## Fonctionnalités

- **Assistant de premier lancement** : à la première ouverture, une suite de questions configure tout (adresse du PC, thème, luminosité, widgets à afficher, mises à jour automatiques). L'application affiche uniquement les vraies valeurs du PC (processeur, carte graphique, mémoire, températures, ventilateur, réseau, disque). Aucune valeur simulée.
- **Tableau de bord clair** : widgets avec jauge, valeur et mini-graphique.
- **Tableau de bord adapté au téléphone** : sur l'application Android (ou un écran tactile), les widgets se répartissent tout seuls en colonnes et en lignes pour tenir sur l'écran du téléphone, sans défilement, en portrait comme en paysage. Le PC (navigateur avec souris) garde sa disposition classique.
- **Widget Musique** : affiche la musique en cours sur le PC (titre, artiste, album, pochette, progression) et commande la lecture depuis le tableau de bord : morceau précédent, lecture/pause, morceau suivant. Fonctionne avec Spotify, Deezer, VLC, le Lecteur multimédia et les navigateurs (YouTube…).
- **Widget Horloge** : heure et date, mises à jour chaque seconde.
- **Widget Contrôles du PC** : volume −, muet, volume +, verrouiller, veille, redémarrer et éteindre le PC. Les actions sensibles (veille, redémarrage, extinction) demandent une confirmation. Sur l'écran du boîtier, les boutons restent affichés mais on ne touche pas l'écran ; pour commander le PC, ouvrez le tableau de bord dans le navigateur du PC ou sur un autre appareil (téléphone).
- **Températures** : température du processeur, température de la carte graphique, ventilateur GPU et carte « Températures » qui regroupe tout.
- **Onglet Personnaliser** : aperçu en direct du tableau de bord, valeur réelle affichée sur chaque widget, ajout, retrait, taille (petit ou large) et ordre des widgets. Nouveaux widgets : ventilateur GPU et mémoire GPU.
- **Serveur discret** : le serveur tourne en arrière-plan, sans fenêtre dans la barre des tâches. Une icône Pitikapp apparaît près de l'horloge (dans les icônes masquées, petit chevron à côté de l'heure). Clic sur l'icône : **Ouvrir le tableau de bord**, **Adresse du PC** (l'adresse à saisir dans l'application), **Ouvrir le journal**, **Redémarrer le serveur**, **Arrêter le serveur**. Un double-clic sur l'icône ouvre le tableau de bord. Les journaux sont dans `server/server.log` et `server/server-error.log`.
- **Réglages partagés depuis le PC** : chaque changement de widgets (ordre, taille, ajout, retrait) fait sur un appareil est envoyé au serveur du PC et appliqué tout de suite aux autres appareils connectés. Le téléphone dans le boîtier se met à jour sans être touché. La disposition est enregistrée dans `server/layout.json` et renvoyée au téléphone à chaque connexion (mise à jour, redémarrage du PC ou du serveur). L'assistant de premier lancement d'un navigateur sur le PC n'écrase pas une disposition déjà enregistrée ; seul **Refaire la configuration** la remplace.
- **Mode boîtier (écran fixe)** : pour un téléphone ou une tablette installé dans le boîtier du PC et qu'on ne touche plus. Les barres du haut et du bas (onglets et réglages) et les barres Android sont masquées : seul le tableau de bord s'affiche, en plein écran, et rien ne demande de toucher l'écran. Les widgets se règlent depuis le PC (navigateur avec souris, onglet **Personnaliser**), le téléphone dans le boîtier suit tout seul. Dans le navigateur du PC, les barres restent toujours affichées. Sur un téléphone utilisé à la main, un appui sur l'écran fait aussi apparaître les barres du haut et du bas ; sur le tableau de bord, elles se cachent toutes seules après quelques secondes. Si le téléphone redémarre (coupure de courant), rouvrez l'application une fois : Android ne relance pas les applications tout seul.
- **Écran toujours allumé** : l'application empêche le téléphone de passer en veille. L'écran reste allumé en permanence, sans réglage à faire dans Android.
- **Luminosité réglable** : curseur de 10 % à 100 %, appliqué à l'écran du téléphone.
- **Écran noir en veille** : quand le PC se met en veille, s'éteint ou reste injoignable, l'application n'affiche plus rien (même si le PC dort déjà au lancement). Elle se reconnecte seule au réveil et le tableau de bord revient tout seul, sans être touché. Quand le PC est introuvable, l'application réessaie toute seule toutes les 15 s (sans toucher l'écran). Un appui sur l'écran noir l'affiche tout de suite.
- **Connexion par câble USB** : quand le téléphone est branché en USB au PC et que le débogage USB est activé sur le téléphone, le serveur ouvre tout seul le pont entre le téléphone et le PC (commande `adb reverse`). L'application essaie le câble d'abord, puis le Wi-Fi : c'est plus fiable, même sans Wi-Fi. Le pont se remet tout seul au branchement, au réveil du PC ou après un redémarrage du téléphone. Sans débogage USB, la connexion Wi-Fi continue de fonctionner.
- **Thème sombre et thème clair**.
- **Mises à jour automatiques** : l'application vérifie GitHub toute seule (au lancement, au retour au premier plan et toutes les 3 heures). Si une nouvelle version contient l'archive `Pitikapp-Rea-web.zip`, elle la télécharge et l'installe sans aucune confirmation sur le téléphone, puis redémarre l'interface.
- **Mise à jour de l'application en un appui** : quand une version modifie la partie Android, un bandeau (et **Réglages → Mises à jour**) propose **Faire la mise à jour**. L'application télécharge l'APK elle-même, vérifie sa signature et le donne à Android, sans navigateur : installation silencieuse sur Android 12 et plus quand le système l'autorise, sinon Android affiche sa fenêtre « Mettre à jour ». L'application se rouvre toute seule après l'installation (autoriser une fois « Affichage par-dessus les autres applications » ; sinon touchez une fois l'icône Pitikapp). Les versions qui ne changent que l'interface n'affichent pas ce bouton : leur mise à jour reste automatique.

## Installation

1. Sur le PC : lancez `server/start-server.bat`. Pour voir aussi la température du processeur, lancez plutôt `server/start-server-admin.bat` (Windows demande l'accord administrateur). Le serveur tourne en arrière-plan, sans fenêtre dans la barre des tâches : une icône Pitikapp apparaît près de l'horloge (dans les icônes masquées). Cliquez sur l'icône → **Adresse du PC** : elle s'affiche, par exemple `192.168.1.20:45800`.
2. Sur le téléphone : installez `Pitikapp-Rea.apk` (Android 8 ou plus récent). Cette installation à la main ne sert qu'une fois : ensuite, l'application se met à jour elle-même avec le bouton **Faire la mise à jour**.
3. Ouvrez l'application. Au premier lancement, l'assistant pose toutes les questions : adresse du PC (affichée sur le PC), thème, luminosité, widgets à afficher et mises à jour automatiques. À la fin, le tableau de bord s'affiche en plein écran, sans barres.
   Le PC et le téléphone doivent être sur le même Wi-Fi, ou reliés par câble USB avec le débogage USB activé sur le téléphone (l'application essaie le câble d'abord).
4. Plus tard, pour changer les widgets (ajout, retrait, ordre, taille) : sur le PC, ouvrez `http://adresse-du-PC:45800` dans le navigateur (l'adresse s'affiche via l'icône Pitikapp près de l'horloge → **Adresse du PC**), onglet **Personnaliser**. Le téléphone dans le boîtier suit tout de suite, sans être touché. Dans le navigateur du PC, les barres restent toujours affichées.
5. Sur un téléphone utilisé à la main, un appui sur l'écran fait aussi apparaître les barres du haut et du bas (Tableau de bord, Personnaliser, Réglages) ; sur le tableau de bord, elles se cachent toutes seules après quelques secondes. Pour tout reconfigurer : **Réglages → Refaire la configuration**.

### Connexion par câble USB (optionnelle)

1. Sur le téléphone : **Paramètres → À propos du téléphone** → touchez « Numéro de build » 7 fois, puis **Options pour les développeurs** → activez **Débogage USB**.
2. Branchez le téléphone en USB au PC et acceptez « Autoriser le débogage USB » sur le téléphone (une seule fois).
3. Sur le PC : redémarrez le serveur (icône Pitikapp près de l'horloge → **Redémarrer le serveur** ; avec une icône plus ancienne : **Arrêter le serveur**, puis `server/start-server.bat`) pour avoir le serveur avec le pont USB.

L'application essaie le câble d'abord, puis le Wi-Fi. Le journal `server/server.log` indique `Pont USB pret` quand le pont fonctionne, et **Réglages → Connexion au PC** affiche `câble USB` à côté du nom du PC.

> Après une mise à jour du projet sur le PC, redémarrez le serveur (icône Pitikapp près de l'horloge → **Redémarrer le serveur** ; avec une icône plus ancienne : **Arrêter le serveur**, puis `server/start-server.bat`) : le serveur PC ne se met pas à jour tout seul. Si le serveur est plus ancien que l'interface, l'onglet « Personnaliser » et **Réglages → Connexion au PC** affichent un message pour le relancer. Tant que l'ancien serveur tourne, le widget Musique et la carte Contrôles du PC affichent « Serveur du PC à relancer » avec la marche à suivre pour le relancer depuis le PC (icône Pitikapp près de l'horloge → **Redémarrer le serveur**, ou **Arrêter le serveur**, puis `server/start-server.bat`).

> L'APK signé et l'archive web sont joints aux [publications GitHub](https://github.com/clemlaver-coder/pitikapp-rea/releases/latest). Le fichier local `Pitikapp-Rea.apk` est ignoré par Git ; le dépôt contient tout le code pour le reconstruire.

## Musique et contrôles du PC

- **Widget Musique** (**Personnaliser → Ajouter un widget → Musique**) : lit la musique en cours sur le PC avec l'API des médias de Windows (GSMTC, celle de la fenêtre volume quand on appuie sur une touche multimédia). Il affiche le titre, l'artiste, l'album, la pochette, le temps écoulé et la durée, et commande la lecture (précédent, lecture/pause, suivant). Il faut Windows 10 version 1809 ou plus récent, ou Windows 11, et une application qui publie sa lecture dans Windows : Spotify, Deezer, VLC, le nouveau Lecteur multimédia, les navigateurs (YouTube, Deezer web, Spotify web…). Sans lecture en cours, la carte affiche « Aucune musique en cours ».
- **Widget Horloge** : heure et date du téléphone (ou du navigateur), mises à jour chaque seconde.
- **Widget Contrôles du PC** : volume −, muet, volume + (touches multimédias Windows), verrouiller la session, veille, redémarrer, éteindre. Veille, redémarrage et extinction demandent une confirmation dans la carte. Quand le PC n'est pas connecté, les boutons sont grisés. Sur l'écran du boîtier (sans tactile), la carte reste un simple affichage : les boutons se cliquent depuis le navigateur du PC ou depuis un autre téléphone ouvert à la même adresse.
- Côté serveur : `server/media-watch.ps1` (PowerShell, lancé en arrière-plan par le serveur) lit la musique et la pochette ; la pochette est envoyée au téléphone par l'adresse `/api/media/art`. Les commandes passent par le même WebSocket que le tableau de bord, uniquement sur le réseau local, et sont limitées à une liste fixe d'actions (`server/pc-control.ps1`).
- Rien ne quitte le réseau local : la musique, la pochette et les commandes restent entre le PC et le téléphone.

## Températures : ce qu'il faut savoir

- La température, l'utilisation, la mémoire et le ventilateur de la carte graphique sont lus automatiquement (pilote NVIDIA via `nvidia-smi`, ou via `systeminformation`).
- La température du processeur est lue par Windows (zone thermique ACPI). Windows exige les droits administrateur : lancez `server/start-server-admin.bat` (une demande d'accord Windows s'affiche). Le serveur démarre ensuite en arrière-plan, avec son icône près de l'horloge.
  - Avec `server/start-server.bat` sans droits administrateur, les autres valeurs restent disponibles et la température du processeur affiche `--`.
  - Pour une lecture plus fine (cœurs, pic), installez et lancez **LibreHardwareMonitor** sur le PC : le serveur lit aussi ses capteurs.
- Si une température n'est pas disponible, le widget affiche `--`.

## Mises à jour avec GitHub

L'application compare la version de l'interface (`version` dans `package.json`, reprise dans `src/config.js`, ou la version installée automatiquement) à la dernière publication du dépôt GitHub configuré.

1. Le projet est publié sur GitHub : [clemlaver-coder/pitikapp-rea](https://github.com/clemlaver-coder/pitikapp-rea).
   Ce dépôt est déjà renseigné par défaut dans l'application (`DEFAULT_UPDATE_REPO` dans `src/config.js`).
2. Dans l'application, **Réglages → Mises à jour** : les mises à jour automatiques sont activées par défaut. Le bouton **Vérifier** relance une vérification tout de suite. Vous pouvez aussi saisir un autre dépôt (format `compte/nom-du-depot`).

### Mise à jour automatique de l'interface (sans confirmation sur le téléphone)

- L'application vérifie GitHub toute seule : au lancement, au retour au premier plan et toutes les 3 heures.
- Si la nouvelle version contient `Pitikapp-Rea-web.zip`, l'application Android la télécharge, remplace son interface et redémarre : aucune touche à l'écran, aucune confirmation Android.
- Elle utilise ensuite cette nouvelle interface (stockée dans le dossier privé de l'application) tant qu'elle est plus récente que celle de l'APK installé. Si un APK plus récent est installé un jour, l'interface de l'APK reprend le dessus.
- L'écran reste allumé même avant une installation de l'APK grâce à la veille d'écran (Wake Lock) intégrée à l'interface.

### Mise à jour de la partie Android (APK) : bouton « Faire la mise à jour »

- Si une version modifie le code Android (nouvelle permission, nouveau pont natif, etc.), l'application le signale : bandeau sur le tableau de bord et encadré **Application Android** dans **Réglages → Mises à jour**, avec le bouton **Faire la mise à jour**. Le workflow GitHub écrit dans chaque publication « Partie Android modifiée dans cette version : oui/non » (d'après les changements dans `android/app/src/main/java`, `AndroidManifest.xml` et `res`) ; une version « non » ne propose pas ce bouton.
- Un appui sur **Faire la mise à jour** : l'application télécharge l'APK depuis GitHub (avec la progression), vérifie qu'il s'agit bien de Pitikapp, plus récent et signé avec la même clé, puis ouvre l'installation Android. Aucun navigateur, aucun fichier à retrouver.
- **Android 12 et plus** : Android installe la mise à jour tout seul, sans confirmation (permissions `REQUEST_INSTALL_PACKAGES` et `UPDATE_PACKAGES_WITHOUT_USER_ACTION`).
- **Android 8 à 11** (ou si Android demande quand même) : une fenêtre Android s'ouvre, touchez **Mettre à jour**.
- Au premier essai, Android peut demander deux autorisations une seule fois : **Installer des applications inconnues** (obligatoire) et **Affichage par-dessus les autres applications** (facultatif, pour que Pitikapp se rouvre toute seule après l'installation ; sans elle, touchez l'icône Pitikapp). L'application ouvre les réglages correspondants et continue toute seule au retour (`onResume`).
- Après l'installation, l'application se rouvre seule sur la nouvelle version (`MY_PACKAGE_REPLACED`).
- Les mises à jour d'interface restent automatiques et sans confirmation.
- Depuis une version 1.5.1 ou plus ancienne : cette ancienne application ne sait pas encore s'installer seule. Installez l'APK une dernière fois à la main (bouton **Télécharger l'APK**) ; ensuite, les mises à jour se font avec **Faire la mise à jour**.

### Publier une nouvelle version

1. Augmentez `version` dans `package.json` et, dans `android/app/build.gradle`, mettez le même numéro dans `versionName` et ajoutez 1 à `versionCode` (exemple : `1.7.0` → `1.8.0`, `versionCode` 11 → 12). L'APK publié porte ainsi toujours le numéro de la publication.
2. Faites un commit, puis poussez une étiquette : `git tag v1.4.0 && git push origin v1.4.0`.
3. Le workflow GitHub Actions construit l'APK signé et l'archive `Pitikapp-Rea-web.zip`, indique si la partie Android a changé (`android/app/src/main/java`, `AndroidManifest.xml`, `res`) et crée la publication GitHub avec les deux fichiers et les notes de version.
4. Les téléphones configurés installent l'archive web tout seuls à la vérification suivante (dans les 3 heures, ou tout de suite au retour au premier plan).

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

Les versions publiées sont sur la page [Releases](https://github.com/clemlaver-coder/pitikapp-rea/releases) (APK signé et archive web). GitHub Actions reconstruit et publie la version à chaque étiquette `v*` poussée (onglet **Actions**, puis **Releases**).

## Développement

```bash
npm install
npm run server        # serveur PC en console (développement) ; start-server.bat = icône près de l'horloge
npm run dev           # interface en mode développement (http://127.0.0.1:5173)
npm run build         # construit l'interface dans dist/
npx cap sync android  # copie l'interface dans le projet Android
cd android && ./gradlew assembleRelease   # construit l'APK signé
```

L'APK signé se trouve dans `android/app/build/outputs/apk/release/app-release.apk`.
Pour installer une version sur un téléphone qui a déjà l'ancien APK de test (signé avec la clé de debug), désinstallez-le une fois.

## Technique

- Interface : React 19 + Vite.
- Serveur discret : `server/start-server.bat` lance `server/start-hidden.vbs` (sans fenêtre), qui démarre `server/tray.ps1` (icône de la zone de notification). Ce script lance le serveur Node sans fenêtre et propose : ouvrir le tableau de bord, voir l'adresse du PC, ouvrir le journal, redémarrer le serveur, arrêter le serveur.
- Serveur : Node.js, `systeminformation`, `ws` (WebSocket sur le port 45800). Musique : `server/media-watch.ps1` (PowerShell, API Windows GSMTC) ; commandes du téléphone : `server/pc-control.ps1` (touches multimédias, volume, verrouillage, veille, redémarrage, extinction) ; pochette servie sur `/api/media/art`.
- Mobile : Capacitor 9. Le pont natif `PitikNav` (Java) gère le plein écran permanent, la luminosité, l'ouverture des liens et les mises à jour (`PitikNav.installWebUpdate` pour l'interface, `PitikNav.installApkUpdate` pour l'APK).
- Mises à jour : API GitHub `releases/latest` (aucune clé nécessaire). L'archive web est téléchargée par le code Java, vérifiée (taille, chemins, `index.html`) puis servie par Capacitor depuis le dossier privé de l'application.
- Mise à jour de l'APK : téléchargement Java (progression envoyée à l'interface), contrôle du paquet, de la version et de l'empreinte SHA-256 de la signature, puis `PackageInstaller` (`ApkInstallReceiver` pour la confirmation Android, `RelaunchReceiver` pour rouvrir l'application après `MY_PACKAGE_REPLACED`).
- Tableau de bord adapté au téléphone : `src/fit.js` choisit le nombre de colonnes et la hauteur des cartes selon l'écran (grille pleine, sans défilement) ; en dessous de 860 px, ou sur écran tactile, la disposition mobile est conservée même en paysage. Sur l'application Android, les barres sont masquées ; dans le navigateur du PC (souris), elles restent toujours visibles.
- Réglages partagés : messages WebSocket `layout` (liste ordonnée des widgets avec leur taille), enregistrés dans `server/layout.json` et renvoyés à chaque appareil connecté. Le téléphone n'envoie jamais de disposition vide : c'est le navigateur du PC qui envoie la sienne le premier.
- Pont USB : `server/usb-bridge.js` vérifie toutes les 3 s qu'un téléphone est relié et lance `adb reverse tcp:45800 tcp:45800` si le pont manque (adb trouvé par la variable `ADB`, le SDK Android ou le `PATH`). L'interface essaie `127.0.0.1:45800` d'abord dans l'application Android, puis l'adresse Wi-Fi (`src/connection.js`).
- Aucune donnée ne quitte le réseau local, sauf la vérification de version qui interroge GitHub.
