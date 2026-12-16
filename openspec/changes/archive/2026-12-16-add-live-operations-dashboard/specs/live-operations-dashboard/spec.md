# Spec Delta

## Purpose

Provides developers with a local, read-only view of courier availability and recent persisted orders while exercising the food-ordering system.

## ADDED Requirements

### Requirement: Dashboard displays the current courier snapshot
The dashboard MUST display each driver's ID, city, state, state-change time, and next transition time using the current Delivery Service snapshot.

#### Scenario: Courier snapshot is available
- **WHEN** the dashboard retrieves a courier snapshot
- **THEN** it displays the snapshot's drivers and requested fields, with the state shown as a color-coded label that also includes its text value

#### Scenario: Driver has no next transition scheduled
- **WHEN** a driver's `nextTransitionAt` value is absent
- **THEN** the dashboard clearly indicates that no next transition is scheduled

### Requirement: Order Services expose bounded recent-order summaries
The Online and In-Store Order Services MUST provide read-only recent-order endpoints returning at most 30 orders with only the order ID, order type, submission time, fulfillment type when present, and product IDs.

#### Scenario: Recent orders are requested from either service
- **WHEN** the dashboard requests recent orders from an Order Service
- **THEN** that service returns no more than 30 orders ordered by `submittedAt` descending, with a deterministic order-ID tie-break

#### Scenario: Order summary omits full payload
- **WHEN** an Order Service returns a recent-order summary
- **THEN** the response contains the specified summary fields and does not expose the complete submitted payload

#### Scenario: Recent-order request cannot modify orders
- **WHEN** a dashboard client requests recent orders
- **THEN** the request only reads persisted data and does not change order state

### Requirement: Dashboard displays the latest orders across both services
The dashboard MUST combine summaries from both Order Services and show the 30 most recent orders overall without exposing full order payloads.

#### Scenario: Both services return recent orders
- **WHEN** the dashboard receives recent-order summaries from both services
- **THEN** it merges and sorts them by submission time descending and displays at most 30 rows with order ID, order type, product IDs, submission time, and fulfillment type when present

#### Scenario: No orders have been persisted
- **WHEN** both Order Services return no recent orders
- **THEN** the dashboard displays a clear empty state

### Requirement: Dashboard refreshes and reports data freshness
The dashboard MUST refresh driver and order data once per second without overlapping refresh requests, and MUST make service failures and stale data visible.

#### Scenario: Scheduled refresh succeeds
- **WHEN** a scheduled refresh completes successfully
- **THEN** the dashboard updates existing rows, records the latest successful refresh time, and does not append duplicate rows

#### Scenario: One service is unavailable
- **WHEN** a request to one data source fails
- **THEN** the dashboard indicates which data source failed and when its data was last updated, while continuing to refresh data from available sources

### Requirement: Dashboard formats timestamps for local operators
The dashboard MUST display driver state-change, next-transition, and order-submission times as hours and minutes in the Europe/Belgrade time zone.

#### Scenario: Timestamp is displayed
- **WHEN** the dashboard displays a timestamp returned by a service
- **THEN** it renders the timestamp in `HH:mm` format using the Europe/Belgrade time zone

### Requirement: Dashboard and temporary endpoints remain local and read-only
The dashboard and its temporary recent-order endpoints MUST be limited to local development use and MUST NOT expose order data through a publicly bound host interface.

#### Scenario: Developer opens the local dashboard
- **WHEN** the dashboard is started for local development
- **THEN** it is accessible on the developer's machine through loopback

#### Scenario: External host attempts to access the dashboard
- **WHEN** a client outside the developer's machine attempts to access the dashboard or its proxied order summaries
- **THEN** the services do not expose the dashboard data through a publicly bound host interface
