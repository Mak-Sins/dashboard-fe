import './style.css'
import {
  createDataSourceState,
  buildActiveOrders,
  buildFinishedOtherOrders,
  formatLocalTime,
  formatRefreshTime,
  mapDriversToActiveOrders,
  refreshDataSource,
  startPolling,
  type DataSourceState,
} from './dashboardLogic.ts'
import {
  parseDeliveryActivity,
  parseCourierSnapshot,
  parseRecentOrders,
  type OrderSource,
  type OrderSummary,
  type DeliveryActivity,
} from './dashboardApi.ts'
import type { DriverRow, LifecycleOrderRow } from './dashboardLogic.ts'

const app = document.querySelector<HTMLDivElement>('#app')

if (!app) {
  throw new Error('Dashboard root element was not found.')
}

app.innerHTML = `
  <header class="page-header">
    <div class="page-header__inner">
      <p class="eyebrow">Food Ordering Platform</p>
      <h1>Live operations</h1>
      <p class="page-header__description">Courier availability and recent order submissions.</p>
    </div>
  </header>
  <main class="dashboard">
    <section class="panel" aria-labelledby="drivers-heading">
      <div class="panel__heading">
        <div>
          <p class="eyebrow eyebrow--dark">Delivery</p>
          <h2 id="drivers-heading">Courier status</h2>
        </div>
        <p id="courier-snapshot-status" class="source-status" aria-live="off">
          Courier snapshot: waiting for the first successful refresh.
        </p>
      </div>
      <div class="table-scroll">
        <table class="driver-table">
          <caption class="visually-hidden">Current courier status</caption>
          <thead>
            <tr>
              <th scope="col">Driver</th>
              <th scope="col">Active order</th>
              <th scope="col">City</th>
              <th scope="col">State</th>
              <th scope="col">State changed</th>
              <th scope="col">Next transition</th>
            </tr>
          </thead>
          <tbody id="driver-rows"></tbody>
        </table>
      </div>
    </section>
    <section class="panel" aria-labelledby="orders-heading">
      <div class="panel__heading">
        <div>
          <p class="eyebrow eyebrow--dark">Orders</p>
          <h2 id="orders-heading">Recent orders</h2>
        </div>
        <div class="source-status-list" aria-label="Order and Delivery activity source freshness">
          <p id="delivery-activity-status" class="source-status" aria-live="off">
            Delivery activity: waiting for the first successful refresh.
          </p>
          <p id="online-orders-status" class="source-status" aria-live="off">
            Online Order Service: waiting for the first successful refresh.
          </p>
          <p id="in-store-orders-status" class="source-status" aria-live="off">
            In-Store Order Service: waiting for the first successful refresh.
          </p>
        </div>
      </div>
      <div class="order-tabs" role="group" aria-label="Recent order views">
        <button id="active-orders-button" class="order-tab" type="button" aria-pressed="true">Active</button>
        <button id="finished-orders-button" class="order-tab" type="button" aria-pressed="false">Finished/Other</button>
      </div>
      <div class="table-scroll">
        <table class="order-table">
          <caption class="visually-hidden">Orders in the selected lifecycle view</caption>
          <thead>
            <tr>
              <th scope="col">Order ID</th>
              <th scope="col">City</th>
              <th scope="col">Status</th>
              <th scope="col">Order type</th>
              <th scope="col">Product IDs</th>
              <th scope="col">Fulfillment</th>
              <th scope="col">Activity time</th>
            </tr>
          </thead>
          <tbody id="order-rows"></tbody>
        </table>
      </div>
    </section>
  </main>
`

function requireElement<T extends Element>(element: T | null, message: string): T {
  if (!element) {
    throw new Error(message)
  }
  return element
}

