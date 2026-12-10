# RND Foodie frontend

The dashboard uses React, TypeScript, React Router and Vite. Start with the [project README](../README.md) for PostgreSQL setup, backend configuration and the Testo import walkthrough.

| Command from `frontend/` | Purpose |
| --- | --- |
| `npm ci` | Install dependencies from the frontend lockfile. |
| `npm run dev` | Start Vite. The development configuration proxies `/api` requests to the backend on port 4000. |
| `npm run build` | Run the TypeScript compiler followed by the Vite production build. |
| `npm run preview` | Serve an existing production build locally. |

[Application entry and routes](src/main.tsx) · [Testo fridge screen](src/TestoFridge.tsx) · [Vite configuration](vite.config.ts)

## Checks

`npm run typecheck` checks the TypeScript sources. `npm run build` also bundles the dashboard into `dist/`. When serving that build, route same-origin `/api` requests to the Express backend.
