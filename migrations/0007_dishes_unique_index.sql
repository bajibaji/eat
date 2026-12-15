CREATE UNIQUE INDEX IF NOT EXISTS idx_dishes_unique ON dishes (family_id, name, IFNULL(owner_id, -1), owner);
