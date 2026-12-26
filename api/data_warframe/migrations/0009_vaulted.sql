-- True when a part of the item only comes from relics that no longer drop. Recalculated
-- from `drops` on every sync.
ALTER TABLE items ADD COLUMN vaulted boolean NOT NULL DEFAULT false;
