# Design

## Context

See `proposal.md` for motivation and `specs/live-operations-dashboard/spec.md` for required behavior. `dashboard-fe` currently has no application code. Delivery exposes a read-only `GET /internal/v1/courier/snapshot` response with driver state and transition timestamps. Each Order Service currently accepts `POST /api/v1/orders` only; its PostgreSQL `orders` table stores `order_id`, `order_type`, `submitted_at`, and the submitted order as JSONB. The platform Compose file publishes Delivery on host port 8083 and the Order Services on 8081 and 8082, bound to loopback.

## Goals / Non-Goals

**Goals:**

- Keep the dashboard a small local developer tool with no UI framework, extra datastore, or metrics stack.
- Route browser API calls through one same-origin local development server.
- Keep order reads bounded and return summary data rather than full submitted payloads.
- Keep each Order Service change isolated to its own repository and implementation step.

**Non-Goals:**

- Add the dashboard to Docker Compose or create a production hosting path.
- Replace or extend the existing Grafana metrics dashboard.
- Add authentication, order editing, order-status tracking, filtering, or pagination.
- Change Delivery Service or its courier snapshot contract.

## Decisions

- **Use Vite with plain HTML, CSS, and TypeScript.** Vite provides TypeScript transformation and a local development server without imposing a UI framework. Angular or React would add application structure that is not needed for two read-only views. The dashboard runs on the host with `npm run dev`, bound to loopback.
- **Use Vite's development proxy for same-origin API access.** Configure proxy paths for the courier snapshot and each Order Service. Forward them to `http://127.0.0.1:8083`, `http://127.0.0.1:8081`, and `http://127.0.0.1:8082`, respectively. For example, `/api/delivery/courier/snapshot` is rewritten to `/internal/v1/courier/snapshot`; the two order paths forward to `/api/v1/orders/recent`. The browser only calls the Vite origin, avoiding CORS configuration. This proxy is a local development convenience, not a production reverse proxy.
- **Keep temporary order APIs in their owning services.** Add `GET /api/v1/orders/recent` to each Order Service. Query at most 30 records ordered by `submitted_at DESC, order_id ASC`, projecting `order_id`, `order_type`, `submitted_at`, optional `fulfillmentType`, and only product IDs extracted from the JSONB `items`. Do not return `payload` or its hash. V1 orders without a fulfillment type return it as absent. Add a matching `(submitted_at DESC, order_id ASC)` index in each service's migration so repeated recent-order reads do not sort the full table. Keep these changes in separate, sequential service branches.
- **Merge the two bounded order lists in the browser.** Request up to 30 entries from each service, merge and sort by submission time descending, use order ID as a deterministic tie-breaker, and retain the first 30. Display the product IDs compactly and show fulfillment type when present, which distinguishes in-store pickup from delivery.
- **Poll without overlapping requests and isolate failures.** Schedule the next poll after the current fetch cycle settles, update rows in place, and track last-success time/error per data source. A failed order service must not prevent the driver table or the other order list from refreshing. Preserve the last successful data with a visible stale/error indicator rather than clearing it or presenting it as fresh.
- **Format times in the browser.** Use `Intl.DateTimeFormat` with `Europe/Belgrade` and hour/minute fields for the requested timestamps. Use explicit text labels as well as color for driver states; render service-provided values as text rather than HTML.
- **Keep all access local.** Vite listens on loopback and proxies to the loopback-bound Compose ports. The service endpoints are temporary and read-only; do not expose them through a public host binding. Remove the endpoints and proxy configuration when the dashboard is retired.
- **Test the behavior at both boundaries.** Add Order Service tests for response projection, ordering, limits, and read-only behavior. Add frontend tests for merging/sorting, time formatting, independent service failures, and non-overlapping refreshes; verify the proxy with the local Compose services once the endpoints exist.

## Risks / Trade-offs

- **[Risk] Vite's proxy only exists in its development server** → This change is explicitly for local development; any later deployment must define its own static-file host and reverse proxy.
- **[Risk] The two Order Services can be unavailable independently** → Keep each section's last successful data and expose per-service freshness and error state.
- **[Risk] Polling can overlap if a request takes longer than one second** → Schedule each next poll only after the current polling cycle completes.
- **[Risk] Order payloads contain more information than the dashboard needs** → Project only required fields in each service and render dynamic values as text.
- **[Risk] Frequent reads become expensive as order history grows** → Bound each endpoint to 30 rows and index the requested timestamp and tie-break fields.
- **[Risk] The APIs are temporary but could be mistaken for supported public endpoints** → Document their local-only purpose and removal intent; keep host access loopback-bound.

## Migration Plan

No persistent data migration is needed. First initialize the host-run Vite application and configure its proxy. Then implement the recent-order endpoint in the Online Order Service, followed by the In-Store Order Service, each in its own repository and branch. Build the dashboard views and polling against those endpoints, verify the integrated local stack, and document startup. To retire the dashboard, stop the Vite app and remove the temporary endpoint changes in their service repositories.
