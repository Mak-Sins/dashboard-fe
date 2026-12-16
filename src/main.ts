import './style.css'
import {
  createDataSourceState,
  formatLocalTime,
  formatRefreshTime,
  refreshDataSource,
  startPolling,
  type DataSourceState,
} from './dashboardLogic.ts'

interface DriverSnapshot {
  driverId: string
  city: string
  state: 'RED' | 'GREEN' | 'YELLOW'
  stateChangedAt: string
  nextTransitionAt: string | null
}

interface CourierSnapshot {
  drivers: DriverSnapshot[]
}

type OrderSource = 'online' | 'in-store'

interface OrderSummary {
  orderId: string
  orderType: string
  submittedAt: string
  productIds: string[]
  fulfillmentType: string | null
  source: OrderSource
}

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
        <p id="delivery-status" class="source-status" aria-live="off">
          Delivery: waiting for the first successful refresh.
        </p>
      </div>
      <div class="table-scroll">
        <table class="driver-table">
          <caption class="visually-hidden">Current courier status</caption>
          <thead>
            <tr>
              <th scope="col">Driver</th>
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
        <div class="source-status-list" aria-label="Recent-order source freshness">
          <p id="online-orders-status" class="source-status" aria-live="off">
            Online Order Service: waiting for the first successful refresh.
          </p>
          <p id="in-store-orders-status" class="source-status" aria-live="off">
            In-Store Order Service: waiting for the first successful refresh.
          </p>
        </div>
      </div>
      <div class="table-scroll">
        <table class="order-table">
          <caption class="visually-hidden">Latest orders from the Online and In-Store Order Services</caption>
          <thead>
            <tr>
              <th scope="col">Order ID</th>
              <th scope="col">Order type</th>
              <th scope="col">Product IDs</th>
              <th scope="col">Fulfillment</th>
              <th scope="col">Submitted</th>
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

const deliveryStatus = requireElement(
  app.querySelector<HTMLParagraphElement>('#delivery-status'),
  'Dashboard Delivery status element was not found.',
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

let deliveryState = createDataSourceState<DriverSnapshot[]>([])
let onlineOrdersState = createDataSourceState<OrderSummary[]>([])
let inStoreOrdersState = createDataSourceState<OrderSummary[]>([])

const stateClassNames: Record<DriverSnapshot['state'], string> = {
  RED: 'state-badge--red',
  GREEN: 'state-badge--green',
  YELLOW: 'state-badge--yellow',
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`Courier snapshot contains an invalid ${field}.`)
  }
  return value
}

function requireTimestamp(value: unknown, field: string): string {
  const timestamp = requireString(value, field)
  if (Number.isNaN(Date.parse(timestamp))) {
    throw new Error(`Courier snapshot contains an invalid ${field}.`)
  }
  return timestamp
}

function parseDriver(value: unknown, index: number): DriverSnapshot {
  if (!isRecord(value)) {
    throw new Error(`Courier snapshot driver ${index + 1} is invalid.`)
  }

  const state = value.state
  if (state !== 'RED' && state !== 'GREEN' && state !== 'YELLOW') {
    throw new Error(`Courier snapshot driver ${index + 1} has an unsupported state.`)
  }

  const nextTransitionAt = value.nextTransitionAt
  if (nextTransitionAt !== null && nextTransitionAt !== undefined && typeof nextTransitionAt !== 'string') {
    throw new Error(`Courier snapshot driver ${index + 1} has an invalid nextTransitionAt.`)
  }

  return {
    driverId: requireString(value.driverId, `driverId for driver ${index + 1}`),
    city: requireString(value.city, `city for driver ${index + 1}`),
    state,
    stateChangedAt: requireTimestamp(value.stateChangedAt, `stateChangedAt for driver ${index + 1}`),
    nextTransitionAt: nextTransitionAt == null
      ? null
      : requireTimestamp(nextTransitionAt, `nextTransitionAt for driver ${index + 1}`),
  }
}

function parseCourierSnapshot(value: unknown): CourierSnapshot {
  if (!isRecord(value) || !Array.isArray(value.drivers)) {
    throw new Error('Courier snapshot has an invalid response shape.')
  }

  return { drivers: value.drivers.map(parseDriver) }
}

function requireOrderString(value: unknown, field: string, serviceName: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`${serviceName} returned an invalid ${field}.`)
  }
  return value
}

