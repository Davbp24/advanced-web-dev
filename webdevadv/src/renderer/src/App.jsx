import './assets/globals.css';
import './assets/app.css';
import { useNavigate } from 'react-router-dom';

function App() {
  const ipcHandle = () => window.electron.ipcRenderer.send('ping');
  const navigate = useNavigate();
  //This is the sign-in page for the scheduler application
  return (
    <div className="sign-in-page">
      <div className="title1">
        <h1>Scheduler Portal</h1>
      </div>

      <div className="inputText">
        <input placeholder="username" />
        <input placeholder="password" />
      </div>

      <button id="sign-in-button" onClick={() => { navigate('/management') }}>Sign In</button>
    </div>
  )
}

export default App;
