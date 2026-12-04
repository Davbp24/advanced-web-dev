// Turns what the manager enters on the Manage Schedule page into the exact
// input the solver (solver/solver.py) expects.
//
// The page only needs to collect three things:
//   date:  'YYYY-MM-DD' (an <input type="date"> gives this format)
//   shows: the list from window.api.openSpreadsheet()
//   staff: the employees working that day, each with their shift times:
//          [{ id, employee_name, shift_start: 'HH:MM', shift_end: 'HH:MM' }]
//          (rows from window.api.getEmployees() plus two <input type="time"> values;
//           `name` works in place of `employee_name`)
//
// The rules live here so every schedule uses the same ones.

// Values confirmed with David (see solver/sample_input.json).
export const DEFAULT_RULES = Object.freeze({
  first_show_after_shift_start: 60, // avoid shows in the first hour of a shift
  no_show_before_shift_end: 30, // avoid shows in the last 30 minutes of a shift
  // Spacing between a server's show starts. None of these are hard limits: every
  // show must be covered, so the solver will go closer when it has to, and warns.
  shortest_minutes_between_show_starts: 20, // under 20 is avoided hardest
  min_minutes_between_show_starts: 45, // 20-44 is used only to fill gaps
  preferred_minutes_between_show_starts: 60, // 45-59 is fine, 60+ is ideal
  min_shows_per_server: 4,
  min_servers_per_show: 1,
  max_servers_per_show: 2
})

const DATE_FORMAT = /^\d{4}-\d{2}-\d{2}$/
const TIME_FORMAT = /^([01]?\d|2[0-3]):[0-5]\d$/

function fail(error) {
  return { ok: false, error }
}

// Returns { ok: true, input } ready for the solver, or { ok: false, error }
// with a message the page can show as is.
export function buildSolverInput({ date, shows, staff } = {}, rules = DEFAULT_RULES) {
  if (!date || !DATE_FORMAT.test(date)) return fail('Pick a date for the schedule')
  if (!Array.isArray(shows) || shows.length === 0) {
    return fail('Upload the showtimes spreadsheet first')
  }
  if (!Array.isArray(staff) || staff.length === 0) {
    return fail('Select at least one employee who is working')
  }

  const servers = []
  for (const person of staff) {
    const name = (person?.employee_name ?? person?.name ?? '').trim()
    if (person?.id === undefined || person?.id === null || !name) {
      return fail('Every selected employee needs an id and a name')
    }
    if (!TIME_FORMAT.test(person.shift_start ?? '') || !TIME_FORMAT.test(person.shift_end ?? '')) {
      return fail(`Enter a shift start and end time for ${name}`)
    }
    servers.push({
      id: String(person.id),
      name,
      shift_start: person.shift_start,
      shift_end: person.shift_end
    })
  }

  return {
    ok: true,
    input: {
      date,
      rules: { ...rules },
      servers,
      shows
    }
  }
}
