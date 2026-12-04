import { electronAPI } from '@electron-toolkit/preload'
import { contextBridge, ipcRenderer } from 'electron'

// Custom APIs for renderer
const api = {
  solve: (data) => ipcRenderer.invoke('solve', data),

  // Employees: addEmployee({ name, occupation }) -> { ok, id }
  //            getEmployees() -> { ok, employees: [{ id, employee_name, occupation }] }
  addEmployee: (employee) => ipcRenderer.invoke('employees:add', employee),
  getEmployees: () => ipcRenderer.invoke('employees:getAll'),
  editEmployee: (employee) => ipcRenderer.invoke('employees:edit', employee),
  deleteEmployee: (employee) => ipcRenderer.invoke('employees:delete', employee),

  // Opens a file picker and parses the spreadsheet -> { ok, shows } or { ok: false, canceled }
  openSpreadsheet: () => ipcRenderer.invoke('spreadsheet:open'),

  // Saves a solver schedule to the database and stores its PDF
  //   -> { ok: true, id, pdf: true } | { ok: true, id, pdf: false, pdfError } | { ok: false, error }
  saveSchedule: (schedule) => ipcRenderer.invoke('schedules:save', schedule),

  // Saved schedules, newest first -> { ok, schedules: [{ id, date, schedule }] }
  getSchedules: () => ipcRenderer.invoke('schedules:getAll'),

  // Builds the solver input and runs the solver in one call.
  // generateSchedule({ date: 'YYYY-MM-DD', shows, staff: [{ id, employee_name, shift_start, shift_end }] })
  //   -> { ok: true, schedule } or { ok: false, error }
  generateSchedule: (request) => ipcRenderer.invoke('schedules:generate', request),

  // Saves a schedule's stored PDF wherever the user picks (for the View Schedules button).
  // downloadSchedulePdf(id) -> { ok: true, path } | { ok: false, canceled: true } | { ok: false, error }
  // getSchedules() items have hasPdf: true when a PDF is stored for that schedule.
  downloadSchedulePdf: (id) => ipcRenderer.invoke('schedules:downloadPdf', id),

  // Manager sign-in. Every result is { ok: true, ... } or { ok: false, error }.
  // getAuthStatus() -> { ok, signedIn, isDefault, username, defaultUsername?, defaultPassword? }
  //   (the defaults are only included while they're still the sign-in)
  getAuthStatus: () => ipcRenderer.invoke('auth:status'),
  // signIn({ username, password }) -> { ok: true } | { ok: false, error }
  signIn: (credentials) => ipcRenderer.invoke('auth:signIn', credentials),
  signOut: () => ipcRenderer.invoke('auth:signOut'),
  // changeCredentials({ username, currentPassword, newPassword, confirmPassword })
  //   -> { ok: true, username } | { ok: false, error }  (leave newPassword blank to change only the username)
  changeCredentials: (form) => ipcRenderer.invoke('auth:change', form),
  // "Forgot password?": back to the default sign-in -> { ok: true }
  resetCredentials: () => ipcRenderer.invoke('auth:reset')
}

// Use `contextBridge` APIs to expose Electron APIs to
// renderer only if context isolation is enabled, otherwise
// just add to the DOM global.
if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  window.electron = electronAPI
  window.api = api
}
