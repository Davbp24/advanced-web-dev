import { describe, expect, test, vi } from 'vitest'
import { CHANNELS, createHandlers, registerIpcHandlers } from '../main/ipc.js'

// Fake versions of the real pieces, so these tests run without Electron or SQLite.
function fakeDeps(overrides = {}) {
  const saved = []
  const rows = [{ id: 1, employee_name: 'Alex', occupation: 'Server' }]
  return {
    saved,
    deps: {
      employees: {
        addEmployee: (name, occupation) => {
          if (!name?.trim() || !occupation?.trim()) throw new Error('Name and occupation are required')
          rows.push({ id: rows.length + 1, employee_name: name, occupation })
          return BigInt(rows.length)
        },
        retrieveAllEmployees: () => rows
      },
      pickFile: async () => '/fake/MovieData.xlsx',
      parseFile: () => ({ shows: [{ id: 'm1', title: 'Movie 1', start: '12:30', auditorium: 1 }] }),
      saveSchedule: (json) => saved.push(json),
      loadSchedules: () => saved.map((schedule, i) => ({ id: i + 1, date: '2026-11-28', schedule })).reverse(),
      solve: async (input) => ({ ok: true, schedule: { date: input.date, status: 'OPTIMAL', assignments: [], warnings: [] } }),
      ...overrides
    }
  }
}

describe('employees', () => {
  test('adds an employee and returns its id as a number', () => {
    const { deps } = fakeDeps()
    const result = createHandlers(deps).addEmployee({ name: 'Sam', occupation: 'Server' })
    expect(result).toEqual({ ok: true, id: 2 })
  })

  test('returns an error instead of throwing when fields are missing', () => {
    const { deps } = fakeDeps()
    const result = createHandlers(deps).addEmployee({ name: '', occupation: 'Server' })
    expect(result).toEqual({ ok: false, error: 'Name and occupation are required' })
  })

  test('returns every employee', () => {
    const { deps } = fakeDeps()
    const result = createHandlers(deps).getEmployees()
    expect(result.ok).toBe(true)
    expect(result.employees[0].employee_name).toBe('Alex')
  })

  test('returns an error if the database is not ready', () => {
    const { deps } = fakeDeps({
      employees: {
        addEmployee: () => {},
        retrieveAllEmployees: () => {
          throw new Error('Database not initialized')
        }
      }
    })
    expect(createHandlers(deps).getEmployees()).toEqual({
      ok: false,
      error: 'Database not initialized'
    })
  })
})

describe('spreadsheet', () => {
  test('returns the parsed shows', async () => {
    const { deps } = fakeDeps()
    const result = await createHandlers(deps).openSpreadsheet()
    expect(result).toEqual({
      ok: true,
      shows: [{ id: 'm1', title: 'Movie 1', start: '12:30', auditorium: 1 }]
    })
  })

  test('reports a canceled file picker without parsing', async () => {
    const parseFile = vi.fn()
    const { deps } = fakeDeps({ pickFile: async () => null, parseFile })
    expect(await createHandlers(deps).openSpreadsheet()).toEqual({ ok: false, canceled: true })
    expect(parseFile).not.toHaveBeenCalled()
  })

  test('returns the parser error for a bad file', async () => {
    const { deps } = fakeDeps({
      parseFile: () => {
        throw new Error('Header row not found')
      }
    })
    expect(await createHandlers(deps).openSpreadsheet()).toEqual({
      ok: false,
      error: 'Header row not found'
    })
  })
})

describe('schedules', () => {
  test('saves the schedule as JSON text', () => {
    const { deps, saved } = fakeDeps()
    const schedule = [{ server_id: 's1', shows: ['m1'] }]
    expect(createHandlers(deps).saveSchedule(schedule)).toEqual({ ok: true })
    expect(JSON.parse(saved[0])).toEqual(schedule)
  })

  test('refuses to save nothing', () => {
    const { deps } = fakeDeps()
    expect(createHandlers(deps).saveSchedule(undefined)).toEqual({
      ok: false,
      error: 'No schedule to save'
    })
  })

  test('returns saved schedules newest first, parsed back from JSON', () => {
    const { deps } = fakeDeps()
    const handlers = createHandlers(deps)
    handlers.saveSchedule([{ server_id: 's1' }])
    handlers.saveSchedule([{ server_id: 's2' }])
    const result = handlers.getSchedules()
    expect(result.ok).toBe(true)
    expect(result.schedules.map((s) => s.schedule[0].server_id)).toEqual(['s2', 's1'])
  })

  test('returns an error if reading schedules fails', () => {
    const { deps } = fakeDeps({
      loadSchedules: () => {
        throw new Error('Database not initialized')
      }
    })
    expect(createHandlers(deps).getSchedules()).toEqual({
      ok: false,
      error: 'Database not initialized'
    })
  })
})

describe('generate schedule', () => {
  const request = {
    date: '2026-10-30',
    shows: [{ id: 'm1', title: 'Movie 1', start: '12:30', auditorium: 1 }],
    staff: [{ id: 1, employee_name: 'Alex', shift_start: '11:30', shift_end: '18:00' }]
  }

  test('builds the solver input and returns the schedule', async () => {
    let sentToSolver
    const { deps } = fakeDeps({
      solve: async (input) => {
        sentToSolver = input
        return { ok: true, schedule: { date: input.date, status: 'OPTIMAL', assignments: [], warnings: [] } }
      }
    })
    const result = await createHandlers(deps).generateSchedule(request)

    expect(result.ok).toBe(true)
    expect(result.schedule.date).toBe('2026-10-30')
    expect(sentToSolver.servers).toEqual([
      { id: '1', name: 'Alex', shift_start: '11:30', shift_end: '18:00' }
    ])
    expect(sentToSolver.rules.min_shows_per_server).toBe(4)
  })

  test('does not call the solver when the request is incomplete', async () => {
    const solve = vi.fn()
    const { deps } = fakeDeps({ solve })
    const result = await createHandlers(deps).generateSchedule({ ...request, staff: [] })

    expect(result).toEqual({ ok: false, error: 'Select at least one employee who is working' })
    expect(solve).not.toHaveBeenCalled()
  })

  test('passes the solver error through', async () => {
    const { deps } = fakeDeps({
      solve: async () => ({ ok: false, error: "Can't build the schedule:\n- No shows to schedule" })
    })
    const result = await createHandlers(deps).generateSchedule(request)
    expect(result).toEqual({ ok: false, error: "Can't build the schedule:\n- No shows to schedule" })
  })

  test('returns an error instead of throwing if the solver crashes', async () => {
    const { deps } = fakeDeps({
      solve: async () => {
        throw new Error('spawn failed')
      }
    })
    expect(await createHandlers(deps).generateSchedule(request)).toEqual({
      ok: false,
      error: 'spawn failed'
    })
  })
})

test('registers one handler per channel', () => {
  const { deps } = fakeDeps()
  const ipcMain = { handle: vi.fn() }
  registerIpcHandlers(ipcMain, deps)
  const channels = ipcMain.handle.mock.calls.map(([channel]) => channel)
  expect(channels.sort()).toEqual(Object.values(CHANNELS).sort())
})

// Guards against renames: the real employee module must have the functions
// the IPC handlers call (a rename in empDBLogic.js broke this once).
test('the real employee module has the functions the handlers use', async () => {
  const { default: employeeDB } = await import('../../employee/empDBLogic.js')
  expect(typeof employeeDB.addEmployee).toBe('function')
  expect(typeof employeeDB.retrieveAllEmployees).toBe('function')
})
