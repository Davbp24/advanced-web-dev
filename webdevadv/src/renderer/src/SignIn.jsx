import { useRef } from 'react';
import './assets/globals.css';
import './assets/sign-in.css';
import { useNavigate } from 'react-router-dom';

const users = new Set([
  JSON.stringify(['admin', '123']), 
  JSON.stringify(['1', '2']), 
  JSON.stringify(['david', '456'])
]);

// Sign in page
function SignIn() {
  const ipcHandle = () => window.electron.ipcRenderer.send('ping');
  const navigate = useNavigate();
  const userRef = useRef(null);
  const passwordRef = useRef(null);

  const onSignIn = () => {
    const username = userRef.current.value;
    const password = passwordRef.current.value;

    if (users.has(JSON.stringify([username, password]))) {
      navigate('/management')
    } else {
      alert('Username or Password is incorrect!')
    }
  }

  return (
    <div className="sign-in-page">
      <div className="container">
        <div className="title">
          <h1>Scheduler Portal</h1>
        </div>

        <div className="controls">
          <input ref={userRef} type="text" name="username" placeholder="Username" />
          <input ref={passwordRef} type="text" name="password" placeholder="Password" /> 

          <button id="sign-in-button" onClick={onSignIn}>
            Sign In
          </button>
        </div>
      </div>
    </div>
  )
}

export default SignIn;
