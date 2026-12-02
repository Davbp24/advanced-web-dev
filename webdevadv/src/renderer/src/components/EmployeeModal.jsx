import { useActionState, useState } from 'react';
import Modal from './Modal.jsx';
import '../assets/employee-modal.css';

function validateFormData(formData) {
    const name = String(formData.get('name') ?? '').trim();
    const occupation = String(formData.get('occupation') ?? '').trim();
    if (!name || !occupation) return false;
    return { name, occupation };
}

export default function EmployeeModal({ mode, employee, onClose, onCreated, onEdited }) {
  const [name, setName] = useState(employee ? employee.employee_name : '');
  const [occupation, setOccupation] = useState(employee ? employee.occupation : '');


  const [createState, createFormAction, createPending] = useActionState(async (_prevState, formData) => {
    const data = validateFormData(formData);
    if (!data) return { error: 'Name and occupation are required' };
    try {
      if (!window.api?.addEmployee) {
        return { error: 'Employee API unavailable. Open this page in the Electron app.' };
      }
      const result = await window.api.addEmployee(data);
      if (!result.ok) return { error: result.error || 'Unable to create employee' };

      onCreated?.({ id: result.id, employee_name: data.name, occupation: data.occupation });
      onClose();
      return null;
    } catch (err) {
      return { error: err instanceof Error ? err.message : 'Unable to create employee' };
    }
  }, null);


  const [editState, editFormAction, editPending] = useActionState(async (_prevState, formData) => {
    const data = validateFormData(formData);
    if (!data) return { error: 'Name and occupation are required' };
    if (!Number.isSafeInteger(employee?.id) || employee.id <= 0) {
      return { error: 'Select a valid employee to edit' };
    }
    try {
      if (!window.api?.editEmployee) {
        return { error: 'Employee API unavailable. Open this page in the Electron app.' };
      }
      const result = await window.api.editEmployee({ id: employee.id, ...data });
      if (!result.ok) return { error: result.error || 'Unable to edit employee' };

      onEdited?.({ id: employee.id, employee_name: data.name, occupation: data.occupation });
      onClose();
      return null;
    } catch (err) {
      return { error: err instanceof Error ? err.message : 'Unable to edit employee' };
    }
  }, null);

  const pending = createPending || editPending;
  const actionState = mode === 'create' ? createState : editState;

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
      title={mode === 'create' ? 'Create Employee' : 'Edit Employee'}
      onClose={onClose}
      footer={footer}
    >
      {actionState?.error && (
        <p className="employee-modal-error" role="alert">{actionState.error}</p>
      )}
      <div className="item">
        <label htmlFor="employee-name">Name</label>
        <input
          name="name"
          id="employee-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Employee Name"
          required
          disabled={pending}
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
          disabled={pending}
          spellCheck={false}
        />
      </div>
    </Modal>
  );
}
