import './assets/management.css';
import './assets/employee-modal.css';
import './assets/employees.css';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Modal from './components/Modal';
import AccountModal from './components/AccountModal';

function Management() {
  const navigate = useNavigate();
  const [status, setStatus] = useState(null);
  // The default-password warning. Closing it only hides it for this visit:
  // it shows again every time this page opens until the password is changed.
  const [showWarning, setShowWarning] = useState(false);
  const [showAccount, setShowAccount] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const result = await window.api?.getAuthStatus?.();
        if (!active || !result?.ok) return;
        setStatus(result);
        setShowWarning(result.isDefault);
      } catch {
        // No status: no warning. The rest of the page still works.
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const signOut = async () => {
    try {
      await window.api?.signOut?.();
    } finally {
      navigate('/');
    }
  };

  const openAccount = () => {
    setShowWarning(false);
    setShowAccount(true);
  };

  const onSaved = (username) => {
    setStatus((s) => ({ ...s, isDefault: false, username }));
    setShowWarning(false);
  };

  return (
    <main className="management">
      <div className="top-right-actions">
        <button className="sign-out-button" id="account-btn" type="button" onClick={openAccount}>
          Account
        </button>
        <button className="sign-out-button" type="button" onClick={signOut}>
          Sign Out
        </button>
      </div>

      <div className="management-title">
        <h1 id="management-title">Scheduler Portal</h1>
      </div>
      <div className="management-actions">
        <button id="schedule-btn" type="button" onClick={() => navigate('/schedule')}>Manage Schedule</button>
        <button id="employee-btn" type="button" onClick={() => navigate('/employees')}>Manage Employees</button>
      </div>

      {showWarning && (
        <Modal
          title="Change your password"
          onClose={() => setShowWarning(false)}
          footer={
            <>
              <button className="cancel-button" type="button" onClick={() => setShowWarning(false)}>
                Not now
              </button>
              <button className="employee-button employee-create-button" type="button" onClick={openAccount}>
                Change password
              </button>
            </>
          }
        >
          <p>
            You&apos;re still using the default password. Anyone who has this app knows it.
            Please change it.
          </p>
        </Modal>
      )}

      {showAccount && (
        <AccountModal
          currentUsername={status?.username}
          isDefault={status?.isDefault ?? true}
          onClose={() => setShowAccount(false)}
          onSaved={onSaved}
        />
      )}
    </main>
  )
}

export default Management;
