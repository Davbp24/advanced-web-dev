import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { buildSolverInput, DEFAULT_RULES } from '../main/schedule.js'
import { runSolver } from '../main/solver.js'

// What the Manage Schedule page would send.
function request(overrides = {}) {
  return {
    date: '2026-10-30',
    shows: [
      { id: 'm1', title: 'Movie 1', start: '12:30', auditorium: 1 },
      { id: 'm2', title: 'Movie 2', start: '13:00', auditorium: 2 }
    ],
    staff: [
      { id: 1, employee_name: 'Alex', occupation: 'Server', shift_start: '11:30', shift_end: '18:00' },
      { id: 2, name: 'Sam', shift_start: '12:00', shift_end: '19:00' }
    ],
    ...overrides
  }
}

describe('buildSolverInput', () => {
  test('builds the solver input with the default rules', () => {
    const result = buildSolverInput(request())
    expect(result.ok).toBe(true)
    expect(result.input.date).toBe('2026-10-30')
    expect(result.input.rules).toEqual(DEFAULT_RULES)
    expect(result.input.shows).toHaveLength(2)
  })

  test('turns employee rows into solver servers', () => {
    const { input } = buildSolverInput(request())
    expect(input.servers).toEqual([
      { id: '1', name: 'Alex', shift_start: '11:30', shift_end: '18:00' },
      { id: '2', name: 'Sam', shift_start: '12:00', shift_end: '19:00' }
    ])
  })

  test('returns a copy of the rules, so changing one schedule cannot change the defaults', () => {
    const { input } = buildSolverInput(request())
    input.rules.min_shows_per_server = 99
    expect(DEFAULT_RULES.min_shows_per_server).toBe(4)
  })

  test.each([
    ['no date', { date: '' }, 'Pick a date'],
    ['wrong date format', { date: '10/30/2026' }, 'Pick a date'],
    ['no spreadsheet yet', { shows: [] }, 'Upload the showtimes spreadsheet'],
    ['nobody selected', { staff: [] }, 'Select at least one employee'],
    ['missing shift time', { staff: [{ id: 1, employee_name: 'Alex', shift_start: '11:30' }] }, 'Enter a shift start and end time for Alex'],
    ['12-hour time', { staff: [{ id: 1, employee_name: 'Alex', shift_start: '11:30', shift_end: '6:00pm' }] }, 'Enter a shift start and end time for Alex'],
    ['employee without a name', { staff: [{ id: 1, shift_start: '11:30', shift_end: '18:00' }] }, 'needs an id and a name']
  ])('refuses %s with a readable message', (_name, overrides, message) => {
    const result = buildSolverInput(request(overrides))
    expect(result.ok).toBe(false)
    expect(result.error).toContain(message)
  })

  test('handles being called with nothing', () => {
    expect(buildSolverInput().ok).toBe(false)
  })
})

// End to end: the page's request -> buildSolverInput -> the real Python solver.
// Proves the built input is something the solver actually accepts.
describe('built input runs through the real solver', () => {
  const VENV_PYTHON =
    process.platform === 'win32'
      ? join('solver', '.venv', 'Scripts', 'python.exe')
      : join('solver', '.venv', 'bin', 'python')

  function solverOptions() {
    const options = { script: join('solver', 'solver.py') }
    if (!process.env.PYTHON_PATH && existsSync(VENV_PYTHON)) options.python = VENV_PYTHON
    return options
  }

  test('a full day from the sample file produces a schedule', { timeout: 30_000 }, async () => {
    const sample = JSON.parse(await readFile(join('solver', 'sample_input.json'), 'utf8'))
    // Shape the sample like the page would: employee rows + shift times
    const staff = sample.servers.map((s, i) => ({
      id: i + 1,
      employee_name: s.name,
      occupation: 'Server',
      shift_start: s.shift_start,
      shift_end: s.shift_end
    }))

    const built = buildSolverInput({ date: sample.date, shows: sample.shows, staff })
    expect(built.ok).toBe(true)

    const res = await runSolver(built.input, solverOptions())
    expect(res.ok, `Solver failed: ${res.error}`).toBe(true)
    expect(['OPTIMAL', 'FEASIBLE']).toContain(res.schedule.status)
    expect(res.schedule.date).toBe(sample.date)
    expect(res.schedule.assignments.map((a) => a.name)).toEqual(staff.map((s) => s.employee_name))
    expect(res.schedule.warnings).toEqual([])
  })
})
