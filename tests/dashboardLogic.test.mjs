import assert from 'node:assert/strict'
import test from 'node:test'

import {
  createDataSourceState,
  buildActiveOrders,
  buildFinishedOtherOrders,
  formatLocalTime,
  formatRefreshTime,
  mapDriversToActiveOrders,
  refreshDataSource,
  startPolling,
} from '../src/dashboardLogic.ts'

const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds))

function recentOrder(orderId, overrides = {}) {
  return {
    orderId,
    orderType: 'ONLINE',
    submittedAt: '2026-01-02T03:00:00Z',
    productIds: ['meal-1'],
    fulfillmentType: 'DELIVERY',
    city: 'Order City',
    source: 'online',
    ...overrides,
  }
}

function activeDelivery(orderId, overrides = {}) {
  return {
    orderId,
    city: 'Delivery City',
    status: 'PENDING',
    requestedAt: '2026-01-02T03:00:00Z',
    assignedAt: null,
    assignedDriverId: null,
    ...overrides,
  }
}

function completedDelivery(orderId, completedAt, overrides = {}) {
  return {
    orderId,
    city: 'Delivery City',
    status: 'COMPLETED',
    requestedAt: '2026-01-02T02:00:00Z',
    assignedAt: '2026-01-02T02:30:00Z',
    assignedDriverId: 'driver-01',
    completedAt,
    ...overrides,
  }
}

test('maps courier active assignments to matching drivers and marks unassigned drivers', () => {
  const drivers = [
    {
      driverId: 'driver-01',
      city: 'Beograd',
      state: 'YELLOW',
      stateChangedAt: '2026-01-02T03:04:05Z',
      nextTransitionAt: null,
    },
    {
      driverId: 'driver-02',
      city: 'Novi Sad',
      state: 'GREEN',
      stateChangedAt: '2026-01-02T03:04:05Z',
      nextTransitionAt: null,
    },
  ]
  const activeAssignments = [
    {
      assignmentId: 'assignment-02',
      orderId: 'order-02',
      driverId: 'driver-02',
      completionDueAt: '2026-01-02T03:05:05Z',
    },
  ]

  assert.deepEqual(mapDriversToActiveOrders(drivers, activeAssignments), [
    { ...drivers[0], activeOrderId: null },
    { ...drivers[1], activeOrderId: 'order-02' },
  ])
})

test('builds unique active rows and enriches them without requiring an order summary', () => {
  const rows = buildActiveOrders({
    activeDeliveries: [
      activeDelivery('order-matched', {
        status: 'ASSIGNED',
        assignedAt: '2026-01-02T03:01:00Z',
        assignedDriverId: 'driver-01',
      }),
      activeDelivery('order-matched', {
        requestedAt: '2026-01-02T03:02:00Z',
      }),
      activeDelivery('order-without-summary', { city: 'Novi Sad' }),
    ],
    recentCompletedDeliveries: [],
  }, [
    recentOrder('order-matched', {
      city: 'Order City',
      productIds: ['meal-1', 'meal-2'],
    }),
    recentOrder('unrelated-order'),
  ], [])

  assert.equal(rows.length, 2)
  assert.deepEqual(rows[0], {
    orderId: 'order-matched',
    city: 'Delivery City',
    status: 'ASSIGNED',
    orderType: 'ONLINE',
    productIds: ['meal-1', 'meal-2'],
    fulfillmentType: 'DELIVERY',
    activityAt: '2026-01-02T03:00:00Z',
  })
  assert.deepEqual(rows[1], {
    orderId: 'order-without-summary',
    city: 'Novi Sad',
    status: 'PENDING',
    orderType: null,
    productIds: null,
    fulfillmentType: null,
    activityAt: '2026-01-02T03:00:00Z',
  })
})

test('merges completed deliveries and pickups once, preferring delivery data and sorting ties', () => {
  const tieTime = '2026-01-02T03:03:00Z'
  const rows = buildFinishedOtherOrders({
    activeDeliveries: [],
    recentCompletedDeliveries: [
      completedDelivery('order-shared', '2026-01-02T04:00:00Z'),
      completedDelivery('order-shared', '2026-01-02T03:30:00Z', { city: 'Older City' }),
      completedDelivery('order-z', tieTime),
      completedDelivery('order-no-summary', '2026-01-02T03:01:00Z'),
    ],
  }, [
    recentOrder('order-not-a-pickup'),
  ], [
    recentOrder('order-shared', {
      source: 'in-store',
      orderType: 'IN_STORE',
      submittedAt: '2026-01-02T02:00:00Z',
      fulfillmentType: 'PICKUP',
      city: 'Pickup City',
    }),
    recentOrder('order-a', {
      source: 'in-store',
      orderType: 'IN_STORE',
      submittedAt: tieTime,
      fulfillmentType: 'PICKUP',
      city: 'Novi Sad',
    }),
    recentOrder('order-no-city', {
      source: 'in-store',
      orderType: 'IN_STORE',
      submittedAt: '2026-01-02T02:00:00Z',
      fulfillmentType: 'PICKUP',
      city: null,
    }),
  ])

  assert.deepEqual(rows.map((row) => row.orderId), [
    'order-shared',
    'order-a',
    'order-z',
    'order-no-summary',
    'order-no-city',
  ])
  assert.deepEqual(rows[0], {
    orderId: 'order-shared',
    city: 'Delivery City',
    status: 'COMPLETED',
    orderType: 'IN_STORE',
    productIds: ['meal-1'],
    fulfillmentType: 'PICKUP',
    activityAt: '2026-01-02T04:00:00Z',
  })
  assert.equal(rows[1].city, 'Novi Sad')
  assert.equal(rows[1].status, 'PICKUP')
  assert.equal(rows[2].activityAt, tieTime)
  assert.equal(rows[3].orderType, null)
  assert.equal(rows[4].city, null)
})

