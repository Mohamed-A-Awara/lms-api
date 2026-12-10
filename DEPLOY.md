# Deploying lms-api on Vercel

The whole API runs as one Node function. `vercel.json` builds `api/index.ts` with `@vercel/node` and routes every path to it, so Express still sees the real URL.

Required in the Vercel project's Production environment: `MONGO_URI`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`. `NODE_ENV` is `production` on Vercel and the app refuses to load without those three, so a missing one shows up as a 500 on every route, `/health` included.

Editing an environment variable only affects new deployments: redeploy after changing one.

Live API: https://lms-api-lac.vercel.app, health check at `/health`.
