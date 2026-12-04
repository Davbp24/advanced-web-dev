// import sqlite3 from 'sqlite3'
import Database from 'better-sqlite3';
import { app } from 'electron';
import { join } from 'path';

const DATABASE_NAME = 'MovieTheater.db'
const TABLE_NAME = 'schedulesTable'
const TABLE_EMP_NAME = 'employeesTable'
const TABLE_SCHEDULE = `
  CREATE TABLE IF NOT EXISTS ${TABLE_NAME} (
    id       INTEGER PRIMARY KEY,
    date     TEXT NOT NULL,
    schedule TEXT NOT NULL
  ) 
`

// One stored PDF per saved schedule (schedule_id = schedulesTable.id).
// A separate table, so existing databases don't need changing: it's just created on start.
const TABLE_PDF_NAME = 'schedulePdfsTable'
const TABLE_PDF = `
  CREATE TABLE IF NOT EXISTS ${TABLE_PDF_NAME} (
    schedule_id INTEGER PRIMARY KEY,
    pdf         BLOB NOT NULL,
    created_at  TEXT NOT NULL
  )
`

const TABLE_EMP = `
  CREATE TABLE IF NOT EXISTS ${TABLE_EMP_NAME} (
    id       INTEGER PRIMARY KEY,
    occupation     TEXT NOT NULL,
    employee_name TEXT NOT NULL
  )
`

// The manager's sign-in (auth/authLogic.js). At most one row (id is always 1).
// Empty means the default sign-in (admin / 123) is still in use.
// Only a scrypt hash + salt of the password is stored, never the password.
const TABLE_CREDENTIAL_NAME = 'managerCredentialTable'
const TABLE_CREDENTIAL = `
  CREATE TABLE IF NOT EXISTS ${TABLE_CREDENTIAL_NAME} (
    id            INTEGER PRIMARY KEY CHECK (id = 1),
    username      TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    salt          TEXT NOT NULL,
    updated_at    TEXT NOT NULL
  )
`

let db; //necessary for initializedatabase function code


//TODO: check if there's a difference between the const db and let db.

// Create table with schema without breaking if it already exists
function createTable(db, tableSchema, dbCon = DATABASE_NAME) {
  try {
    db.exec(tableSchema)
    console.log('Table ' + dbCon + ' created successfully.')
  } catch (err) {
    const errorMsg = err.message.toLowerCase()
    // Fallback safeguard in case a schema is passed without 'IF NOT EXISTS'
    if (errorMsg.includes('already exists')) {
      console.log(`Table already exists. Continuing...`)
    } else {
      console.error(`Failed to create table with schema: ${tableSchema}\nPlease try again.`, err)
      throw err
    }
  } 
}

function readAllTables(db) {
  try {
    const tables = db
      .prepare(
        `
      SELECT name 
      FROM sqlite_schema 
      WHERE type = 'table' 
        AND name NOT LIKE 'sqlite_%'
    `
      )
      .all()

    const tableNames = tables.map((t) => t.name)
    console.log(tableNames)
  } catch (err) {
    console.error(`Failed to read all tables from database ${dbCon}. Please try again.`, err)
    throw err
  } 
}

function readTable(db, tableName = TABLE_NAME) {
  
  try {
    const rows = db.prepare(`SELECT * FROM ${tableName}`).all()

    console.log(`Items in the table ${tableName}:`)
    for (const row of rows) {
      console.log(row)
    }
  } catch (err) {
    console.error(`Failed to read values from table ${tableName}. Please try again.`, err)
    throw err
  } 
}

function readTableSchema(db, tableName = TABLE_NAME) {

  try {
    const result = db
      .prepare('SELECT sql FROM sqlite_schema WHERE type="table" AND name=?')
      .get(tableName)

    if (result) {
      console.log(result.sql)
    } else {
      console.log(`Table '${tableName}' not found.`)
    }
  } catch (err) {
    console.error(`Failed to read table schema from ${tableName}. Please try again.`, err)
    throw err
  } 
  
}

function addToTable(scheduleJson, db, tableName = TABLE_NAME) {

  try {
    const stmt = db.prepare(`INSERT INTO ${tableName} (date, schedule) VALUES (?, ?)`)

    // Format current date as YYYY-MM-DD (matches Python's datetime.date.today())
    const currentDate = new Date().toISOString().split('T')[0]

    // returns the new schedule's id, so its PDF can be linked to it
    return Number(stmt.run(currentDate, scheduleJson).lastInsertRowid)
  } catch (err) {
    console.error(`Failed to add to ${tableName}. Please try again.`, err)
    throw err
  } 
}

// Returns every saved schedule, newest first: [{ id, date, schedule }]
// (schedule is the JSON text that addToTable saved)
function readSchedules(db, tableName = TABLE_NAME) {
  return db.prepare(`SELECT id, date, schedule FROM ${tableName} ORDER BY id DESC`).all()
}

// Stores (or replaces) the PDF for one saved schedule. pdf is a Buffer.
function savePdf(db, scheduleId, pdf) {
  db.prepare(
    `INSERT OR REPLACE INTO ${TABLE_PDF_NAME} (schedule_id, pdf, created_at) VALUES (?, ?, ?)`
  ).run(scheduleId, pdf, new Date().toISOString())
}

// The stored PDF plus its schedule JSON (for the file name), or null if there's no PDF.
function loadPdf(db, scheduleId) {
  return (
    db
      .prepare(
        `SELECT p.pdf AS pdf, s.schedule AS schedule
         FROM ${TABLE_PDF_NAME} p JOIN ${TABLE_NAME} s ON s.id = p.schedule_id
         WHERE p.schedule_id = ?`
      )
      .get(scheduleId) ?? null
  )
}

// ids of every schedule that has a stored PDF
function listPdfIds(db) {
  return new Set(db.prepare(`SELECT schedule_id FROM ${TABLE_PDF_NAME}`).all().map((r) => r.schedule_id))
}

// The saved sign-in row, or null if the default is still in use.
function getCredential(db) {
  return (
    db
      .prepare(`SELECT username, password_hash, salt FROM ${TABLE_CREDENTIAL_NAME} WHERE id = 1`)
      .get() ?? null
  )
}

// Saves (or replaces) the one sign-in row in a single statement.
function saveCredential(db, { username, password_hash, salt }) {
  db.prepare(
    `INSERT OR REPLACE INTO ${TABLE_CREDENTIAL_NAME} (id, username, password_hash, salt, updated_at)
     VALUES (1, ?, ?, ?, ?)`
  ).run(username, password_hash, salt, new Date().toISOString())
}

// "Forgot password?": removes the sign-in row only. No other table is touched.
function clearCredential(db) {
  db.prepare(`DELETE FROM ${TABLE_CREDENTIAL_NAME}`).run()
}

function initializeDatabase(){
  const dbPath = join(app.getPath('userData'), DATABASE_NAME)
  db = new Database(dbPath)

  createTable(db, TABLE_SCHEDULE)
  createTable(db, TABLE_EMP)
  createTable(db, TABLE_PDF)
  createTable(db, TABLE_CREDENTIAL)

  return db
}

// ============================================================================

// readTableSchema()



export {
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
}