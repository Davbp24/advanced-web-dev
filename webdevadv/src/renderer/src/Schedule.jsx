import './assets/globals.css';
import './assets/management.css';
import { useNavigate } from 'react-router-dom';

function Schedule() {
  const navigate = useNavigate();

  return (
<>

    <button className='sign-out-button' onClick={() => navigate('/management')}>
        Back
    </button>

    <div>
        <h2>Add Schedule</h2>
    </div>

    <div>
        <h2>View Schedules</h2>
    </div>

</>
  )
}

export default Schedule;