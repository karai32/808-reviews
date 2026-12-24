CREATE TABLE projects (
  id             INTEGER PRIMARY KEY,
  name           TEXT NOT NULL,
  url            TEXT NOT NULL,
  login          TEXT NOT NULL UNIQUE,
  password_hash  TEXT,
  logo           TEXT,
  key_hash       TEXT UNIQUE,
  key_start      TEXT,
  key_created_at TEXT,
  key_used_at    TEXT,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);

CREATE TABLE sources (
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  source     TEXT NOT NULL,
  params     TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (project_id, source)
);

CREATE TABLE syncs (
  id         INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  source     TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  error      TEXT,
  total      INTEGER,
  new_count  INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX syncs_by_project ON syncs (project_id, source, id);

-- author, text, rating: то, что отдаётся на сайт. source_*: как отзыв сейчас выглядит на площадке.
CREATE TABLE reviews (
  id             INTEGER PRIMARY KEY,
  project_id     INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  source         TEXT NOT NULL,
  external_id    TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'rejected')),
  author         TEXT NOT NULL,
  text           TEXT NOT NULL,
  rating         REAL,
  date           TEXT NOT NULL,
  source_author  TEXT NOT NULL,
  source_text    TEXT NOT NULL,
  source_rating  REAL,
  source_changed INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at     TEXT NOT NULL DEFAULT (datetime('now')),
  published_at   TEXT,
  UNIQUE (project_id, source, external_id)
);
CREATE INDEX reviews_by_status ON reviews (project_id, status, date);
