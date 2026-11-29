# Admin (content backend)

A small server app in `cms/` lets editors manage **blog posts, white papers and events** for the four
country sites. It follows the JumpGrowth admin (Postgres, roles, uploads, API keys, REST API) with one
difference: AptaCloud is multi-region, so **every entry, editor and API key is mapped to regions**
(`us`, `au`, `in`, `uae`).

```
cms/                       Astro server app (own astro.config.mjs / tsconfig)
  src/cms/                 db, regions, access rules, content API, SQL migrations
  src/pages/admin/         the screens
  src/pages/api/v1/        the content API
src/data/cms-live.ts       the public sites read published content from Postgres, per request
tools/serve-dist.mjs       serves dist/, each region's per-request pages (dist-server/<region>) and the admin
                           (/admin, /api/v1, /media)
```

## How regions work

- An entry belongs to **one or more regions** (`entry_regions`). The same page name (slug) can exist in
  different regions, but not twice in one.
- A **contributor** only sees and edits entries mapped to their regions (`user_regions`); an **admin**
  sees everything and manages users and API keys.
- An **API key** can be limited to some regions (`api_key_regions`); with none ticked it can use all.
- The sidebar's *Working in* switch picks one country and applies it everywhere: lists, the dashboard and the default country on new entries. Each entry belongs to one country, chosen from a drop-down on the edit screen.
- If an entry is also in regions an editor cannot reach, they can still edit it, but those regions stay
  as they are and they cannot delete it.

## Going live

There is no publish step and no rebuild. Setting an entry's status to *Published* puts it on its country
site straight away; *Draft* and *Deactivated* take it off. Each country site (`dist/`, built once per
deploy) keeps its static pages, and these pages are rendered per request from Postgres
(`src/data/cms-live.ts`, cached for about 20 seconds, and refreshed at once after any admin save):

- the blog list and every article (`/blog/`, `/blog/<slug>/`)
- the events list and every event (`/events/`, `/events/<slug>/`) and the events teaser on About
- the white papers list (`/whitepaper/`)
- the sitemaps (below)

Events and white papers come only from the admin: a region with none shows no Events or White papers link in the
menu, no section on About, and its `/events/` and `/whitepaper/` pages answer 404. Blog posts are merged with the
hand-written and imported ones: an admin post replaces one with the same slug and is otherwise added. Uploaded images and files are served from `/media/<id>`.
Pages that do not list this content (services, industries, home, ...) are untouched. The "More from the
blog" teasers on service pages show the hand-written posts only.

Without `DATABASE_URL` (or if the database is unreachable) the blog still shows the hand-written posts; events
and white papers are empty.

## Sitemaps

Rendered per request for each region, shaped like the live sites' Yoast sitemaps:

| Region | Index | Children |
|---|---|---|
| US | `/sitemap_index.xml` | `/post-sitemap.xml`, `/page-sitemap.xml`, `/event_listing-sitemap.xml` |
| AU | `/au/sitemap_index.xml` | `/au/post-sitemap.xml`, ... |
| IN | `/in/sitemap_index.xml` | `/in/post-sitemap.xml`, ... |
| UAE | `/uae/sitemap_index.xml` | `/uae/post-sitemap.xml`, ... |

`/sitemap.xml` (and `/au/sitemap.xml`, ...) redirect to the index, as on the live sites. New posts and events
appear in the sitemap as soon as they are published. `robots.txt` at the root lists all four indexes.

## Importing the live WordPress blogs

`tools/cms/import-wp.mjs` copies the posts of the three live sites into the database, each into its own
region (US 165, IN 23, UAE 5; AU has no live site and starts empty). It only reads the public WordPress API,
so no WordPress login is needed.

```bash
npm run cms:import                       # dry run: fetches, converts, reports; writes nothing
npm run cms:import -- --apply            # the real import
npm run cms:import -- --apply --region in --limit 3   # try it on a few first
```

For `--apply` set `DATABASE_URL` (Railway's **public** Postgres URL when running from your own machine) and the
bucket variables the web service uses (`BUCKET`, `ACCESS_KEY_ID`, `SECRET_ACCESS_KEY`, `ENDPOINT`), for example
from a `.env` file you do not commit: `node --env-file=.env tools/cms/import-wp.mjs --apply`.

- Posts land as **published**, with their original date, in the matching region. Use `--status draft` to review first.
- Topics are created from the WordPress categories; the post's author is matched to an admin user by name,
  otherwise it is shown as "AptaCloud".
- Pictures are downloaded, resized to at most 1600px and stored in the bucket (`/media/<id>`).
- The 77 posts already curated in this repo keep their reviewed text, excerpts and images; every other post is
  converted from the live HTML.
- Re-running is safe: a slug that is already in the region is skipped. `--existing update` replaces it instead.
- Events and the white paper are imported too, from `tools/cms/seed/events-and-paper.json` (the copy the site launched with; the live US site has only one of each), into the US region only, as on the live sites. Use `--kind blog` or `--kind event,whitepaper` to import one part, and `--region` to choose regions (for example `--region us,in`). Other regions get events and white papers when someone adds them in the admin; until then they have no Events or White papers link.
- `.cache/wp-import/` holds the raw API responses, `report.json`, and `redirects.csv` (old live URL to new URL,
  only the ones that differ, for the cutover redirects).

## Running it

```bash
cp .env.example .env            # DATABASE_URL, CMS_ADMIN_EMAIL, CMS_ADMIN_PASSWORD
npm install
npm run db:migrate              # also runs automatically on start
npm run dev:cms                 # admin on http://localhost:4322/admin
# production-like:
npm run build:all               # the four region sites + their per-request servers
npm start                       # serves the sites and /admin
```

On Railway: add a Postgres service and set `DATABASE_URL` on the web service (plus the Bucket variables for
uploads). `railway.json` is unchanged: `npm run build:all` does not need the database (content is read when
a page is requested), and the server creates the tables on its first start. The first admin is created from
`CMS_ADMIN_EMAIL` / `CMS_ADMIN_PASSWORD`.

## Content API

Send `Authorization: Bearer ac_...` (or `X-API-Key`). Bodies are JSON. Keys are made under *API keys*.

| Method | Path | |
|---|---|---|
| GET | `/api/v1/content/regions` | regions this key can use |
| GET | `/api/v1/content/topics`, `/authors` | pickers |
| GET | `/api/v1/content/{blog,whitepaper,event}?region=au` | list (limited to the key's regions) |
| POST | `/api/v1/content/{kind}` | create; **`regions` is required** (`["au","in"]`, `"all"`, or one region) unless the key has a single region |
| GET/PUT/PATCH/DELETE | `/api/v1/content/{kind}/{id}` | read (`{slug}?region=` also works), update, delete |

`regions` on update replaces only the regions the key can reach. A slug already used in a chosen region
returns `409` naming the region. Fields mirror the edit screens: `title`, `slug`, `status`
(`draft|published|deactivated`), `summary`, `topic` or `topicId`, `publishedAt`, SEO fields, `cover` /
`file` as `{ "mime", "data" (base64), "name" }`, and per kind: blog `html`, `authorId`; white paper
`introHtml`, `highlights: [{title, body}]`; event `start`, `end`, `place`, `city`, `register`,
`descriptionHtml`.
