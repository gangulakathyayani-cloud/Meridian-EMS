import {
  Building2,
  CalendarCheck2,
  CalendarOff,
  CheckCircle2,
  Clock,
  DollarSign,
  Download,
  LogIn,
  LogOut,
  UserCheck,
  UserMinus,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';
import { downloadSalarySlipPdf, formatCurrency, getMonthLabel } from '../lib/exportUtils';
import type {
  AdminDashboardData,
  AuthUser,
  EmployeeDashboardData,
} from '../types/ems';
import { StatusIndicator } from './ui/StatusIndicator';
import { useToast } from './ui/ToastContext';

interface DashboardViewProps {
  user: AuthUser;
  onNavigate: (tab: string) => void;
}

export function DashboardView({ user, onNavigate }: DashboardViewProps) {
  const { showToast } = useToast();
  const [data, setData] = useState<AdminDashboardData | EmployeeDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [hoveredDay, setHoveredDay] = useState<number | null>(null);
  const [attendanceBusy, setAttendanceBusy] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<AdminDashboardData | EmployeeDashboardData>(
        '/api/dashboard'
      );
      setData(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load dashboard.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  async function handleSelfAttendance(action: 'check-in' | 'check-out') {
    setAttendanceBusy(true);
    try {
      await apiRequest(`/api/attendance/${action}`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      showToast(
        action === 'check-in' ? 'Check-in recorded successfully.' : 'Check-out recorded.',
        'success'
      );
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Action failed.', 'error');
    } finally {
      setAttendanceBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-28 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse"
            />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 h-80 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse" />
          <div className="lg:col-span-4 h-80 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-red-200 dark:border-red-900 bg-white dark:bg-slate-900 p-6">
        <p className="text-sm text-red-600 dark:text-red-400">{error || 'No dashboard data available.'}</p>
        <button
          type="button"
          onClick={() => void loadDashboard()}
          className="mt-3 px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900"
        >
          Retry
        </button>
      </div>
    );
  }

  if (data.mode === 'employee') {
    const emp = data.employee;
    const todayAtt = data.todayAttendance;
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {emp?.employeeCode ?? 'Employee'} · {emp?.departmentName ?? 'Staff'} · {emp?.designation ?? user.role}
            </p>
            <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100">
              Welcome back, {emp?.fullName ?? user.fullName}
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {todayAtt
                ? `Today's shift: Checked in at ${todayAtt.checkIn || '-'}${todayAtt.checkOut ? ` · Checked out at ${todayAtt.checkOut}` : ' · Active'}`
                : 'You have not checked in yet today.'}
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {!todayAtt && (
              <button
                type="button"
                disabled={attendanceBusy}
                onClick={() => void handleSelfAttendance('check-in')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white text-sm font-medium transition-colors whitespace-nowrap disabled:opacity-50"
              >
                <LogIn className="w-4 h-4" />
                <span>Check In Now</span>
              </button>
            )}
            {todayAtt && !todayAtt.checkOut && (
              <button
                type="button"
                disabled={attendanceBusy}
                onClick={() => void handleSelfAttendance('check-out')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-slate-200 text-white dark:text-slate-900 text-sm font-medium transition-colors whitespace-nowrap disabled:opacity-50"
              >
                <LogOut className="w-4 h-4" />
                <span>Check Out Now</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('leaves')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium transition-colors whitespace-nowrap"
            >
              <span>Apply Leave</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Casual Leave Balance</span>
              <CalendarOff className="w-4 h-4 text-slate-400" />
            </div>
            <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {emp?.casualLeaveBalance ?? 0} <span className="text-sm font-normal text-slate-500">days</span>
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Sick Leave Balance</span>
              <Clock className="w-4 h-4 text-slate-400" />
            </div>
            <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {emp?.sickLeaveBalance ?? 0} <span className="text-sm font-normal text-slate-500">days</span>
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Earned Leave Balance</span>
              <CalendarCheck2 className="w-4 h-4 text-slate-400" />
            </div>
            <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {emp?.earnedLeaveBalance ?? 0} <span className="text-sm font-normal text-slate-500">days</span>
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Latest Net Salary</span>
              <DollarSign className="w-4 h-4 text-slate-400" />
            </div>
            <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {data.latestPayroll ? formatCurrency(data.latestPayroll.netSalary) : '$0.00'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Recent Attendance History
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('attendance')}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
              >
                View all
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <th className="text-left font-medium px-5 py-2.5">Date</th>
                    <th className="text-left font-medium px-4 py-2.5">Check In</th>
                    <th className="text-left font-medium px-4 py-2.5">Check Out</th>
                    <th className="text-right font-medium px-4 py-2.5">Hours</th>
                    <th className="text-left font-medium px-5 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {data.recentAttendance.slice(0, 6).map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-5 py-2.5 font-mono text-xs tabular-nums">{row.date}</td>
                      <td className="px-4 py-2.5 font-mono text-xs tabular-nums">{row.checkIn || '-'}</td>
                      <td className="px-4 py-2.5 font-mono text-xs tabular-nums">{row.checkOut || '-'}</td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">
                        {row.workHours.toFixed(1)}h
                      </td>
                      <td className="px-5 py-2.5">
                        <StatusIndicator status={row.status} />
                      </td>
                    </tr>
                  ))}
                  {data.recentAttendance.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-5 py-8 text-center text-xs text-slate-500">
                        No attendance records yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Latest Salary Slip
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('payroll')}
                  className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
                >
                  All slips
                </button>
              </div>
              {data.latestPayroll ? (
                <div className="mt-4 space-y-3 text-sm">
                  <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>Period</span>
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      {getMonthLabel(data.latestPayroll.month, data.latestPayroll.year)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-400">Basic Salary</span>
                    <span className="font-mono tabular-nums">{formatCurrency(data.latestPayroll.basicSalary)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-400">Allowances &amp; Bonus</span>
                    <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      + {formatCurrency(data.latestPayroll.allowances + data.latestPayroll.bonus)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-400">Deductions</span>
                    <span className="font-mono tabular-nums text-red-600 dark:text-red-400">
                      - {formatCurrency(data.latestPayroll.deductions)}
                    </span>
                  </div>
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-between font-semibold">
                    <span>Net Salary</span>
                    <span className="font-mono tabular-nums text-blue-700 dark:text-blue-400">
                      {formatCurrency(data.latestPayroll.netSalary)}
                    </span>
                  </div>
                </div>
              ) : (
                <p className="mt-6 text-xs text-slate-500">No payroll slips generated yet.</p>
              )}
            </div>

            {data.latestPayroll && (
              <button
                type="button"
                onClick={() =>
                  downloadSalarySlipPdf({
                    ...data.latestPayroll!,
                    employeeName: emp?.fullName,
                    employeeCode: emp?.employeeCode,
                    designation: emp?.designation,
                    email: emp?.email,
                    departmentName: emp?.departmentName,
                  })
                }
                className="mt-6 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Download Salary Slip PDF</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const { kpis, departmentStats, employmentTypeStats, attendanceGraph, recentActivities } = data;
  const maxHeadcount = Math.max(1, ...departmentStats.map((d) => d.headcount));
  const maxDayTotal = Math.max(
    1,
    ...attendanceGraph.map((d) => d.present + d.late + d.halfDay + d.absent)
  );
  const totalTypeCount = Math.max(
    1,
    employmentTypeStats.reduce((sum, item) => sum + item.total, 0)
  );

  const kpiCards = [
    {
      label: 'Total Employees',
      value: kpis.totalEmployees,
      sub: `${kpis.activeEmployees} active · ${kpis.inactiveEmployees} inactive`,
      icon: Users,
      onClick: () => onNavigate('employees'),
    },
    {
      label: 'Active Workforce',
      value: kpis.activeEmployees,
      sub: `${Math.round((kpis.activeEmployees / Math.max(1, kpis.totalEmployees)) * 100)}% of roster`,
      icon: UserCheck,
      onClick: () => onNavigate('employees'),
    },
    {
      label: 'Inactive Employees',
      value: kpis.inactiveEmployees,
      sub: 'Offboarded or on hold',
      icon: UserMinus,
      onClick: () => onNavigate('employees'),
    },
    {
      label: 'Total Departments',
      value: kpis.totalDepartments,
      sub: 'Organizational units',
      icon: Building2,
      onClick: () => onNavigate('departments'),
    },
    {
      label: "Today's Attendance",
      value: kpis.todayPresent,
      sub: `${kpis.todayLate} late · ${kpis.todayHalfDay} half day`,
      icon: CalendarCheck2,
      onClick: () => onNavigate('attendance'),
    },
    {
      label: 'Employees on Leave',
      value: kpis.employeesOnLeave,
      sub: `${kpis.pendingLeaves} pending approvals`,
      icon: CalendarOff,
      onClick: () => onNavigate('leaves'),
    },
    {
      label: 'Monthly Payroll Run',
      value: formatCurrency(kpis.monthlyPayrollTotal),
      sub: 'Current cycle net total',
      icon: DollarSign,
      onClick: () => onNavigate('payroll'),
    },
    {
      label: 'Pending Leave Requests',
      value: kpis.pendingLeaves,
      sub: 'Awaiting HR review',
      icon: CheckCircle2,
      onClick: () => onNavigate('leaves'),
    },
  ];

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={card.onClick}
              className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {card.label}
                </span>
                <Icon className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
              </div>
              <p className="mt-2.5 text-2xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-slate-100">
                {card.value}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {card.sub}
              </p>
            </button>
          );
        })}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Monthly Attendance Graph */}
        <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Attendance Trend (Recent Working Days)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Daily breakdown of Present, Late, Half Day, and Absent staff
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-blue-600" />
                Present
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-amber-500" />
                Late
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-slate-400" />
                Half/Abs
              </span>
            </div>
          </div>

          <div className="mt-6 h-56 flex items-end gap-2 sm:gap-3 pt-4 border-b border-slate-200 dark:border-slate-800 pb-2 relative">
            {attendanceGraph.map((day, idx) => {
              const presentPct = (day.present / maxDayTotal) * 100;
              const latePct = (day.late / maxDayTotal) * 100;
              const otherPct = ((day.halfDay + day.absent) / maxDayTotal) * 100;
              const isHovered = hoveredDay === idx;

              return (
                <div
                  key={day.date}
                  onMouseEnter={() => setHoveredDay(idx)}
                  onMouseLeave={() => setHoveredDay(null)}
                  className="flex-1 h-full flex flex-col justify-end items-center group relative"
                >
                  {isHovered && (
                    <div className="absolute -top-2 left-1/2 -translate-x-1/2 -translate-y-full z-10 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-[11px] shadow-md whitespace-nowrap pointer-events-none">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{day.date}</div>
                      <div className="text-slate-600 dark:text-slate-300 tabular-nums">
                        Present: {day.present} · Late: {day.late} · Other: {day.halfDay + day.absent}
                      </div>
                    </div>
                  )}
                  <div className="w-full max-w-[34px] h-full flex flex-col justify-end gap-0.5">
                    {otherPct > 0 && (
                      <div
                        style={{ height: `${otherPct}%` }}
                        className="w-full bg-slate-300 dark:bg-slate-600 rounded-t-xs transition-opacity"
                      />
                    )}
                    {latePct > 0 && (
                      <div
                        style={{ height: `${latePct}%` }}
                        className="w-full bg-amber-500 transition-opacity"
                      />
                    )}
                    {presentPct > 0 && (
                      <div
                        style={{ height: `${presentPct}%` }}
                        className="w-full bg-blue-600 dark:bg-blue-500 rounded-b-xs transition-opacity"
                      />
                    )}
                  </div>
                </div>
              );
            })}
            {attendanceGraph.length === 0 && (
              <div className="w-full text-center text-xs text-slate-500 self-center">
                No attendance logs recorded yet.
              </div>
            )}
          </div>
          <div className="mt-2 flex items-center gap-2 sm:gap-3">
            {attendanceGraph.map((day) => (
              <div
                key={day.date}
                className="flex-1 text-center text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate"
              >
                {day.label}
              </div>
            ))}
          </div>
        </section>

        {/* Employee Statistics by Department & Employment Type */}
        <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Headcount by Department
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Distribution and monthly salary allocation
            </p>

            <div className="mt-5 space-y-3.5">
              {departmentStats.map((dept) => {
                const widthPct = Math.round((dept.headcount / maxHeadcount) * 100);
                return (
                  <div key={dept.id}>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {dept.name} <span className="text-slate-400 font-mono">({dept.code})</span>
                      </span>
                      <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {dept.headcount} staff · {formatCurrency(dept.totalPayroll)}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        style={{ width: `${widthPct}%` }}
                        className="h-full bg-blue-700 dark:bg-blue-500 rounded-full"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800">
            <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-3">
              Employment Type Mix
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {employmentTypeStats.map((item) => (
                <div
                  key={item.type}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2"
                >
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {item.type}
                  </div>
                  <div className="mt-0.5 text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {item.total}{' '}
                    <span className="text-[11px] font-normal text-slate-400">
                      ({Math.round((item.total / totalTypeCount) * 100)}%)
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* Recent Activities */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Recent Organization Activity
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Latest {recentActivities.length} events
          </span>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
          {recentActivities.map((act) => (
            <div
              key={act.id}
              className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
            >
              <div className="min-w-0">
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  {act.action}
                </span>
                <span className="mx-2 text-slate-300 dark:text-slate-700">·</span>
                <span className="text-slate-600 dark:text-slate-400">{act.description}</span>
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                <span>{act.actorName}</span>
                <span aria-hidden="true">/</span>
                <span>{new Date(act.createdAt).toLocaleString()}</span>
              </div>
            </div>
          ))}
          {recentActivities.length === 0 && (
            <div className="px-5 py-8 text-center text-xs text-slate-500">
              No activity logs recorded yet.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
