# Tasks

## 1. Service data integration

- [x] 1.1 Add the Vite proxy and response parsing for Delivery activity, including optional `city` in both order summaries; verify each response shape and the proxy targets with focused tests or local HTTP stubs.

## 2. Dashboard lifecycle views

- [x] 2.1 Map courier snapshot `activeAssignments` to driver rows and show each assigned `orderId` or a clear no-active-order value; verify matching and unassigned drivers with focused tests.
- [x] 2.2 Build Active from all pending/assigned deliveries and Finished/Other from completed deliveries plus in-store pickups; deduplicate by `orderId`, enrich matching rows, display city only from order/delivery data, sort deterministically, and cap Finished/Other at 30; verify missing summaries, duplicate IDs, ties, city fallback, and the 30-row limit with focused tests.
- [x] 2.3 Track Delivery activity freshness independently and retain its last successful data on failure while other sources continue refreshing; verify independent errors and stale-data behavior with dashboard tests.

## 3. Documentation and integrated verification

- [ ] 3.1 Update the dashboard README with the required service APIs, the Active/Finished/Other behavior, and the service-before-dashboard implementation order; verify the documented local startup and proxy paths are accurate.
- [ ] 3.2 With the three service API changes available, verify the local dashboard proxy, driver order IDs, city display, lifecycle tabs, 30-row Finished/Other limit, and isolated service failures; run `npm test` and `npm run build`.

## Workflow follow-up

- Complete the Delivery, Online Order, and In-Store Order Service API changes before starting this dashboard change. Those three backend changes are independent of one another; the dashboard is the dependent final step.
