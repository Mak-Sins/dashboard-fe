import type {
  ActiveAssignmentSnapshot,
  ActiveDeliverySummary,
  CompletedDeliverySummary,
  DeliveryActivity,
  DriverSnapshot,
  OrderSummary,
} from './dashboardApi.ts'

export interface DataSourceState<T> {
  data: T
  lastSuccessAt: number | null
  error: string | null
}

export interface DriverRow extends DriverSnapshot {
  activeOrderId: string | null
}

export interface LifecycleOrderRow {
  orderId: string
  city: string | null
  status: 'PENDING' | 'ASSIGNED' | 'COMPLETED' | 'PICKUP'
  orderType: string | null
  productIds: string[] | null
  fulfillmentType: string | null
  activityAt: string
}

export function mapDriversToActiveOrders(
  drivers: DriverSnapshot[],
  activeAssignments: ActiveAssignmentSnapshot[],
): DriverRow[] {
  const orderIdsByDriver = new Map<string, string>()
  for (const assignment of activeAssignments) {
    orderIdsByDriver.set(assignment.driverId, assignment.orderId)
  }

  return drivers.map((driver) => ({
    ...driver,
    activeOrderId: orderIdsByDriver.get(driver.driverId) ?? null,
  }))
}

function indexOrderSummaries(orders: OrderSummary[]): Map<string, OrderSummary> {
  const summariesByOrderId = new Map<string, OrderSummary>()
  for (const order of orders) {
    const existing = summariesByOrderId.get(order.orderId)
    if (!existing || (order.source === 'in-store' && existing.source !== 'in-store')) {
      summariesByOrderId.set(order.orderId, order)
    }
  }
  return summariesByOrderId
}

function enrichDeliveryRow(
  delivery: ActiveDeliverySummary | CompletedDeliverySummary,
  summary: OrderSummary | undefined,
): LifecycleOrderRow {
  return {
    orderId: delivery.orderId,
    city: delivery.city ?? summary?.city ?? null,
    status: delivery.status,
    orderType: summary?.orderType ?? null,
    productIds: summary?.productIds ?? null,
    fulfillmentType: summary?.fulfillmentType ?? null,
    activityAt: delivery.status === 'COMPLETED' ? delivery.completedAt : delivery.requestedAt,
  }
}

function pickupRow(summary: OrderSummary): LifecycleOrderRow {
  return {
    orderId: summary.orderId,
    city: summary.city,
    status: 'PICKUP',
    orderType: summary.orderType,
    productIds: summary.productIds,
    fulfillmentType: summary.fulfillmentType,
    activityAt: summary.submittedAt,
  }
}

export function buildActiveOrders(
  activity: DeliveryActivity,
  onlineOrders: OrderSummary[],
  inStoreOrders: OrderSummary[],
): LifecycleOrderRow[] {
  const summariesByOrderId = indexOrderSummaries([...onlineOrders, ...inStoreOrders])
  const rowsByOrderId = new Map<string, LifecycleOrderRow>()
  for (const delivery of activity.activeDeliveries) {
    if (!rowsByOrderId.has(delivery.orderId)) {
      rowsByOrderId.set(
        delivery.orderId,
        enrichDeliveryRow(delivery, summariesByOrderId.get(delivery.orderId)),
      )
    }
  }
  return [...rowsByOrderId.values()]
}

export function buildFinishedOtherOrders(
  activity: DeliveryActivity,
  onlineOrders: OrderSummary[],
  inStoreOrders: OrderSummary[],
): LifecycleOrderRow[] {
  const summariesByOrderId = indexOrderSummaries([...onlineOrders, ...inStoreOrders])
  const rowsByOrderId = new Map<string, LifecycleOrderRow>()

  for (const delivery of activity.recentCompletedDeliveries) {
    const existing = rowsByOrderId.get(delivery.orderId)
    if (!existing || Date.parse(delivery.completedAt) > Date.parse(existing.activityAt)) {
      rowsByOrderId.set(
        delivery.orderId,
        enrichDeliveryRow(delivery, summariesByOrderId.get(delivery.orderId)),
      )
    }
  }

  for (const order of inStoreOrders) {
    if (order.fulfillmentType !== 'PICKUP') {
      continue
    }

    const existing = rowsByOrderId.get(order.orderId)
    if (!existing) {
      rowsByOrderId.set(order.orderId, pickupRow(order))
    } else if (existing.status === 'PICKUP' && Date.parse(order.submittedAt) > Date.parse(existing.activityAt)) {
      rowsByOrderId.set(order.orderId, pickupRow(order))
    }
  }

  return [...rowsByOrderId.values()]
    .sort((a, b) => {
      const activityOrder = Date.parse(b.activityAt) - Date.parse(a.activityAt)
      if (activityOrder !== 0) {
        return activityOrder
      }
      if (a.orderId === b.orderId) {
        return 0
      }
      return a.orderId < b.orderId ? -1 : 1
    })
    .slice(0, 30)
}

export function createDataSourceState<T>(data: T): DataSourceState<T> {
  return {
    data,
    lastSuccessAt: null,
    error: null,
  }
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message.length > 0) {
    return error.message
  }
  if (typeof error === 'string' && error.length > 0) {
    return error
  }
  return 'Unknown error.'
}

export async function refreshDataSource<T>(
  current: DataSourceState<T>,
  load: () => Promise<T>,
  now: () => number = Date.now,
): Promise<DataSourceState<T>> {
  try {
    return {
      data: await load(),
      lastSuccessAt: now(),
      error: null,
    }
  } catch (error) {
    return {
      ...current,
      error: errorMessage(error),
    }
  }
}

export function startPolling(
  refresh: () => Promise<void>,
  intervalMs: number,
  onError: (error: unknown) => void,
): () => void {
  if (!Number.isFinite(intervalMs) || intervalMs < 0) {
    throw new RangeError('Polling interval must be a non-negative number.')
  }

  let stopped = false
  let timer: ReturnType<typeof setTimeout> | undefined

  const run = async (): Promise<void> => {
    try {
      await refresh()
    } catch (error) {
      onError(error)
    } finally {
      if (!stopped) {
        timer = setTimeout(() => {
          void run()
        }, intervalMs)
      }
    }
  }

  void run()

  return () => {
    stopped = true
    if (timer !== undefined) {
      clearTimeout(timer)
    }
  }
}

const localTimeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Belgrade',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

const refreshTimeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Belgrade',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

function requireValidDate(date: Date): Date {
  if (Number.isNaN(date.getTime())) {
    throw new Error('Cannot format an invalid timestamp.')
  }
  return date
}

export function formatLocalTime(timestamp: string): string {
  return localTimeFormatter.format(requireValidDate(new Date(timestamp)))
}

export function formatRefreshTime(timestamp: number): string {
  return refreshTimeFormatter.format(requireValidDate(new Date(timestamp)))
}
