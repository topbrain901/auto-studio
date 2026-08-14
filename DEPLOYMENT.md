# Production deployment

Rorex deploys as three services:

- Vercel serves the Vite SPA.
- Render runs the Express API.
- Neon provides PostgreSQL.

Use Node 22 for local and hosted builds. Never commit real environment values.

## 1. Create Neon

Create a Neon project and copy both connection strings:

- `DATABASE_URL`: the pooled hostname containing `-pooler`.
- `DIRECT_URL`: the direct hostname without `-pooler`.

Both URLs must contain `sslmode=require`. A typical pair is:

```text
DATABASE_URL=postgresql://USER:PASSWORD@ENDPOINT-pooler.REGION.aws.neon.tech/DB?sslmode=require&channel_binding=require&connection_limit=5&connect_timeout=15
DIRECT_URL=postgresql://USER:PASSWORD@ENDPOINT.REGION.aws.neon.tech/DB?sslmode=require&channel_binding=require&connect_timeout=15
```

Runtime queries use the pooled URL. Prisma migrations use the direct URL.

## 2. Create the Render API

Create a Render Blueprint from this repository; `render.yaml` defines the `rorex-api` service. Set these secret values in Render:

- `DATABASE_URL`: Neon pooled URL.
- `DIRECT_URL`: Neon direct URL.
- `CORS_ORIGINS`: comma-separated exact browser origins, initially the Vercel production URL, for example `https://rorex.vercel.app`.
- `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`: the Blueprint generates these. Keep them stable if configuring the service manually.

Render supplies `PORT`; the API binds to it automatically. On each new instance, the start command runs `prisma migrate deploy` before accepting traffic. `/health` checks the process and `/ready` checks PostgreSQL.

Do not run `npm run db:seed` in production. The current seed contains development credentials. Register the first production account through the application; the first registered user becomes the administrator.

After Render reports healthy, record its HTTPS URL, for example `https://rorex-api.onrender.com`.

## 3. Create the Vercel frontend

Import the repository into Vercel and keep the project root at the repository root. `vercel.json` supplies:

- Install: `npm ci`
- Build: `npm run build:web`
- Output: `frontend/dist`
- SPA fallback for React Router

Set `VITE_API_URL` for Production and Preview to the Render HTTPS origin with no trailing path, for example:

```text
https://rorex-api.onrender.com
```

`VITE_API_URL` is public and is embedded at build time. Redeploy after changing it.

Add the final Vercel production origin to Render's `CORS_ORIGINS`, then redeploy Render. Add only exact trusted preview URLs when a preview needs API access. Browser-extension API access also requires its exact origin, such as `chrome-extension://EXTENSION_ID`.

## Cookies and domains

Production refresh cookies use `Secure; SameSite=None` because the generated `vercel.app` and `onrender.com` domains are cross-site. Browsers that block third-party cookies can still block refresh sessions. For reliable long-lived sessions across browsers, use sibling custom domains such as `app.example.com` and `api.example.com`.

## Release checklist

1. Confirm both Neon URLs use TLS and the runtime URL uses the pooler.
2. Deploy Render and wait for `/ready` to return HTTP 200.
3. Deploy Vercel with `VITE_API_URL` set to Render.
4. Confirm Render's `CORS_ORIGINS` contains the final Vercel origin.
5. Register the first administrator; do not seed production.
6. Test login, token refresh, a protected API request, a deep-link page refresh, and logout.

Before future schema releases, test pending migrations on a Neon branch. Run only `prisma migrate deploy` against production; never use `prisma migrate dev` or `prisma db push` there.
