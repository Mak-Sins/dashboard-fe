import './style.css'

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

const app = document.querySelector<HTMLDivElement>('#app')

if (!app) {
  throw new Error('Dashboard root element was not found.')
}

app.innerHTML = `
  <header class="page-header">
    <div class="page-header__inner">
      <p class="eyebrow">Food Ordering Platform</p>
      <h1>Live operations</h1>
      <p class="page-header__description">Courier availability and current driver state.</p>
    </div>
  </header>
  <main class="dashboard">
    <section class="panel" aria-labelledby="drivers-heading">
      <div class="panel__heading">
        <div>
          <p class="eyebrow eyebrow--dark">Delivery</p>
          <h2 id="drivers-heading">Courier status</h2>
        </div>
        <p id="snapshot-status" class="snapshot-status" role="status" aria-live="polite">
          Loading courier snapshot...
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
  </main>
`

function requireElement<T extends Element>(element: T | null, message: string): T {
  if (!element) {
    throw new Error(message)
  }
  return element
}

const snapshotStatus = requireElement(
  app.querySelector<HTMLParagraphElement>('#snapshot-status'),
  'Dashboard snapshot status element was not found.',
)
const driverRows = requireElement(
  app.querySelector<HTMLTableSectionElement>('#driver-rows'),
  'Dashboard driver table body was not found.',
)

const timeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Belgrade',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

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

function formatTime(timestamp: string): string {
  return timeFormatter.format(new Date(timestamp))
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
  time.textContent = formatTime(timestamp)
  cell.append(time)
  return cell
}

function renderDrivers(drivers: DriverSnapshot[], emptyMessage = 'No drivers in the courier snapshot.'): void {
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

async function loadCourierSnapshot(): Promise<void> {
  try {
    const response = await fetch('/api/delivery/courier/snapshot')
    if (!response.ok) {
      throw new Error(`Delivery service returned HTTP ${response.status}.`)
    }

    const snapshot = parseCourierSnapshot(await response.json())
    renderDrivers(snapshot.drivers)
    snapshotStatus.textContent = snapshot.drivers.length === 0
      ? 'Snapshot loaded; no drivers reported.'
      : `${snapshot.drivers.length} drivers loaded.`
    snapshotStatus.className = 'snapshot-status'
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error.'
    snapshotStatus.textContent = `Courier snapshot unavailable: ${message}`
    snapshotStatus.className = 'snapshot-status snapshot-status--error'
    renderDrivers([], 'Courier data is unavailable.')
  }
}

void loadCourierSnapshot()
