CREATE TABLE admin (
  id            INTEGER PRIMARY KEY CHECK (id = 1),
  login         TEXT NOT NULL,
  password_hash TEXT NOT NULL
);

-- Сессия принадлежит либо админу, либо одному проекту.
CREATE TABLE sessions_new (
  token_hash TEXT PRIMARY KEY,
  is_admin   INTEGER NOT NULL DEFAULT 0,
  project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  CHECK (is_admin = (project_id IS NULL))
);
INSERT INTO sessions_new (token_hash, project_id, expires_at) SELECT token_hash, project_id, expires_at FROM sessions;
DROP TABLE sessions;
ALTER TABLE sessions_new RENAME TO sessions;
