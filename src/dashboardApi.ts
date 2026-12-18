export interface DriverSnapshot {
  driverId: string
  city: string
  state: 'RED' | 'GREEN' | 'YELLOW'
  stateChangedAt: string
  nextTransitionAt: string | null
}

export interface CourierSnapshot {
  drivers: DriverSnapshot[]
  activeAssignments: ActiveAssignmentSnapshot[]
}

export interface ActiveAssignmentSnapshot {
  assignmentId: string
  orderId: string
  driverId: string
  completionDueAt: string
}

export type OrderSource = 'online' | 'in-store'

export interface OrderSummary {
  orderId: string
  orderType: string
  submittedAt: string
  productIds: string[]
  fulfillmentType: string | null
  city: string | null
  source: OrderSource
}

export interface ActiveDeliverySummary {
  orderId: string
  city: string
  status: 'PENDING' | 'ASSIGNED'
  requestedAt: string
  assignedAt: string | null
  assignedDriverId: string | null
}

export interface CompletedDeliverySummary {
  orderId: string
  city: string
  status: 'COMPLETED'
  requestedAt: string
  assignedAt: string
  assignedDriverId: string
  completedAt: string
}

export interface DeliveryActivity {
  activeDeliveries: ActiveDeliverySummary[]
  recentCompletedDeliveries: CompletedDeliverySummary[]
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

function parseActiveAssignment(value: unknown, index: number): ActiveAssignmentSnapshot {
  if (!isRecord(value)) {
    throw new Error(`Courier snapshot active assignment ${index + 1} is invalid.`)
  }

  return {
    assignmentId: requireString(value.assignmentId, `assignmentId for active assignment ${index + 1}`),
    orderId: requireString(value.orderId, `orderId for active assignment ${index + 1}`),
    driverId: requireString(value.driverId, `driverId for active assignment ${index + 1}`),
    completionDueAt: requireTimestamp(value.completionDueAt, `completionDueAt for active assignment ${index + 1}`),
  }
}

export function parseCourierSnapshot(value: unknown): CourierSnapshot {
  if (!isRecord(value) || !Array.isArray(value.drivers) || !Array.isArray(value.activeAssignments)) {
    throw new Error('Courier snapshot has an invalid response shape.')
  }

  return {
    drivers: value.drivers.map(parseDriver),
    activeAssignments: value.activeAssignments.map(parseActiveAssignment),
  }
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

  const rawCity = value.city
  const city = rawCity == null
    ? null
    : requireOrderString(rawCity, `city for order ${index + 1}`, serviceName)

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
    city,
    source,
  }
}

export function parseRecentOrders(value: unknown, serviceName: string, source: OrderSource): OrderSummary[] {
  if (!Array.isArray(value)) {
    throw new Error(`${serviceName} returned an invalid recent-orders response.`)
  }
  return value.map((order, index) => parseOrderSummary(order, index, serviceName, source))
}

function requireDeliveryString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`Delivery activity contains an invalid ${field}.`)
  }
  return value
}

function requireDeliveryTimestamp(value: unknown, field: string): string {
  const timestamp = requireDeliveryString(value, field)
  if (Number.isNaN(Date.parse(timestamp))) {
    throw new Error(`Delivery activity contains an invalid ${field}.`)
  }
  return timestamp
}

function parseNullableDeliveryTimestamp(value: unknown, field: string): string | null {
  return value == null ? null : requireDeliveryTimestamp(value, field)
}

function parseNullableDeliveryString(value: unknown, field: string): string | null {
  return value == null ? null : requireDeliveryString(value, field)
}

function parseActiveDelivery(value: unknown, index: number): ActiveDeliverySummary {
  if (!isRecord(value)) {
    throw new Error(`Delivery activity record ${index + 1} is invalid.`)
  }

  const status = value.status
  if (status !== 'PENDING' && status !== 'ASSIGNED') {
    throw new Error(`Delivery activity record ${index + 1} has an unsupported active status.`)
  }

  const assignedAt = parseNullableDeliveryTimestamp(value.assignedAt, `assignedAt for record ${index + 1}`)
  const assignedDriverId = parseNullableDeliveryString(
    value.assignedDriverId,
    `assignedDriverId for record ${index + 1}`,
  )
  if ((status === 'PENDING' && (assignedAt !== null || assignedDriverId !== null))
    || (status === 'ASSIGNED' && (assignedAt === null || assignedDriverId === null))) {
    throw new Error(`Delivery activity record ${index + 1} has inconsistent assignment fields.`)
  }

  return {
    orderId: requireDeliveryString(value.orderId, `orderId for record ${index + 1}`),
    city: requireDeliveryString(value.city, `city for record ${index + 1}`),
    status,
    requestedAt: requireDeliveryTimestamp(value.requestedAt, `requestedAt for record ${index + 1}`),
    assignedAt,
    assignedDriverId,
  }
}

function parseCompletedDelivery(value: unknown, index: number): CompletedDeliverySummary {
  if (!isRecord(value) || value.status !== 'COMPLETED') {
    throw new Error(`Delivery activity completed record ${index + 1} is invalid.`)
  }

  const assignedAt = requireDeliveryTimestamp(value.assignedAt, `assignedAt for record ${index + 1}`)
  const assignedDriverId = requireDeliveryString(value.assignedDriverId, `assignedDriverId for record ${index + 1}`)
  return {
    orderId: requireDeliveryString(value.orderId, `orderId for record ${index + 1}`),
    city: requireDeliveryString(value.city, `city for record ${index + 1}`),
    status: 'COMPLETED',
    requestedAt: requireDeliveryTimestamp(value.requestedAt, `requestedAt for record ${index + 1}`),
    assignedAt,
    assignedDriverId,
    completedAt: requireDeliveryTimestamp(value.completedAt, `completedAt for record ${index + 1}`),
  }
}

export function parseDeliveryActivity(value: unknown): DeliveryActivity {
  if (!isRecord(value)
    || !Array.isArray(value.activeDeliveries)
    || !Array.isArray(value.recentCompletedDeliveries)) {
    throw new Error('Delivery activity has an invalid response shape.')
  }

  return {
    activeDeliveries: value.activeDeliveries.map(parseActiveDelivery),
    recentCompletedDeliveries: value.recentCompletedDeliveries.map(parseCompletedDelivery),
  }
}
