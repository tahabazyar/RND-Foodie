# RND Foodie

A food-control dashboard for café staff to review fridge temperatures, record food-safety checks and keep a diary of deliveries and daily operations.

## From fridge monitor to dashboard

The client's fridges used Testo monitors. To review several sensors together, staff can upload a CSV export from Testo Data Analysis. Each sensor column becomes a series of timestamped readings. Staff can then choose a fridge, filter by date, review alerts and export the readings currently on screen.

**Taha Bazyar's contribution.** Our AUT team used MySQL for the project. I built the Testo workflow, from importing fridge readings through the Express API to displaying them on the dashboard. One practical problem was overlapping exports. The importer identifies each reading by its sensor and timestamp, so uploading the same file twice skips previously stored readings. [Initial integration](https://github.com/tahabazyar/RND-Foodie/commit/27d1e9858012e556c92e778814260e9e8c7189e5) · [CSV import, filters and export](https://github.com/tahabazyar/RND-Foodie/commit/2e59999dfcafbffdcb4b016341b3b9f3e7367bca)

The current version of this fork runs on PostgreSQL. The wider dashboard is a team project. This personal fork highlights my contribution and retains the team's history. [Original repository and contributors](https://github.com/fkv4662/RND-Foodie)

![Testo dashboard showing five safe readings and one alert](docs/images/testo.png)

This synthetic CSV from two fridges produced six readings. The dashboard flagged one above 5°C.

## How the Testo workflow fits together

| Layer | Responsibility |
| --- | --- |
| [React and TypeScript dashboard](frontend/src/TestoFridge.tsx) | Reads the selected file, submits the import, displays device and date filters, and exports the displayed rows. |
| [Express routes](backend/src/routes/testo.routes.js) | Accept CSV imports and manual readings. Provide readings, alerts and device lists to the UI. |
| [Import service](backend/src/services/testoService.js) | Uses the [CSV parser](backend/src/services/testoCsv.js) to read sensor columns and decimal commas, then saves each import atomically and reports inserted and skipped readings. |
| [PostgreSQL schema](backend/src/initTables.js) | Stores readings with a unique external identifier used by the importer's conflict handling. |

The Testo integration accepts exported files. Mock ingestion is also available for development. Oven logging is a separate workflow with a [simulated gateway](simulated-gateway.js).

## Try a fridge import

Download the [synthetic two-fridge CSV](docs/examples/testo-demo.csv). In the running app, open the Testo fridge screen, select the file and choose **Upload Testo CSV**.

| What to try | Expected result with a fresh local database |
| --- | --- |
| Upload the sample once | Two timestamps across two fridges produce four readings. |
| Upload the same file again | Four previously stored readings are skipped. |
| Clear the date filter and select Demo Fridge B | The two readings are 6.0 and 5.0 °C. The dashboard's current rule marks the first as an alert. |
| Choose **Export Displayed CSV** | The exported file reflects the current selection. |

## Local development for this fork

Use Node.js 22.12 or later in the 22.x line, npm and a local PostgreSQL instance. The frontend lockfile records Vite's Node requirement. The backend initialises tables at startup, so use a dedicated development database and a role that can create tables.

```sh
git clone --branch dashboard-ui https://github.com/tahabazyar/RND-Foodie.git
cd RND-Foodie
createdb foodie_control
```

Create `backend/.env` with your own local connection details. Generate a signing secret locally, for example with `node -p "require('crypto').randomBytes(32).toString('hex')"`, and use its output for `JWT_SECRET`.

```dotenv
PORT=4000
DATABASE_URL=postgresql://YOUR_LOCAL_USER:YOUR_LOCAL_PASSWORD@localhost:5432/foodie_control
JWT_SECRET=REPLACE_WITH_GENERATED_VALUE
```

For a local admin account, also set `ADMIN_EMAIL` and `ADMIN_PASSWORD` before starting the API. Use synthetic data for demonstrations. Public registration creates a CHEF account. User administration requires an active MANAGER or ADMIN account.

In one terminal, from the repository root:

```sh
cd backend
npm ci
npm run dev
```

In a second terminal, from the repository root:

```sh
cd frontend
npm ci
npm run dev
```

Open the Vite address printed in the terminal (normally `http://localhost:5173`). The API uses port 4000. To check database connectivity, open `http://localhost:4000/api/db-test` locally.

## Verification

Run `npm run build` from `frontend/` for the TypeScript check and Vite production build. Run `npm test` from `backend/` with `TEST_DATABASE_URL` pointing to a local PostgreSQL test server. The test role needs permission to create disposable databases. The tests exercise API permissions, overlapping Testo imports and recovery after a rejected file. [GitHub Actions checks](https://github.com/tahabazyar/RND-Foodie/actions)
