import { CheckCircle2, DollarSign, Download, Edit2, Eye, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { type FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../lib/api';
import { downloadSalarySlipPdf, formatCurrency, getMonthLabel } from '../lib/exportUtils';
import type { AuthUser, Employee, PayrollRecord } from '../types/ems';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { Pagination } from './ui/Pagination';
import { StatusIndicator } from './ui/StatusIndicator';
import { useToast } from './ui/ToastContext';

interface PayrollViewProps {
  user: AuthUser;
}

export function PayrollView({ user }: PayrollViewProps) {
  const { showToast } = useToast();
  const canManage = user.role === 'super_admin' || user.role === 'hr_manager';

  const now = new Date();
  const [records, setRecords] = useState<PayrollRecord[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);

  const [monthFilter, setMonthFilter] = useState('');
  const [yearFilter, setYearFilter] = useState(String(now.getFullYear()));
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [generateOpen, setGenerateOpen] = useState(false);
  const [genMonth, setGenMonth] = useState(String(now.getMonth() + 1));
  const [genYear, setGenYear] = useState(String(now.getFullYear()));
  const [genAllowancePct, setGenAllowancePct] = useState('15');
  const [genDeductionPct, setGenDeductionPct] = useState('8');
  const [generating, setGenerating] = useState(false);

  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<PayrollRecord | null>(null);
  const [formEmpId, setFormEmpId] = useState('');
  const [formMonth, setFormMonth] = useState(String(now.getMonth() + 1));
  const [formYear, setFormYear] = useState(String(now.getFullYear()));
  const [formBasic, setFormBasic] = useState('8000');
  const [formAllowances, setFormAllowances] = useState('1200');
  const [formDeductions, setFormDeductions] = useState('640');
  const [formBonus, setFormBonus] = useState('0');
  const [formStatus, setFormStatus] = useState<'Draft' | 'Processed' | 'Paid'>('Processed');
  const [formNotes, setFormNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [slipPreview, setSlipPreview] = useState<PayrollRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PayrollRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (monthFilter) params.set('month', monthFilter);
      if (yearFilter) params.set('year', yearFilter);
      if (statusFilter) params.set('paymentStatus', statusFilter);

      const [payrollRows, empRows] = await Promise.all([
        apiRequest<PayrollRecord[]>(`/api/payroll?${params.toString()}`),
        canManage ? apiRequest<Employee[]>('/api/employees') : Promise.resolve([]),
      ]);
      setRecords(payrollRows);
      setEmployees(empRows);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load payroll.', 'error');
    } finally {
      setLoading(false);
    }
  }, [canManage, monthFilter, showToast, statusFilter, yearFilter]);

  useEffect(() => {
    void loadData();
    setPage(1);
  }, [loadData]);

  const computedNetPreview = useMemo(() => {
    const basic = Number(formBasic || 0);
    const allow = Number(formAllowances || 0);
    const ded = Number(formDeductions || 0);
    const bonus = Number(formBonus || 0);
    return Math.max(0, basic + allow + bonus - ded);
  }, [formAllowances, formBasic, formBonus, formDeductions]);

  const totals = useMemo(() => {
    return {
      gross: records.reduce((s, r) => s + r.basicSalary + r.allowances + r.bonus, 0),
      deductions: records.reduce((s, r) => s + r.deductions, 0),
      net: records.reduce((s, r) => s + r.netSalary, 0),
    };
  }, [records]);

  const paginated = useMemo(() => {
    const start = (page - 1) * pageSize;
    return records.slice(start, start + pageSize);
  }, [page, records]);

  function openNewPayroll() {
    setEditingRecord(null);
    const firstEmp = employees[0];
    setFormEmpId(firstEmp ? String(firstEmp.id) : '');
    const base = firstEmp ? firstEmp.salary : 8000;
    setFormBasic(String(base));
    setFormAllowances(String(Math.round(base * 0.15)));
    setFormDeductions(String(Math.round(base * 0.08)));
    setFormBonus('0');
    setFormStatus('Processed');
    setFormNotes('');
    setEditModalOpen(true);
  }

  function openEditPayroll(rec: PayrollRecord) {
    setEditingRecord(rec);
    setFormEmpId(String(rec.employeeId));
    setFormMonth(String(rec.month));
    setFormYear(String(rec.year));
    setFormBasic(String(rec.basicSalary));
    setFormAllowances(String(rec.allowances));
    setFormDeductions(String(rec.deductions));
    setFormBonus(String(rec.bonus));
    setFormStatus(rec.paymentStatus);
    setFormNotes(rec.notes ?? '');
    setEditModalOpen(true);
  }

  async function handleGenerateBatch(e: FormEvent) {
    e.preventDefault();
    setGenerating(true);
    try {
      const res = await apiRequest<{ generated: number; month: number; year: number }>(
        '/api/payroll/generate',
        {
          method: 'POST',
          body: JSON.stringify({
            month: Number(genMonth),
            year: Number(genYear),
            allowancePercent: Number(genAllowancePct),
            deductionPercent: Number(genDeductionPct),
          }),
        }
      );
      showToast(
        `Generated ${res.generated} payroll record(s) for ${getMonthLabel(res.month, res.year)}.`,
        'success'
      );
      setGenerateOpen(false);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Batch generation failed.', 'error');
    } finally {
      setGenerating(false);
    }
  }

  async function handleSavePayroll(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        employeeId: Number(formEmpId),
        month: Number(formMonth),
        year: Number(formYear),
        basicSalary: Number(formBasic),
        allowances: Number(formAllowances),
        deductions: Number(formDeductions),
        bonus: Number(formBonus),
        paymentStatus: formStatus,
        notes: formNotes,
      };
      if (editingRecord) {
        await apiRequest(`/api/payroll/${editingRecord.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        showToast('Payroll record updated.', 'success');
      } else {
        await apiRequest('/api/payroll', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast('Payroll record created.', 'success');
      }
      setEditModalOpen(false);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save payroll.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleMarkPaid(rec: PayrollRecord) {
    try {
      await apiRequest(`/api/payroll/${rec.id}`, {
        method: 'PUT',
        body: JSON.stringify({ paymentStatus: 'Paid' }),
      });
      showToast(`Marked ${rec.employeeName} payroll as Paid.`, 'success');
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update status.', 'error');
    }
  }

  async function handleDeleteConfirm() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/payroll/${deleteTarget.id}`, { method: 'DELETE' });
      showToast('Payroll record deleted.', 'success');
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete payroll.', 'error');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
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
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            placeholder="Year"
            className="w-24 px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          />

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="">All Statuses</option>
            <option value="Draft">Draft</option>
            <option value="Processed">Processed</option>
            <option value="Paid">Paid</option>
          </select>
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setGenerateOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 text-blue-600" />
              <span>Generate Monthly Payroll</span>
            </button>
            <button
              type="button"
              onClick={openNewPayroll}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white text-xs font-medium whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Salary Entry</span>
            </button>
          </div>
        )}
      </div>

      {/* Summary Totals */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-4">
          <span className="text-xs text-slate-500 dark:text-slate-400">Total Gross Earnings</span>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {formatCurrency(totals.gross)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-4">
          <span className="text-xs text-slate-500 dark:text-slate-400">Total Deductions</span>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-red-600 dark:text-red-400">
            {formatCurrency(totals.deductions)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-4">
          <span className="text-xs text-slate-500 dark:text-slate-400">Total Net Disbursement</span>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-blue-700 dark:text-blue-400">
            {formatCurrency(totals.net)}
          </p>
        </div>
      </div>

      {/* Payroll Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-xs text-slate-500 dark:text-slate-400">
                <th className="text-left font-medium px-4 py-3">Period</th>
                <th className="text-left font-medium px-4 py-3">Employee</th>
                <th className="text-right font-medium px-4 py-3">Basic</th>
                <th className="text-right font-medium px-4 py-3">Allowances</th>
                <th className="text-right font-medium px-4 py-3">Bonus</th>
                <th className="text-right font-medium px-4 py-3">Deductions</th>
                <th className="text-right font-medium px-4 py-3">Net Salary</th>
                <th className="text-left font-medium px-4 py-3">Status</th>
                <th className="text-right font-medium px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={9} className="px-4 py-3">
                      <div className="h-5 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : paginated.length > 0 ? (
                paginated.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-medium whitespace-nowrap">
                      {getMonthLabel(rec.month, rec.year)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {rec.employeeName}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {rec.employeeCode} · {rec.departmentName}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                      {formatCurrency(rec.basicSalary)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatCurrency(rec.allowances)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatCurrency(rec.bonus)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-red-600 dark:text-red-400">
                      {formatCurrency(rec.deductions)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {formatCurrency(rec.netSalary)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusIndicator status={rec.paymentStatus} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setSlipPreview(rec)}
                          title="Preview Salary Slip"
                          className="p-1.5 rounded-md text-slate-500 hover:text-blue-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadSalarySlipPdf(rec)}
                          title="Download PDF Salary Slip"
                          className="p-1.5 rounded-md text-slate-500 hover:text-blue-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                        {canManage && (
                          <>
                            {rec.paymentStatus !== 'Paid' && (
                              <button
                                type="button"
                                onClick={() => void handleMarkPaid(rec)}
                                title="Mark as Paid"
                                className="p-1.5 rounded-md text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                              >
                                <CheckCircle2 className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditPayroll(rec)}
                              title="Edit Salary Components"
                              className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(rec)}
                              title="Delete Payroll"
                              className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-sm text-slate-500">
                    No payroll records found for the selected filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          page={page}
          pageSize={pageSize}
          totalItems={records.length}
          onPageChange={setPage}
        />
      </div>

      {/* Generate Monthly Payroll Modal */}
      {generateOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Generate Monthly Payroll
              </h3>
              <button
                type="button"
                onClick={() => setGenerateOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleGenerateBatch} className="p-6 space-y-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Creates payroll records for all Active employees who do not already have an entry for the selected month.
              </p>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">Month</label>
                  <select
                    value={genMonth}
                    onChange={(e) => setGenMonth(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {Array.from({ length: 12 }, (_, idx) => (
                      <option key={idx + 1} value={idx + 1}>
                        {new Date(2026, idx, 1).toLocaleString('en-US', { month: 'long' })}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Year</label>
                  <input
                    type="number"
                    required
                    value={genYear}
                    onChange={(e) => setGenYear(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Default Allowance (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={genAllowancePct}
                    onChange={(e) => setGenAllowancePct(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Default Deduction (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={genDeductionPct}
                    onChange={(e) => setGenDeductionPct(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setGenerateOpen(false)}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={generating}
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-50"
                >
                  {generating ? 'Generating...' : 'Run Payroll Batch'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add/Edit Individual Payroll Modal */}
      {editModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {editingRecord
                  ? `Edit Salary Slip — ${editingRecord.employeeName}`
                  : 'Create Salary Record'}
              </h3>
              <button
                type="button"
                onClick={() => setEditModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSavePayroll} className="p-6 space-y-4">
              {!editingRecord && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-3">
                    <label className="block text-xs font-medium mb-1">Employee *</label>
                    <select
                      required
                      value={formEmpId}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFormEmpId(val);
                        const found = employees.find((emp) => String(emp.id) === val);
                        if (found) {
                          setFormBasic(String(found.salary));
                          setFormAllowances(String(Math.round(found.salary * 0.15)));
                          setFormDeductions(String(Math.round(found.salary * 0.08)));
                        }
                      }}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      {employees.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.fullName} ({e.employeeCode})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium mb-1">Month</label>
                    <select
                      value={formMonth}
                      onChange={(e) => setFormMonth(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      {Array.from({ length: 12 }, (_, idx) => (
                        <option key={idx + 1} value={idx + 1}>
                          {new Date(2026, idx, 1).toLocaleString('en-US', { month: 'long' })}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Year</label>
                    <input
                      type="number"
                      required
                      value={formYear}
                      onChange={(e) => setFormYear(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">Basic Salary (USD)</label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={formBasic}
                    onChange={(e) => setFormBasic(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Allowances (USD)</label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={formAllowances}
                    onChange={(e) => setFormAllowances(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Bonus (USD)</label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={formBonus}
                    onChange={(e) => setFormBonus(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Deductions (USD)</label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={formDeductions}
                    onChange={(e) => setFormDeductions(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-4 py-3 flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Calculated Net Salary
                </span>
                <span className="text-base font-bold font-mono tabular-nums text-blue-700 dark:text-blue-400">
                  {formatCurrency(computedNetPreview)}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">Payment Status</label>
                  <select
                    value={formStatus}
                    onChange={(e) =>
                      setFormStatus(e.target.value as 'Draft' | 'Processed' | 'Paid')
                    }
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="Draft">Draft</option>
                    <option value="Processed">Processed</option>
                    <option value="Paid">Paid</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Notes</label>
                  <input
                    type="text"
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    placeholder="Optional memo"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setEditModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Payroll'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Salary Slip Preview Modal */}
      {slipPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <DollarSign className="w-4 h-4 text-blue-400" />
                <div>
                  <h3 className="text-sm font-bold">
                    Salary Slip — {getMonthLabel(slipPreview.month, slipPreview.year)}
                  </h3>
                  <p className="text-xs text-slate-300">
                    {slipPreview.employeeName} ({slipPreview.employeeCode})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSlipPreview(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-3 text-xs pb-4 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <span className="text-slate-500">Department</span>
                  <p className="font-medium text-slate-900 dark:text-slate-100">
                    {slipPreview.departmentName}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">Designation</span>
                  <p className="font-medium text-slate-900 dark:text-slate-100">
                    {slipPreview.designation || 'Staff'}
                  </p>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex justify-between">
                  <span className="text-slate-600 dark:text-slate-400">Basic Salary</span>
                  <span className="font-mono tabular-nums">{formatCurrency(slipPreview.basicSalary)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600 dark:text-slate-400">Allowances</span>
                  <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    + {formatCurrency(slipPreview.allowances)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600 dark:text-slate-400">Bonus</span>
                  <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    + {formatCurrency(slipPreview.bonus)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600 dark:text-slate-400">Deductions</span>
                  <span className="font-mono tabular-nums text-red-600 dark:text-red-400">
                    - {formatCurrency(slipPreview.deductions)}
                  </span>
                </div>
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-between text-base font-bold">
                  <span>Net Salary</span>
                  <span className="font-mono tabular-nums text-blue-700 dark:text-blue-400">
                    {formatCurrency(slipPreview.netSalary)}
                  </span>
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setSlipPreview(null)}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => downloadSalarySlipPdf(slipPreview)}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 hover:bg-blue-800 text-white"
              >
                <Download className="w-4 h-4" />
                <span>Download PDF</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Payroll Entry"
        description={
          deleteTarget
            ? `Delete payroll record for ${deleteTarget.employeeName} (${getMonthLabel(deleteTarget.month, deleteTarget.year)})?`
            : ''
        }
        confirmLabel="Delete"
        destructive
        busy={deleting}
        onConfirm={() => void handleDeleteConfirm()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
