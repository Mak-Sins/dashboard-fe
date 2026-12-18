# Proposal

## Why

The current dashboard shows courier state and recent submissions, but not which order a driver is carrying, whether a delivery is pending or complete, or the order's city. A lifecycle view will make live operations easier to understand without changing order processing or the metrics dashboard.

## What Changes

- Add `Active` and `Finished/Other` views to Recent Orders. Active includes pending and assigned deliveries; Finished/Other includes completed deliveries and in-store pickup orders, limited to the latest 30 combined.
- Show the assigned order ID on each driver row and show the order city when available, with an explicit unavailable value when it is not.
- Consume Delivery's dashboard-only activity endpoint and the optional city fields from both Order Service recent-order endpoints.
- Preserve the current local-only dashboard, polling, and per-source stale/error visibility.

## Capabilities

### New Capabilities
- `live-operations-dashboard`: View delivery lifecycle, current driver assignments, and city-aware order summaries.

### Modified Capabilities

None.

## Impact

The dashboard UI and Vite proxy are affected, as are the Delivery, Online Order, and In-Store Order Service APIs specified in their owning repositories. **Apply order:** the three service API changes are independent and may be implemented in any order; apply and integrate this dashboard change only after all three APIs are available. No Docker Compose, Prometheus, or Grafana changes are included.
