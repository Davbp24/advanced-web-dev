import './assets/globals.css';
import './assets/management.css';
import './assets/error.css';
import './assets/schedule.css';
import { useNavigate } from 'react-router-dom';
import { useState, useEffect } from 'react';

//utilized to view the frontend
// const employees = [
//   { id: 1, employee_name: 'Alex Morgan', occupation: 'Server' },
//   { id: 2, employee_name: 'Casey Rivera', occupation: 'Usher' },
//   { id: 3, employee_name: 'Jordan Lee', occupation: 'Manager' },
//   { id: 4, employee_name: 'Sam Patel', occupation: 'Cashier' },
//   { id: 5, employee_name: 'Taylor Brooks', occupation: 'Projectionist' }
// ];



function Schedule() {
    const navigate = useNavigate();
    const [date, setDate] = useState('');
    const [employees, setEmployees] = useState([]);
    const [shows, setShows] = useState([]);
    const [selectedShifts, setSelectedShifts] = useState({});
    const [isLoading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [savedSchedules, setSavedSchedules] = useState([]);
    const [generating, setGenerating] = useState(false);

    useEffect(() => {
        let canceled = false;
        async function loadEmployees() {
            try {
                const result = await window.api.getEmployees();
                if (!result.ok) throw new Error(result.error);
                if (!canceled) {
                    setEmployees(result.employees)
                    setSelectedShifts(Object.fromEntries(result.employees.map((employee) => [employee.id, { start: '', end: '' }]) //setting selectedShifts to a default after employees is loaded
                    )
                    )
                };

            } catch (err) {
                if (!canceled) setError(err.message);
            } finally {
                if (!canceled) setLoading(false);
            }
        }
        loadEmployees();
        loadSchedules();
        return () => { canceled = true; };
    }, []);


    async function handlePickExcel() {

        setError('');

        const result = await window.api.openSpreadsheet();
        if (result.canceled) { return; }
        if (!result.ok) { setError(result.error || 'failed to open spreadsheet') }
        else {
            setShows(result.shows);
        }

    }

    function updateShiftTime(id, field, value) {
        setSelectedShifts((prev) => ({
            ...prev,
            [id]: {
                ...prev[id],
                [field]: value
            }
        }))
    }

    async function handleGenerateSchedule() {
        setError('');
        const staff = employees.filter((emp) => {
            const shift = selectedShifts[emp.id];
            return shift?.start || shift?.end;
        }).map((emp) => ({
            id: emp.id,
            employee_name: emp.employee_name,
            shift_start: selectedShifts[emp.id]?.start ?? '',
            shift_end: selectedShifts[emp.id]?.end ?? ''
        }));

        setGenerating(true);
        try {
            const result = await window.api.generateSchedule({ date, shows, staff });
            if (!result.ok) {
                setError(result.error || "Failed to generate schedule");
                return;
            }

            const saveResult = await window.api.saveSchedule(result.schedule);
            if (!saveResult.ok) {
                setError(saveResult.error || 'Failed to save schedule');
                return;
            }
            await loadSchedules();
        } finally {
            setGenerating(false);
        }
    };


    async function loadSchedules() {
        const result = await window.api.getSchedules();
        if (!result.ok) {
            setError(result.error || 'Failed to load schedules');
            return;
        }
        setSavedSchedules(result.schedules);
    };

    async function handleDownloadPdf(id) {
        setError('');
        const result = await window.api.downloadSchedulePdf(id);
        if (!result.ok && !result.canceled) {
            setError(result.error || 'Failed to download PDF');
        }
    }



    return (
        <>

            <button className='sign-out-button' onClick={() => navigate('/management')}>
                Back
            </button>

            <div className='schedule-boxes'>

                <div className='add-schedule-employees-section'>
                    <div className='schedule-card schedule-column'>
                        <h2>Add Schedule</h2>

                        <div className='file-date-section'>
                            <button className='schedule-button' type="button" onClick={handlePickExcel}>
                                Choose File
                            </button>
                            <input className='schedule-input' value={date} type="date" onChange={(e) => setDate(e.target.value)} />
                        </div>

                        <p className='schedule-status'>{shows.length > 0 ? `${shows.length} shows loaded` : `No file selected`}</p>

                        {error && <p className='error-message'>{error}</p>}

                        {isLoading ? <p className='schedule-status'>Loading Employees... </p> : ''}
                        {!isLoading && employees.length == 0 ? <p className='schedule-status'> No employees exist yet</p> : ''}
                    </div>

                    <div className='schedule-card schedule-column schedule-employees-card'>
                        <div className='schedule-employees-header'>
                            <h2>Employees</h2>
                            <button
                                className='schedule-button schedule-button-primary'
                                type="button"
                                onClick={handleGenerateSchedule}
                                disabled={generating}
                            >
                                {generating ? 'Generating...' : 'Generate Schedule'}
                            </button>
                        </div>

                        <div className='employees-list'>
                            {employees.map((employee) => (
                                <div className='employee-row' key={employee.id}>
                                    <div className='employee-info'>
                                        <p className='schedule-employee-name'>{employee.employee_name}</p>
                                        <span className='schedule-employee-id'>ID {employee.id}</span>
                                    </div>
                                    <div className='employee-shifts'>
                                        <label className='shift-label'>
                                            <span>Start Shift</span>
                                            <input
                                                className='schedule-input'
                                                type="time"
                                                value={selectedShifts[employee.id]?.start ?? ''}
                                                onChange={(e) => updateShiftTime(employee.id, 'start', e.target.value)}
                                            />
                                        </label>
                                        <label className='shift-label'>
                                            <span>End Shift</span>
                                            <input
                                                className='schedule-input'
                                                type="time"
                                                value={selectedShifts[employee.id]?.end ?? ''}
                                                onChange={(e) => updateShiftTime(employee.id, 'end', e.target.value)}
                                            />
                                        </label>
                                    </div>
                                </div>
                            ))}
                        </div>

                    </div>
                </div>

                <div className='schedule-card'>
                    <h2>View Schedules</h2>

                    {savedSchedules.length == 0 ? (
                        <p className='schedule-status'>No saved schedules yet</p>
                    ) : (
                        <div className='schedule-carousel'>
                            {savedSchedules.map((schedule) => (
                                <button
                                    key={schedule.id}
                                    type="button"
                                    className='saved-schedule-card'
                                    disabled={!schedule.hasPdf}
                                    onClick={() => handleDownloadPdf(schedule.id)}
                                >
                                    <span className='saved-schedule-date'>
                                        {schedule.schedule?.date || schedule.date || `Schedule #${schedule.id}`}
                                    </span>
                                    <span className='saved-schedule-action'>
                                        {schedule.hasPdf ? 'Download PDF' : 'No PDF'}
                                    </span>
                                </button>
                            ))}
                        </div>
                    )}
                </div>

            </div>

        </>
    )
}

export default Schedule;
