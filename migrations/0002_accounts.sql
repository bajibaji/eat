CREATE TABLE IF NOT EXISTS families (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  invite_code TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL COLLATE NOCASE UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  family_id INTEGER,
  is_owner INTEGER NOT NULL DEFAULT 0,
  is_site_owner INTEGER NOT NULL DEFAULT 0,
  ai_key_enc TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_users_family ON users (family_id);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id);

ALTER TABLE dishes ADD COLUMN family_id INTEGER NOT NULL DEFAULT 0;
ALTER TABLE dishes ADD COLUMN owner_id INTEGER;
ALTER TABLE orders ADD COLUMN family_id INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN ordered_by_id INTEGER;

CREATE INDEX IF NOT EXISTS idx_dishes_family ON dishes (family_id);
CREATE INDEX IF NOT EXISTS idx_orders_family ON orders (family_id);
