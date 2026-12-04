import { app, shell, BrowserWindow, ipcMain, dialog } from 'electron'
import { runSolver, solverCommand } from './solver'
import { join } from 'path'
import { writeFile } from 'fs/promises'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import {
  initializeDatabase,
  addToTable,
  readSchedules,
  savePdf,
  loadPdf,
  listPdfIds,
  getCredential,
  saveCredential,
  clearCredential,
  db
} from '../../database/initialize'
import { createAuth } from '../../auth/authLogic'
import XLSX from 'xlsx'
import employeeDB from '../../employee/empDBLogic'
import { parseSheet, readSheetTitle } from '../../parser/parse'
import { registerIpcHandlers, SPREADSHEET_FILTERS } from './ipc'

function createWindow() {
  // Create the browser window.
  const mainWindow = new BrowserWindow({
    width: 900,
    height: 670,
    show: false,
    autoHideMenuBar: true,
    // Window/taskbar icon on Windows and Linux (Mac uses the Dock icon instead)
    ...(process.platform !== 'darwin' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // HMR for renderer base on electron-vite cli.
  // Load the remote URL for development or the local html file for production.
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
// Prints an HTML page to a PDF (Buffer) in a hidden window: Electron's built-in
// printToPDF, so nothing extra has to be installed. Used for the schedule PDF.
async function htmlToPdf(html) {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true } })
  try {
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
    return await win.webContents.printToPDF({ pageSize: 'Letter', printBackground: true })
  } finally {
    win.destroy()
  }
}

app.whenReady().then(() => {
  // Set app user model id for windows
  electronApp.setAppUserModelId('com.electron')

  // In dev, the Mac Dock would show Electron's icon. The installed Mac app
  // already gets the theater icon from build/icon.icns.
  if (process.platform === 'darwin' && is.dev) app.dock?.setIcon(icon)

  initializeDatabase()
  // Default open or close DevTools by F12 in development
  // and ignore CommandOrControl + R in production.
  // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // IPC test
  ipcMain.on('ping', () => console.log('pong'))
  // Runs the solver: Python in development, the bundled program in the installed app.
  const solve = (data) =>
    runSolver(
      data,
      solverCommand({
        isPackaged: app.isPackaged,
        resourcesPath: process.resourcesPath,
        appPath: app.getAppPath(),
        platform: process.platform
      })
    )

  ipcMain.handle('solve', (_, data) => {
    if (!data || !data.rules || !Array.isArray(data.servers) || !Array.isArray(data.shows)) {
      return { ok: false, error: 'Invalid request: expected rules plus lists of servers and shows' }
    }
    return solve(data)
  })

  // The manager sign-in, saved in the database's one-row credential table
  const auth = createAuth({
    store: {
      get: () => getCredential(db),
      save: (row) => saveCredential(db, row),
      clear: () => clearCredential(db)
    }
  })

  registerIpcHandlers(ipcMain, {
    auth,
    employees: employeeDB,
    pickFile: async () => {
      const result = await dialog.showOpenDialog({
        properties: ['openFile'],
        filters: SPREADSHEET_FILTERS
      })
      return result.canceled ? null : result.filePaths[0]
    },
    parseFile: (filePath) => {
      const workbook = XLSX.readFile(filePath, { cellDates: true })
      return { ...parseSheet(workbook), title: readSheetTitle(workbook) }
    },
    saveSchedule: (scheduleJson) => addToTable(scheduleJson, db),
    printToPdf: htmlToPdf,
    savePdf: (scheduleId, pdf) => savePdf(db, scheduleId, pdf),
    loadPdf: (scheduleId) => loadPdf(db, scheduleId),
    pdfIds: () => listPdfIds(db),
    pickSavePath: async (defaultName) => {
      const result = await dialog.showSaveDialog({
        defaultPath: defaultName,
        filters: [{ name: 'PDF', extensions: ['pdf'] }]
      })
      return result.canceled || !result.filePath ? null : result.filePath
    },
    writeFile: (filePath, data) => writeFile(filePath, data),
    loadSchedules: () => readSchedules(db),
    solve
  })

  createWindow()

  app.on('activate', function () {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.

//close database connection completely before the application finishes.
app.on('before-quit', () => {
  if (db?.open) db.close()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and require them here.
