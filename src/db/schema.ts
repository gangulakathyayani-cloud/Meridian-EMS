import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const departments = pgTable('departments', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  code: text('code').notNull().unique(),
  description: text('description').default(''),
  headEmployeeId: integer('head_employee_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const employees = pgTable('employees', {
  id: serial('id').primaryKey(),
  employeeCode: text('employee_code').notNull().unique(),
  fullName: text('full_name').notNull(),
  profilePhoto: text('profile_photo').default(''),
  email: text('email').notNull().unique(),
  phone: text('phone').notNull(),
  gender: text('gender').notNull(),
  dateOfBirth: text('date_of_birth').notNull(),
  address: text('address').notNull(),
  departmentId: integer('department_id').references(() => departments.id, {
    onDelete: 'set null',
  }),
  designation: text('designation').notNull(),
  joiningDate: text('joining_date').notNull(),
  salary: doublePrecision('salary').notNull().default(0),
  employmentType: text('employment_type').notNull().default('Full-Time'),
  status: text('status').notNull().default('Active'),
  casualLeaveBalance: integer('casual_leave_balance').notNull().default(12),
  sickLeaveBalance: integer('sick_leave_balance').notNull().default(10),
  earnedLeaveBalance: integer('earned_leave_balance').notNull().default(15),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  fullName: text('full_name').notNull(),
  passwordHash: text('password_hash'),
  role: text('role').notNull().default('employee'), // 'super_admin' | 'hr_manager' | 'employee'
  employeeId: integer('employee_id').references(() => employees.id, {
    onDelete: 'set null',
  }),
  avatarUrl: text('avatar_url').default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const attendance = pgTable(
  'attendance',
  {
    id: serial('id').primaryKey(),
    employeeId: integer('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    date: text('date').notNull(), // YYYY-MM-DD
    checkIn: text('check_in').default(''),
    checkOut: text('check_out').default(''),
    status: text('status').notNull().default('Present'), // 'Present' | 'Absent' | 'Half Day' | 'Late'
    isLate: boolean('is_late').notNull().default(false),
    workHours: doublePrecision('work_hours').notNull().default(0),
    notes: text('notes').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('attendance_employee_date_idx').on(table.employeeId, table.date),
  ]
);

export const leaves = pgTable('leaves', {
  id: serial('id').primaryKey(),
  employeeId: integer('employee_id')
    .notNull()
    .references(() => employees.id, { onDelete: 'cascade' }),
  leaveType: text('leave_type').notNull(), // 'Casual' | 'Sick' | 'Earned'
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  daysCount: integer('days_count').notNull().default(1),
  reason: text('reason').notNull(),
  status: text('status').notNull().default('Pending'), // 'Pending' | 'Approved' | 'Rejected'
  reviewedBy: integer('reviewed_by').references(() => users.id, {
    onDelete: 'set null',
  }),
  reviewNotes: text('review_notes').default(''),
  reviewedAt: timestamp('reviewed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const payrolls = pgTable(
  'payrolls',
  {
    id: serial('id').primaryKey(),
    employeeId: integer('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    month: integer('month').notNull(),
    year: integer('year').notNull(),
    basicSalary: doublePrecision('basic_salary').notNull(),
    allowances: doublePrecision('allowances').notNull().default(0),
    deductions: doublePrecision('deductions').notNull().default(0),
    bonus: doublePrecision('bonus').notNull().default(0),
    netSalary: doublePrecision('net_salary').notNull(),
    paymentStatus: text('payment_status').notNull().default('Processed'), // 'Draft' | 'Processed' | 'Paid'
    paidAt: timestamp('paid_at'),
    notes: text('notes').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('payroll_employee_month_year_idx').on(
      table.employeeId,
      table.month,
      table.year
    ),
  ]
);

export const activityLogs = pgTable('activity_logs', {
  id: serial('id').primaryKey(),
  actorName: text('actor_name').notNull(),
  actorRole: text('actor_role').notNull(),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  description: text('description').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const departmentsRelations = relations(departments, ({ many }) => ({
  employees: many(employees),
}));

export const employeesRelations = relations(employees, ({ one, many }) => ({
  department: one(departments, {
    fields: [employees.departmentId],
    references: [departments.id],
  }),
  attendanceRecords: many(attendance),
  leaveRequests: many(leaves),
  payrollRecords: many(payrolls),
}));

export const usersRelations = relations(users, ({ one }) => ({
  employee: one(employees, {
    fields: [users.employeeId],
    references: [employees.id],
  }),
}));

export const attendanceRelations = relations(attendance, ({ one }) => ({
  employee: one(employees, {
    fields: [attendance.employeeId],
    references: [employees.id],
  }),
}));

export const leavesRelations = relations(leaves, ({ one }) => ({
  employee: one(employees, {
    fields: [leaves.employeeId],
    references: [employees.id],
  }),
  reviewer: one(users, {
    fields: [leaves.reviewedBy],
    references: [users.id],
  }),
}));

export const payrollsRelations = relations(payrolls, ({ one }) => ({
  employee: one(employees, {
    fields: [payrolls.employeeId],
    references: [employees.id],
  }),
}));
