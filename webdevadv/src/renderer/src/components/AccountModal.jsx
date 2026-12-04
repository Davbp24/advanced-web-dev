import { useActionState, useState } from 'react'
import Modal from './Modal.jsx'
import PasswordInput from './PasswordInput.jsx'
import '../assets/employee-modal.css'
import '../assets/employees.css'

// Change the manager's username and/or password. Same layout as EmployeeModal.
// The rules are checked in the main process (auth/authLogic.js); this shows
// whatever message comes back.
//   currentUsername: filled into the Username box
//   isDefault:       still on admin / 123, so a new password is required
//   onSaved(username): called after a successful save
export default function AccountModal({ currentUsername, isDefault, onClose, onSaved }) {
  const [username, setUsername] = useState(currentUsername ?? '')
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [saved, setSaved] = useState(false)

  const [state, formAction, pending] = useActionState(async () => {
    try {
      if (!window.api?.changeCredentials) {
        return { error: 'Account API unavailable. Open this page in the Electron app.' }
      }
      const result = await window.api.changeCredentials({
        username,
        currentPassword,
        newPassword,
        confirmPassword
      })
      if (!result.ok) return { error: result.error || 'Unable to save' }

      setSaved(true)
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setUsername(result.username)
      onSaved?.(result.username)
      return null
    } catch (err) {
      return { error: err instanceof Error ? err.message : 'Unable to save' }
    }
  }, null)

  const footer = saved ? (
    <button className="employee-button employee-create-button" type="button" onClick={onClose}>
      Done
    </button>
  ) : (
    <>
      <button className="cancel-button" type="button" onClick={onClose} disabled={pending}>
        Cancel
      </button>
      <button
        className="employee-button employee-create-button"
        type="submit"
        form="modal-form"
        disabled={pending}
      >
        {pending ? 'Saving…' : 'Save'}
      </button>
    </>
  )

  return (
    <Modal
      title="Account"
      subtitle={
        isDefault ? 'Choose your own username and password.' : 'Change your username or password.'
      }
      action={formAction}
      pending={pending}
      onClose={onClose}
      footer={footer}
    >
      {saved && (
        <p className="account-modal-saved" role="status">
          Saved.
        </p>
      )}
      {!saved && state?.error && (
        <p className="employee-modal-error" role="alert">
          {state.error}
        </p>
      )}

      <div className="item">
        <label htmlFor="account-username">Username</label>
        <input
          id="account-username"
          name="username"
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          autoComplete="username"
          maxLength={64}
          disabled={pending || saved}
          spellCheck={false}
        />
      </div>

      <div className="item">
        <label htmlFor="account-current-password">Current password</label>
        <PasswordInput
          id="account-current-password"
          name="currentPassword"
          value={currentPassword}
          onChange={(event) => setCurrentPassword(event.target.value)}
          autoComplete="current-password"
          disabled={pending || saved}
        />
      </div>

      <div className="item">
        <label htmlFor="account-new-password">New password</label>
        <PasswordInput
          id="account-new-password"
          name="newPassword"
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
          autoComplete="new-password"
          aria-describedby="account-password-hint"
          disabled={pending || saved}
        />
        <p id="account-password-hint" className="account-modal-hint">
          At least 8 characters.{!isDefault && ' Leave blank to keep your current password.'}
        </p>
      </div>

      <div className="item">
        <label htmlFor="account-confirm-password">Confirm new password</label>
        <PasswordInput
          id="account-confirm-password"
          name="confirmPassword"
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
          autoComplete="new-password"
          disabled={pending || saved}
        />
      </div>
    </Modal>
  )
}