const courierSnapshotStatus = requireElement(
  app.querySelector<HTMLParagraphElement>('#courier-snapshot-status'),
  'Dashboard courier snapshot status element was not found.',
)
const deliveryActivityStatus = requireElement(
  app.querySelector<HTMLParagraphElement>('#delivery-activity-status'),
  'Dashboard Delivery activity status element was not found.',
)
const driverRows = requireElement(
  app.querySelector<HTMLTableSectionElement>('#driver-rows'),
  'Dashboard driver table body was not found.',
)
const onlineOrdersStatus = requireElement(
  app.querySelector<HTMLParagraphElement>('#online-orders-status'),
  'Dashboard Online Order Service status element was not found.',
)
const inStoreOrdersStatus = requireElement(
  app.querySelector<HTMLParagraphElement>('#in-store-orders-status'),
  'Dashboard In-Store Order Service status element was not found.',
)
const orderRows = requireElement(
  app.querySelector<HTMLTableSectionElement>('#order-rows'),
  'Dashboard order table body was not found.',
)
const activeOrdersButton = requireElement(
  app.querySelector<HTMLButtonElement>('#active-orders-button'),
  'Dashboard Active orders button was not found.',
)
const finishedOrdersButton = requireElement(
  app.querySelector<HTMLButtonElement>('#finished-orders-button'),
  'Dashboard Finished/Other orders button was not found.',
)

let deliveryState = createDataSourceState<DriverRow[]>([])
let deliveryActivityState = createDataSourceState<DeliveryActivity>({
  activeDeliveries: [],
  recentCompletedDeliveries: [],
})
let onlineOrdersState = createDataSourceState<OrderSummary[]>([])
let inStoreOrdersState = createDataSourceState<OrderSummary[]>([])
let selectedOrderView: 'active' | 'finished' = 'active'

const stateClassNames: Record<DriverRow['state'], string> = {
  RED: 'state-badge--red',
  GREEN: 'state-badge--green',
  YELLOW: 'state-badge--yellow',
}

function createTextCell(value: string): HTMLTableCellElement {
  const cell = document.createElement('td')
  cell.textContent = value
  return cell
}

function createTimeCell(timestamp: string): HTMLTableCellElement {
  const cell = document.createElement('td')
  const time = document.createElement('time')
  time.dateTime = timestamp
  time.textContent = formatLocalTime(timestamp)
  cell.append(time)
  return cell
}

function renderDrivers(drivers: DriverRow[], emptyMessage: string): void {
  driverRows.replaceChildren()

  if (drivers.length === 0) {
    const row = document.createElement('tr')
    const cell = createTextCell(emptyMessage)
    cell.colSpan = 6
    cell.className = 'table-message'
    row.append(cell)
    driverRows.append(row)
    return
  }

  for (const driver of drivers) {
    const row = document.createElement('tr')
    row.append(
      createTextCell(driver.driverId),
      createTextCell(driver.activeOrderId ?? 'No active order'),
      createTextCell(driver.city),
    )

    const stateCell = document.createElement('td')
    const stateBadge = document.createElement('span')
    stateBadge.className = `state-badge ${stateClassNames[driver.state]}`
    stateBadge.textContent = driver.state
    stateCell.append(stateBadge)
    row.append(stateCell, createTimeCell(driver.stateChangedAt))

    if (driver.nextTransitionAt) {
      row.append(createTimeCell(driver.nextTransitionAt))
    } else {
      const nextTransitionCell = createTextCell('No next transition scheduled')
      nextTransitionCell.className = 'muted'
      row.append(nextTransitionCell)
    }

    driverRows.append(row)
  }
}

function renderOrders(orders: LifecycleOrderRow[], emptyMessage: string): void {
  orderRows.replaceChildren()

  if (orders.length === 0) {
    const row = document.createElement('tr')
    const cell = createTextCell(emptyMessage)
    cell.colSpan = 7
    cell.className = 'table-message'
    row.append(cell)
    orderRows.append(row)
    return
  }

  for (const order of orders) {
    const row = document.createElement('tr')
    row.append(
      createTextCell(order.orderId),
      createTextCell(order.city ?? 'Unavailable'),
      createTextCell(order.status),
      createTextCell(order.orderType ?? 'Unavailable'),
      createTextCell(order.productIds === null
        ? 'Unavailable'
        : order.productIds.length > 0
          ? order.productIds.join(', ')
          : 'No products'),
      createTextCell(order.fulfillmentType ?? 'Unavailable'),
      createTimeCell(order.activityAt),
    )
    orderRows.append(row)
  }
}

async function fetchRecentOrders(
  endpoint: string,
  serviceName: string,
  source: OrderSource,
): Promise<OrderSummary[]> {
  const response = await fetch(endpoint)
  if (!response.ok) {
    throw new Error(`${serviceName} returned HTTP ${response.status}.`)
  }
  return parseRecentOrders(await response.json(), serviceName, source)
}

