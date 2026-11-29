import { electronAPI } from '@electron-toolkit/preload'
import { contextBridge, ipcRenderer } from 'electron'

// Custom APIs for renderer
const api = {
  solve: (data) => ipcRenderer.invoke('solve', data),

  // Employees: addEmployee({ name, occupation }) -> { ok, id }
  //            getEmployees() -> { ok, employees: [{ id, employee_name, occupation }] }
  addEmployee: (employee) => ipcRenderer.invoke('employees:add', employee),
  getEmployees: () => ipcRenderer.invoke('employees:getAll'),

  // Opens a file picker and parses the spreadsheet -> { ok, shows } or { ok: false, canceled }
  openSpreadsheet: () => ipcRenderer.invoke('spreadsheet:open'),

  // Saves a solver schedule to the database -> { ok }
  saveSchedule: (schedule) => ipcRenderer.invoke('schedules:save', schedule),

  // Saved schedules, newest first -> { ok, schedules: [{ id, date, schedule }] }
  getSchedules: () => ipcRenderer.invoke('schedules:getAll')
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
