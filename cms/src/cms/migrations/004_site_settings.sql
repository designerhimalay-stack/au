-- Per-region site settings. Today this is just the "business emails only" toggle for
-- the contact forms; later settings can reuse the same row.
CREATE TABLE IF NOT EXISTS site_settings (
  region TEXT PRIMARY KEY,
  business_emails_only BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO site_settings (region, business_emails_only)
SELECT r, true FROM unnest(ARRAY['us', 'au', 'in', 'uae']) AS r
ON CONFLICT (region) DO NOTHING;
