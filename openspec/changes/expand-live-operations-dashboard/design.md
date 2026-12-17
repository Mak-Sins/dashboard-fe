# Design

## Context

See `proposal.md` for motivation and `specs/live-operations-dashboard/spec.md` for the user-visible contract. The dashboard currently polls the courier snapshot and two bounded recent-order endpoints through Vite. The courier snapshot already contains driver assignments, but the dashboard parser only reads drivers. Delivery will add a separate dashboard activity endpoint; each Order Service will add an optional city to its existing summary.

## Goals / Non-Goals

**Goals:**
- Keep the dashboard local, read-only, and on the existing plain TypeScript/Vite stack.
- Keep each API's freshness and failure state independent so one unavailable service does not hide other data.
- Show all active delivery records and a deterministic, bounded finished list.
- Keep simulator communication separate from dashboard presentation needs.

**Non-Goals:**
- Add a production hosting path, Docker Compose service, authentication, order mutation, or metrics integration.
- Change delivery lifecycle behavior or order persistence.
- Infer an order's city from the driver's city.

## Decisions

- Add a Vite proxy route `/api/delivery/dashboard/deliveries` targeting Delivery Service's `/internal/v1/dashboard/deliveries`. Keep the existing courier snapshot route for driver state and active-assignment-to-order mapping; do not extend or replace its simulator-facing contract.
- Parse the activity endpoint into its own data-source state, separate from the courier snapshot and both order sources. This preserves stale data and isolates endpoint failures while the one-second polling cycle continues.
- Build Active rows from Delivery's pending and assigned records. Build Finished/Other from completed delivery records plus in-store summaries whose fulfillment is `PICKUP`. Merge matching delivery and order summaries by `orderId`, prefer Delivery lifecycle fields and city for delivery rows, and retain a delivery row when its order summary is outside the services' recent 30 results. Use the activity timestamp (`completedAt` for completed deliveries, `submittedAt` for pickups) to sort the combined finished list descending, break ties by `orderId`, then cap it at 30.
- Map the courier snapshot's `activeAssignments` by `driverId` to show the assigned `orderId` in the driver table. Display a clear no-active-order value when no assignment matches.
- Render an unavailable placeholder for missing optional order fields, including city; never substitute the driver's city. Keep available existing summary fields such as order ID, order type, product IDs, and fulfillment visible when a matching recent summary supplies them.
- Keep the API changes in their owning service repositories. They can be applied independently; apply the dashboard UI only after Delivery, Online Order, and In-Store Order APIs are deployed. Validate the integrated view against those running local services after unit and build checks.

## Risks / Trade-offs

- **[Risk] An active delivery may be older than an Order Service's 30 recent summaries** → Use Delivery's own fields to keep the row visible and show placeholders only for unavailable enrichment fields.
- **[Risk] Completed deliveries and pickup orders use different timestamps** → Sort each row by its lifecycle activity time and use `orderId` for a deterministic tie-break.
- **[Risk] The new activity endpoint can fail while other sources remain healthy** → Give it independent freshness/error state and retain its last successful data.
- **[Risk] A client could confuse driver city with order city** → Render city only from order or delivery records.

## Migration Plan

First implement and deploy the Delivery activity API and both Order Service city-summary changes, in any order. Then update the dashboard proxy and UI, and verify the combined views with the local stack. No persistent data migration is needed. Roll back the dashboard first if it cannot consume a service response; the additive service APIs can be removed independently without affecting order or delivery processing.
