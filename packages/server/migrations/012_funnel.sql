-- M1: privacy-light funnel counters. One row per UTC day and event; only a number, never who or what.
CREATE TABLE IF NOT EXISTS funnel_counts (
  day TEXT NOT NULL,
  event TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, event)
);
