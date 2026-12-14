CREATE TABLE demo_spaces (id TEXT PRIMARY KEY, created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE schools (space TEXT NOT NULL REFERENCES demo_spaces(id), school TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 0, records TEXT NOT NULL CHECK(json_valid(records)), PRIMARY KEY(space,school));
--> statement-breakpoint
CREATE TABLE sessions (token TEXT PRIMARY KEY, space TEXT NOT NULL, school TEXT NOT NULL, actor TEXT NOT NULL, expires INTEGER NOT NULL, FOREIGN KEY(space,school) REFERENCES schools(space,school));
