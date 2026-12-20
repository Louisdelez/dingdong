# DingDong 🔔

**La sonnette qui sonne dans votre poche.**

DingDong remplace la sonnette d'une maison ou d'un immeuble par un simple QR code. Le visiteur (livreur, ami, technicien…) scanne l'affiche collée sur la porte, choisit la personne et appuie sur la sonnette. Le résident reçoit aussitôt une notification sur son téléphone, avec un message facultatif du visiteur (« C'est le livreur »), une photo ou un message vocal.

- **Visiteur** : aucune application ni compte. Un scan, un bouton, c'est sonné. Il peut joindre un mot et une photo, ou maintenir la sonnette pour laisser un message vocal de 15 secondes.
- **Résident** : l'app **DingDong** (PWA `/app/`, ou app Android native) installée sur Android ou iPhone, avec notifications. Il répond au visiteur comme à un appel : **J'arrive**, **Je ne suis pas là**, un message vocal ou un message personnalisé (« J'arrive dans 5 minutes », « Laissez le colis devant la porte »). Le visiteur voit la réponse en direct tant que sa page reste ouverte.
- **Gestionnaire** (propriétaire, régie, conciergerie) : l'app séparée **DingDong Admin** (PWA `/admin/`, ou app Android native). Il crée le bâtiment, imprime l'affiche A4 et invite les résidents par lien ou par code.

### Site vitrine

La page d'accueil (`/`) présente le produit : une démo à essayer (on sonne sur un téléphone, l'autre reçoit l'appel), le principe en trois étapes, quatre points forts en captures d'écran et une vidéo de 5 minutes ([`static/video/dingdong.mp4`](static/video/dingdong.mp4), musique et textes à l'image, sans voix). En bas, deux choix, chacun avec **Créer un compte** et **Se connecter** :

- **Résident** (recevoir ses coups de sonnette) → app **DingDong** (`/app/`)
- **Gestionnaire** (gérer ses bâtiments) → app **DingDong Admin** (`/admin/`)

Un propriétaire qui habite sur place utilise les deux avec le même compte.

### Deux applications distinctes

| | DingDong (utilisation) | DingDong Admin (gestion) |
| --- | --- | --- |
| Adresse | `/app/` | `/admin/` |
| Contenu | Accueil, Historique, Réglages | Immeubles, Réglages |
| Icône | cloche sur fond jaune | cloche sur fond noir, badge immeuble |
| Notifications | oui | non |
| Téléchargement | `/app/telecharger` | `/admin/telecharger` |

Chaque app a son propre manifeste, sa propre portée (`scope`) et sa propre session : on les installe séparément, et se connecter ou se déconnecter de l'une ne touche pas l'autre. Un même e-mail peut servir aux deux, par exemple pour un propriétaire qui habite aussi l'immeuble : il gère dans DingDong Admin et reçoit ses coups de sonnette dans DingDong.

Les pages `…/telecharger` présentent l'app comme une application iPhone et Android : boutons **Télécharger sur iPhone / Android / Ordinateur**, puis une carte par plateforme (logo Apple, Android, ordinateur) avec la marche à suivre. La carte de l'appareil utilisé est mise en avant. Sur Android, on choisit entre l'**APK** (app native, voir [Apps Android](#apps-android)) et l'app web (PWA) ; sur ordinateur (Chrome, Edge), le bouton **Télécharger** installe la PWA en un clic ; sur iPhone, Apple impose de passer par Safari → Partager → Sur l'écran d'accueil. Tant que l'app n'est pas téléchargée, un bandeau discret avec ces trois boutons s'affiche dans l'app (on peut le fermer).

Fonctionne pour une **maison** (une seule sonnette) comme pour un **immeuble** (une sonnette par logement, avec recherche par nom quand la liste est longue).

## Fonctionnement

```
Affiche A4 (QR)  ──scan──▶  /b/<bâtiment>  ──« Sonner »──▶  Serveur Rust  ──Web Push──▶  Téléphone du résident
                            page visiteur                    + PostgreSQL               notification + sonnerie
```

1. Dans DingDong Admin, le gestionnaire crée un bâtiment, puis une sonnette par logement.
2. Chaque sonnette reçoit une invitation (lien `…/join/CODE` ou code `XXXX-XXXX`, valable 30 jours).
3. Le résident ouvre le lien, crée son compte (ou se connecte) : la sonnette s'active à son nom.
4. Il installe l'app DingDong et autorise les notifications.
5. Quand on sonne, le résident répond depuis l'alerte plein écran (ou directement depuis la notification sur Android). Tout est conservé dans l'onglet **Historique**, classé par jour et par heure.
6. Le gestionnaire imprime l'affiche (bouton **Affiche QR**), la plastifie et la colle sur la porte.

Pour une maison, choisir **Maison** à la création : la sonnette est directement reliée au compte du gestionnaire, qui reçoit ensuite les coups de sonnette dans l'app DingDong (même compte).

## Stack

- **Rust** : [axum](https://github.com/tokio-rs/axum), [sqlx](https://github.com/launchbadge/sqlx), argon2 (mots de passe), Web Push implémenté en Rust pur (chiffrement `aes128gcm` RFC 8291, authentification VAPID RFC 8292, sans OpenSSL).
- **PostgreSQL** : migrations appliquées automatiquement au démarrage.
- **PWA** : HTML, CSS et JavaScript sans framework ni étape de build, service worker pour les notifications, sonneries synthétisées en Web Audio (aucun fichier audio).

## Démarrer

### Avec Docker

```bash
docker compose up -d --build
```

L'application est servie sur http://localhost:8080.

### En développement

Prérequis : Rust (stable) et PostgreSQL.

```bash
createdb dingdong
cp .env.example .env   # puis ajuster DATABASE_URL
cargo run
```

La clé VAPID est générée au premier démarrage et conservée en base (table `app_secrets`). Pour la fixer vous-même, renseignez `VAPID_PRIVATE_KEY`.

### Configuration

| Variable | Rôle | Défaut |
| --- | --- | --- |
| `DATABASE_URL` | Connexion PostgreSQL | requis |
| `DATABASE_URL_FILE` | Fichier qui contient l'URL de connexion (secret Docker), à la place de `DATABASE_URL` | — |
| `BIND` | Adresse d'écoute | `0.0.0.0:8080` |
| `PUBLIC_URL` | Adresse publique (QR code, liens d'invitation) | `http://localhost:8080` |
| `VAPID_SUBJECT` | Contact transmis aux services push | `mailto:admin@example.com` |
| `VAPID_PRIVATE_KEY` | Clé VAPID (base64url, 32 octets) | générée |
| `TRUST_PROXY` | Lire l'IP dans `X-Forwarded-For` | `false` |
| `STATIC_DIR` | Dossier de l'interface | `static` |

## Mise en production

Les notifications push exigent **HTTPS** sur téléphone. Placez DingDong derrière un reverse proxy qui gère le certificat, par exemple Caddy :

```
dingdong.example.com {
    reverse_proxy localhost:8080
}
```

puis `PUBLIC_URL=https://dingdong.example.com` et `TRUST_PROXY=true`.

Changer `PUBLIC_URL` après impression rend les affiches existantes obsolètes : choisissez le domaine définitif avant d'imprimer.

## Apps Android

Le dossier [`android/`](android) contient les deux apps natives (Kotlin, Jetpack Compose), avec les mêmes fonctions que les PWA. Android 8 ou plus.

| Module | App | Identifiant |
| --- | --- | --- |
| `resident` | DingDong | `ch.dowze.dingdong` |
| `admin` | DingDong Admin | `ch.dowze.dingdong.admin` |
| `core` | réseau, thème et composants partagés | |

Les notifications passent par le même Web Push que la PWA, via les services Google du téléphone ([UnifiedPush](https://unifiedpush.org)) : ni projet Firebase, ni changement côté serveur.

```
cd android
./gradlew assembleDebug      # reliées à http://10.0.2.2:8099 (serveur local vu de l'émulateur)
./gradlew assembleRelease    # reliées à https://dingdong.dowze.ch, signées
```

La signature lit `android/signing/signing.properties` (`storeFile`, `storePassword`, `keyAlias`), jamais versionné. **Gardez une copie de ce dossier en lieu sûr** : sans cette clé, impossible de publier une mise à jour. Pour publier, augmentez `versionCode` et `versionName`, puis joignez `dingdong.apk` et `dingdong-admin.apk` à une release GitHub : la page de téléchargement pointe toujours vers la dernière.

Pour un autre domaine, changez `SERVER` dans les deux `build.gradle.kts`, l'hôte `/join/` dans le manifeste de `resident`, et l'empreinte de votre clé dans `static/.well-known/assetlinks.json` (les liens d'invitation ouvrent alors directement l'app).

## Bon à savoir

- **iPhone** : les notifications web fonctionnent avec iOS 16.4 ou plus, et uniquement depuis l'app ajoutée à l'écran d'accueil (Safari → Partager → Sur l'écran d'accueil). L'app guide le résident.
- **Sonnerie personnalisée** : la sonnerie choisie retentit quand l'app est ouverte (alerte plein écran). Téléphone verrouillé, les navigateurs imposent le son de notification du système ; Android ajoute une vibration « ding-dong ». Dans l'app Android native, la sonnerie choisie retentit même app fermée.
- **Anti-abus** : une sonnerie toutes les 5 secondes par sonnette, 15 par visiteur toutes les 5 minutes. Messages limités à 80 caractères.
- **Photo** : prise avec l'appareil photo intégré à la page (avant ou arrière), réduite à 640 pixels et compressée sur le téléphone du visiteur (30 Ko au plus en pratique). Aucune donnée de localisation ni d'appareil n'est transmise avec l'image.
- **Message vocal** : appui long sur la sonnette, 15 secondes au plus, relâcher pour envoyer. App ouverte, il est lu automatiquement après la sonnerie ; depuis la notification, à l'ouverture de l'app. Sur iPhone, Apple interdit le son tant que l'écran n'a pas été touché : si l'app vient d'être lancée, la lecture part au premier toucher.
- **Réponse vocale** : le résident répond aussi de vive voix, 15 secondes au plus. La réponse est lue automatiquement sur la page du visiteur si elle est restée ouverte. Elle n'est jamais enregistrée : le serveur la garde en mémoire vive, l'efface dès que le visiteur l'a reçue, et au plus tard après 15 minutes. L'historique note seulement qu'une réponse vocale a été donnée.
- **Conservation** : photos et messages vocaux sont effacés de la base après 30 jours. Le reste de l'historique est gardé.
- **Sonner sur place uniquement** (désactivé par défaut) : dans DingDong Admin, le gestionnaire peut exiger, bâtiment par bâtiment, que le visiteur partage sa position et se trouve à moins de 100 m, 250 m, 500 m ou 1 km. Le serveur vérifie la distance à chaque coup de sonnette, ne donne les noms des résidents qu'aux visiteurs sur place et n'enregistre jamais leur position. Cela décourage les abus, sans arrêter quelqu'un qui falsifie volontairement sa position.
- **Réponse au visiteur** : possible pendant 15 minutes après le coup de sonnette. La page visiteur interroge le serveur toutes les quelques secondes pendant 15 minutes, avec un jeton aléatoire propre à ce coup de sonnette.
- **Historique** : tous les coups de sonnette sont conservés, avec le message du visiteur et la réponse donnée. Un résident ne voit que ceux reçus depuis son arrivée dans le logement.
- **Vie privée** : la page visiteur n'affiche que les sonnettes actives.

## API

| Méthode | Route | Accès |
| --- | --- | --- |
| **App DingDong** | | |
| `POST` | `/api/auth/signup`, `/api/auth/login`, `/api/auth/logout` | public |
| `GET` `PATCH` `DELETE` | `/api/me` | connecté |
| `GET` | `/api/me/rings?before=&limit=` | connecté |
| `GET` | `/api/me/rings/{id}/photo`, `/api/me/rings/{id}/audio` | résident |
| `POST` | `/api/me/rings/{id}/reply` (`arriving`, `absent`, `message`) | résident |
| `POST` | `/api/me/rings/{id}/voice` (réponse vocale, son brut) | résident |
| `POST` | `/api/me/doorbells/{id}/leave` | résident |
| `POST` | `/api/push/subscribe`, `/api/push/unsubscribe`, `/api/push/test` | connecté |
| `GET` / `POST` | `/api/invites/{code}`, `/api/invites/{code}/accept` | public / connecté |
| **App DingDong Admin** (session distincte) | | |
| `POST` | `/api/admin/auth/signup`, `/api/admin/auth/login`, `/api/admin/auth/logout` | public |
| `GET` `PATCH` `DELETE` | `/api/admin/me` | gestionnaire |
| `GET` `POST` | `/api/admin/buildings` | gestionnaire |
| `GET` `PATCH` `DELETE` | `/api/admin/buildings/{id}` | propriétaire |
| `GET` | `/api/admin/buildings/{id}/qr.svg` | propriétaire |
| `POST` | `/api/admin/buildings/{id}/doorbells` | propriétaire |
| `PATCH` `DELETE` | `/api/admin/doorbells/{id}` | propriétaire |
| `POST` | `/api/admin/doorbells/{id}/invite`, `/unlink`, `/claim` | propriétaire |
| **Visiteurs** | | |
| `GET` | `/api/public/b/{slug}` | public |
| `POST` | `/api/public/b/{slug}/locate` (position du visiteur, si exigée) | public |
| `POST` | `/api/public/b/{slug}/ring` (`multipart/form-data` : `doorbell_id`, `message`, `photo`, `audio`, `position`) | public |
| `GET` | `/api/public/rings/{jeton}` (réponse du résident) | public |
| `GET` `DELETE` | `/api/public/rings/{jeton}/voice` (réponse vocale, puis effacement) | public |

## Crédits

Logos Apple et Android : [Simple Icons](https://simpleicons.org) (CC0), fichiers dans `static/icons/brands/`. Apple et Android sont des marques de leurs propriétaires respectifs ; ils servent uniquement à indiquer les appareils compatibles.

## Licence

[MIT](LICENSE)
