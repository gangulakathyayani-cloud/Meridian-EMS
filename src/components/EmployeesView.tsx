import { Edit2, Eye, Plus, Search, Trash2, Upload, X } from 'lucide-react';
import { type ChangeEvent, type FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../lib/api';
import { formatCurrency } from '../lib/exportUtils';
import type { AuthUser, Department, Employee } from '../types/ems';
import { Avatar } from './ui/Avatar';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { Pagination } from './ui/Pagination';
import { StatusIndicator } from './ui/StatusIndicator';
import { useToast } from './ui/ToastContext';

interface EmployeesViewProps {
  user: AuthUser;
}

const PRESET_PORTRAITS = [
  { label: 'Portrait 1', path: '/src/assets/images/avatar_elena_rostova_1796269662626.jpg' },
  { label: 'Portrait 2', path: '/src/assets/images/avatar_marcus_chen_1796269662926.jpg' },
  { label: 'Portrait 3', path: '/src/assets/images/avatar_priya_nair_1796269662336.jpg' },
  { label: 'Portrait 4', path: '/src/assets/images/avatar_david_okafor_1796269663134.jpg' },
  { label: 'Portrait 5', path: '/src/assets/images/avatar_sofia_alvarez_1796269662410.jpg' },
];

interface EmployeeFormState {
  employeeCode: string;
  fullName: string;
  profilePhoto: string;
  email: string;
  phone: string;
  gender: string;
  dateOfBirth: string;
  address: string;
  departmentId: string;
  designation: string;
  joiningDate: string;
  salary: string;
  employmentType: string;
  status: 'Active' | 'Inactive';
  portalPassword: string;
  portalRole: 'employee' | 'hr_manager' | 'super_admin';
}

const EMPTY_FORM: EmployeeFormState = {
  employeeCode: '',
  fullName: '',
  profilePhoto: '',
  email: '',
  phone: '',
  gender: 'Female',
  dateOfBirth: '1994-01-15',
  address: '',
  departmentId: '',
  designation: '',
  joiningDate: new Date().toISOString().slice(0, 10),
  salary: '8500',
  employmentType: 'Full-Time',
  status: 'Active',
  portalPassword: '',
  portalRole: 'employee',
};

export function EmployeesView({ user }: EmployeesViewProps) {
  const { showToast } = useToast();
  const isAdminOrHr = user.role === 'super_admin' || user.role === 'hr_manager';

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [designationFilter, setDesignationFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const [modalOpen, setModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [form, setForm] = useState<EmployeeFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [viewingEmployee, setViewingEmployee] = useState<Employee | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Employee | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [emps, depts] = await Promise.all([
        apiRequest<Employee[]>('/api/employees'),
        apiRequest<Department[]>('/api/departments'),
      ]);
      setEmployees(emps);
      setDepartments(depts);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load employees.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const designations = useMemo(
    () => Array.from(new Set(employees.map((e) => e.designation))).sort(),
    [employees]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((e) => {
      if (deptFilter && String(e.departmentId ?? '') !== deptFilter) return false;
      if (designationFilter && e.designation !== designationFilter) return false;
      if (statusFilter && e.status !== statusFilter) return false;
      if (q) {
        const hay = `${e.employeeCode} ${e.fullName} ${e.email} ${e.designation}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [employees, deptFilter, designationFilter, statusFilter, search]);

  useEffect(() => {
    setPage(1);
  }, [search, deptFilter, designationFilter, statusFilter]);

  const paginated = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page]);

  function openAddModal() {
    setEditingEmployee(null);
    setForm({
      ...EMPTY_FORM,
      departmentId: departments[0] ? String(departments[0].id) : '',
    });
    setModalOpen(true);
  }

  function openEditModal(emp: Employee) {
    setEditingEmployee(emp);
    setForm({
      employeeCode: emp.employeeCode,
      fullName: emp.fullName,
      profilePhoto: emp.profilePhoto ?? '',
      email: emp.email,
      phone: emp.phone,
      gender: emp.gender,
      dateOfBirth: emp.dateOfBirth,
      address: emp.address,
      departmentId: emp.departmentId ? String(emp.departmentId) : '',
      designation: emp.designation,
      joiningDate: emp.joiningDate,
      salary: String(emp.salary),
      employmentType: emp.employmentType,
      status: emp.status,
      portalPassword: '',
      portalRole: 'employee',
    });
    setModalOpen(true);
  }

  function handlePhotoUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Please select a valid PNG or JPEG image.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const size = 256;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const minDim = Math.min(img.width, img.height);
        const sx = (img.width - minDim) / 2;
        const sy = (img.height - minDim) / 2;
        ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        setForm((prev) => ({ ...prev, profilePhoto: dataUrl }));
      };
      if (typeof reader.result === 'string') {
        img.src = reader.result;
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...form,
        departmentId: form.departmentId ? Number(form.departmentId) : null,
        salary: Number(form.salary),
      };

      if (editingEmployee) {
        await apiRequest(`/api/employees/${editingEmployee.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        showToast(`Updated profile for ${form.fullName}.`, 'success');
      } else {
        await apiRequest('/api/employees', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast(`Added employee ${form.fullName}.`, 'success');
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save employee.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteConfirm() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/employees/${deleteTarget.id}`, { method: 'DELETE' });
      showToast(`Deleted ${deleteTarget.fullName} (${deleteTarget.employeeCode}).`, 'success');
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete employee.', 'error');
    } finally {
      setDeleting(false);
    }
  }

  // Self-service employee view
  if (!isAdminOrHr) {
    const profile = employees[0];
    return (
      <div className="space-y-6">
        {loading ? (
          <div className="h-64 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse" />
        ) : profile ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <div className="flex flex-col sm:flex-row sm:items-center gap-5 pb-6 border-b border-slate-200 dark:border-slate-800">
              <Avatar src={profile.profilePhoto} name={profile.fullName} size="xl" />
              <div>
                <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  {profile.employeeCode} · {profile.employmentType}
                </p>
                <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100">
                  {profile.fullName}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  {profile.designation} · {profile.departmentName}
                </p>
              </div>
              <div className="sm:ml-auto">
                <StatusIndicator status={profile.status} />
              </div>
            </div>

            <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 text-sm">
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400">Email Address</span>
                <p className="mt-1 font-medium text-slate-900 dark:text-slate-100">{profile.email}</p>
              </div>
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400">Phone Number</span>
                <p className="mt-1 font-medium font-mono tabular-nums text-slate-900 dark:text-slate-100">{profile.phone}</p>
              </div>
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400">Date of Birth</span>
                <p className="mt-1 font-medium font-mono tabular-nums text-slate-900 dark:text-slate-100">{profile.dateOfBirth}</p>
              </div>
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400">Gender</span>
                <p className="mt-1 font-medium text-slate-900 dark:text-slate-100">{profile.gender}</p>
              </div>
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400">Joining Date</span>
                <p className="mt-1 font-medium font-mono tabular-nums text-slate-900 dark:text-slate-100">{profile.joiningDate}</p>
              </div>
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400">Base Monthly Salary</span>
                <p className="mt-1 font-medium font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {formatCurrency(profile.salary)}
                </p>
              </div>
              <div className="md:col-span-2 lg:col-span-3">
                <span className="text-xs text-slate-500 dark:text-slate-400">Residential Address</span>
                <p className="mt-1 font-medium text-slate-900 dark:text-slate-100">{profile.address}</p>
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
            Your user account is not linked to an employee record yet.
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, ID, email, role..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            aria-label="Filter by department"
            className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200"
          >
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>

          <select
            value={designationFilter}
            onChange={(e) => setDesignationFilter(e.target.value)}
            aria-label="Filter by designation"
            className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200"
          >
            <option value="">All Designations</option>
            {designations.map((des) => (
              <option key={des} value={des}>
                {des}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200"
          >
            <option value="">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Add Employee</span>
        </button>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-xs text-slate-500 dark:text-slate-400">
                <th className="text-left font-medium px-4 py-3">Employee</th>
                <th className="text-left font-medium px-4 py-3">ID</th>
                <th className="text-left font-medium px-4 py-3">Department</th>
                <th className="text-left font-medium px-4 py-3">Designation</th>
                <th className="text-left font-medium px-4 py-3">Type</th>
                <th className="text-right font-medium px-4 py-3">Salary</th>
                <th className="text-left font-medium px-4 py-3">Status</th>
                <th className="text-right font-medium px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={8} className="px-4 py-3.5">
                      <div className="h-6 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : paginated.length > 0 ? (
                paginated.map((emp) => (
                  <tr
                    key={emp.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar src={emp.profilePhoto} name={emp.fullName} size="md" />
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                            {emp.fullName}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {emp.email}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {emp.employeeCode}
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {emp.departmentName ?? 'Unassigned'}
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                      {emp.designation}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {emp.employmentType}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatCurrency(emp.salary)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusIndicator status={emp.status} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setViewingEmployee(emp)}
                          title="View Details"
                          className="p-1.5 rounded-md text-slate-500 hover:text-blue-700 hover:bg-slate-100 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(emp)}
                          title="Edit Employee"
                          className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(emp)}
                          title="Delete Employee"
                          className="p-1.5 rounded-md text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-sm text-slate-500">
                    No employees matched your search or filter criteria.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          page={page}
          pageSize={pageSize}
          totalItems={filtered.length}
          onPageChange={setPage}
        />
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {editingEmployee ? `Edit Employee (${editingEmployee.employeeCode})` : 'Add New Employee'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-5">
              {/* Profile photo picker */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
                <Avatar src={form.profilePhoto} name={form.fullName || 'New Employee'} size="xl" />
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload Photo</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handlePhotoUpload}
                        className="hidden"
                      />
                    </label>
                    {form.profilePhoto && (
                      <button
                        type="button"
                        onClick={() => setForm((p) => ({ ...p, profilePhoto: '' }))}
                        className="px-2.5 py-1.5 text-xs text-slate-500 hover:text-red-600"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-slate-400 mr-1">Studio Presets:</span>
                    {PRESET_PORTRAITS.map((p) => (
                      <button
                        key={p.path}
                        type="button"
                        onClick={() => setForm((prev) => ({ ...prev, profilePhoto: p.path }))}
                        className={`px-2 py-0.5 text-[11px] rounded border ${
                          form.profilePhoto === p.path
                            ? 'border-blue-600 text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {editingEmployee && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Employee ID
                    </label>
                    <input
                      type="text"
                      disabled
                      value={form.employeeCode}
                      className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-500"
                    />
                  </div>
                )}
                <div className={editingEmployee ? '' : 'sm:col-span-2'}>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Work Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Phone Number *
                  </label>
                  <input
                    type="tel"
                    required
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Gender *
                  </label>
                  <select
                    value={form.gender}
                    onChange={(e) => setForm({ ...form, gender: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="Female">Female</option>
                    <option value="Male">Male</option>
                    <option value="Non-Binary">Non-Binary</option>
                    <option value="Prefer not to say">Prefer not to say</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Date of Birth *
                  </label>
                  <input
                    type="date"
                    required
                    value={form.dateOfBirth}
                    onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Department
                  </label>
                  <select
                    value={form.departmentId}
                    onChange={(e) => setForm({ ...form, departmentId: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="">Unassigned</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Designation *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.designation}
                    onChange={(e) => setForm({ ...form, designation: e.target.value })}
                    placeholder="Senior Software Engineer"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Joining Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={form.joiningDate}
                    onChange={(e) => setForm({ ...form, joiningDate: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Monthly Basic Salary (USD) *
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={form.salary}
                    onChange={(e) => setForm({ ...form, salary: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Employment Type *
                  </label>
                  <select
                    value={form.employmentType}
                    onChange={(e) => setForm({ ...form, employmentType: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="Full-Time">Full-Time</option>
                    <option value="Part-Time">Part-Time</option>
                    <option value="Contract">Contract</option>
                    <option value="Intern">Intern</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Status *
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm({ ...form, status: e.target.value as 'Active' | 'Inactive' })
                    }
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Address *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>

                {!editingEmployee && (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Portal Password (Optional, min 8 chars)
                      </label>
                      <input
                        type="password"
                        value={form.portalPassword}
                        onChange={(e) => setForm({ ...form, portalPassword: e.target.value })}
                        placeholder="Leave blank for Google SSO only"
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Portal Access Role
                      </label>
                      <select
                        value={form.portalRole}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            portalRole: e.target.value as EmployeeFormState['portalRole'],
                          })
                        }
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        <option value="employee">Employee</option>
                        <option value="hr_manager">HR Manager</option>
                        {user.role === 'super_admin' && (
                          <option value="super_admin">Super Admin</option>
                        )}
                      </select>
                    </div>
                  </>
                )}
              </div>

              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white disabled:opacity-50"
                >
                  {saving
                    ? 'Saving...'
                    : editingEmployee
                      ? 'Save Changes'
                      : 'Create Employee'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Employee Details Modal */}
      {viewingEmployee && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <Avatar src={viewingEmployee.profilePhoto} name={viewingEmployee.fullName} size="lg" />
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {viewingEmployee.fullName}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {viewingEmployee.employeeCode} · {viewingEmployee.designation}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewingEmployee(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400">Email</span>
                <p className="font-medium text-slate-900 dark:text-slate-100">{viewingEmployee.email}</p>
              </div>
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400">Phone</span>
                <p className="font-medium font-mono tabular-nums">{viewingEmployee.phone}</p>
              </div>
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400">Department</span>
                <p className="font-medium">{viewingEmployee.departmentName ?? 'Unassigned'}</p>
              </div>
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400">Employment Type</span>
                <p className="font-medium">{viewingEmployee.employmentType}</p>
              </div>
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400">Joining Date</span>
                <p className="font-medium font-mono tabular-nums">{viewingEmployee.joiningDate}</p>
              </div>
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400">Monthly Salary</span>
                <p className="font-medium font-mono tabular-nums">{formatCurrency(viewingEmployee.salary)}</p>
              </div>
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400">Gender / DOB</span>
                <p className="font-medium">{viewingEmployee.gender} · {viewingEmployee.dateOfBirth}</p>
              </div>
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400">Status</span>
                <div className="mt-0.5">
                  <StatusIndicator status={viewingEmployee.status} />
                </div>
              </div>
              <div className="sm:col-span-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">Address</span>
                <p className="font-medium">{viewingEmployee.address}</p>
              </div>
              <div className="sm:col-span-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <span className="text-xs text-slate-500 dark:text-slate-400">Leave Balances</span>
                <p className="mt-1 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  Casual: {viewingEmployee.casualLeaveBalance}d · Sick: {viewingEmployee.sickLeaveBalance}d · Earned: {viewingEmployee.earnedLeaveBalance}d
                </p>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  const emp = viewingEmployee;
                  setViewingEmployee(null);
                  openEditModal(emp);
                }}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
              >
                Edit Employee
              </button>
              <button
                type="button"
                onClick={() => setViewingEmployee(null)}
                className="px-4 py-2 text-sm font-medium rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Employee Record"
        description={
          deleteTarget
            ? `Are you sure you want to permanently delete ${deleteTarget.fullName} (${deleteTarget.employeeCode})? Associated attendance, leave, and payroll records will also be removed.`
            : ''
        }
        confirmLabel="Delete Employee"
        destructive
        busy={deleting}
        onConfirm={() => void handleDeleteConfirm()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
