-- Daily counters for oply.dev. One row per day, page, country, referrer host and kind.
CREATE TABLE IF NOT EXISTS visits (
  day     TEXT    NOT NULL,            -- UTC date, YYYY-MM-DD
  route   TEXT    NOT NULL,            -- "home" or a tool id from the catalogue
  country TEXT    NOT NULL,            -- two letters, or XX when unknown
  ref     TEXT    NOT NULL DEFAULT '', -- referring host name only, or empty
  kind    TEXT    NOT NULL,            -- "load" (first page of a visit) or "view"
  n       INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, route, country, ref, kind)
) WITHOUT ROWID;
