-- Réponse vocale du résident. Seul le fait d'avoir répondu est noté : le son n'est jamais stocké.
ALTER TABLE rings DROP CONSTRAINT rings_reply_kind_check;
ALTER TABLE rings ADD CONSTRAINT rings_reply_kind_check
    CHECK (reply_kind IN ('arriving', 'absent', 'message', 'voice'));
