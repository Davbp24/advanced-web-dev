import './assets/globals.css';
import './assets/employees.css';
import { useEffect, useState } from 'react';
import EmployeeModal from './components/EmployeeModal.jsx';
import { useNavigate } from 'react-router-dom';

function Employees() {
  const navigate = useNavigate();
  const [employeeModalOpen, setEmployeeModalOpen] = useState(false);
  const [selectedEmployee, setSelectedEmployee] = useState(null);
  const [mode, setMode] = useState(''); // 'create', 'edit'
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [deletingId, setDeletingId] = useState(null);

  const onCreateModal = () => {
    setSelectedEmployee(null);
    setEmployeeModalOpen(true);
    setMode('create');
  }

  const onEditModal = (employee) => {
    setSelectedEmployee(employee);
    setEmployeeModalOpen(true);
    setMode('edit');
  }

  const onCloseModal = () => {
    setEmployeeModalOpen(false);
    setMode(''); 
  }

  useEffect(() => {
    let canceled = false;
    async function loadEmployees() {
      try {
        if (!window.api?.getEmployees) throw new Error('Employee API unavailable. Open this page in the Electron app.');
        const result = await window.api.getEmployees();
        if (!result.ok) throw new Error(result.error);
        if (!canceled) setEmployees(result.employees);
      } catch (err) {
        if (!canceled) setError(err.message);
      } finally {
        if (!canceled) setLoading(false);
      }
    }
    loadEmployees();
    return () => { canceled = true; };
  }, []);

  const onEmployeeCreated = (employee) => {
    setEmployees((current) => [...current, employee].sort((a, b) => a.employee_name.localeCompare(b.employee_name)));
  };

  // updates the employee object, then sorts the table
  const onEmployeeEdited = (employee) => {
    setEmployees((current) => current.map((item) => (
      item.id === employee.id ? { ...item, employee_name: employee.employee_name, occupation: employee.occupation } : item
    )).sort((a, b) => a.employee_name.localeCompare(b.employee_name)));
  }

  const onEmployeeDeleted = async (employee) => {
    if (deletingId !== null) return;
    setError('');
    setDeletingId(employee.id);
    try {
      if (!window.api?.deleteEmployee) {
        throw new Error('Employee API unavailable. Open this page in the Electron app.');
      }
      const result = await window.api.deleteEmployee(employee);
      if (!result.ok) throw new Error(result.error || 'Unable to delete employee');

      setEmployees((current) =>
        current.filter((item) => item.id !== employee.id)
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete employee');
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <>
     <button className='sign-out-button' onClick={() => navigate('/management')}>
        Back
    </button>
    <main className="employees-page">
      <section className="employees-panel" aria-labelledby="employees-title">
        <h1 id="employees-title">Employees</h1>
        {error && <p className="employees-error" role="alert">{error}</p>}
        <div className="employees-toolbar">
          <button
            className="employee-button employee-create-button"
            type="button"
            disabled={loading}
            onClick={() => onCreateModal()}
          >
            Create Employee
          </button>
        </div>
        <div className="employees-table-wrapper">
          <table className="employees-table" aria-labelledby="employees-title" aria-busy={loading}>
            <thead>
              <tr>
                <th scope="col">Employee Name</th>
                <th scope="col">ID</th>
                <th scope="col">Occupation</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={4} className="employees-empty">Loading employees…</td></tr>}
              {!loading && employees.length === 0 && (
                <tr><td colSpan={4} className="employees-empty">{error ? 'Unable to load employees.' : 'No employees yet.'}</td></tr>
              )}
              {employees.map((employee) => (
                <tr key={employee.id}>
                  <th scope="row">{employee.employee_name}</th>
                  <td>{employee.id}</td>
                  <td>{employee.occupation}</td>
                  <td>
                    <div className="employee-row-actions">
                      <button
                        className="employee-button employee-edit-button"
                        type="button"
                        aria-label={`Edit ${employee.employee_name}`}
                        disabled={deletingId !== null}
                        onClick={() => onEditModal(employee)}
                      >
                        Edit
                      </button>
                      <button
                        className="employee-button employee-delete-button"
                        type="button"
                        aria-label={`Delete ${employee.employee_name}`}
                        disabled={deletingId !== null}
                        onClick={() => onEmployeeDeleted(employee)}
                      >
                        {deletingId === employee.id ? 'Deleting…' : 'Delete'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
    {employeeModalOpen && 
      <EmployeeModal 
        mode={mode} 
        employee={selectedEmployee} 
        onCreated={onEmployeeCreated}
        onEdited={onEmployeeEdited}
        onClose={() => onCloseModal()} 
      />}
    </>
  )
}

export default Employees;
