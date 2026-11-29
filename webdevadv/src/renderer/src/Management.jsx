import './assets/globals.css';
import './assets/management.css';
import { useNavigate } from 'react-router-dom';

function Management() {
  const ipcHandle = () => window.electron.ipcRenderer.send('ping');
  const navigate = useNavigate();

//This is the sign-in page for the scheduler application
  return (
    <>
      <main className="management">
        <h1>Scheduler</h1>
        <div className="management-actions">
          <button id="employee-btn">Manage Employees</button>
          <button id="schedule-btn">Manage Schedule</button>
        </div>
      </main>

      <button id="sign-in-button" onClick={() => { navigate('/') }}>App.jsx</button>
    </>
  )
}

export default Management;