test('caps the sorted Finished/Other list at 30 combined rows', () => {
  const completedDeliveries = []
  const pickups = []
  for (let index = 0; index <= 15; index++) {
    completedDeliveries.push(completedDelivery(
      `completed-${String(index).padStart(2, '0')}`,
      `2026-01-02T03:00:${String(index).padStart(2, '0')}Z`,
    ))
  }
  for (let index = 16; index <= 30; index++) {
    pickups.push(recentOrder(`pickup-${String(index).padStart(2, '0')}`, {
      source: 'in-store',
      orderType: 'IN_STORE',
      submittedAt: `2026-01-02T03:00:${String(index).padStart(2, '0')}Z`,
      fulfillmentType: 'PICKUP',
    }))
  }

  const rows = buildFinishedOtherOrders({
    activeDeliveries: [],
    recentCompletedDeliveries: completedDeliveries,
  }, [], pickups)

  assert.equal(rows.length, 30)
  assert.equal(rows[0].orderId, 'pickup-30')
  assert.equal(rows.at(-1).orderId, 'completed-01')
  assert.equal(rows.some((row) => row.orderId === 'completed-00'), false)
})

test('refreshes independent sources and retains stale data after a failure', async () => {
  const [online, inStore] = await Promise.all([
    refreshDataSource(
      { data: ['previous-online'], lastSuccessAt: 1000, error: null },
      async () => {
        throw new Error('Online service unavailable')
      },
      () => 2000,
    ),
    refreshDataSource(
      createDataSourceState([]),
      async () => ['fresh-in-store'],
      () => 2000,
    ),
  ])

  assert.deepEqual(online, {
    data: ['previous-online'],
    lastSuccessAt: 1000,
    error: 'Online service unavailable',
  })
  assert.deepEqual(inStore, {
    data: ['fresh-in-store'],
    lastSuccessAt: 2000,
    error: null,
  })
})

test('Delivery activity failures retain its last success while other sources refresh', async () => {
  const previousActivity = {
    activeDeliveries: [{
      orderId: 'previous-delivery',
      city: 'Beograd',
      status: 'ASSIGNED',
    }],
    recentCompletedDeliveries: [],
  }
  const [deliveryActivity, courierSnapshot, onlineOrders, inStoreOrders] = await Promise.all([
    refreshDataSource(
      { data: previousActivity, lastSuccessAt: 1000, error: null },
      async () => {
        throw new Error('Delivery activity unavailable')
      },
      () => 2000,
    ),
    refreshDataSource(createDataSourceState([]), async () => ['fresh courier'], () => 2000),
    refreshDataSource(createDataSourceState([]), async () => ['fresh online'], () => 2000),
    refreshDataSource(createDataSourceState([]), async () => ['fresh in-store'], () => 2000),
  ])

  assert.deepEqual(deliveryActivity, {
    data: previousActivity,
    lastSuccessAt: 1000,
    error: 'Delivery activity unavailable',
  })
  assert.deepEqual(courierSnapshot, {
    data: ['fresh courier'],
    lastSuccessAt: 2000,
    error: null,
  })
  assert.deepEqual(onlineOrders, {
    data: ['fresh online'],
    lastSuccessAt: 2000,
    error: null,
  })
  assert.deepEqual(inStoreOrders, {
    data: ['fresh in-store'],
    lastSuccessAt: 2000,
    error: null,
  })
})

test('schedules the next poll only after the current refresh settles', async () => {
  const intervalMs = 30
  const pendingResolves = []
  let activeRequests = 0
  let maxActiveRequests = 0
  let callCount = 0

  const refresh = () => new Promise((resolve) => {
    callCount += 1
    activeRequests += 1
    maxActiveRequests = Math.max(maxActiveRequests, activeRequests)
    pendingResolves.push(() => {
      activeRequests -= 1
      resolve()
    })
  })
  const stop = startPolling(refresh, intervalMs, (error) => {
    throw error
  })

  try {
    assert.equal(callCount, 1)
    await delay(intervalMs * 3)
    assert.equal(callCount, 1)

    pendingResolves.shift()()
    await delay(intervalMs * 2)
    assert.equal(callCount, 2)
    await delay(intervalMs * 3)
    assert.equal(callCount, 2)
    assert.equal(maxActiveRequests, 1)
  } finally {
    stop()
    for (const resolve of pendingResolves) {
      resolve()
    }
  }
})

test('formats source and refresh times in Europe/Belgrade', () => {
  assert.equal(formatLocalTime('2026-01-15T10:05:00Z'), '11:05')
  assert.equal(formatLocalTime('2026-07-15T10:05:00Z'), '12:05')
  assert.equal(formatRefreshTime(Date.UTC(2026, 11, 16, 10, 5, 9)), '11:05:09')
  assert.throws(() => formatLocalTime('not-a-timestamp'), /invalid timestamp/i)
})
