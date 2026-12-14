ALTER TABLE dishes ADD COLUMN owner TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE orders DROP COLUMN cook;
