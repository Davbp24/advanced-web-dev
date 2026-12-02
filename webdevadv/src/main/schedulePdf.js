// Turns a saved schedule into the printable server schedule.
//
// The solver answers "each server -> their shows", but the theater's sheet is
// "each show -> its servers". buildScheduleRows flips it (matching by show id,
// never by auditorium, since one auditorium is used many times a day), and
// renderScheduleHtml lays the rows out like the sheet: START, END, AUD, MOVIE,
// RATING, plus a SERVERS column. The HTML is printed to PDF in index.js.
//
// No Electron imports here, so this file can be unit tested directly.

// schedule: the saved schedule = solver output plus `shows` and `sheetTitle`
// (attached by generateSchedule in ipc.js).
// Returns { rows, belowMinimum }.
export function buildScheduleRows(schedule) {
  const shows = schedule?.shows
  if (!Array.isArray(shows) || shows.length === 0) {
    throw new Error('This schedule has no show list, so it can’t be printed. Generate it again.')
  }

  const serversByShow = new Map(shows.map((show) => [show.id, []]))
  for (const assignment of schedule.assignments ?? []) {
    for (const worked of assignment.shows ?? []) {
      serversByShow.get(worked.show_id)?.push(assignment.name)
    }
  }

  const warnings = schedule.warnings ?? []
  const uncovered = new Set(
    warnings.filter((w) => w.type === 'uncovered_show').map((w) => w.show_id)
  )

  const rows = shows
    .map((show) => {
      const servers = serversByShow.get(show.id)
      return {
        showId: show.id,
        start: show.start ?? '',
        end: show.end ?? '',
        auditorium: show.auditorium ?? '',
        title: show.title ?? '',
        rating: show.rating ?? '',
        servers,
        unstaffed: servers.length === 0 || uncovered.has(show.id)
      }
    })
    .sort((a, b) => a.start.localeCompare(b.start) || compareAuditorium(a.auditorium, b.auditorium))

  const belowMinimum = warnings
    .filter((w) => w.type === 'below_min_shows')
    .map((w) => ({ name: w.name, missing: w.missing }))

  return { rows, belowMinimum }
}

function compareAuditorium(a, b) {
  return String(a).localeCompare(String(b), undefined, { numeric: true })
}

// '15:15' -> '3:15 PM'; anything else is shown as given ('' stays blank).
export function to12Hour(hhmm) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm ?? '')
  if (!match) return hhmm ?? ''
  const hour = Number(match[1])
  const suffix = hour < 12 ? 'AM' : 'PM'
  return `${hour % 12 === 0 ? 12 : hour % 12}:${match[2]} ${suffix}`
}

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ESCAPES[ch])
}

// Builds the whole printable page. Letter paper; the header row repeats on
// every printed page when the table runs long.
export function renderScheduleHtml({
  rows,
  belowMinimum = [],
  sheetTitle = '',
  date = '',
  generatedAt = ''
}) {
  const body = rows
    .map((row) => {
      const servers = row.unstaffed
        ? '<span class="unstaffed-label">UNSTAFFED</span>'
        : escapeHtml(row.servers.join(', '))
      return `<tr${row.unstaffed ? ' class="unstaffed"' : ''}>
  <td>${escapeHtml(to12Hour(row.start))}</td>
  <td>${escapeHtml(to12Hour(row.end))}</td>
  <td class="aud">${escapeHtml(row.auditorium)}</td>
  <td>${escapeHtml(row.title)}</td>
  <td>${escapeHtml(row.rating)}</td>
  <td>${servers}</td>
</tr>`
    })
    .join('\n')

  const note = belowMinimum.length
    ? `<p class="note"><strong>Below minimum:</strong> ${belowMinimum
        .map((b) => `${escapeHtml(b.name)} (needs ${escapeHtml(b.missing)} more)`)
        .join(', ')}</p>`
    : ''

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>Server Schedule ${escapeHtml(date)}</title>
<style>
  @page { size: Letter portrait; margin: 0.5in; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 11pt; color: #111; margin: 0; }
  h1 { font-size: 14pt; margin: 0 0 2pt; }
  .date { font-size: 12pt; margin: 0 0 10pt; }
  table { width: 100%; border-collapse: collapse; }
  thead { display: table-header-group; }
  tr { page-break-inside: avoid; }
  th, td { border: 1px solid #999; padding: 4pt 6pt; text-align: left; vertical-align: top; }
  th { background: #e6e6e6; font-weight: bold; }
  td.aud { text-align: center; }
  tr.unstaffed td { background: #fde8e8; }
  .unstaffed-label { color: #b00020; font-weight: bold; }
  .note { margin-top: 10pt; }
  .generated { margin-top: 6pt; font-size: 9pt; color: #555; }
</style>
</head>
<body>
${sheetTitle ? `<h1>${escapeHtml(sheetTitle)}</h1>` : ''}
<p class="date"><strong>Server schedule for ${escapeHtml(date)}</strong></p>
<table>
<thead><tr><th>START</th><th>END</th><th>AUD</th><th>MOVIE</th><th>RATING</th><th>SERVERS</th></tr></thead>
<tbody>
${body}
</tbody>
</table>
${note}
${generatedAt ? `<p class="generated">Generated ${escapeHtml(formatGenerated(generatedAt))}</p>` : ''}
</body>
</html>`
}

// '2026-12-02T00:28:25' -> '2026-12-02 12:28 AM'; anything else is shown as given.
function formatGenerated(iso) {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(iso)
  return match ? `${match[1]} ${to12Hour(match[2])}` : iso
}

// One call for ipc.js: saved schedule -> HTML ready to print.
export function scheduleToHtml(schedule) {
  const { rows, belowMinimum } = buildScheduleRows(schedule)
  return renderScheduleHtml({
    rows,
    belowMinimum,
    sheetTitle: schedule.sheetTitle ?? '',
    date: schedule.date ?? '',
    generatedAt: schedule.generated_at ?? ''
  })
}
