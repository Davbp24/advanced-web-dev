import './assets/globals.css';
import './assets/management.css';
import { useNavigate } from 'react-router-dom';

function Management() {
  const navigate = useNavigate();

  return (
    <main className="management">
      <button className="sign-out-button" type="button" onClick={() => navigate('/')}>
        Sign Out
      </button>

      <div className="management-title">
        <h1 id="management-title">Scheduler Portal</h1>
      </div>
      <div className="management-actions">
        <button id="schedule-btn" type="button on" onClick={() => navigate('/schedule')}>Manage Schedule</button>
        <button id="employee-btn" type="button" onClick={() => navigate('/employees')}>Manage Employees</button>
      </div>
    </main>
  )
}

export default Management;
