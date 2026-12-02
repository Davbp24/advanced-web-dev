import Employee from './employee';
import { db } from '../database/initialize';



const addEmployee = (name, occupation) => {
    if (!db) throw new Error('Database not initialized');

    if(!name?.trim() || !occupation?.trim()){
        throw new Error('Name and occupation are required');
    }
    
    const employee = new Employee(name, occupation);

    //Send employee over to db with prepared statement
    const statement = db.prepare(`INSERT INTO employeesTable (employee_name, occupation) 
        VALUES (?, ?)`);
    
    //use run to add values from employee object into statement for it to run
    const result = statement.run(employee.getName(), employee.getOccupation());

    return result.lastInsertRowid;
}

const retrieveEmployee = (employeeName) => {
    if (!db) throw new Error('Database not initialized');

    const retrieval = db.prepare(`SELECT employee_name FROM employeesTable ORDER BY employee_name
        VALUES (?)`);

    return retrieval.all(); //return array of objects or empty array if no employees in table
}


const retrieveAllEmployees = () => {
    if (!db) throw new Error('Database not initialized');

    const retrieval = db.prepare(`SELECT id, employee_name, occupation FROM employeesTable ORDER BY employee_name`);

    return retrieval.all(); //return array of objects or empty array if no employees in table
}


const editEmployee = (employeeID, name, occupation) => {
    if (!db) throw new Error('Database not initialized');
    if (!Number.isSafeInteger(employeeID) || employeeID <= 0) throw new Error('Invalid employee ID');
    if (typeof name !== 'string' || typeof occupation !== 'string' || !name.trim() || !occupation.trim()) {
        throw new Error('Name and occupation are required');
    }

    const statement = db.prepare(`
        UPDATE employeesTable 
        SET employee_name = ?, occupation = ?
        WHERE id = ?
    `);

    //use run to add values from employee object into statement for it to run
    const result = statement.run(name.trim(), occupation.trim(), employeeID);

    return result; // SQLite update result, including the number of changed rows.
}

const deleteEmployee = (employeeID) => {
    if (!db) throw new Error('Database not initialized');
    if (!Number.isSafeInteger(employeeID) || employeeID <= 0) throw new Error('Invalid employee ID');

    const statement = db.prepare(`
        DELETE FROM employeesTable
        WHERE id = ?
    `);

    return statement.run(employeeID); // SQLite delete result
}

export default {
    addEmployee,
    editEmployee,
    deleteEmployee,
    retrieveEmployee,
    retrieveAllEmployees
};