function renderSourceStatus<T>(
  element: HTMLParagraphElement,
  sourceName: string,
  state: DataSourceState<T>,
): void {
  if (state.error) {
    element.textContent = state.lastSuccessAt === null
      ? `${sourceName}: unavailable; no successful refresh yet; ${state.error}`
      : `${sourceName}: stale; last successful refresh ${formatRefreshTime(state.lastSuccessAt)}; ${state.error}`
    element.className = 'source-status source-status--error'
    return
  }

  element.textContent = state.lastSuccessAt === null
    ? `${sourceName}: waiting for the first successful refresh.`
    : `${sourceName}: updated ${formatRefreshTime(state.lastSuccessAt)}`
  element.className = 'source-status'
}

function renderCombinedOrders(): void {
  const orders = selectedOrderView === 'active'
    ? buildActiveOrders(deliveryActivityState.data, onlineOrdersState.data, inStoreOrdersState.data)
    : buildFinishedOtherOrders(deliveryActivityState.data, onlineOrdersState.data, inStoreOrdersState.data)
  const emptyMessage = selectedOrderView === 'active'
    ? 'No active deliveries.'
    : 'No completed deliveries or pickups.'
  renderOrders(orders, emptyMessage)
}

activeOrdersButton.addEventListener('click', () => {
  selectedOrderView = 'active'
  activeOrdersButton.setAttribute('aria-pressed', 'true')
  finishedOrdersButton.setAttribute('aria-pressed', 'false')
  renderCombinedOrders()
})

finishedOrdersButton.addEventListener('click', () => {
  selectedOrderView = 'finished'
  activeOrdersButton.setAttribute('aria-pressed', 'false')
  finishedOrdersButton.setAttribute('aria-pressed', 'true')
  renderCombinedOrders()
})

async function refreshDelivery(): Promise<void> {
  deliveryState = await refreshDataSource(deliveryState, async () => {
    const response = await fetch('/api/delivery/courier/snapshot')
    if (!response.ok) {
      throw new Error(`Delivery service returned HTTP ${response.status}.`)
    }
    const snapshot = parseCourierSnapshot(await response.json())
    return mapDriversToActiveOrders(snapshot.drivers, snapshot.activeAssignments)
  })

  renderSourceStatus(courierSnapshotStatus, 'Courier snapshot', deliveryState)
  const emptyMessage = deliveryState.lastSuccessAt === null
    ? 'No driver data loaded yet.'
    : 'No drivers in the courier snapshot.'
  renderDrivers(deliveryState.data, emptyMessage)
}

async function refreshDeliveryActivity(): Promise<void> {
  deliveryActivityState = await refreshDataSource(deliveryActivityState, async () => {
    const response = await fetch('/api/delivery/dashboard/deliveries')
    if (!response.ok) {
      throw new Error(`Delivery activity service returned HTTP ${response.status}.`)
    }
    return parseDeliveryActivity(await response.json())
  })

  renderSourceStatus(deliveryActivityStatus, 'Delivery activity', deliveryActivityState)
  renderCombinedOrders()
}

async function refreshOnlineOrders(): Promise<void> {
  onlineOrdersState = await refreshDataSource(
    onlineOrdersState,
    () => fetchRecentOrders('/api/orders/online/recent', 'Online Order Service', 'online'),
  )
  renderSourceStatus(onlineOrdersStatus, 'Online Order Service', onlineOrdersState)
  renderCombinedOrders()
}

async function refreshInStoreOrders(): Promise<void> {
  inStoreOrdersState = await refreshDataSource(
    inStoreOrdersState,
    () => fetchRecentOrders('/api/orders/in-store/recent', 'In-Store Order Service', 'in-store'),
  )
  renderSourceStatus(inStoreOrdersStatus, 'In-Store Order Service', inStoreOrdersState)
  renderCombinedOrders()
}

async function refreshDashboard(): Promise<void> {
  await Promise.all([
    refreshDelivery(),
    refreshDeliveryActivity(),
    refreshOnlineOrders(),
    refreshInStoreOrders(),
  ])
}

const stopPolling = startPolling(refreshDashboard, 1000, (error) => {
  console.error('Unexpected dashboard refresh failure.', error)
})

window.addEventListener('pagehide', stopPolling, { once: true })
