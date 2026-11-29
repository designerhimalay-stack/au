-- Content goes live as soon as it is published: there is no publish step, so no per-region "unpublished"
-- flag or build log any more.
DROP TABLE IF EXISTS site_builds;
DROP TABLE IF EXISTS region_state;
