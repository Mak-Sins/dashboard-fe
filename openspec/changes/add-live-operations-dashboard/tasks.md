# Tasks

## 1. Vite App and Local Proxy

- [x] 1.1 Scaffold `dashboard-fe` as a plain HTML/CSS/TypeScript Vite application with reproducible npm scripts and loopback-only development binding; verify dependency installation, production build, and local page startup.
- [x] 1.2 Configure same-origin proxy routes for the Delivery snapshot and both recent-order endpoints to host ports 8083, 8081, and 8082; verify the live courier snapshot is returned through the proxy and order routes reach their intended targets using local HTTP stubs.

## 2. Online Order Service Recent-Order Endpoint

- [ ] 2.1 Add a read-only `GET /api/v1/orders/recent` endpoint capped at 30 results, projecting only order ID, order type, submission time, optional fulfillment type, and product IDs; add the `(submitted_at DESC, order_id ASC)` index and update the service README to mark the endpoint temporary/local-only; verify projection, ordering, limit, read-only behavior, and index migration with `OrderControllerTests` and `OrderPersistenceIntegrationTests`.

## 3. In-Store Order Service Recent-Order Endpoint

- [ ] 3.1 Add a read-only `GET /api/v1/orders/recent` endpoint capped at 30 results, projecting only order ID, order type, submission time, optional fulfillment type, and product IDs; add the `(submitted_at DESC, order_id ASC)` index and update the service README to mark the endpoint temporary/local-only; verify projection, ordering, limit, read-only behavior, and index migration with `OrderControllerTests` and `OrderPersistenceIntegrationTests`.

## 4. Dashboard Views and Refresh

- [ ] 4.1 Build the driver table from the proxied courier snapshot with ID, city, state-change time, next-transition time, readable empty transition values, and text-plus-color state labels; verify each state and timestamp renders correctly.
- [ ] 4.2 Build the order table by merging both bounded service responses, sorting by submission time with a deterministic tie-break, and displaying the latest 30 with IDs, order types, product IDs, optional fulfillment types, and submission times; verify mixed-source ordering, ties, empty results, and the 30-row cap.
- [ ] 4.3 Implement one-second polling without overlapping requests, per-source last-success/error indicators, and stale-data behavior; add focused frontend tests for polling, ordering, and time formatting, and document local setup/startup in `dashboard-fe/README.md`; verify frontend tests and the Vite production build pass.

## 5. Local Stack Verification

- [ ] 5.1 Start the platform services with Docker Compose and the dashboard on the host; verify the dashboard loads through the Vite proxy without CORS errors, refreshes the driver and combined order views, stays limited to 30 orders, and reports a stopped service without hiding other sources' data.
