# Live Operations Dashboard

Local, read-only dashboard for courier state and recent orders from the Online
and In-Store Order Services. The dashboard runs on the host; it is not part of
Docker Compose. Vite binds to loopback and proxies API requests to the
loopback-published platform ports.

## Requirements

- Node.js and npm (tested with Node.js 24.11.1 and npm 11.6.2).
- Docker Desktop with Docker Compose for the platform services.
- The platform and service repositories checked out as sibling folders, as
  described in the platform repository's README.

## Start the platform services

From `food-ordering-platform`, create and configure the local environment file
if needed, then start the services:

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
docker compose up --build -d --wait
```

Follow the platform README for PostgreSQL provisioning, existing Delivery
installations that need migration, and service readiness checks.

## Start the dashboard

From `dashboard-fe`:

```powershell
npm ci
npm run dev
```

Open <http://127.0.0.1:5173/>. Keep the Vite process running while using the
dashboard. Its proxy forwards courier snapshot requests to port 8083 and recent
order requests to ports 8081 and 8082. The dashboard refreshes after each
request cycle settles, then waits one second before the next cycle. If a
service is unavailable, its status shows the error and last successful refresh;
the last successful data remains visible.

## Verify changes

```powershell
npm test
npm run build
```
