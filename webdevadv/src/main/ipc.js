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
  generateSchedule: 'schedules:generate',
  downloadSchedulePdf: 'schedules:downloadPdf',
  authStatus: 'auth:status',
  signIn: 'auth:signIn',
  signOut: 'auth:signOut',
  changeCredentials: 'auth:change',
  resetCredentials: 'auth:reset'
}

import { buildSolverInput } from './schedule.js'
import { scheduleToHtml } from './schedulePdf.js'

const SPREADSHEET_FILTERS = [{ name: 'Spreadsheets', extensions: ['xlsx', 'xls', 'csv'] }]

function fail(err) {
  return { ok: false, error: err instanceof Error ? err.message : String(err) }
}

// Builds the handler functions from their dependencies. Kept separate from
// Electron so the logic can be unit tested with fakes.
//   employees:     { addEmployee(name, occupation), retrieveAllEmployees() } (employee/empDBLogic.js)
//   pickFile:      async () => file path, or null if the user cancels
//   parseFile:     (path) => { shows: [...], title } (title = the sheet's title line, '' if none)
//   saveSchedule:  (scheduleJsonString) => new schedule id
//   printToPdf:    async (html) => PDF Buffer (hidden window, index.js)
//   savePdf:       (scheduleId, pdfBuffer) => void (stored as a BLOB)
//   loadPdf:       (scheduleId) => { pdf: Buffer, schedule: JSON text } or null
//   pdfIds:        () => Set of schedule ids that have a stored PDF
//   pickSavePath:  async (defaultName) => file path, or null if the user cancels
//   writeFile:     async (path, buffer) => void
//   loadSchedules: () => [{ id, date, schedule: JSON text }]
//   solve:         async (solverInput) => { ok, schedule } or { ok: false, error } (main/solver.js)
//   auth:          the manager sign-in from createAuth() (auth/authLogic.js)
export function createHandlers({
  employees,
  pickFile,
  parseFile,
  saveSchedule,
  loadSchedules,
  solve,
  printToPdf,
  savePdf,
  loadPdf,
  pdfIds,
  pickSavePath,
  writeFile,
  auth
}) {
  // The title line of the last sheet opened. The page only sends the shows to
  // generateSchedule, so the title is remembered here for the printed schedule.
  let lastSheetTitle = ''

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
        const { shows, title } = parseFile(filePath)
        lastSheetTitle = title ?? ''
        return { ok: true, shows }
      } catch (err) {
        return fail(err)
      }
    },

    // Saves the schedule, then makes its PDF and stores it with it.
    // The schedule matters more than the PDF: if the PDF step fails, the
    // schedule stays saved and the result says why ({ ok: true, pdf: false, pdfError }).
    async saveSchedule(schedule) {
      let id
      try {
        if (!schedule) throw new Error('No schedule to save')
        id = saveSchedule(JSON.stringify(schedule))
      } catch (err) {
        return fail(err)
      }
      try {
        const pdf = await printToPdf(scheduleToHtml(schedule))
        savePdf(id, pdf)
        return { ok: true, id, pdf: true }
      } catch (err) {
        const pdfError = err instanceof Error ? err.message : String(err)
        console.warn(`Schedule ${id} saved, but its PDF could not be made: ${pdfError}`)
        return { ok: true, id, pdf: false, pdfError }
      }
    },

    // The Manage Schedule page sends { date, shows, staff }. This builds the
    // solver input (adding the default rules) and runs the solver.
    // Returns the solver's { ok, schedule } or { ok: false, error }.
    async generateSchedule(request) {
      try {
        const built = buildSolverInput(request ?? {})
        if (!built.ok) return built
        const result = await solve(built.input)
        // Keep the shows (with end, rating, auditorium) and the sheet title with the
        // schedule, so the PDF can show them. The solver output only has show ids.
        if (result?.ok && result.schedule) {
          result.schedule.shows = built.input.shows
          result.schedule.sheetTitle = lastSheetTitle
        }
        return result
      } catch (err) {
        return fail(err)
      }
    },

    getSchedules() {
      try {
        const withPdf = pdfIds()
        // hasPdf lets View Schedules show or hide its download button
        const schedules = loadSchedules().map((row) => ({
          id: row.id,
          date: row.date,
          schedule: JSON.parse(row.schedule),
          hasPdf: withPdf.has(row.id)
        })) 
        return { ok: true, schedules }
      } catch (err) {
        return fail(err)
      }
    },

    // Manager sign-in (auth/authLogic.js). Passwords are never logged.
    // { ok: true, signedIn, isDefault, username, defaultUsername?, defaultPassword? }
    authStatus() {
      try {
        return { ok: true, ...auth.status() }
      } catch (err) {
        return fail(err)
      }
    },

    async signIn(credentials) {
      try {
        await auth.signIn(credentials?.username, credentials?.password)
        return { ok: true }
      } catch (err) {
        return fail(err)
      }
    },

    signOut() {
      try {
        auth.signOut()
        return { ok: true }
      } catch (err) {
        return fail(err)
      }
    },

    // form = { username, currentPassword, newPassword, confirmPassword } -> { ok: true, username }
    async changeCredentials(form) {
      try {
        const { username } = await auth.changeCredentials(form ?? {})
        return { ok: true, username }
      } catch (err) {
        return fail(err)
      }
    },

    // "Forgot password?": back to the default sign-in
    resetCredentials() {
      try {
        auth.resetCredentials()
        return { ok: true }
      } catch (err) {
        return fail(err)
      }
    },

    // For the View Schedules download button: asks where to save the stored
    // PDF and writes it there. Returns { ok: true, path }, { ok: false, canceled: true }
    // if the save window is closed, or { ok: false, error }.
    async downloadSchedulePdf(scheduleId) {
      try {
        const stored = loadPdf(Number(scheduleId))
        if (!stored) {
          return { ok: false, error: 'This schedule has no PDF. Generate it again to make one.' }
        }
        // Name it after the day the schedule is for (inside the saved JSON),
        // not the day it was saved (the table's date column).
        const scheduleDate = JSON.parse(stored.schedule)?.date
        const defaultName = scheduleDate ? `Server Schedule ${scheduleDate}.pdf` : 'Server Schedule.pdf'
        const filePath = await pickSavePath(defaultName)
        if (!filePath) return { ok: false, canceled: true }
        await writeFile(filePath, stored.pdf)
        return { ok: true, path: filePath }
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
  ipcMain.handle(CHANNELS.downloadSchedulePdf, (_, scheduleId) =>
    handlers.downloadSchedulePdf(scheduleId)
  )
  ipcMain.handle(CHANNELS.authStatus, () => handlers.authStatus())
  ipcMain.handle(CHANNELS.signIn, (_, credentials) => handlers.signIn(credentials))
  ipcMain.handle(CHANNELS.signOut, () => handlers.signOut())
  ipcMain.handle(CHANNELS.changeCredentials, (_, form) => handlers.changeCredentials(form))
  ipcMain.handle(CHANNELS.resetCredentials, () => handlers.resetCredentials())
  return handlers
}

export { SPREADSHEET_FILTERS }
