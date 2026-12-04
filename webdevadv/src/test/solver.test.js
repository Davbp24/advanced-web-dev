import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, test, expect } from 'vitest'
import { runSolver } from '../main/solver'

/**
 * Solver tests
 *
 * These check the scheduling RULES, not exact assignments. Several schedules can tie
 * for the best score, so the solver may return a different (equally valid) one after
 * any change. Checking rules keeps the tests passing for every valid schedule and
 * failing for every invalid one.
 *
 * SET-UP (local)
 *   cd webdevadv/solver
 *   python3 -m venv .venv
 *   .venv/bin/pip install -r requirements.txt
 *   cd .. && npm test
 *
 * The tests use solver/.venv if it exists, otherwise PYTHON_PATH or python3 (CI).
 */

const SCRIPT = join('solver', 'solver.py')
const VENV_PYTHON =
  process.platform === 'win32'
    ? join('solver', '.venv', 'Scripts', 'python.exe')
    : join('solver', '.venv', 'bin', 'python')

function solverOptions() {
  const options = { script: SCRIPT }
  if (!process.env.PYTHON_PATH && existsSync(VENV_PYTHON)) options.python = VENV_PYTHON
  return options
}

async function loadInput(file) {
  return JSON.parse(await readFile(join('solver', file), 'utf8'))
}

