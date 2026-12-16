# Proposal

## Why

Developers need a simple local view of courier availability and recent orders while exercising the distributed system. The existing Delivery snapshot can supply driver state, but neither Order Service currently exposes recent orders for a dashboard to read.

## What Changes

- Add a host-run Vite development setup in `dashboard-fe` using plain HTML, CSS, and TypeScript, with a development proxy to the local Delivery and Order Service APIs.
- Add temporary, read-only recent-order endpoints to the Online and In-Store Order Services, returning only fields required by the dashboard.
- Add a dashboard showing driver state and the latest 30 orders across both Order Services, including product IDs and available fulfillment type, polling once per second and displaying readable times and service errors.
- Keep the dashboard separate from the Prometheus/Grafana metrics dashboard and do not add it to Docker Compose.

## Capabilities

### New Capabilities

- `live-operations-dashboard`: View current courier state and recent order submissions in a local dashboard.

### Modified Capabilities

None.

## Impact

The `dashboard-fe`, `online-order-service`, and `in-store-order-service` repositories are affected. The dashboard will reuse Delivery Service's read-only courier snapshot endpoint and the existing host-published service ports in the platform Compose setup; no Delivery or platform Compose change is required. The order-list endpoints are temporary local-development APIs and are intended to be removed when the dashboard is no longer needed. Prometheus/Grafana observability remains out of scope.
