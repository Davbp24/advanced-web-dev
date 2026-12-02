// Connects the app's features (employees, spreadsheet parser, schedules)
// to the renderer. The renderer can't touch the database or the file system
// directly, so each feature gets an IPC channel here and a matching function
// in src/preload/index.js (window.api.*).
//
// Every handler returns { ok: true, ... } or { ok: false, error }, the same
// shape the 'solve' handler already uses, so pages can check result.ok.

// Channel names, shared with the preload script.
export const CHANNELS = {
  addEmployee: 'employees:add',
  getEmployees: 'employees:getAll',
  editEmployee: 'employees:edit',
  deleteEmployee: 'employees:delete',
  openSpreadsheet: 'spreadsheet:open',
  saveSchedule: 'schedules:save',
  getSchedules: 'schedules:getAll',
  generateSchedule: 'schedules:generate'
}

import { buildSolverInput } from './schedule.js'

const SPREADSHEET_FILTERS = [{ name: 'Spreadsheets', extensions: ['xlsx', 'xls', 'csv'] }]

function fail(err) {
  return { ok: false, error: err instanceof Error ? err.message : String(err) }
}

// Builds the handler functions from their dependencies. Kept separate from
// Electron so the logic can be unit tested with fakes.
//   employees:     { addEmployee(name, occupation), retrieveAllEmployees() } (employee/empDBLogic.js)
//   pickFile:      async () => file path, or null if the user cancels
//   parseFile:     (path) => { shows: [...] }
//   saveSchedule:  (scheduleJsonString) => void
//   loadSchedules: () => [{ id, date, schedule: JSON text }]
//   solve:         async (solverInput) => { ok, schedule } or { ok: false, error } (main/solver.js)
export function createHandlers({ employees, pickFile, parseFile, saveSchedule, loadSchedules, solve }) {
  return {
    addEmployee(employee) {
      try {
        const id = employees.addEmployee(employee?.name, employee?.occupation)
        return { ok: true, id: Number(id) }
      } catch (err) {
        return fail(err)
      }
    },

    getEmployees() {
      try {
        return { ok: true, employees: employees.retrieveAllEmployees() }
      } catch (err) {
        return fail(err)
      }
    },

    editEmployee(employee) {
      try {
        const result = employees.editEmployee(employee?.id, employee?.name, employee?.occupation)
        if (!result.changes) throw new Error('Employee not found')
        return { ok: true, id: employee.id }
      } catch (err) {
        return fail(err)
      }
    },

    deleteEmployee(employee) {
      try {
        const result = employees.deleteEmployee(employee?.id)
        if (!result.changes) throw new Error('Employee not found')
        return { ok: true, id: employee.id }
      } catch (err) {
        return fail(err)
      }
    },

    async openSpreadsheet() {
      try {
        const filePath = await pickFile()
        if (!filePath) return { ok: false, canceled: true }
        const { shows } = parseFile(filePath)
        return { ok: true, shows }
      } catch (err) {
        return fail(err)
      }
    },

    saveSchedule(schedule) {
      try {
        if (!schedule) throw new Error('No schedule to save')
        saveSchedule(JSON.stringify(schedule))
        return { ok: true }
      } catch (err) {
        return fail(err)
      }
    },

    // The Manage Schedule page sends { date, shows, staff }. This builds the
    // solver input (adding the default rules) and runs the solver.
    // Returns the solver's { ok, schedule } or { ok: false, error }.
    async generateSchedule(request) {
      try {
        const built = buildSolverInput(request ?? {})
        if (!built.ok) return built
        return await solve(built.input)
      } catch (err) {
        return fail(err)
      }
    },

    getSchedules() {
      try {
        const schedules = loadSchedules().map((row) => ({
          id: row.id,
          date: row.date,
          schedule: JSON.parse(row.schedule)
        }))
        return { ok: true, schedules }
      } catch (err) {
        return fail(err)
      }
    }
  }
}

// Registers every handler on Electron's ipcMain.
export function registerIpcHandlers(ipcMain, deps) {
  const handlers = createHandlers(deps)
  ipcMain.handle(CHANNELS.addEmployee, (_, employee) => handlers.addEmployee(employee))
  ipcMain.handle(CHANNELS.getEmployees, () => handlers.getEmployees())
  ipcMain.handle(CHANNELS.editEmployee, (_, employee) => handlers.editEmployee(employee))
  ipcMain.handle(CHANNELS.deleteEmployee, (_, employee) => handlers.deleteEmployee(employee))
  ipcMain.handle(CHANNELS.openSpreadsheet, () => handlers.openSpreadsheet())
  ipcMain.handle(CHANNELS.saveSchedule, (_, schedule) => handlers.saveSchedule(schedule))
  ipcMain.handle(CHANNELS.getSchedules, () => handlers.getSchedules())
  ipcMain.handle(CHANNELS.generateSchedule, (_, request) => handlers.generateSchedule(request))
  return handlers
}

export { SPREADSHEET_FILTERS }
