CREATE TABLE IF NOT EXISTS films (
  tmdb_id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  release_year INTEGER,
  overview TEXT NOT NULL DEFAULT '',
  poster_path TEXT,
  runtime INTEGER,
  genres TEXT NOT NULL DEFAULT '[]',
  providers TEXT NOT NULL DEFAULT '[]',
  tmdb_score REAL,
  tmdb_votes INTEGER NOT NULL DEFAULT 0,
  rt_url TEXT,
  rt_audience_score INTEGER,
  rt_audience_count INTEGER,
  rt_count_estimated INTEGER NOT NULL DEFAULT 0,
  rt_critic_score INTEGER,
  status TEXT NOT NULL DEFAULT 'candidate' CHECK(status IN ('candidate','shortlist','watched','dismissed')),
  added_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  refreshed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS film_votes (
  tmdb_id INTEGER NOT NULL REFERENCES films(tmdb_id) ON DELETE CASCADE,
  person TEXT NOT NULL CHECK(person IN ('dan','wife')),
  vote TEXT NOT NULL CHECK(vote IN ('interested','pass')),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(tmdb_id,person)
);
CREATE INDEX IF NOT EXISTS idx_films_status_rank ON films(status,rt_audience_score DESC);
