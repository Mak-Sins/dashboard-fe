import assert from 'node:assert/strict'
import test from 'node:test'

import {
  createDataSourceState,
  formatLocalTime,
  formatRefreshTime,
  mapDriversToActiveOrders,
  refreshDataSource,
  startPolling,
} from '../src/dashboardLogic.ts'

const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds))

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
