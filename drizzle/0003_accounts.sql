CREATE TABLE cu_accounts (
  subject TEXT PRIMARY KEY,
  factor TEXT,
  last_step INTEGER NOT NULL DEFAULT -1,
  recovery TEXT NOT NULL DEFAULT '[]',
  attempts INTEGER NOT NULL DEFAULT 0,
  retry_at INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE cu_access (
  proof TEXT PRIMARY KEY,
  subject TEXT NOT NULL REFERENCES cu_accounts(subject),
  expires INTEGER NOT NULL,
  verified INTEGER NOT NULL DEFAULT 0,
  setup TEXT,
  active_school TEXT
);
--> statement-breakpoint
CREATE TABLE cu_events (event_id TEXT PRIMARY KEY, subject TEXT NOT NULL, kind TEXT NOT NULL, happened INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE cu_orders (
  id TEXT PRIMARY KEY,
  subject TEXT NOT NULL REFERENCES cu_accounts(subject),
  request_key TEXT NOT NULL,
  title TEXT NOT NULL,
  purchase TEXT NOT NULL,
  status TEXT NOT NULL,
  payment_ref TEXT UNIQUE,
  created INTEGER NOT NULL,
  UNIQUE(subject, request_key)
);
--> statement-breakpoint
CREATE TABLE cu_members (
  subject TEXT NOT NULL REFERENCES cu_accounts(subject),
  school TEXT NOT NULL REFERENCES cu_orders(id),
  actor TEXT NOT NULL,
  PRIMARY KEY(subject, school),
  UNIQUE(school,actor)
);
--> statement-breakpoint
CREATE TABLE cu_invitations (
  id TEXT PRIMARY KEY,
  school TEXT NOT NULL REFERENCES cu_orders(id),
  token_hash TEXT UNIQUE NOT NULL,
  email_hash TEXT NOT NULL,
  actor TEXT NOT NULL,
  expires INTEGER NOT NULL,
  accepted_by TEXT,
  revoked INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE cu_demo_requests (id TEXT PRIMARY KEY, subject TEXT NOT NULL, institution TEXT NOT NULL, created INTEGER NOT NULL);
