import type { ActiveAssignmentSnapshot, DriverSnapshot } from './dashboardApi.ts'

export interface DataSourceState<T> {
  data: T
  lastSuccessAt: number | null
  error: string | null
}

export interface DriverRow extends DriverSnapshot {
  activeOrderId: string | null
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
