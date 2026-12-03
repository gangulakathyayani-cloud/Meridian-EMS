import { Building2, Edit2, Plus, Trash2, Users, X } from 'lucide-react';
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';
import type { AuthUser, Department, Employee } from '../types/ems';
import { Avatar } from './ui/Avatar';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { StatusIndicator } from './ui/StatusIndicator';
import { useToast } from './ui/ToastContext';

interface DepartmentsViewProps {
  user: AuthUser;
}

export function DepartmentsView({ user }: DepartmentsViewProps) {
  const { showToast } = useToast();
  const canManage = user.role === 'super_admin' || user.role === 'hr_manager';

  const [departments, setDepartments] = useState<Department[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [selectedDept, setSelectedDept] = useState<Department | null>(null);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingDept, setEditingDept] = useState<Department | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [headEmployeeId, setHeadEmployeeId] = useState('');
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Department | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [depts, emps] = await Promise.all([
        apiRequest<Department[]>('/api/departments'),
        canManage ? apiRequest<Employee[]>('/api/employees') : Promise.resolve([]),
      ]);
      setDepartments(depts);
      setEmployees(emps);
      setSelectedDept((prev) => {
        if (!depts.length) return null;
        if (!prev) return depts[0];
        return depts.find((d) => d.id === prev.id) ?? depts[0];
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load departments.', 'error');
    } finally {
      setLoading(false);
    }
  }, [canManage, showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function openAdd() {
    setEditingDept(null);
    setName('');
    setCode('');
    setDescription('');
    setHeadEmployeeId('');
    setModalOpen(true);
  }

  function openEdit(dept: Department) {
    setEditingDept(dept);
    setName(dept.name);
    setCode(dept.code);
    setDescription(dept.description ?? '');
    setHeadEmployeeId(dept.headEmployeeId ? String(dept.headEmployeeId) : '');
    setModalOpen(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name,
        code,
        description,
        headEmployeeId: headEmployeeId ? Number(headEmployeeId) : null,
      };
      if (editingDept) {
        await apiRequest(`/api/departments/${editingDept.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        showToast(`Updated ${name} department.`, 'success');
      } else {
        await apiRequest('/api/departments', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast(`Created ${name} department.`, 'success');
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save department.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteConfirm() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/departments/${deleteTarget.id}`, { method: 'DELETE' });
      showToast(`Deleted department ${deleteTarget.name}.`, 'success');
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete department.', 'error');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Organizational Departments
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Manage business units, department heads, and team rosters
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white text-sm font-medium whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Add Department</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4 content-start">
          {loading
            ? Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="h-36 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse"
                />
              ))
            : departments.map((dept) => {
                const isSelected = selectedDept?.id === dept.id;
                return (
                  <div
                    key={dept.id}
                    onClick={() => setSelectedDept(dept)}
                    className={`cursor-pointer rounded-xl border p-5 transition-colors bg-white dark:bg-slate-900 ${
                      isSelected
                        ? 'border-blue-600 dark:border-blue-500 ring-1 ring-blue-600/20'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                          {dept.code}
                        </span>
                        <h3 className="mt-0.5 text-base font-bold text-slate-900 dark:text-slate-100">
                          {dept.name}
                        </h3>
                      </div>
                      {canManage && (
                        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => openEdit(dept)}
                            title="Edit Department"
                            className="p-1.5 rounded-md text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(dept)}
                            title="Delete Department"
                            className="p-1.5 rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 line-clamp-2 min-h-[2rem]">
                      {dept.description || 'No department description provided.'}
                    </p>

                    <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                      <span className="text-slate-500 dark:text-slate-400 truncate">
                        Head: <strong className="font-medium text-slate-800 dark:text-slate-200">{dept.headName}</strong>
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums text-slate-700 dark:text-slate-300 shrink-0">
                        <Users className="w-3.5 h-3.5 text-slate-400" />
                        {dept.employeeCount ?? 0}
                      </span>
                    </div>
                  </div>
                );
              })}
        </div>

        {/* Department-wise Employee List */}
        <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden self-start">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Building2 className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {selectedDept ? `${selectedDept.name} Roster` : 'Department Roster'}
              </h3>
            </div>
            {selectedDept && (
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {selectedDept.employeeCount ?? 0} members
              </span>
            )}
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {selectedDept && selectedDept.employees && selectedDept.employees.length > 0 ? (
              selectedDept.employees.map((emp) => (
                <div key={emp.id} className="px-5 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar src={emp.profilePhoto} name={emp.fullName} size="sm" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {emp.fullName}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {emp.employeeCode} · {emp.designation}
                      </div>
                    </div>
                  </div>
                  <StatusIndicator status={emp.status} />
                </div>
              ))
            ) : (
              <div className="px-5 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                {canManage
                  ? 'No employees assigned to this department yet.'
                  : 'Select a department to view its overview.'}
              </div>
            )}
          </div>
        </section>
      </div>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {editingDept ? 'Edit Department' : 'Create Department'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Department Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Engineering"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Code *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={10}
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="ENG"
                    className="w-full px-3 py-2 text-sm font-mono uppercase rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Department Head
                </label>
                <select
                  value={headEmployeeId}
                  onChange={(e) => setHeadEmployeeId(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="">Unassigned</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.fullName} ({emp.employeeCode})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Description
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Department scope and responsibilities..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editingDept ? 'Save Changes' : 'Create Department'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Department"
        description={
          deleteTarget
            ? `Delete "${deleteTarget.name}" (${deleteTarget.code})? Employees in this department will become Unassigned.`
            : ''
        }
        confirmLabel="Delete Department"
        destructive
        busy={deleting}
        onConfirm={() => void handleDeleteConfirm()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