function toMinutes(hhmm) {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

/**
 * Checks a finished schedule against the rules.
 *
 * Hard rules (must never break):
 *   - a server only gets shows that start while they're on shift
 *   - no show has more than the max number of servers
 *   - every show is covered if anyone is on shift when it starts
 *   - any show left uncovered is reported in the warnings
 * Soft rules (may bend to cover a show, but every bend must be warned):
 *   - shows in the first hour / last 30 min of a shift
 *   - a server's shows starting less than min_minutes_between_show_starts apart
 *
 * Returns a list of problems; an empty list means the schedule is valid.
 */
function findRuleViolations(input, schedule) {
  const { rules, servers, shows } = input
  const problems = []
  const serversById = new Map(servers.map((s) => [s.id, s]))
  const showsById = new Map(shows.map((m) => [m.id, m]))
  const serversPerShow = new Map(shows.map((m) => [m.id, 0]))
  const warnings = schedule.warnings ?? []
  const warned = (type, test) => warnings.some((w) => w.type === type && test(w))

  for (const assignment of schedule.assignments) {
    const server = serversById.get(assignment.server_id)
    if (!server) {
      problems.push(`Unknown server in output: ${assignment.server_id}`)
      continue
    }
    const shiftStart = toMinutes(server.shift_start)
    const shiftEnd = toMinutes(server.shift_end)
    const starts = []

    for (const { show_id } of assignment.shows) {
      const show = showsById.get(show_id)
      if (!show) {
        problems.push(`Unknown show in output: ${show_id}`)
        continue
      }
      const start = toMinutes(show.start)
      if (start < shiftStart || start > shiftEnd) {
        problems.push(`${server.name} has ${show.start}, when they're not on shift`)
      }
      const early = start < shiftStart + rules.first_show_after_shift_start
      const late = start > shiftEnd - rules.no_show_before_shift_end
      if (
        (early || late) &&
        !warned('outside_preferred_window', (w) => w.server_id === server.id && w.show_id === show_id)
      ) {
        problems.push(`${server.name} has ${show.start} outside their preferred window, with no warning`)
      }
      serversPerShow.set(show_id, serversPerShow.get(show_id) + 1)
      starts.push({ start, label: show.start })
    }

    starts.sort((a, b) => a.start - b.start)
    for (let i = 1; i < starts.length; i++) {
      const gap = starts[i].start - starts[i - 1].start
      if (
        gap < rules.min_minutes_between_show_starts &&
        !warned('short_gap', (w) => w.server_id === server.id && w.from === starts[i - 1].label && w.to === starts[i].label)
      ) {
        problems.push(`${server.name} has ${starts[i - 1].label} and ${starts[i].label} (${gap} min), with no warning`)
      }
    }
  }

  for (const show of shows) {
    const count = serversPerShow.get(show.id)
    const start = toMinutes(show.start)
    const someoneOnShift = servers.some(
      (s) => toMinutes(s.shift_start) <= start && start <= toMinutes(s.shift_end)
    )
    if (count > rules.max_servers_per_show) {
      problems.push(`Show ${show.id} has ${count} servers (max ${rules.max_servers_per_show})`)
    }
    if (count < rules.min_servers_per_show && someoneOnShift) {
      problems.push(`Show ${show.id} (${show.start}) has no server, but someone was on shift`)
    }
    if (count < rules.min_servers_per_show && !warned('uncovered_show', (w) => w.show_id === show.id)) {
      problems.push(`Show ${show.id} (${show.start}) is uncovered, with no warning`)
    }
  }
  return problems
}

function minutesToTime(total) {
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

describe('solver', () => {
  test('normal day: every show covered, everyone at minimum, no rules bent', { timeout: 30_000 }, async () => {
    const input = await loadInput('sample_input.json')
    const res = await runSolver(input, solverOptions())

    expect(res.ok, `Solver failed: ${res.error}`).toBe(true)
    const schedule = res.schedule

    expect(['OPTIMAL', 'FEASIBLE']).toContain(schedule.status)
    expect(schedule.date).toBe(input.date)
    expect(schedule.assignments).toHaveLength(input.servers.length)
    expect(findRuleViolations(input, schedule)).toEqual([])

    // A fully staffed day shouldn't need to bend any rule
    expect(schedule.warnings).toEqual([])

    for (const a of schedule.assignments) {
      expect(a.shows.length, `${a.name} is below minimum`).toBeGreaterThanOrEqual(
        input.rules.min_shows_per_server
      )
    }
  })

  test('understaffed day: still covers every show, and warns about each bent rule', { timeout: 30_000 }, async () => {
    const input = await loadInput('test_understaffed.json')
    const res = await runSolver(input, solverOptions())

    expect(res.ok, `Solver failed: ${res.error}`).toBe(true)
    const schedule = res.schedule

    expect(['OPTIMAL', 'FEASIBLE']).toContain(schedule.status)
    expect(findRuleViolations(input, schedule)).toEqual([])

    // Nothing is left uncovered...
    expect(schedule.warnings.filter((w) => w.type === 'uncovered_show')).toEqual([])
    // ...because rules were bent to do it, and those are reported
    expect(schedule.warnings.length).toBeGreaterThan(0)
  })

  test('one server covers every show on their shift (e.g. 13 shows before noon)', { timeout: 30_000 }, async () => {
    const { rules } = await loadInput('sample_input.json')
    const shows = Array.from({ length: 13 }, (_, i) => ({
      id: `m${i + 1}`,
      title: `Movie ${i + 1}`,
      start: minutesToTime(9 * 60 + 30 + i * 12),
      auditorium: (i % 8) + 1
    }))
    const input = {
      date: '2026-12-03',
      rules,
      servers: [{ id: 's1', name: 'Opener', shift_start: '09:00', shift_end: '12:30' }],
      shows
    }
    const res = await runSolver(input, solverOptions())

    expect(res.ok, `Solver failed: ${res.error}`).toBe(true)
    expect(res.schedule.assignments[0].shows).toHaveLength(13)
    expect(findRuleViolations(input, res.schedule)).toEqual([])
  })

  test('a show nobody is on shift for is reported as uncovered', { timeout: 30_000 }, async () => {
    const input = await loadInput('sample_input.json')
    input.shows.push({ id: 'early', title: 'Early Show', start: '10:00', auditorium: 5 })
    const res = await runSolver(input, solverOptions())

    expect(res.ok, `Solver failed: ${res.error}`).toBe(true)
    const uncovered = res.schedule.warnings.filter((w) => w.type === 'uncovered_show')
    expect(uncovered.map((w) => w.show_id)).toEqual(['early'])
    expect(findRuleViolations(input, res.schedule)).toEqual([])
  })
})

describe('solver input validation', () => {
  // Each case breaks the sample input in one way and checks the solver
  // refuses with a readable message instead of crashing with a traceback.
  const cases = [
    ['missing date', (d) => delete d.date, "Missing 'date'"],
    ['bad date format', (d) => (d.date = '10/30/2026'), 'Date must be YYYY-MM-DD'],
    ['missing rule', (d) => delete d.rules.min_shows_per_server, "Missing rule 'min_shows_per_server'"],
    ['min servers above max', (d) => (d.rules.max_servers_per_show = 0), "can't be more than max_servers_per_show"],
    ['no servers', (d) => (d.servers = []), 'No servers to schedule'],
    ['no shows', (d) => (d.shows = []), 'No shows to schedule'],
    ['12-hour time', (d) => (d.servers[1].shift_end = '7:00pm'), "invalid shift_end '7:00pm'"],
    ['shift ends before it starts', (d) => (d.servers[1].shift_end = '11:00'), 'ends (11:00) before it starts (12:00)'],
    ['duplicate server id', (d) => (d.servers[2].id = 's1'), "Duplicate server id 's1'"],
    ['show missing start', (d) => delete d.shows[0].start, "is missing 'start'"],
    ['impossible show time', (d) => (d.shows[0].start = '25:00'), "invalid start '25:00'"]
  ]

  test.each(cases)('%s', { timeout: 30_000 }, async (_name, breakInput, expectedMessage) => {
    const input = await loadInput('sample_input.json')
    breakInput(input)
    const res = await runSolver(input, solverOptions())

    expect(res.ok).toBe(false)
    expect(res.error).toContain("Can't build the schedule")
    expect(res.error).toContain(expectedMessage)
    expect(res.error).not.toContain('Traceback')
  })
})