function parseOrderSummary(
  value: unknown,
  index: number,
  serviceName: string,
  source: OrderSource,
): OrderSummary {
  if (!isRecord(value)) {
    throw new Error(`${serviceName} order ${index + 1} is invalid.`)
  }

  const productIds: string[] = []
  if (!Array.isArray(value.productIds)) {
    throw new Error(`${serviceName} order ${index + 1} has invalid product IDs.`)
  }
  for (const productId of value.productIds) {
    if (typeof productId !== 'string' || productId.length === 0) {
      throw new Error(`${serviceName} order ${index + 1} has invalid product IDs.`)
    }
    productIds.push(productId)
  }

  const rawFulfillmentType = value.fulfillmentType
  let fulfillmentType: string | null = null
  if (rawFulfillmentType != null) {
    fulfillmentType = requireOrderString(
      rawFulfillmentType,
      `fulfillmentType for order ${index + 1}`,
      serviceName,
    )
  }

  const submittedAt = requireOrderString(value.submittedAt, `submittedAt for order ${index + 1}`, serviceName)
  if (Number.isNaN(Date.parse(submittedAt))) {
    throw new Error(`${serviceName} order ${index + 1} has an invalid submittedAt.`)
  }

  return {
    orderId: requireOrderString(value.orderId, `orderId for order ${index + 1}`, serviceName),
    orderType: requireOrderString(value.orderType, `orderType for order ${index + 1}`, serviceName),
    submittedAt,
    productIds,
    fulfillmentType,
    source,
  }
}

function parseRecentOrders(value: unknown, serviceName: string, source: OrderSource): OrderSummary[] {
  if (!Array.isArray(value)) {
    throw new Error(`${serviceName} returned an invalid recent-orders response.`)
  }
  return value.map((order, index) => parseOrderSummary(order, index, serviceName, source))
}

function compareOrders(a: OrderSummary, b: OrderSummary): number {
  const submittedAtOrder = Date.parse(b.submittedAt) - Date.parse(a.submittedAt)
  if (submittedAtOrder !== 0) {
    return submittedAtOrder
  }
  if (a.orderId !== b.orderId) {
    return a.orderId < b.orderId ? -1 : 1
  }
  if (a.source === b.source) {
    return 0
  }
  return a.source === 'online' ? -1 : 1
}

function mergeRecentOrders(onlineOrders: OrderSummary[], inStoreOrders: OrderSummary[]): OrderSummary[] {
  return [...onlineOrders, ...inStoreOrders]
    .sort(compareOrders)
    .slice(0, 30)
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

function renderDrivers(drivers: DriverSnapshot[], emptyMessage: string): void {
  driverRows.replaceChildren()

  if (drivers.length === 0) {
    const row = document.createElement('tr')
    const cell = createTextCell(emptyMessage)
    cell.colSpan = 5
    cell.className = 'table-message'
    row.append(cell)
    driverRows.append(row)
    return
  }

  for (const driver of drivers) {
    const row = document.createElement('tr')
    row.append(
      createTextCell(driver.driverId),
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

function renderOrders(orders: OrderSummary[], emptyMessage: string): void {
  orderRows.replaceChildren()

  if (orders.length === 0) {
    const row = document.createElement('tr')
    const cell = createTextCell(emptyMessage)
    cell.colSpan = 5
    cell.className = 'table-message'
    row.append(cell)
    orderRows.append(row)
    return
  }

  for (const order of orders) {
    const row = document.createElement('tr')
    row.append(
      createTextCell(order.orderId),
      createTextCell(order.orderType),
      createTextCell(order.productIds.length > 0 ? order.productIds.join(', ') : 'No products'),
      createTextCell(order.fulfillmentType ?? 'Not specified'),
      createTimeCell(order.submittedAt),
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
  const orders = mergeRecentOrders(onlineOrdersState.data, inStoreOrdersState.data)
  const notLoaded = []
  if (onlineOrdersState.lastSuccessAt === null) {
    notLoaded.push('Online Order Service')
  }
  if (inStoreOrdersState.lastSuccessAt === null) {
    notLoaded.push('In-Store Order Service')
  }
  const emptyMessage = notLoaded.length === 0
    ? 'No recent orders.'
    : `No order data loaded yet from ${notLoaded.join(' and ')}.`
  renderOrders(orders, emptyMessage)
}

async function refreshDelivery(): Promise<void> {
  deliveryState = await refreshDataSource(deliveryState, async () => {
    const response = await fetch('/api/delivery/courier/snapshot')
    if (!response.ok) {
      throw new Error(`Delivery service returned HTTP ${response.status}.`)
    }
    return parseCourierSnapshot(await response.json()).drivers
  })

  renderSourceStatus(deliveryStatus, 'Delivery', deliveryState)
  const emptyMessage = deliveryState.lastSuccessAt === null
    ? 'No driver data loaded yet.'
    : 'No drivers in the courier snapshot.'
  renderDrivers(deliveryState.data, emptyMessage)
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
    refreshOnlineOrders(),
    refreshInStoreOrders(),
  ])
}

const stopPolling = startPolling(refreshDashboard, 1000, (error) => {
  console.error('Unexpected dashboard refresh failure.', error)
})

window.addEventListener('pagehide', stopPolling, { once: true })
