import './assets/globals.css';
import './assets/employees.css';
import { useState } from 'react';
import EmployeeModal from './components/EmployeeModal.jsx';
import { useNavigate } from 'react-router-dom';

// Temporary sample data while the database is unavailable.
const employees = [
  { id: 1, employee_name: 'Alex Morgan', occupation: 'Server' },
  { id: 2, employee_name: 'Casey Rivera', occupation: 'Usher' },
  { id: 3, employee_name: 'Jordan Lee', occupation: 'Manager' },
  { id: 4, employee_name: 'Sam Patel', occupation: 'Cashier' },
  { id: 5, employee_name: 'Taylor Brooks', occupation: 'Projectionist' }
];

function Employees() {
  const navigate = useNavigate();
  const [employeeModalOpen, setEmployeeModalOpen] = useState(false);
  const [selectedEmployee, setSelectedEmployee] = useState(null);
  const [mode, setMode] = useState(''); // 'create', 'edit'
  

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



  // const [employees, setEmployees] = useState([]);
  // const [loading, setLoading] = useState(true);
  // const [error, setError] = useState('');

  // useEffect(() => {
  //   let canceled = false;
  //   async function loadEmployees() {
  //     try {
  //       const result = await window.api.getEmployees();
  //       if (!result.ok) throw new Error(result.error);
  //       if (!canceled) setEmployees(result.employees);
  //     } catch (err) {
  //       if (!canceled) setError(err.message);
  //     } finally {
  //       if (!canceled) setLoading(false);
  //     }
  //   }
  //   loadEmployees();
  //   return () => { canceled = true; };
  // }, []);

  return (
    <>
     <button className='sign-out-button' onClick={() => navigate('/management')}>
        Back
    </button>
    <main className="employees-page">
      <section className="employees-panel" aria-labelledby="employees-title">
        <h1 id="employees-title">Employees</h1>
        <div className="employees-toolbar">
          <button
            className="employee-button employee-create-button"
            type="button"
            onClick={() => onCreateModal()}
          >
            Create Employee
          </button>
        </div>
        <div className="employees-table-wrapper">
          <table className="employees-table" aria-labelledby="employees-title">
            <thead>
              <tr>
                <th scope="col">Employee Name</th>
                <th scope="col">ID</th>
                <th scope="col">Occupation</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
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
                        onClick={() => onEditModal(employee)}
                      >
                        Edit
                      </button>
                      <button
                        className="employee-button employee-delete-button"
                        type="button"
                        aria-label={`Delete ${employee.employee_name}`}
                      >
                        Delete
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
        onClose={() => onCloseModal()} 
      />}
    </>
  )
}

export default Employees;
