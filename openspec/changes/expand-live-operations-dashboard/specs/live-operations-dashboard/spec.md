# Spec Delta

## Purpose

Shows delivery lifecycle and driver assignments alongside recent order details, so local operators can identify active work, completed work, and order locations.

## ADDED Requirements

### Requirement: Dashboard separates active and finished order activity
The dashboard MUST organize delivery activity into `Active` and `Finished/Other` views using Delivery lifecycle status and in-store fulfillment.

#### Scenario: Active deliveries are displayed
- **WHEN** Delivery Service returns `PENDING` or `ASSIGNED` deliveries
- **THEN** the Active view displays every returned delivery once, including deliveries without a matching recent order summary

#### Scenario: Finished deliveries and pickups are displayed
- **WHEN** Delivery Service returns completed deliveries and the In-Store Order Service returns recent `PICKUP` orders
- **THEN** Finished/Other merges them by `orderId`, sorts deliveries by `completedAt` and pickups by `submittedAt` in descending order with `orderId` as a deterministic tie-breaker, and displays at most 30 rows

#### Scenario: Delivery details match a recent order summary
- **WHEN** a delivery activity record and an Order Service summary have the same `orderId`
- **THEN** the dashboard displays one row enriched with the available summary details and delivery lifecycle data

### Requirement: Driver rows identify their active delivery order
The dashboard MUST display the active assignment's `orderId` on the matching driver's row.

#### Scenario: Driver has an active assignment
- **WHEN** the courier snapshot contains an active assignment for a driver
- **THEN** that driver's row displays the assignment's `orderId`

#### Scenario: Driver has no active assignment
- **WHEN** the courier snapshot contains no active assignment for a driver
- **THEN** that driver's row clearly indicates that no active order is assigned

### Requirement: Order rows show city only when a source provides it
The dashboard MUST display the order's city from its delivery activity record or recent-order summary and MUST NOT infer it from the driver's city.

#### Scenario: City is available
- **WHEN** a delivery record or recent-order summary provides an order city
- **THEN** the order row displays that city

#### Scenario: City is unavailable
- **WHEN** neither source provides an order city
- **THEN** the order row displays a clear unavailable value

### Requirement: Delivery activity failures do not hide other dashboard data
The dashboard MUST track delivery activity freshness independently from the courier snapshot and Order Service sources.

#### Scenario: Delivery activity endpoint is unavailable
- **WHEN** a delivery activity refresh fails
- **THEN** the dashboard retains its last successful activity data, displays its stale or unavailable status, and continues refreshing the other data sources
