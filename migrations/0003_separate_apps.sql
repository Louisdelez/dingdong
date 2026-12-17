-- Deux applications distinctes (locataire / admin) : chaque session appartient à l'une d'elles.
ALTER TABLE sessions ADD COLUMN app TEXT NOT NULL DEFAULT 'resident' CHECK (app IN ('resident', 'admin'));
