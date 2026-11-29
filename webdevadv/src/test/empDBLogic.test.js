
import { describe, it, expect, vi, beforeEach} from 'vitest';

const { mockRun, mockAll, mockPrepare } = vi.hoisted(() => {
    const mockRun = vi.fn();
    const mockAll = vi.fn();
    const mockPrepare = vi.fn(() => ({
        run: mockRun,
        all: mockAll
    }))
    return { mockRun, mockAll, mockPrepare }
})

vi.mock('../../database/initialize', () => ({
    db: { prepare: mockPrepare}
}));

import empDBLogic from '../../employee/empDBLogic.js';
describe('empDBLogic', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    })
    it('writeToDB inserts an employee and returns lastInsertRowid', () => {
        mockRun.mockReturnValue({ lastInsertRowid: 1});
        
        const id = empDBLogic.addEmployee('Alex', 'Server')

        expect(mockPrepare).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO employeesTable'));
        expect(mockRun).toHaveBeenCalled('Alex','Server');
        expect(id).toBe(1)
    });
});

describe('empDBLogic', () => {

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('addEmployee Happy Path: ')
})

