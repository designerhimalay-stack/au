# Admin (content backend)

A small server app in `cms/` lets editors manage **blog posts, white papers and events** for the four
country sites. It follows the JumpGrowth admin (Postgres, roles, uploads, API keys, REST API) with one
difference: AptaCloud is multi-region, so **every entry, editor and API key is mapped to regions**
(`us`, `au`, `in`, `uae`).

```
cms/                       Astro server app (own astro.config.mjs / tsconfig)
  src/cms/                 db, regions, access rules, content API, site-build runner, SQL migrations
  src/pages/admin/         the screens
  src/pages/api/v1/        the content API
tools/cms/pull.mjs         Postgres -> src/data/cms/<region>.json + public/images|files/cms
tools/cms/rebuild.mjs      pull + build + swap the given regions into dist/ while the server runs
tools/serve-dist.mjs       serves dist/ and mounts the admin (/admin, /api/v1, /media)
```

## How regions work

- An entry belongs to **one or more regions** (`entry_regions`). The same page name (slug) can exist in
  different regions, but not twice in one.
- A **contributor** only sees and edits entries mapped to their regions (`user_regions`); an **admin**
  sees everything and manages users, API keys and publishing.
- An **API key** can be limited to some regions (`api_key_regions`); with none ticked it can use all.
- The sidebar's *Working in* switch narrows lists and the dashboard to one region.
- If an entry is also in regions an editor cannot reach, they can still edit it, but those regions stay
  as they are and they cannot delete it.

## Publishing

The public sites are static, so saving only stores the change and marks the affected regions as
*unpublished*. **Regions & publish** (admin only) rebuilds just those regions: `tools/cms/rebuild.mjs`
pulls the published entries for the region, runs the normal region build (`REGION`, `OUT_DIR`, image
optimiser) and swaps the result into `dist/` (US at `/`, others in `/au`, `/in`, `/uae`). Builds run one at
a time and their logs are kept. Set `CMS_REBUILD=0` to disable the button and run `npm run cms:rebuild`
(optionally with region names) yourself.

Draft and deactivated entries never reach the site. Admin entries for a region are merged with the
hand-written content: they replace an item with the same slug and are otherwise added (blog index and
article pages, events listing and event pages, white papers list, sitemap).

## Running it

```bash
cp .env.example .env            # DATABASE_URL, CMS_ADMIN_EMAIL, CMS_ADMIN_PASSWORD
npm install
npm run db:migrate              # also runs automatically on start
npm run dev:cms                 # admin on http://localhost:4322/admin
# production-like:
npm run build:all               # static sites (+ the admin build when DATABASE_URL is set)
npm start                       # serves the sites and /admin
```

On Railway: add a Postgres service and set `DATABASE_URL` on the web service (plus the Bucket variables for
uploads). `railway.json` is unchanged: `npm run build:all` pulls the CMS content if the database is
reachable at build time and builds the admin; otherwise the server rebuilds the missing regions on its
first start. The first admin is created from `CMS_ADMIN_EMAIL` / `CMS_ADMIN_PASSWORD`.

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
