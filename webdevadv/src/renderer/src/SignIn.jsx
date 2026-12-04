import { useEffect, useRef, useState } from 'react';
import './assets/sign-in.css';
import './assets/employee-modal.css';
import './assets/employees.css';
import { useNavigate } from 'react-router-dom';
import PasswordInput from './components/PasswordInput';
import Modal from './components/Modal';

// Sign in page. The check happens in the main process (auth/authLogic.js):
// one manager account that starts as admin / 123 until the manager changes it.
function SignIn() {
  const navigate = useNavigate();
  const userRef = useRef(null);
  const passwordRef = useRef(null);
  const [status, setStatus] = useState(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [resetPending, setResetPending] = useState(false);

  // Asks the main process whether the default sign-in is still in use.
  // If the status can't be read, the note stays hidden; sign-in still works.
  const fetchStatus = async () => {
    try {
      const result = await window.api?.getAuthStatus?.();
      return result?.ok ? result : null;
    } catch {
      return null;
    }
  };

  const loadStatus = async () => setStatus(await fetchStatus());

  useEffect(() => {
    let active = true;
    fetchStatus().then((result) => {
      if (active) setStatus(result);
    });
    return () => {
      active = false;
    };
  }, []);

  const onSignIn = async (event) => {
    event.preventDefault();
    setError('');
    if (!window.api?.signIn) {
      setError('Sign-in is unavailable. Open this page in the Electron app.');
      return;
    }
    setPending(true);
    try {
      const result = await window.api.signIn({
        username: userRef.current.value,
        password: passwordRef.current.value
      });
      if (result.ok) {
        navigate('/management');
      } else {
        setError(result.error || 'Username or password is incorrect.');
      }
    } catch {
      setError('Username or password is incorrect.');
    } finally {
      setPending(false);
    }
  };

  const onReset = async () => {
    setResetPending(true);
    try {
      await window.api.resetCredentials();
      setConfirmingReset(false);
      setError('');
      if (passwordRef.current) passwordRef.current.value = '';
      await loadStatus();
    } finally {
      setResetPending(false);
    }
  };

  return (
    <div className="sign-in-page">
      <div className="container">
        <div className="title">
          <h1>Manager Portal</h1>
        </div>

        <form className="controls" onSubmit={onSignIn} noValidate>
          {status?.isDefault && (
            <p className="sign-in-note">
              First time? Sign in with username <strong>{status.defaultUsername}</strong> and
              password <strong>{status.defaultPassword}</strong>.
            </p>
          )}

          <input
            ref={userRef}
            type="text"
            name="username"
            placeholder="Username"
            autoComplete="username"
            aria-label="Username"
            autoCapitalize="off"
            spellCheck={false}
          />
          <PasswordInput
            inputRef={passwordRef}
            name="password"
            placeholder="Password"
            autoComplete="current-password"
            aria-label="Password"
          />

          {error && (
            <p className="sign-in-error" role="alert">{error}</p>
          )}

          <button id="sign-in-button" type="submit" disabled={pending}>
            Sign In
          </button>

          {status && !status.isDefault && (
            <button type="button" className="forgot-password-link" onClick={() => setConfirmingReset(true)}>
              Forgot password?
            </button>
          )}
        </form>
      </div>

      {confirmingReset && (
        <Modal
          title="Reset sign-in?"
          onClose={() => setConfirmingReset(false)}
          pending={resetPending}
          footer={
            <>
              <button className="cancel-button" type="button" onClick={() => setConfirmingReset(false)} disabled={resetPending}>
                Cancel
              </button>
              <button className="employee-button employee-create-button" type="button" onClick={onReset} disabled={resetPending}>
                {resetPending ? 'Resetting…' : 'Reset'}
              </button>
            </>
          }
        >
          <p>
            Your username and password will go back to the defaults. Schedules and employees are
            not affected.
          </p>
        </Modal>
      )}
    </div>
  )
}

export default SignIn;
