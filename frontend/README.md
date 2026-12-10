# RND Foodie frontend

The dashboard uses React, TypeScript, React Router and Vite. Start with the [project README](../README.md) for PostgreSQL setup, backend configuration and the Testo import walkthrough.

| Command from `frontend/` | Purpose |
| --- | --- |
| `npm ci` | Install dependencies from the frontend lockfile. |
| `npm run dev` | Start Vite. The development configuration proxies `/api` requests to the backend on port 4000. Some screens also use that port directly. |
| `npm run build` | Run the TypeScript compiler followed by the Vite production build. |
| `npm run preview` | Serve an existing production build locally. |

[Application entry and routes](src/main.tsx) · [Testo fridge screen](src/TestoFridge.tsx) · [Vite configuration](vite.config.ts)

## Build and test status

The [package manifest](package.json) defines the commands above. The [API helper](src/api.ts) imports Axios, which is missing from the manifest and lockfile. The [TypeScript configuration](tsconfig.json) sets `ignoreDeprecations` to `6.0`, while the lockfile selects TypeScript 4.9.5. A successful build from a clean checkout still needs verification. There is a starter test file, but the package defines no test script.
