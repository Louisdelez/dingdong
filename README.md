# DingDong 🔔

**La sonnette qui sonne dans votre poche.**

DingDong remplace la sonnette d'une maison ou d'un immeuble par un simple QR code. Le visiteur (livreur, ami, technicien…) scanne l'affiche collée sur la porte, choisit la personne et appuie sur la sonnette. Le résident reçoit aussitôt une notification sur son téléphone, avec un message facultatif du visiteur (« C'est le livreur »).

- **Visiteur** : aucune application ni compte. Un scan, un bouton, c'est sonné.
- **Résident** : l'app **DingDong** (PWA, `/app/`) installée sur Android ou iPhone, avec notifications. Il répond au visiteur comme à un appel : **J'arrive**, **Je ne suis pas là** ou un message personnalisé (« J'arrive dans 5 minutes », « Laissez le colis devant la porte »). Le visiteur voit la réponse en direct tant que sa page reste ouverte.
- **Gestionnaire** (propriétaire, régie, conciergerie) : l'app séparée **DingDong Admin** (PWA, `/admin/`). Il crée le bâtiment, imprime l'affiche A4 et invite les résidents par lien ou par code.

### Site vitrine

La page d'accueil (`/`) présente DingDong en quelques lignes et demande d'abord qui vous êtes :

- **Résident** : la personne qui habite le logement, locataire ou propriétaire → app **DingDong** (`/app/`), pour recevoir les coups de sonnette, avec le code d'invitation du gestionnaire ;
- **Gestionnaire** : propriétaire, régie, concierge → app **DingDong Admin** (`/admin/`), pour gérer bâtiments, sonnettes, affiches et comptes associés.

Un propriétaire qui habite sa maison utilise les deux avec le même compte : DingDong Admin pour la gérer, DingDong pour recevoir ses coups de sonnette.

Chaque profil propose **Créer mon compte** ou **J'ai déjà un compte**. N'importe qui peut donc utiliser DingDong : le gestionnaire crée son compte et son bâtiment, puis les résidents créent le leur dans l'app DingDong.

### Deux applications distinctes

| | DingDong (utilisation) | DingDong Admin (gestion) |
| --- | --- | --- |
| Adresse | `/app/` | `/admin/` |
| Contenu | Accueil, Historique, Réglages | Immeubles, Réglages |
| Icône | cloche sur fond jaune | cloche sur fond noir, badge immeuble |
| Notifications | oui | non |
| Téléchargement | `/app/telecharger` | `/admin/telecharger` |

Chaque app a son propre manifeste, sa propre portée (`scope`) et sa propre session : on les installe séparément, et se connecter ou se déconnecter de l'une ne touche pas l'autre. Un même e-mail peut servir aux deux, par exemple pour un propriétaire qui habite aussi l'immeuble : il gère dans DingDong Admin et reçoit ses coups de sonnette dans DingDong.

Les pages `…/telecharger` présentent l'app comme une application iPhone et Android : boutons **Télécharger sur iPhone / Android / Ordinateur**, puis une carte par plateforme (logo Apple, Android, ordinateur) avec trois étapes. La carte de l'appareil utilisé est mise en avant. Sur Android et ordinateur (Chrome, Edge), le bouton **Télécharger** installe l'app en un clic ; sur iPhone, Apple impose de passer par Safari → Partager → Sur l'écran d'accueil. Tant que l'app n'est pas téléchargée, un bandeau discret avec ces trois boutons s'affiche dans l'app (on peut le fermer).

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

## Bon à savoir

- **iPhone** : les notifications web fonctionnent avec iOS 16.4 ou plus, et uniquement depuis l'app ajoutée à l'écran d'accueil (Safari → Partager → Sur l'écran d'accueil). L'app guide le résident.
- **Sonnerie personnalisée** : la sonnerie choisie retentit quand l'app est ouverte (alerte plein écran). Téléphone verrouillé, les navigateurs imposent le son de notification du système ; Android ajoute une vibration « ding-dong ».
- **Anti-abus** : une sonnerie toutes les 5 secondes par sonnette, 15 par visiteur toutes les 5 minutes. Messages limités à 80 caractères.
- **Réponse au visiteur** : possible pendant 15 minutes après le coup de sonnette. La page visiteur interroge le serveur toutes les quelques secondes pendant 10 minutes, avec un jeton aléatoire propre à ce coup de sonnette.
- **Historique** : tous les coups de sonnette sont conservés, avec le message du visiteur et la réponse donnée. Un résident ne voit que ceux reçus depuis son arrivée dans le logement.
- **Vie privée** : la page visiteur n'affiche que les sonnettes actives.

## API

| Méthode | Route | Accès |
| --- | --- | --- |
| **App DingDong** | | |
| `POST` | `/api/auth/signup`, `/api/auth/login`, `/api/auth/logout` | public |
| `GET` `PATCH` `DELETE` | `/api/me` | connecté |
| `GET` | `/api/me/rings?before=&limit=` | connecté |
| `POST` | `/api/me/rings/{id}/reply` (`arriving`, `absent`, `message`) | résident |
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
| `GET` / `POST` | `/api/public/b/{slug}`, `/api/public/b/{slug}/ring` | public |
| `GET` | `/api/public/rings/{jeton}` (réponse du résident) | public |

## Crédits

Logos Apple et Android : [Simple Icons](https://simpleicons.org) (CC0), fichiers dans `static/icons/brands/`. Apple et Android sont des marques de leurs propriétaires respectifs ; ils servent uniquement à indiquer les appareils compatibles.

## Licence

[MIT](LICENSE)
