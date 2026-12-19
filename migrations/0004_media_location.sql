-- Photo et message vocal joints à un coup de sonnette. Effacés au bout de 30 jours.
CREATE TABLE ring_media (
    ring_id    BIGINT NOT NULL REFERENCES rings(id) ON DELETE CASCADE,
    kind       TEXT NOT NULL CHECK (kind IN ('photo', 'audio')),
    mime       TEXT NOT NULL,
    data       BYTEA NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (ring_id, kind)
);
-- Déjà compressé (JPEG, WebP, AAC, Opus) : inutile que PostgreSQL essaie de recompresser.
ALTER TABLE ring_media ALTER COLUMN data SET STORAGE EXTERNAL;
CREATE INDEX ring_media_created_idx ON ring_media(created_at);

-- Sonner sur place uniquement : désactivé par défaut, activé par le gestionnaire pour un bâtiment.
ALTER TABLE buildings ADD COLUMN geo_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE buildings ADD COLUMN latitude    DOUBLE PRECISION CHECK (latitude BETWEEN -90 AND 90);
ALTER TABLE buildings ADD COLUMN longitude   DOUBLE PRECISION CHECK (longitude BETWEEN -180 AND 180);
ALTER TABLE buildings ADD COLUMN radius_m    INTEGER NOT NULL DEFAULT 250 CHECK (radius_m BETWEEN 50 AND 5000);
ALTER TABLE buildings ADD CONSTRAINT buildings_geo_position
    CHECK (NOT geo_enabled OR (latitude IS NOT NULL AND longitude IS NOT NULL));
