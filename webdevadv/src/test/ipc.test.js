import { describe, expect, test, vi } from 'vitest'
import { CHANNELS, createHandlers, registerIpcHandlers } from '../main/ipc.js'

// A stand-in for createAuth() (auth/authLogic.js): admin / 123 only.
function fakeAuth() {
  let signedIn = false
  return {
    calls: [],
    status: () => ({ signedIn, isDefault: true, username: 'admin', defaultUsername: 'admin', defaultPassword: '123' }),
    async signIn(username, password) {
      if (username !== 'admin' || password !== '123') throw new Error('Username or password is incorrect.')
      signedIn = true
    },
    signOut() {
      signedIn = false
    },
    async changeCredentials(form) {
      this.calls.push(form)
      if (form.newPassword !== form.confirmPassword) throw new Error("New passwords don't match.")
      return { username: form.username }
    },
    resetCredentials() {
      this.calls.push('reset')
      signedIn = false
    }
  }
}

// Fake versions of the real pieces, so these tests run without Electron or SQLite.
function fakeDeps(overrides = {}) {
  const saved = []
  const pdfs = new Map()
  const written = []
  const rows = [{ id: 1, employee_name: 'Alex', occupation: 'Server' }]
  return {
    saved,
    pdfs,
    written,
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
      saveSchedule: (json) => saved.push(json), // push returns the new length = the new id
      printToPdf: async (html) => Buffer.from(`PDF of ${html.length} chars`),
      savePdf: (id, pdf) => pdfs.set(id, pdf),
      loadPdf: (id) => (pdfs.has(id) ? { pdf: pdfs.get(id), schedule: saved[id - 1] } : null),
      pdfIds: () => new Set(pdfs.keys()),
      pickSavePath: async (name) => `/Users/me/Desktop/${name}`,
      writeFile: async (path, data) => written.push({ path, data }),
      loadSchedules: () => saved.map((schedule, i) => ({ id: i + 1, date: '2026-11-28', schedule })).reverse(),
      solve: async (input) => ({ ok: true, schedule: { date: input.date, status: 'OPTIMAL', assignments: [], warnings: [] } }),
      auth: fakeAuth(),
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

// A saved schedule as the app stores it: solver output + shows + sheetTitle.
const savedSchedule = {
  date: '2026-10-22',
  status: 'OPTIMAL',
  sheetTitle: 'ROCKET SHEET COMPANY',
  shows: [{ id: 'm1', title: 'Verity', start: '12:40', end: '14:33', auditorium: 8, rating: 'R' }],
  assignments: [{ server_id: 's1', name: 'Maya', shows: [{ show_id: 'm1', title: 'Verity', start: '12:40' }] }],
  warnings: []
}

describe('schedules', () => {
  test('saves the schedule as JSON text and stores its PDF', async () => {
    const { deps, saved, pdfs } = fakeDeps()
    expect(await createHandlers(deps).saveSchedule(savedSchedule)).toEqual({ ok: true, id: 1, pdf: true })
    expect(JSON.parse(saved[0])).toEqual(savedSchedule)
    expect(pdfs.has(1)).toBe(true)
  })

  test('the stored PDF is made from the schedule rows (sheet title, servers)', async () => {
    let printed
    const { deps } = fakeDeps({ printToPdf: async (html) => ((printed = html), Buffer.from('pdf')) })
    await createHandlers(deps).saveSchedule(savedSchedule)
    expect(printed).toContain('ROCKET SHEET COMPANY')
    expect(printed).toContain('<td>Maya</td>')
  })

  test('keeps the schedule saved when the PDF fails, and says why', async () => {
    const { deps, saved, pdfs } = fakeDeps({
      printToPdf: async () => {
        throw new Error('printToPDF failed')
      }
    })
    expect(await createHandlers(deps).saveSchedule(savedSchedule)).toEqual({
      ok: true,
      id: 1,
      pdf: false,
      pdfError: 'printToPDF failed'
    })
    expect(saved).toHaveLength(1)
    expect(pdfs.size).toBe(0)
  })

  test('a schedule without its show list is saved, with a clear PDF error', async () => {
    const { deps } = fakeDeps()
    const result = await createHandlers(deps).saveSchedule({ date: '2026-10-22', assignments: [] })
    expect(result.ok).toBe(true)
    expect(result.pdf).toBe(false)
    expect(result.pdfError).toContain('no show list')
  })

  test('refuses to save nothing', async () => {
    const { deps } = fakeDeps()
    expect(await createHandlers(deps).saveSchedule(undefined)).toEqual({
      ok: false,
      error: 'No schedule to save'
    })
  })

  test('returns saved schedules newest first, parsed back from JSON', async () => {
    const { deps } = fakeDeps()
    const handlers = createHandlers(deps)
    await handlers.saveSchedule([{ server_id: 's1' }])
    await handlers.saveSchedule([{ server_id: 's2' }])
    const result = handlers.getSchedules()
    expect(result.ok).toBe(true)
    expect(result.schedules.map((s) => s.schedule[0].server_id)).toEqual(['s2', 's1'])
  })

  test('says which saved schedules have a PDF', async () => {
    const { deps } = fakeDeps()
    const handlers = createHandlers(deps)
    await handlers.saveSchedule({ date: '2026-10-21', assignments: [] }) // no show list -> no PDF
    await handlers.saveSchedule(savedSchedule)
    expect(handlers.getSchedules().schedules.map((s) => [s.id, s.hasPdf])).toEqual([
      [2, true],
      [1, false]
    ])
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

  test('keeps the shows and the sheet title with the schedule (for the PDF)', async () => {
    const { deps } = fakeDeps({
      parseFile: () => ({ shows: request.shows, title: 'ROCKET SHEET COMPANY' })
    })
    const handlers = createHandlers(deps)
    await handlers.openSpreadsheet()
    const result = await handlers.generateSchedule(request)

    expect(result.schedule.shows).toEqual(request.shows)
    expect(result.schedule.sheetTitle).toBe('ROCKET SHEET COMPANY')
  })

  test('sheet title is empty when no sheet was opened', async () => {
    const { deps } = fakeDeps()
    const result = await createHandlers(deps).generateSchedule(request)

    expect(result.schedule.sheetTitle).toBe('')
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

describe('download schedule PDF', () => {
  async function savedWithPdf(overrides) {
    const fake = fakeDeps(overrides)
    const handlers = createHandlers(fake.deps)
    await handlers.saveSchedule(savedSchedule)
    return { ...fake, handlers }
  }

  test('writes the stored PDF where the user picks, named after the schedule date', async () => {
    const { handlers, written, pdfs } = await savedWithPdf()
    expect(await handlers.downloadSchedulePdf(1)).toEqual({
      ok: true,
      path: '/Users/me/Desktop/Server Schedule 2026-10-22.pdf'
    })
    expect(written[0].data.equals(pdfs.get(1))).toBe(true)
  })

  test('closing the save window is a cancel, not an error', async () => {
    const { handlers, written } = await savedWithPdf({ pickSavePath: async () => null })
    expect(await handlers.downloadSchedulePdf(1)).toEqual({ ok: false, canceled: true })
    expect(written).toHaveLength(0)
  })

  test('a schedule with no stored PDF gets a clear message', async () => {
    const { handlers } = await savedWithPdf()
    expect(await handlers.downloadSchedulePdf(99)).toEqual({
      ok: false,
      error: 'This schedule has no PDF. Generate it again to make one.'
    })
  })

  test('a folder that can’t be written to returns the error', async () => {
    const { handlers } = await savedWithPdf({
      writeFile: async () => {
        throw new Error('EACCES: permission denied')
      }
    })
    expect(await handlers.downloadSchedulePdf(1)).toEqual({ ok: false, error: 'EACCES: permission denied' })
  })

  test('accepts the id as a string too (from the page)', async () => {
    const { handlers } = await savedWithPdf()
    expect((await handlers.downloadSchedulePdf('1')).ok).toBe(true)
  })
})

describe('manager sign-in', () => {
  test('status passes through in the { ok } shape', () => {
    const { deps } = fakeDeps()
    expect(createHandlers(deps).authStatus()).toEqual({
      ok: true,
      signedIn: false,
      isDefault: true,
      username: 'admin',
      defaultUsername: 'admin',
      defaultPassword: '123'
    })
  })

  test('sign in, then sign out', async () => {
    const { deps } = fakeDeps()
    const handlers = createHandlers(deps)
    expect(await handlers.signIn({ username: 'admin', password: '123' })).toEqual({ ok: true })
    expect(handlers.authStatus().signedIn).toBe(true)
    expect(handlers.signOut()).toEqual({ ok: true })
    expect(handlers.authStatus().signedIn).toBe(false)
  })

  test('a wrong sign-in becomes { ok: false, error }', async () => {
    const { deps } = fakeDeps()
    expect(await createHandlers(deps).signIn({ username: 'admin', password: 'x' })).toEqual({
      ok: false,
      error: 'Username or password is incorrect.'
    })
  })

  test('a missing sign-in body does not crash', async () => {
    const { deps } = fakeDeps()
    expect((await createHandlers(deps).signIn(undefined)).ok).toBe(false)
  })

  test('change passes the form through and returns the username', async () => {
    const { deps } = fakeDeps()
    const form = { username: 'danny', currentPassword: '123', newPassword: 'theater2026', confirmPassword: 'theater2026' }
    expect(await createHandlers(deps).changeCredentials(form)).toEqual({ ok: true, username: 'danny' })
    expect(deps.auth.calls).toEqual([form])
  })

  test('a refused change becomes { ok: false, error }', async () => {
    const { deps } = fakeDeps()
    const result = await createHandlers(deps).changeCredentials({ username: 'a', newPassword: 'x', confirmPassword: 'y' })
    expect(result).toEqual({ ok: false, error: "New passwords don't match." })
  })

  test('reset', () => {
    const { deps } = fakeDeps()
    expect(createHandlers(deps).resetCredentials()).toEqual({ ok: true })
    expect(deps.auth.calls).toEqual(['reset'])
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
