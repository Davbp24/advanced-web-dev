import { useActionState, useState } from 'react';
import Modal from './Modal.jsx';
import styles from '../assets/employee-modal.module.css';

export default function AddEmployeeModal({ onClose }) {
  const [name, setName] = useState('');
  const [occupation, setOccupation] = useState('');
  const [, createFormAction, pending] = useActionState(async (_previousState, _formData) => {
    // Employee creation will be connected here.
    return null;
  }, null);

  const footer = (
    <>
      <button className="employee-button" type="button" onClick={onClose} disabled={pending}>
        Cancel
      </button>
      <button className="employee-button employee-create-button" type="submit" form="modal-form" disabled={pending}>
        {pending ? 'Creating…' : 'Create'}
      </button>
    </>
  );

  return (
    <Modal
      action={createFormAction}
      pending={pending}
      title="Create Employee"
      onClose={onClose}
      footer={footer}
    >
      <div className={styles.item}>
        <label htmlFor="employee-name">Name</label>
        <input
          name="name"
          id="employee-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Employee Name"
          required
          spellCheck={false}
        />
      </div>

      <div className={styles.item}>
        <label htmlFor="employee-occupation">Occupation</label>
        <input
          name="occupation"
          id="employee-occupation"
          value={occupation}
          onChange={(event) => setOccupation(event.target.value)}
          placeholder="Occupation (e.g., Server)"
          required
          spellCheck={false}
        />
      </div>
    </Modal>
  );
}
