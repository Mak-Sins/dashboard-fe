import assert from 'node:assert/strict'
import test from 'node:test'

import {
  parseDeliveryActivity,
  parseCourierSnapshot,
  parseRecentOrders,
} from '../src/dashboardApi.ts'
import viteConfig from '../vite.config.ts'

test('parses recent-order summaries from both services with optional city', () => {
  const online = parseRecentOrders([{
    orderId: 'online-order-1',
    orderType: 'ONLINE',
    submittedAt: '2026-01-02T03:04:05Z',
    productIds: ['meal-1'],
    fulfillmentType: 'DELIVERY',
    city: 'Beograd',
  }], 'Online Order Service', 'online')
  const inStore = parseRecentOrders([{
    orderId: 'store-order-1',
    orderType: 'IN_STORE',
    submittedAt: '2026-01-02T03:05:05Z',
    productIds: [],
    fulfillmentType: 'PICKUP',
  }], 'In-Store Order Service', 'in-store')

  assert.deepEqual(online, [{
    orderId: 'online-order-1',
    orderType: 'ONLINE',
    submittedAt: '2026-01-02T03:04:05Z',
    productIds: ['meal-1'],
    fulfillmentType: 'DELIVERY',
    city: 'Beograd',
    source: 'online',
  }])
  assert.deepEqual(inStore, [{
    orderId: 'store-order-1',
    orderType: 'IN_STORE',
    submittedAt: '2026-01-02T03:05:05Z',
    productIds: [],
    fulfillmentType: 'PICKUP',
    city: null,
    source: 'in-store',
  }])
  assert.deepEqual(
    parseRecentOrders([{
      orderId: 'store-order-2',
      orderType: 'IN_STORE',
      submittedAt: '2026-01-02T03:06:05Z',
      productIds: [],
      fulfillmentType: 'PICKUP',
      city: null,
    }], 'In-Store Order Service', 'in-store')[0].city,
    null,
  )
})

test('rejects invalid optional city values in recent-order summaries', () => {
  assert.throws(() => parseRecentOrders([{
    orderId: 'online-order-1',
    orderType: 'ONLINE',
    submittedAt: '2026-01-02T03:04:05Z',
    productIds: [],
    fulfillmentType: 'DELIVERY',
    city: 12,
  }], 'Online Order Service', 'online'), /invalid city/i)
})

test('parses Delivery activity pending, assigned, and completed response groups', () => {
  const requestedAt = '2026-01-02T03:04:05Z'
  const activity = parseDeliveryActivity({
    activeDeliveries: [
      {
        orderId: 'order-pending',
        city: 'Novi Sad',
        status: 'PENDING',
        requestedAt,
        assignedAt: null,
        assignedDriverId: null,
      },
      {
        orderId: 'order-assigned',
        city: 'Beograd',
        status: 'ASSIGNED',
        requestedAt,
        assignedAt: '2026-01-02T03:05:05Z',
        assignedDriverId: 'driver-01',
      },
    ],
    recentCompletedDeliveries: [{
      orderId: 'order-completed',
      city: 'Subotica',
      status: 'COMPLETED',
      requestedAt,
      assignedAt: '2026-01-02T03:05:05Z',
      assignedDriverId: 'driver-02',
      completedAt: '2026-01-02T03:06:05Z',
    }],
  })

  assert.equal(activity.activeDeliveries.length, 2)
  assert.deepEqual(activity.activeDeliveries[0], {
    orderId: 'order-pending',
    city: 'Novi Sad',
    status: 'PENDING',
    requestedAt,
    assignedAt: null,
    assignedDriverId: null,
  })
  assert.deepEqual(activity.activeDeliveries[1], {
    orderId: 'order-assigned',
    city: 'Beograd',
    status: 'ASSIGNED',
    requestedAt,
    assignedAt: '2026-01-02T03:05:05Z',
    assignedDriverId: 'driver-01',
  })
  assert.deepEqual(activity.recentCompletedDeliveries[0], {
    orderId: 'order-completed',
    city: 'Subotica',
    status: 'COMPLETED',
    requestedAt,
    assignedAt: '2026-01-02T03:05:05Z',
    assignedDriverId: 'driver-02',
    completedAt: '2026-01-02T03:06:05Z',
  })
  assert.deepEqual(parseDeliveryActivity({
    activeDeliveries: [],
    recentCompletedDeliveries: [],
  }), {
    activeDeliveries: [],
    recentCompletedDeliveries: [],
  })
})

test('rejects malformed Delivery activity response groups and records', () => {
  assert.throws(() => parseDeliveryActivity({
    activeDeliveries: {},
    recentCompletedDeliveries: [],
  }), /invalid response shape/i)
  assert.throws(() => parseDeliveryActivity({
    activeDeliveries: [{
      orderId: 'order-pending',
      city: 'Novi Sad',
      status: 'COMPLETED',
      requestedAt: '2026-01-02T03:04:05Z',
    }],
    recentCompletedDeliveries: [],
  }), /unsupported active status/i)
  assert.throws(() => parseDeliveryActivity({
    activeDeliveries: [],
    recentCompletedDeliveries: [{
      orderId: 'order-completed',
      city: 'Subotica',
      status: 'COMPLETED',
      requestedAt: 'invalid-time',
      assignedAt: '2026-01-02T03:05:05Z',
      assignedDriverId: 'driver-02',
      completedAt: '2026-01-02T03:06:05Z',
    }],
  }), /invalid requestedAt/i)
})

test('proxies the Delivery activity and existing APIs to their service routes', () => {
  const proxies = viteConfig.server.proxy
  const expectedRoutes = {
    '/api/delivery/courier/snapshot': [
      'http://127.0.0.1:8083',
      '/internal/v1/courier/snapshot',
    ],
    '/api/delivery/dashboard/deliveries': [
      'http://127.0.0.1:8083',
      '/internal/v1/dashboard/deliveries',
    ],
    '/api/orders/online/recent': [
      'http://127.0.0.1:8081',
      '/api/v1/orders/recent',
    ],
    '/api/orders/in-store/recent': [
      'http://127.0.0.1:8082',
      '/api/v1/orders/recent',
    ],
  }

  for (const [path, [target, rewrite]] of Object.entries(expectedRoutes)) {
    assert.equal(proxies[path].target, target, `unexpected target for ${path}`)
    assert.equal(proxies[path].rewrite(path), rewrite, `unexpected rewrite for ${path}`)
  }
})

test('parses courier active assignments from the snapshot response', () => {
  const snapshot = parseCourierSnapshot({
    drivers: [],
    activeAssignments: [{
      assignmentId: 'assignment-1',
      orderId: 'order-1',
      driverId: 'driver-1',
      completionDueAt: '2026-01-02T03:04:05Z',
    }],
  })

  assert.deepEqual(snapshot, {
    drivers: [],
    activeAssignments: [{
      assignmentId: 'assignment-1',
      orderId: 'order-1',
      driverId: 'driver-1',
      completionDueAt: '2026-01-02T03:04:05Z',
    }],
  })
  assert.throws(() => parseCourierSnapshot({ drivers: [] }), /invalid response shape/i)
})
