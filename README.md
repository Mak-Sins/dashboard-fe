# Live Operations Dashboard

Local, read-only dashboard for courier state and order activity from Delivery,
Online Order, and In-Store Order Services. The dashboard runs on the host; it
is not part of Docker Compose. Vite binds to loopback and proxies API requests
to the loopback-published platform ports.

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

## Service implementation order

Complete the Delivery, Online Order, and In-Store Order Service API changes
before implementing this dashboard. Those service changes are independent and
can be completed in any order; the dashboard depends on all three.

## Dashboard data and views

The local Vite server proxies these browser paths to the platform's host ports:

| Dashboard path | Service endpoint |
| --- | --- |
| `/api/delivery/courier/snapshot` | `GET http://127.0.0.1:8083/internal/v1/courier/snapshot` |
| `/api/delivery/dashboard/deliveries` | `GET http://127.0.0.1:8083/internal/v1/dashboard/deliveries` |
| `/api/orders/online/recent` | `GET http://127.0.0.1:8081/api/v1/orders/recent` |
| `/api/orders/in-store/recent` | `GET http://127.0.0.1:8082/api/v1/orders/recent` |

These ports match the localhost bindings in `food-ordering-platform/compose.yaml`.
The recent-order endpoints may include an optional `city` field; order city is
shown only when supplied by an order summary or Delivery activity.

The **Active** view shows pending and assigned deliveries. Courier rows show
the assigned order ID from the courier snapshot, or “No active order.” The
**Finished/Other** view combines completed deliveries and In-Store pickup
orders, deduplicates by order ID, sorts newest activity first, and displays at
most 30 rows.

## Start the dashboard

From `dashboard-fe`:

```powershell
npm ci
npm run dev
```

Open <http://127.0.0.1:5173/>. Keep the Vite process running while using the
dashboard. All four proxied service endpoints above must be reachable for
complete data. Each source refreshes independently; if a service is unavailable,
its status shows the error and last successful refresh while its last successful
data remains visible. After a refresh cycle settles, the dashboard waits one
second before starting the next cycle.

## Verify changes

```powershell
npm test
npm run build
```
