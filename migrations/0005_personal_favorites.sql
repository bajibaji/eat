CREATE TABLE IF NOT EXISTS dish_favorites (family_id INTEGER NOT NULL, user_id INTEGER NOT NULL, dish_id INTEGER NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (user_id, dish_id));
CREATE INDEX IF NOT EXISTS idx_dish_favorites_family ON dish_favorites (family_id);
INSERT OR IGNORE INTO dish_favorites (family_id, user_id, dish_id, created_at) SELECT d.family_id, u.id, d.id, d.created_at FROM dishes d JOIN users u ON u.family_id = d.family_id WHERE d.favorite = 1;
