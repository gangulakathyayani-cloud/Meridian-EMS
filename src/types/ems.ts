export type UserRole = 'super_admin' | 'hr_manager' | 'employee';

export interface AuthUser {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  role: UserRole;
  employeeId: number | null;
  avatarUrl: string | null;
}

export interface Department {
  id: number;
  name: string;
  code: string;
  description: string | null;
  headEmployeeId: number | null;
  headName?: string;
  headCode?: string;
  employeeCount?: number;
  activeCount?: number;
  employees?: Array<{
    id: number;
    employeeCode: string;
    fullName: string;
    designation: string;
    email: string;
    status: string;
    profilePhoto: string | null;
  }>;
}

export interface Employee {
  id: number;
  employeeCode: string;
  fullName: string;
  profilePhoto: string | null;
  email: string;
  phone: string;
  gender: string;
  dateOfBirth: string;
  address: string;
  departmentId: number | null;
  departmentName?: string;
  designation: string;
  joiningDate: string;
  salary: number;
  employmentType: string;
  status: 'Active' | 'Inactive';
  casualLeaveBalance: number;
  sickLeaveBalance: number;
  earnedLeaveBalance: number;
}

export interface AttendanceRecord {
  id: number;
  employeeId: number;
  employeeName?: string;
  employeeCode?: string;
  departmentName?: string;
  date: string;
  checkIn: string | null;
  checkOut: string | null;
  status: 'Present' | 'Absent' | 'Half Day' | 'Late';
  isLate: boolean;
  workHours: number;
  notes: string | null;
}

export interface LeaveRecord {
  id: number;
  employeeId: number;
  employeeName?: string;
  employeeCode?: string;
  departmentName?: string;
  leaveType: 'Casual' | 'Sick' | 'Earned';
  startDate: string;
  endDate: string;
  daysCount: number;
  reason: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  reviewNotes: string | null;
  reviewedAt: string | null;
  createdAt: string;
  casualLeaveBalance?: number;
  sickLeaveBalance?: number;
  earnedLeaveBalance?: number;
}

export interface PayrollRecord {
  id: number;
  employeeId: number;
  employeeName?: string;
  employeeCode?: string;
  designation?: string;
  email?: string;
  departmentName?: string;
  month: number;
  year: number;
  basicSalary: number;
  allowances: number;
  deductions: number;
  bonus: number;
  netSalary: number;
  paymentStatus: 'Draft' | 'Processed' | 'Paid';
  paidAt: string | null;
  notes: string | null;
}

export interface ActivityLogItem {
  id: number;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  description: string;
  createdAt: string;
}

export interface AdminDashboardData {
  mode: 'admin';
  kpis: {
    totalEmployees: number;
    activeEmployees: number;
    inactiveEmployees: number;
    totalDepartments: number;
    todayPresent: number;
    todayLate: number;
    todayHalfDay: number;
    todayAbsent: number;
    employeesOnLeave: number;
    pendingLeaves: number;
    monthlyPayrollTotal: number;
  };
  departmentStats: Array<{
    id: number;
    name: string;
    code: string;
    headcount: number;
    activeCount: number;
    totalPayroll: number;
  }>;
  employmentTypeStats: Array<{
    type: string;
    total: number;
  }>;
  attendanceGraph: Array<{
    date: string;
    label: string;
    present: number;
    late: number;
    halfDay: number;
    absent: number;
  }>;
  recentActivities: ActivityLogItem[];
}

export interface EmployeeDashboardData {
  mode: 'employee';
  employee: Employee | null;
  todayAttendance: AttendanceRecord | null;
  recentAttendance: AttendanceRecord[];
  recentLeaves: LeaveRecord[];
  latestPayroll: PayrollRecord | null;
  summary: {
    presentDays: number;
    lateDays: number;
    pendingLeaves: number;
    totalLeaveBalance: number;
  };
}

export interface PortalUserAccount {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  role: UserRole;
  employeeId: number | null;
  employeeCode: string | null;
  designation: string | null;
  isActive: boolean;
  createdAt: string;
}
