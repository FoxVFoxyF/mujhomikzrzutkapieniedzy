CREATE TABLE IF NOT EXISTS donations (
  id TEXT PRIMARY KEY NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  nickname TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  approved_at TEXT
);

CREATE INDEX IF NOT EXISTS donations_approved
ON donations (approved_at DESC, id DESC)
WHERE approved_at IS NOT NULL;
