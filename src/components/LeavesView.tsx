import { Check, Plus, Trash2, X } from 'lucide-react';
import { type FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../lib/api';
import type { AuthUser, Employee, LeaveRecord } from '../types/ems';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { Pagination } from './ui/Pagination';
import { StatusIndicator } from './ui/StatusIndicator';
import { useToast } from './ui/ToastContext';

interface LeavesViewProps {
  user: AuthUser;
  currentEmployee: Employee | null;
}

export function LeavesView({ user, currentEmployee }: LeavesViewProps) {
  const { showToast } = useToast();
  const canApprove = user.role === 'super_admin' || user.role === 'hr_manager';

  const [leaves, setLeaves] = useState<LeaveRecord[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);

  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const [applyOpen, setApplyOpen] = useState(false);
  const [selectedEmpId, setSelectedEmpId] = useState('');
  const [leaveType, setLeaveType] = useState<'Casual' | 'Sick' | 'Earned'>('Casual');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10));
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [reviewTarget, setReviewTarget] = useState<{
    record: LeaveRecord;
    decision: 'Approved' | 'Rejected';
  } | null>(null);
  const [reviewNotes, setReviewNotes] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);

  const [cancelTarget, setCancelTarget] = useState<LeaveRecord | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set('status', statusFilter);
      if (typeFilter) params.set('leaveType', typeFilter);

      const [leaveRows, empRows] = await Promise.all([
        apiRequest<LeaveRecord[]>(`/api/leaves?${params.toString()}`),
        canApprove ? apiRequest<Employee[]>('/api/employees') : Promise.resolve([]),
      ]);
      setLeaves(leaveRows);
      setEmployees(empRows);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load leave requests.', 'error');
    } finally {
      setLoading(false);
    }
  }, [canApprove, showToast, statusFilter, typeFilter]);

  useEffect(() => {
    void loadData();
    setPage(1);
  }, [loadData]);

  const computedDays = useMemo(() => {
    const start = new Date(`${startDate}T00:00:00Z`);
    const end = new Date(`${endDate}T00:00:00Z`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0;
    const diff = Math.floor((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;
    return diff > 0 ? diff : 0;
  }, [endDate, startDate]);

  const activeBalanceProfile = useMemo(() => {
    if (canApprove && selectedEmpId) {
      return employees.find((e) => String(e.id) === selectedEmpId) ?? currentEmployee;
    }
    return currentEmployee;
  }, [canApprove, currentEmployee, employees, selectedEmpId]);

  const paginated = useMemo(() => {
    const start = (page - 1) * pageSize;
    return leaves.slice(start, start + pageSize);
  }, [leaves, page]);

  async function handleApplySubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiRequest('/api/leaves', {
        method: 'POST',
        body: JSON.stringify({
          employeeId: canApprove && selectedEmpId ? Number(selectedEmpId) : undefined,
          leaveType,
          startDate,
          endDate,
          reason,
        }),
      });
      showToast('Leave request submitted.', 'success');
      setApplyOpen(false);
      setReason('');
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to submit leave request.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReviewSubmit() {
    if (!reviewTarget) return;
    setReviewBusy(true);
    try {
      await apiRequest(`/api/leaves/${reviewTarget.record.id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: reviewTarget.decision,
          reviewNotes,
        }),
      });
      showToast(
        `Leave request ${reviewTarget.decision.toLowerCase()}.`,
        reviewTarget.decision === 'Approved' ? 'success' : 'info'
      );
      setReviewTarget(null);
      setReviewNotes('');
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to process review.', 'error');
    } finally {
      setReviewBusy(false);
    }
  }

  async function handleCancelConfirm() {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      await apiRequest(`/api/leaves/${cancelTarget.id}`, { method: 'DELETE' });
      showToast('Leave request removed.', 'success');
      setCancelTarget(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to cancel leave.', 'error');
    } finally {
      setCancelling(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Balance Cards */}
      {currentEmployee && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-4">
            <span className="text-xs text-slate-500 dark:text-slate-400">Casual Leave Balance</span>
            <p className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {currentEmployee.casualLeaveBalance} <span className="text-xs font-normal text-slate-400">days available</span>
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-4">
            <span className="text-xs text-slate-500 dark:text-slate-400">Sick Leave Balance</span>
            <p className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {currentEmployee.sickLeaveBalance} <span className="text-xs font-normal text-slate-400">days available</span>
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-4">
            <span className="text-xs text-slate-500 dark:text-slate-400">Earned Leave Balance</span>
            <p className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {currentEmployee.earnedLeaveBalance} <span className="text-xs font-normal text-slate-400">days available</span>
            </p>
          </div>
        </div>
      )}

      {/* Filter & Apply Toolbar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
            {['', 'Pending', 'Approved', 'Rejected'].map((st) => (
              <button
                key={st || 'all'}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  statusFilter === st
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {st || 'All Requests'}
              </button>
            ))}
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="">All Leave Types</option>
            <option value="Casual">Casual</option>
            <option value="Sick">Sick</option>
            <option value="Earned">Earned</option>
          </select>
        </div>

        <button
          type="button"
          onClick={() => {
            setSelectedEmpId(
              currentEmployee
                ? String(currentEmployee.id)
                : employees[0]
                  ? String(employees[0].id)
                  : ''
            );
            setApplyOpen(true);
          }}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white text-sm font-medium whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Apply for Leave</span>
        </button>
      </div>

      {/* Leaves Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-xs text-slate-500 dark:text-slate-400">
                <th className="text-left font-medium px-4 py-3">Employee</th>
                <th className="text-left font-medium px-4 py-3">Leave Type</th>
                <th className="text-left font-medium px-4 py-3">Period</th>
                <th className="text-right font-medium px-4 py-3">Days</th>
                <th className="text-left font-medium px-4 py-3">Reason</th>
                <th className="text-left font-medium px-4 py-3">Status</th>
                <th className="text-right font-medium px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {loading ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={7} className="px-4 py-3">
                      <div className="h-5 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : paginated.length > 0 ? (
                paginated.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {row.employeeName}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {row.employeeCode} · {row.departmentName}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-700 dark:text-slate-300">
                      {row.leaveType}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums whitespace-nowrap">
                      {row.startDate} → {row.endDate}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                      {row.daysCount}d
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400 max-w-[220px] truncate">
                      {row.reason}
                    </td>
                    <td className="px-4 py-3">
                      <StatusIndicator status={row.status} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        {canApprove && row.status === 'Pending' && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setReviewNotes('');
                                setReviewTarget({ record: row, decision: 'Approved' });
                              }}
                              title="Approve Leave"
                              className="p-1.5 rounded-md text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setReviewNotes('');
                                setReviewTarget({ record: row, decision: 'Rejected' });
                              }}
                              title="Reject Leave"
                              className="p-1.5 rounded-md text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </>
                        )}
                        {(canApprove || row.status === 'Pending') && (
                          <button
                            type="button"
                            onClick={() => setCancelTarget(row)}
                            title="Cancel / Delete Leave"
                            className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-sm text-slate-500">
                    No leave requests found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          page={page}
          pageSize={pageSize}
          totalItems={leaves.length}
          onPageChange={setPage}
        />
      </div>

      {/* Apply Leave Modal */}
      {applyOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Apply for Leave
              </h3>
              <button
                type="button"
                onClick={() => setApplyOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleApplySubmit} className="p-6 space-y-4">
              {canApprove && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Employee
                  </label>
                  <select
                    required
                    value={selectedEmpId}
                    onChange={(e) => setSelectedEmpId(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {employees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.fullName} ({e.employeeCode})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Leave Type *
                </label>
                <select
                  value={leaveType}
                  onChange={(e) =>
                    setLeaveType(e.target.value as 'Casual' | 'Sick' | 'Earned')
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="Casual">
                    Casual ({activeBalanceProfile?.casualLeaveBalance ?? 0}d left)
                  </option>
                  <option value="Sick">
                    Sick ({activeBalanceProfile?.sickLeaveBalance ?? 0}d left)
                  </option>
                  <option value="Earned">
                    Earned ({activeBalanceProfile?.earnedLeaveBalance ?? 0}d left)
                  </option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Start Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    End Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>

              <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Duration: <strong className="text-slate-900 dark:text-slate-100">{computedDays} day(s)</strong>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Reason *
                </label>
                <textarea
                  rows={3}
                  required
                  minLength={4}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Describe the reason for leave..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setApplyOpen(false)}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || computedDays <= 0}
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-50"
                >
                  {submitting ? 'Submitting...' : 'Submit Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Approve/Reject Dialog */}
      {reviewTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {reviewTarget.decision === 'Approved' ? 'Approve' : 'Reject'} Leave Request
            </h3>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
              {reviewTarget.record.employeeName} requested {reviewTarget.record.daysCount} day(s) of{' '}
              {reviewTarget.record.leaveType} leave ({reviewTarget.record.startDate} to{' '}
              {reviewTarget.record.endDate}).
            </p>
            <div className="mt-4">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Review Notes (Optional)
              </label>
              <input
                type="text"
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                placeholder="Add reviewer note..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                disabled={reviewBusy}
                onClick={() => setReviewTarget(null)}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={reviewBusy}
                onClick={() => void handleReviewSubmit()}
                className={`px-4 py-2 text-sm font-medium rounded-lg text-white disabled:opacity-50 ${
                  reviewTarget.decision === 'Approved'
                    ? 'bg-emerald-700 hover:bg-emerald-800'
                    : 'bg-red-600 hover:bg-red-700'
                }`}
              >
                {reviewBusy
                  ? 'Processing...'
                  : reviewTarget.decision === 'Approved'
                    ? 'Approve Leave'
                    : 'Reject Leave'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Remove Leave Request"
        description="Are you sure you want to remove this leave request?"
        confirmLabel="Remove"
        destructive
        busy={cancelling}
        onConfirm={() => void handleCancelConfirm()}
        onCancel={() => setCancelTarget(null)}
      />
    </div>
  );
}
