import { useActionState, useState } from 'react';
import Modal from './Modal.jsx';
import '../assets/employee-modal.css';

export default function EmployeeModal({ mode, employee, onClose }) {
  const [name, setName] = useState(employee ? employee.employee_name : '');
  const [occupation, setOccupation] = useState(employee ? employee.occupation : '');
  const [, createFormAction, createPending] = useActionState(async (_prevState, _formData) => {
    // Employee creation will be connected here.
    return null;
  }, null);
  const [, editFormAction, editPending] = useActionState(async (_prevState, _formData) => {
    // Employee edits will be connected here.
    return null;
  }, null);

  const pending = createPending || editPending;

  const footer = mode === 'create' ? (
    <>
      <button className="cancel-button" type="button" onClick={onClose} disabled={pending}>Cancel</button>
      <button className="employee-button employee-create-button" type="submit" form="modal-form" disabled={pending}>{pending ? 'Creating…' : 'Create'}</button>
    </>
  ) : (
    <>
      <button className="cancel-button" type="button" onClick={onClose} disabled={pending}>Cancel</button>
      <button className="employee-button employee-create-button" type="submit" form="modal-form" disabled={pending}>{pending ? 'Editing...' : 'Edit'}</button>
    </>
  );

  return (
    <Modal
      action={mode === 'create' ? createFormAction : editFormAction}
      pending={pending}
      title="Create Employee"
      onClose={onClose}
      footer={footer}
    >
      <div className="item">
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

      <div className="item">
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
