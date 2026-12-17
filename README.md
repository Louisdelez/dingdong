# DingDong 🔔

**La sonnette qui sonne dans votre poche.**

DingDong remplace la sonnette d'une maison ou d'un immeuble par un simple QR code. Le visiteur (livreur, ami, technicien…) scanne l'affiche collée sur la porte, choisit la personne et appuie sur la sonnette. Le résident reçoit aussitôt une notification sur son téléphone, avec un message facultatif du visiteur (« C'est le livreur »).

- **Visiteur** : aucune application ni compte. Un scan, un bouton, c'est sonné.
- **Résident** : une application web (PWA) installée sur Android ou iPhone, avec notifications.
- **Gestionnaire** (propriétaire, régie, conciergerie) : crée le bâtiment, imprime l'affiche A4 et invite les résidents par lien ou par code.

Fonctionne pour une **maison** (une seule sonnette) comme pour un **immeuble** (une sonnette par logement, avec recherche par nom quand la liste est longue).

## Fonctionnement

```
Affiche A4 (QR)  ──scan──▶  /b/<bâtiment>  ──« Sonner »──▶  Serveur Rust  ──Web Push──▶  Téléphone du résident
                            page visiteur                    + PostgreSQL               notification + sonnerie
```

1. Le gestionnaire crée un bâtiment, puis une sonnette par logement.
2. Chaque sonnette reçoit une invitation (lien `…/join/CODE` ou code `XXXX-XXXX`, valable 30 jours).
3. Le résident ouvre le lien, crée son compte (ou se connecte) : la sonnette s'active à son nom.
4. Il installe l'app et autorise les notifications.
5. Le gestionnaire imprime l'affiche (bouton **Affiche QR**), la plastifie et la colle sur la porte.

Pour une maison, choisir **Maison** à la création : la sonnette est directement reliée au compte du gestionnaire.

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
- **Vie privée** : la page visiteur n'affiche que les sonnettes actives. L'historique des sonneries est effacé après 30 jours, et un résident ne voit que les sonneries reçues depuis son arrivée.

## API

| Méthode | Route | Accès |
| --- | --- | --- |
| `POST` | `/api/auth/signup`, `/api/auth/login`, `/api/auth/logout` | public |
| `GET` `PATCH` `DELETE` | `/api/me` | connecté |
| `GET` | `/api/me/rings` | connecté |
| `POST` | `/api/me/doorbells/{id}/leave` | résident |
| `POST` | `/api/push/subscribe`, `/api/push/unsubscribe`, `/api/push/test` | connecté |
| `GET` / `POST` | `/api/invites/{code}`, `/api/invites/{code}/accept` | public / connecté |
| `GET` `POST` | `/api/buildings` | gestionnaire |
| `GET` `PATCH` `DELETE` | `/api/buildings/{id}` | propriétaire |
| `GET` | `/api/buildings/{id}/qr.svg` | propriétaire |
| `POST` | `/api/buildings/{id}/doorbells` | propriétaire |
| `PATCH` `DELETE` | `/api/doorbells/{id}` | propriétaire |
| `POST` | `/api/doorbells/{id}/invite`, `/unlink`, `/claim` | propriétaire |
| `GET` / `POST` | `/api/public/b/{slug}`, `/api/public/b/{slug}/ring` | public |

## Licence

[MIT](LICENSE)
