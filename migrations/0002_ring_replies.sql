-- Réponse du résident au visiteur : « J'arrive », « Je ne suis pas là » ou message personnalisé.
ALTER TABLE rings ADD COLUMN visitor_token UUID NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE rings ADD COLUMN reply_kind    TEXT CHECK (reply_kind IN ('arriving', 'absent', 'message'));
ALTER TABLE rings ADD COLUMN reply_message TEXT;
ALTER TABLE rings ADD COLUMN replied_at    TIMESTAMPTZ;
CREATE UNIQUE INDEX rings_visitor_token_idx ON rings(visitor_token);
