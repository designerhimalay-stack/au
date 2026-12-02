-- Blog comments: posted straight from a post's own page and live at once (no approval queue).
-- An admin can hide or delete one afterwards from the admin's Comments screen; hiding keeps the
-- row (soft hide) so the record survives.
--
-- A comment belongs to the post it was written on, identified by the region whose site it was
-- posted from plus the post slug, so the same article on two regional sites keeps its own thread.
-- author_email is stored for the admin only and is never sent to a public page.

CREATE TABLE IF NOT EXISTS comments (
  id BIGSERIAL PRIMARY KEY,
  region TEXT NOT NULL,
  slug TEXT NOT NULL,
  author_name TEXT NOT NULL,
  author_email TEXT NOT NULL,
  body TEXT NOT NULL,
  hidden BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Reading one post's visible thread (the public page's query).
CREATE INDEX IF NOT EXISTS comments_post_idx ON comments (region, slug, created_at DESC);

-- The admin list, newest first, skipping hidden rows when they are filtered out.
CREATE INDEX IF NOT EXISTS comments_created_idx ON comments (created_at DESC);
