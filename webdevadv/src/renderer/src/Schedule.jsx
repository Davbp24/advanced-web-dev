import './assets/globals.css'
import './assets/management.css'
import './assets/employees.css'
import './assets/schedule.css'

import { useState } from 'react'
import { useNavigate } from 'react-router-dom'

// Temporary schedule shared by all dates while the database is unavailable.
const employees = [
  { id: 1, employee: 'Alex Morgan', movie: 'Arrival', time: '12:00 PM' },
  { id: 2, employee: 'Casey Rivera', movie: 'Spirited Away', time: '12:30 PM' },
  { id: 3, employee: 'Jordan Lee', movie: 'The Iron Giant', time: '1:15 PM' },
  { id: 4, employee: 'Sam Patel', movie: 'Dune', time: '2:00 PM' },
  { id: 5, employee: 'Taylor Brooks', movie: 'Hidden Figures', time: '3:00 PM' },
  { id: 6, employee: 'Riley Chen', movie: 'Arrival', time: '4:15 PM' },
  { id: 7, employee: 'Morgan Ellis', movie: 'Spirited Away', time: '5:30 PM' },
  { id: 8, employee: 'Jamie Park', movie: 'The Iron Giant', time: '6:00 PM' },
  { id: 9, employee: 'Avery Scott', movie: 'Dune', time: '7:15 PM' },
  { id: 10, employee: 'Drew Bell', movie: 'Hidden Figures', time: '8:30 PM' }
]

function formatDate(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return [year, month, day].join('-')
}

function Schedule() {
  const navigate = useNavigate()
  const [selectedDate, setSelectedDate] = useState(() => formatDate(new Date()))

  // COMMENTED OUT DATABASE INTEGRATION
  
  // const [schedules, setSchedules] = useState(null)
  // const [error, setError] = useState(false)

  // useEffect(() => {
  //   let canceled = false

  //   async function loadSchedules() {
  //     try {
  //       const result = await window.api.getSchedules()
  //       if (!result.ok) throw new Error(result.error)
  //       if (!canceled) setSchedules(result.schedules)
  //     } catch {
  //       if (!canceled) setError(true)
  //     }
  //   }

  //   loadSchedules()
  //   return () => {
  //     canceled = true
  //   }
  // }, [])

  function moveDay(offset) {
    setSelectedDate((currentDate) => {
      const date = new Date(currentDate + 'T12:00:00')
      date.setDate(date.getDate() + offset)
      return formatDate(date)
    })
  }

  return (
    <main className="schedule-page">
      <button className="sign-out-button" type="button" onClick={() => navigate('/management')}>
        Back
      </button>
      <section className="schedule-panel" aria-labelledby="schedule-title">
        <h1 id="schedule-title">Manage Schedule</h1>
        <div className="schedule-toolbar">
          <div className="schedule-actions">
            <button className="employee-button employee-create-button" type="button">
              Create
            </button>
            <button className="employee-button employee-delete-button" type="button">
              Delete
            </button>
            <button className="employee-button schedule-print-button" type="button">
              Print
            </button>
          </div>

          <div className="schedule-date-bar">
            <div className="schedule-day-buttons">
              <button
                className="employee-button employee-edit-button"
                type="button"
                aria-label="Previous day"
                onClick={() => moveDay(-1)}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
                  <polyline
                    points="15 6 9 12 15 18"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  />
                </svg>
              </button>
              <button
                className="employee-button employee-edit-button"
                type="button"
                aria-label="Next day"
                onClick={() => moveDay(1)}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
                  <polyline
                    points="9 6 15 12 9 18"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  />
                </svg>
              </button>
            </div>
            <input
              className="schedule-date"
              type="date"
              aria-label="Schedule date"
              value={selectedDate}
              onChange={(event) => {
                if (event.target.value) setSelectedDate(event.target.value)
              }}
            />
          </div>
          
        </div>

        <div className="employees-table-wrapper schedule-table-wrapper">
          <table className="employees-table schedule-table" aria-labelledby="schedule-title">
            <thead>
              <tr>
                <th scope="col">Employee Name</th>
                <th scope="col">Movie</th>
                <th scope="col">Time</th>
              </tr>
            </thead>
            <tbody>
              {employees.map(({ id, employee, movie, time }) => (
                <tr key={id}>
                  <th scope="row">{employee}</th>
                  <td>{movie}</td>
                  <td>{time}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  )
}

export default Schedule
