import { describe, expect, test } from 'vitest'
import {
  buildScheduleRows,
  escapeHtml,
  renderScheduleHtml,
  scheduleToHtml,
  to12Hour
} from '../main/schedulePdf.js'

// Same shape as a saved schedule: solver output + shows + sheetTitle.
function sampleSchedule(overrides = {}) {
  return {
    date: '2026-10-22',
    generated_at: '2026-12-02T12:00:00',
    status: 'OPTIMAL',
    sheetTitle: 'ROCKET SHEET COMPANY',
    shows: [
      {
        id: 'm1',
        title: 'Spider-Man BND',
        start: '12:30',
        end: '15:15',
        auditorium: 11,
        rating: 'PG13'
      },
      { id: 'm2', title: 'Verity', start: '12:40', end: '14:33', auditorium: 8, rating: 'R' },
      {
        id: 'm3',
        title: 'Spider-Man BND',
        start: '15:30',
        end: '18:15',
        auditorium: 11,
        rating: 'PG13'
      }
    ],
    assignments: [
      {
        server_id: 's1',
        name: 'Maya',
        shows: [
          { show_id: 'm1', title: 'Spider-Man BND', start: '12:30' },
          { show_id: 'm3', title: 'Spider-Man BND', start: '15:30' }
        ]
      },
      {
        server_id: 's2',
        name: 'Sam',
        shows: [
          { show_id: 'm1', title: 'Spider-Man BND', start: '12:30' },
          { show_id: 'm2', title: 'Verity', start: '12:40' }
        ]
      }
    ],
    warnings: [],
    ...overrides
  }
}

describe('buildScheduleRows (server -> shows becomes show -> servers)', () => {
  test('one row per show with every server that works it', () => {
    const { rows } = buildScheduleRows(sampleSchedule())

    expect(rows.map((r) => [r.showId, r.servers])).toEqual([
      ['m1', ['Maya', 'Sam']],
      ['m2', ['Sam']],
      ['m3', ['Maya']]
    ])
  })

  test('same auditorium twice in a day stays two rows with their own servers', () => {
    const { rows } = buildScheduleRows(sampleSchedule())
    const aud11 = rows.filter((r) => r.auditorium === 11)

    expect(aud11.map((r) => [r.start, r.servers])).toEqual([
      ['12:30', ['Maya', 'Sam']],
      ['15:30', ['Maya']]
    ])
  })

  test('matches by show id, not by title (same movie, same time, two auditoriums)', () => {
    const schedule = sampleSchedule({
      shows: [
        { id: 'm1', title: 'Wicked', start: '19:00', auditorium: 2 },
        { id: 'm2', title: 'Wicked', start: '19:00', auditorium: 5 }
      ],
      assignments: [{ name: 'Maya', shows: [{ show_id: 'm2', title: 'Wicked', start: '19:00' }] }]
    })
    const { rows } = buildScheduleRows(schedule)

    expect(rows.map((r) => [r.auditorium, r.servers])).toEqual([
      [2, []],
      [5, ['Maya']]
    ])
  })

  test('sorts by start time, then auditorium', () => {
    const schedule = sampleSchedule({
      shows: [
        { id: 'm1', title: 'B', start: '13:00', auditorium: 10 },
        { id: 'm2', title: 'A', start: '12:00', auditorium: 3 },
        { id: 'm3', title: 'C', start: '13:00', auditorium: 2 }
      ],
      assignments: []
    })

    expect(buildScheduleRows(schedule).rows.map((r) => r.showId)).toEqual(['m2', 'm3', 'm1'])
  })

  test('missing end, rating or auditorium become blank', () => {
    const schedule = sampleSchedule({
      shows: [{ id: 'm1', title: 'X', start: '12:00' }],
      assignments: []
    })
    const [row] = buildScheduleRows(schedule).rows

    expect([row.end, row.rating, row.auditorium]).toEqual(['', '', ''])
  })

  test('a schedule saved without its show list gives a clear error', () => {
    expect(() => buildScheduleRows({ assignments: [] })).toThrow('no show list')
  })
})

describe('unstaffed shows and servers below minimum', () => {
  test('a show with no server, or flagged uncovered, is unstaffed', () => {
    const schedule = sampleSchedule({
      assignments: [{ name: 'Maya', shows: [{ show_id: 'm1' }] }],
      warnings: [{ type: 'uncovered_show', show_id: 'm2', title: 'Verity', start: '12:40' }]
    })
    const { rows } = buildScheduleRows(schedule)

    expect(rows.map((r) => [r.showId, r.unstaffed])).toEqual([
      ['m1', false],
      ['m2', true],
      ['m3', true]
    ])
  })

  test('UNSTAFFED appears in the HTML for those rows', () => {
    const html = scheduleToHtml(sampleSchedule({ assignments: [] }))

    expect(html.match(/UNSTAFFED/g)).toHaveLength(3)
    expect(html).toContain('class="unstaffed"')
  })

  test('servers below their minimum are listed under the table', () => {
    const html = scheduleToHtml(
      sampleSchedule({
        warnings: [{ type: 'below_min_shows', server_id: 's2', name: 'Sam', missing: 2 }]
      })
    )

    expect(html).toContain('Below minimum:')
    expect(html).toContain('Sam (needs 2 more)')
  })

  test('no note when nobody is below minimum', () => {
    expect(scheduleToHtml(sampleSchedule())).not.toContain('Below minimum')
  })
})

describe('renderScheduleHtml', () => {
  test('has the sheet title, the schedule date, and the sheet columns plus SERVERS', () => {
    const html = scheduleToHtml(sampleSchedule())

    expect(html).toContain('<h1>ROCKET SHEET COMPANY</h1>')
    expect(html).toContain('Server schedule for 2026-10-22')
    expect(html).toContain(
      '<th>START</th><th>END</th><th>AUD</th><th>MOVIE</th><th>RATING</th><th>SERVERS</th>'
    )
    expect(html).toContain('<td>12:30 PM</td>')
    expect(html).toContain('<td>3:15 PM</td>')
    expect(html).toContain('<td>Maya, Sam</td>')
  })

  test('no title line when the sheet had none', () => {
    expect(scheduleToHtml(sampleSchedule({ sheetTitle: '' }))).not.toContain('<h1>')
  })

  test('prints on letter paper with the header repeated on every page', () => {
    const html = renderScheduleHtml({ rows: [] })

    expect(html).toContain('size: Letter portrait')
    expect(html).toContain('thead { display: table-header-group; }')
  })

  test('titles and names with special characters are printed as written', () => {
    const schedule = sampleSchedule({
      shows: [{ id: 'm1', title: 'Tom & Jerry <3', start: '12:00', auditorium: 1 }],
      assignments: [{ name: "O'Brien", shows: [{ show_id: 'm1' }] }]
    })
    const html = scheduleToHtml(schedule)

    expect(html).toContain('Tom &amp; Jerry &lt;3')
    expect(html).toContain('O&#39;Brien')
    expect(html).not.toContain('<3')
  })
})

describe('helpers', () => {
  test.each([
    ['00:05', '12:05 AM'],
    ['09:30', '9:30 AM'],
    ['12:00', '12:00 PM'],
    ['15:15', '3:15 PM'],
    ['', ''],
    ['late', 'late']
  ])('to12Hour(%s) = %s', (input, expected) => {
    expect(to12Hour(input)).toBe(expected)
  })

  test('escapeHtml handles null', () => {
    expect(escapeHtml(null)).toBe('')
  })
})
