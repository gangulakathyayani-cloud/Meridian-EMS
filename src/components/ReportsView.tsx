import { FileSpreadsheet, FileText } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../lib/api';
import { exportReportToExcel, exportReportToPdf } from '../lib/exportUtils';
import type { Department } from '../types/ems';
import { Pagination } from './ui/Pagination';
import { useToast } from './ui/ToastContext';

type ReportType = 'employee' | 'attendance' | 'leave' | 'payroll' | 'department';

const REPORT_CONFIG: Record<
  ReportType,
  { title: string; columns: Array<{ header: string; key: string }> }
> = {
  employee: {
    title: 'Employee Directory Report',
    columns: [
      { header: 'ID', key: 'employeeCode' },
      { header: 'Full Name', key: 'fullName' },
      { header: 'Email', key: 'email' },
      { header: 'Department', key: 'department' },
      { header: 'Designation', key: 'designation' },
      { header: 'Type', key: 'employmentType' },
      { header: 'Joined', key: 'joiningDate' },
      { header: 'Salary (USD)', key: 'salary' },
      { header: 'Status', key: 'status' },
    ],
  },
  attendance: {
    title: 'Attendance Log Report',
    columns: [
      { header: 'Date', key: 'date' },
      { header: 'Employee ID', key: 'employeeCode' },
      { header: 'Name', key: 'fullName' },
      { header: 'Department', key: 'department' },
      { header: 'Check In', key: 'checkIn' },
      { header: 'Check Out', key: 'checkOut' },
      { header: 'Hours', key: 'workHours' },
      { header: 'Status', key: 'status' },
    ],
  },
  leave: {
    title: 'Leave Management Report',
    columns: [
      { header: 'Employee ID', key: 'employeeCode' },
      { header: 'Name', key: 'fullName' },
      { header: 'Department', key: 'department' },
      { header: 'Type', key: 'leaveType' },
      { header: 'Start Date', key: 'startDate' },
      { header: 'End Date', key: 'endDate' },
      { header: 'Days', key: 'daysCount' },
      { header: 'Status', key: 'status' },
    ],
  },
  payroll: {
    title: 'Payroll Summary Report',
    columns: [
      { header: 'Period', key: 'period' },
      { header: 'Employee ID', key: 'employeeCode' },
      { header: 'Name', key: 'fullName' },
      { header: 'Department', key: 'department' },
      { header: 'Basic', key: 'basicSalary' },
      { header: 'Allowances', key: 'allowances' },
      { header: 'Bonus', key: 'bonus' },
      { header: 'Deductions', key: 'deductions' },
      { header: 'Net Salary', key: 'netSalary' },
      { header: 'Status', key: 'paymentStatus' },
    ],
  },
  department: {
    title: 'Department-wise Report',
    columns: [
      { header: 'Code', key: 'code' },
      { header: 'Department', key: 'department' },
      { header: 'Head', key: 'head' },
      { header: 'Total Staff', key: 'totalEmployees' },
      { header: 'Active', key: 'activeEmployees' },
      { header: 'Inactive', key: 'inactiveEmployees' },
      { header: 'Monthly Payroll (USD)', key: 'totalMonthlyPayroll' },
      { header: 'Average Salary (USD)', key: 'averageSalary' },
    ],
  },
};

export function ReportsView() {
  const { showToast } = useToast();
  const [reportType, setReportType] = useState<ReportType>('employee');
  const [departmentId, setDepartmentId] = useState('');
  const [month, setMonth] = useState('');
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [departments, setDepartments] = useState<Department[]>([]);
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const pageSize = 10;

  useEffect(() => {
    void apiRequest<Department[]>('/api/departments')
      .then(setDepartments)
      .catch(() => {});
  }, []);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ type: reportType });
      if (departmentId) params.set('departmentId', departmentId);
      if (month) params.set('month', month);
      if (year) params.set('year', year);

      const data = await apiRequest<{ type: ReportType; rows: Array<Record<string, unknown>> }>(
        `/api/reports?${params.toString()}`
      );
      setRows(data.rows);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load report.', 'error');
    } finally {
      setLoading(false);
    }
  }, [departmentId, month, reportType, showToast, year]);

  useEffect(() => {
    void loadReport();
    setPage(1);
  }, [loadReport]);

  const config = REPORT_CONFIG[reportType];
  const paginated = useMemo(() => {
    const start = (page - 1) * pageSize;
    return rows.slice(start, start + pageSize);
  }, [page, rows]);

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
            {(
              [
                ['employee', 'Employee'],
                ['attendance', 'Attendance'],
                ['leave', 'Leave'],
                ['payroll', 'Payroll'],
                ['department', 'Department-wise'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setReportType(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  reportType === key
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {reportType !== 'department' && (
            <select
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
              className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          )}

          {(reportType === 'attendance' || reportType === 'payroll') && (
            <div className="flex items-center gap-2">
              <select
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="">All Months</option>
                {Array.from({ length: 12 }, (_, idx) => (
                  <option key={idx + 1} value={idx + 1}>
                    {new Date(2026, idx, 1).toLocaleString('en-US', { month: 'long' })}
                  </option>
                ))}
              </select>
              <input
                type="number"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className="w-20 px-2.5 py-1.5 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={rows.length === 0}
            onClick={() => {
              void exportReportToExcel(config.title, config.columns, rows)
                .then(() => showToast('Exported report to Excel (.xlsx).', 'success'))
                .catch(() => showToast('Failed to export Excel file.', 'error'));
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium whitespace-nowrap disabled:opacity-40"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            <span>Export Excel</span>
          </button>
          <button
            type="button"
            disabled={rows.length === 0}
            onClick={() => {
              exportReportToPdf(config.title, config.columns, rows);
              showToast('Exported report to PDF (.pdf).', 'success');
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white text-xs font-medium whitespace-nowrap disabled:opacity-40"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Export PDF</span>
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {config.title}
          </h3>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {rows.length} rows
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-xs text-slate-500 dark:text-slate-400">
                {config.columns.map((col) => (
                  <th key={col.key} className="text-left font-medium px-4 py-3 whitespace-nowrap">
                    {col.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={config.columns.length} className="px-4 py-3">
                      <div className="h-5 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : paginated.length > 0 ? (
                paginated.map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    {config.columns.map((col) => (
                      <td
                        key={col.key}
                        className="px-4 py-2.5 text-xs text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap"
                      >
                        {row[col.key] === null || row[col.key] === undefined
                          ? '-'
                          : String(row[col.key])}
                      </td>
                    ))}
                  </tr>
                ))
              ) : (
                <tr>
                  <td
                    colSpan={config.columns.length}
                    className="px-4 py-10 text-center text-sm text-slate-500"
                  >
                    No report rows available for this selection.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          page={page}
          pageSize={pageSize}
          totalItems={rows.length}
          onPageChange={setPage}
        />
      </div>
    </div>
  );
}
