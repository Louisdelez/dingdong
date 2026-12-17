-- DingDong : schéma initial.

-- Comptes (résidents et gestionnaires).
CREATE TABLE users (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email         TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    first_name    TEXT NOT NULL,
    last_name     TEXT NOT NULL,
    is_manager    BOOLEAN NOT NULL DEFAULT FALSE,
    sound         TEXT NOT NULL DEFAULT 'classique',
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Sessions : seule l'empreinte SHA-256 du jeton est stockée.
CREATE TABLE sessions (
    token_hash BYTEA PRIMARY KEY,
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX sessions_user_idx ON sessions(user_id);

-- Bâtiments (maison ou immeuble). Le slug est l'adresse publique du QR code.
CREATE TABLE buildings (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name       TEXT NOT NULL,
    address    TEXT NOT NULL DEFAULT '',
    slug       TEXT NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX buildings_owner_idx ON buildings(owner_id);

-- Sonnettes : une par logement. Reliée à un résident, ou en attente d'invitation.
CREATE TABLE doorbells (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    building_id       UUID NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
    label             TEXT NOT NULL,
    unit              TEXT NOT NULL DEFAULT '',
    user_id           UUID REFERENCES users(id) ON DELETE SET NULL,
    linked_at         TIMESTAMPTZ,
    invite_code       TEXT UNIQUE,
    invite_expires_at TIMESTAMPTZ,
    position          INTEGER NOT NULL DEFAULT 0,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX doorbells_building_idx ON doorbells(building_id);
CREATE INDEX doorbells_user_idx ON doorbells(user_id);

-- Abonnements Web Push (un par appareil).
CREATE TABLE push_subscriptions (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    endpoint   TEXT NOT NULL UNIQUE,
    p256dh     TEXT NOT NULL,
    auth       TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX push_subscriptions_user_idx ON push_subscriptions(user_id);

-- Historique des coups de sonnette.
CREATE TABLE rings (
    id          BIGSERIAL PRIMARY KEY,
    doorbell_id UUID NOT NULL REFERENCES doorbells(id) ON DELETE CASCADE,
    message     TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX rings_doorbell_idx ON rings(doorbell_id, created_at DESC);

-- Secrets générés par le serveur (clé VAPID).
CREATE TABLE app_secrets (
    name  TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
