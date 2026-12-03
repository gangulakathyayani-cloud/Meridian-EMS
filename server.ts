import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { and, count, desc, eq, gte, lte } from 'drizzle-orm';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { db } from './src/db/index.ts';
import {
  activityLogs,
  attendance,
  departments,
  employees,
  leaves,
  payrolls,
  users,
} from './src/db/schema.ts';
import { ensureInitialData } from './src/db/seed.ts';
import { hashPassword, signJwt, type UserRole, verifyPassword } from './src/lib/auth.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';
import {
  calculateDaysInclusive,
  calculateWorkHours,
  formatDateYMD,
  formatTimeHHMM,
  isLateCheckIn,
  isValidDateYmd,
  isValidEmail,
  sanitizeImageUrl,
} from './src/lib/validation.ts';
import { type AuthRequest, requireAuth, requireRole } from './src/middleware/auth.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '5mb' }));

async function logActivity(
  actorName: string,
  actorRole: string,
  action: string,
  entityType: string,
  description: string
): Promise<void> {
  try {
    await db.insert(activityLogs).values({
      actorName,
      actorRole,
      action,
      entityType,
      description,
    });
  } catch (err) {
    console.error('Activity log error:', err);
  }
}

async function generateNextEmployeeCode(): Promise<string> {
  const existing = await db
    .select({ employeeCode: employees.employeeCode })
    .from(employees);
  let maxNum = 1000;
  for (const row of existing) {
    const match = row.employeeCode.match(/EMP-(\d+)/i);
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (!Number.isNaN(n) && n > maxNum) maxNum = n;
    }
  }
  return `EMP-${maxNum + 1}`;
}

async function getEmployeeProfileById(empId: number | null) {
  if (!empId) return null;
  const rows = await db
    .select()
    .from(employees)
    .where(eq(employees.id, empId))
    .limit(1);
  if (!rows[0]) return null;
  const emp = rows[0];
  let departmentName = 'Unassigned';
  if (emp.departmentId) {
    const dept = await db
      .select({ name: departments.name })
      .from(departments)
      .where(eq(departments.id, emp.departmentId))
      .limit(1);
    if (dept[0]) departmentName = dept[0].name;
  }
  return { ...emp, departmentName };
}

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Auth status (checks if any user exists yet for first-run bootstrap)
app.get('/api/auth/status', async (_req: Request, res: Response) => {
  try {
    await ensureInitialData();
    const [{ value: userCount }] = await db.select({ value: count() }).from(users);
    res.json({ hasUsers: userCount > 0 });
  } catch (error) {
    console.error('Auth status error:', error);
    res.status(500).json({ error: 'Unable to check authentication status.' });
  }
});

// One-time First-Run Super Admin setup (locks once any user exists)
app.post('/api/auth/bootstrap', async (req: Request, res: Response) => {
  try {
    await ensureInitialData();
    const [{ value: userCount }] = await db.select({ value: count() }).from(users);
    if (userCount > 0) {
      res.status(409).json({
        error: 'Initial administrator has already been configured. Please sign in.',
      });
      return;
    }

    const fullName = String(req.body?.fullName ?? '').trim();
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');

    if (fullName.length < 2) {
      res.status(400).json({ error: 'Full name must be at least 2 characters.' });
      return;
    }
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Please provide a valid work email address.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters long.' });
      return;
    }

    const matchedEmp = await db
      .select()
      .from(employees)
      .where(eq(employees.email, email))
      .limit(1);

    let linkedEmpId: number | null = matchedEmp[0]?.id ?? null;
    if (!linkedEmpId) {
      const hrDept = await db
        .select({ id: departments.id })
        .from(departments)
        .where(eq(departments.code, 'HR'))
        .limit(1);
      const code = await generateNextEmployeeCode();
      const [createdEmp] = await db
        .insert(employees)
        .values({
          employeeCode: code,
          fullName,
          profilePhoto: '',
          email,
          phone: '+1 (415) 555-0100',
          gender: 'Prefer not to say',
          dateOfBirth: '1990-01-01',
          address: 'Headquarters',
          departmentId: hrDept[0]?.id ?? null,
          designation: 'Super Administrator',
          joiningDate: formatDateYMD(new Date()),
          salary: 14000,
          employmentType: 'Full-Time',
          status: 'Active',
        })
        .returning();
      linkedEmpId = createdEmp.id;
    }

    const [createdUser] = await db
      .insert(users)
      .values({
        uid: `local_${crypto.randomUUID()}`,
        email,
        fullName,
        passwordHash: hashPassword(password),
        role: 'super_admin',
        employeeId: linkedEmpId,
        avatarUrl: '',
        isActive: true,
      })
      .returning();

    const token = signJwt({
      userId: createdUser.id,
      uid: createdUser.uid,
      email: createdUser.email,
      role: 'super_admin',
      employeeId: createdUser.employeeId,
    });

    await logActivity(
      createdUser.fullName,
      'super_admin',
      'Initialized System Admin',
      'auth',
      `Configured initial Super Admin account (${createdUser.email})`
    );

    const employee = await getEmployeeProfileById(createdUser.employeeId);
    res.status(201).json({
      token,
      user: {
        id: createdUser.id,
        uid: createdUser.uid,
        email: createdUser.email,
        fullName: createdUser.fullName,
        role: createdUser.role,
        employeeId: createdUser.employeeId,
        avatarUrl: createdUser.avatarUrl,
      },
      employee,
    });
  } catch (error) {
    console.error('Bootstrap error:', error);
    res.status(500).json({ error: 'Failed to create initial administrator account.' });
  }
});

// Google Sign-In via Firebase ID Token -> verifies token, syncs DB user, returns EMS JWT
app.post('/api/auth/google', async (req: Request, res: Response) => {
  try {
    await ensureInitialData();
    const idToken = String(req.body?.idToken ?? '').trim();
    if (!idToken) {
      res.status(400).json({ error: 'Firebase ID token is required.' });
      return;
    }

    const decoded = await adminAuth.verifyIdToken(idToken);
    const email = (decoded.email ?? '').trim().toLowerCase();
    if (!email) {
      res.status(400).json({ error: 'Google account email is missing.' });
      return;
    }

    const displayName =
      (decoded.name && decoded.name.trim()) || email.split('@')[0];
    const picture = sanitizeImageUrl(decoded.picture);

    const existingUsers = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    let userRecord = existingUsers[0];

    if (!userRecord) {
      const [{ value: superAdminCount }] = await db
        .select({ value: count() })
        .from(users)
        .where(eq(users.role, 'super_admin'));

      const assignedRole: UserRole =
        superAdminCount === 0 ? 'super_admin' : 'employee';

      const matchedEmp = await db
        .select()
        .from(employees)
        .where(eq(employees.email, email))
        .limit(1);

      let empId = matchedEmp[0]?.id ?? null;

      if (!empId) {
        const defaultDept = await db
          .select({ id: departments.id })
          .from(departments)
          .limit(1);
        const code = await generateNextEmployeeCode();
        const [newEmp] = await db
          .insert(employees)
          .values({
            employeeCode: code,
            fullName: displayName,
            profilePhoto: picture,
            email,
            phone: '+1 (415) 555-0199',
            gender: 'Prefer not to say',
            dateOfBirth: '1992-01-01',
            address: 'Remote / Headquarters',
            departmentId: defaultDept[0]?.id ?? null,
            designation:
              assignedRole === 'super_admin' ? 'System Administrator' : 'Team Member',
            joiningDate: formatDateYMD(new Date()),
            salary: assignedRole === 'super_admin' ? 14000 : 7500,
            employmentType: 'Full-Time',
            status: 'Active',
          })
          .returning();
        empId = newEmp.id;
      }

      const [inserted] = await db
        .insert(users)
        .values({
          uid: decoded.uid,
          email,
          fullName: displayName,
          role: assignedRole,
          employeeId: empId,
          avatarUrl: picture,
          isActive: true,
        })
        .returning();
      userRecord = inserted;

      await logActivity(
        userRecord.fullName,
        userRecord.role,
        'Registered via Google SSO',
        'auth',
        `Account provisioned with role ${userRecord.role}`
      );
    } else {
      if (!userRecord.isActive) {
        res.status(403).json({
          error: 'Your account has been deactivated. Contact an administrator.',
        });
        return;
      }
      const [updated] = await db
        .update(users)
        .set({
          uid: decoded.uid,
          avatarUrl: picture || userRecord.avatarUrl,
          updatedAt: new Date(),
        })
        .where(eq(users.id, userRecord.id))
        .returning();
      userRecord = updated;
    }

    const token = signJwt({
      userId: userRecord.id,
      uid: userRecord.uid,
      email: userRecord.email,
      role: userRecord.role as UserRole,
      employeeId: userRecord.employeeId,
    });

    const employee = await getEmployeeProfileById(userRecord.employeeId);
    res.json({
      token,
      user: {
        id: userRecord.id,
        uid: userRecord.uid,
        email: userRecord.email,
        fullName: userRecord.fullName,
        role: userRecord.role,
        employeeId: userRecord.employeeId,
        avatarUrl: userRecord.avatarUrl,
      },
      employee,
    });
  } catch (error) {
    console.error('Google auth error:', error);
    res.status(401).json({ error: 'Unable to verify Google Sign-In credentials.' });
  }
});

// Staff Email + Password login (returns JWT)
app.post('/api/auth/login', async (req: Request, res: Response) => {
  try {
    await ensureInitialData();
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');

    if (!isValidEmail(email) || !password) {
      res.status(400).json({ error: 'Valid email and password are required.' });
      return;
    }

    const rows = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    const userRecord = rows[0];
    if (!userRecord || !userRecord.passwordHash) {
      res.status(401).json({
        error: 'Invalid email or password. Use Google Sign-In if your account uses SSO.',
      });
      return;
    }

    if (!verifyPassword(password, userRecord.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    if (!userRecord.isActive) {
      res.status(403).json({
        error: 'Your account is deactivated. Contact an administrator.',
      });
      return;
    }

    const token = signJwt({
      userId: userRecord.id,
      uid: userRecord.uid,
      email: userRecord.email,
      role: userRecord.role as UserRole,
      employeeId: userRecord.employeeId,
    });

    const employee = await getEmployeeProfileById(userRecord.employeeId);
    res.json({
      token,
      user: {
        id: userRecord.id,
        uid: userRecord.uid,
        email: userRecord.email,
        fullName: userRecord.fullName,
        role: userRecord.role,
        employeeId: userRecord.employeeId,
        avatarUrl: userRecord.avatarUrl,
      },
      employee,
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Sign-in failed. Please try again.' });
  }
});

// Current session profile
app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const authUser = req.authUser!;
    const employee = await getEmployeeProfileById(authUser.employeeId);
    res.json({ user: authUser, employee });
  } catch (error) {
    console.error('Auth me error:', error);
    res.status(500).json({ error: 'Failed to load user profile.' });
  }
});

// Dashboard statistics
app.get('/api/dashboard', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureInitialData();
    const authUser = req.authUser!;
    const todayStr = formatDateYMD(new Date());

    const allEmployees = await db.select().from(employees);
    const allDepartments = await db.select().from(departments);
    const allAttendance = await db.select().from(attendance);
    const allLeaves = await db.select().from(leaves);
    const allPayrolls = await db.select().from(payrolls);

    if (authUser.role === 'employee') {
      const empId = authUser.employeeId;
      const myProfile = await getEmployeeProfileById(empId);
      const myTodayAtt = empId
        ? allAttendance.find((a) => a.employeeId === empId && a.date === todayStr) ?? null
        : null;
      const myAttendance = empId
        ? allAttendance
            .filter((a) => a.employeeId === empId)
            .sort((a, b) => b.date.localeCompare(a.date))
            .slice(0, 14)
        : [];
      const myLeaves = empId
        ? allLeaves
            .filter((l) => l.employeeId === empId)
            .sort((a, b) => b.id - a.id)
        : [];
      const myPayrolls = empId
        ? allPayrolls
            .filter((p) => p.employeeId === empId)
            .sort((a, b) => b.year * 100 + b.month - (a.year * 100 + a.month))
        : [];

      res.json({
        mode: 'employee',
        employee: myProfile,
        todayAttendance: myTodayAtt,
        recentAttendance: myAttendance,
        recentLeaves: myLeaves.slice(0, 5),
        latestPayroll: myPayrolls[0] ?? null,
        summary: {
          presentDays: myAttendance.filter((a) => a.status === 'Present' || a.status === 'Late').length,
          lateDays: myAttendance.filter((a) => a.isLate || a.status === 'Late').length,
          pendingLeaves: myLeaves.filter((l) => l.status === 'Pending').length,
          totalLeaveBalance: myProfile
            ? myProfile.casualLeaveBalance +
              myProfile.sickLeaveBalance +
              myProfile.earnedLeaveBalance
            : 0,
        },
      });
      return;
    }

    const activeEmployees = allEmployees.filter((e) => e.status === 'Active');
    const inactiveEmployees = allEmployees.filter((e) => e.status !== 'Active');

    const todayRecords = allAttendance.filter((a) => a.date === todayStr);
    const presentToday = todayRecords.filter(
      (a) => a.status === 'Present' || a.status === 'Late'
    ).length;
    const lateToday = todayRecords.filter(
      (a) => a.isLate || a.status === 'Late'
    ).length;
    const halfDayToday = todayRecords.filter((a) => a.status === 'Half Day').length;
    const absentToday = todayRecords.filter((a) => a.status === 'Absent').length;

    const onLeaveToday = allLeaves.filter(
      (l) =>
        l.status === 'Approved' &&
        l.startDate <= todayStr &&
        l.endDate >= todayStr
    ).length;

    const pendingLeavesCount = allLeaves.filter((l) => l.status === 'Pending').length;

    // Department distribution
    const departmentStats = allDepartments.map((dept) => {
      const deptEmps = allEmployees.filter((e) => e.departmentId === dept.id);
      const activeCount = deptEmps.filter((e) => e.status === 'Active').length;
      const totalPayroll = deptEmps.reduce((sum, e) => sum + Number(e.salary || 0), 0);
      return {
        id: dept.id,
        name: dept.name,
        code: dept.code,
        headcount: deptEmps.length,
        activeCount,
        totalPayroll,
      };
    });

    // Employment type distribution
    const typeCounts = new Map<string, number>();
    for (const emp of allEmployees) {
      typeCounts.set(emp.employmentType, (typeCounts.get(emp.employmentType) ?? 0) + 1);
    }
    const employmentTypeStats = Array.from(typeCounts.entries()).map(([type, total]) => ({
      type,
      total,
    }));

    // Attendance graph for last 10 working days
    const dateSet = Array.from(new Set(allAttendance.map((a) => a.date)))
      .sort()
      .slice(-10);
    const attendanceGraph = dateSet.map((d) => {
      const dayRows = allAttendance.filter((a) => a.date === d);
      return {
        date: d,
        label: d.slice(5),
        present: dayRows.filter((r) => r.status === 'Present').length,
        late: dayRows.filter((r) => r.status === 'Late').length,
        halfDay: dayRows.filter((r) => r.status === 'Half Day').length,
        absent: dayRows.filter((r) => r.status === 'Absent').length,
      };
    });

    const recentActivities = await db
      .select()
      .from(activityLogs)
      .orderBy(desc(activityLogs.id))
      .limit(10);

    const now = new Date();
    const currentMonthPayroll = allPayrolls
      .filter((p) => p.month === now.getMonth() + 1 && p.year === now.getFullYear())
      .reduce((sum, p) => sum + Number(p.netSalary || 0), 0);

    res.json({
      mode: 'admin',
      kpis: {
        totalEmployees: allEmployees.length,
        activeEmployees: activeEmployees.length,
        inactiveEmployees: inactiveEmployees.length,
        totalDepartments: allDepartments.length,
        todayPresent: presentToday,
        todayLate: lateToday,
        todayHalfDay: halfDayToday,
        todayAbsent: absentToday,
        employeesOnLeave: onLeaveToday,
        pendingLeaves: pendingLeavesCount,
        monthlyPayrollTotal: currentMonthPayroll,
      },
      departmentStats,
      employmentTypeStats,
      attendanceGraph,
      recentActivities,
    });
  } catch (error) {
    console.error('Dashboard error:', error);
    res.status(500).json({ error: 'Failed to load dashboard metrics.' });
  }
});

// ========================
// EMPLOYEES CRUD
// ========================
app.get('/api/employees', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureInitialData();
    const authUser = req.authUser!;

    const allDepts = await db.select().from(departments);
    const deptMap = new Map(allDepts.map((d) => [d.id, d.name]));

    if (authUser.role === 'employee') {
      if (!authUser.employeeId) {
        res.json([]);
        return;
      }
      const rows = await db
        .select()
        .from(employees)
        .where(eq(employees.id, authUser.employeeId));
      res.json(
        rows.map((e) => ({
          ...e,
          departmentName: e.departmentId ? deptMap.get(e.departmentId) ?? 'Unassigned' : 'Unassigned',
        }))
      );
      return;
    }

    const search = String(req.query.search ?? '').trim().toLowerCase();
    const departmentId = req.query.departmentId ? Number(req.query.departmentId) : null;
    const designation = String(req.query.designation ?? '').trim().toLowerCase();
    const status = String(req.query.status ?? '').trim();

    const rows = await db.select().from(employees).orderBy(desc(employees.id));

    const filtered = rows
      .filter((e) => {
        if (departmentId && e.departmentId !== departmentId) return false;
        if (designation && e.designation.toLowerCase() !== designation) return false;
        if (status && e.status !== status) return false;
        if (search) {
          const hay = `${e.employeeCode} ${e.fullName} ${e.email} ${e.designation}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      })
      .map((e) => ({
        ...e,
        departmentName: e.departmentId ? deptMap.get(e.departmentId) ?? 'Unassigned' : 'Unassigned',
      }));

    res.json(filtered);
  } catch (error) {
    console.error('Get employees error:', error);
    res.status(500).json({ error: 'Failed to load employees.' });
  }
});

app.post(
  '/api/employees',
  requireAuth,
  requireRole('super_admin', 'hr_manager'),
  async (req: AuthRequest, res: Response) => {
    try {
      const authUser = req.authUser!;
      const body = req.body ?? {};

      const fullName = String(body.fullName ?? '').trim();
      const email = String(body.email ?? '').trim().toLowerCase();
      const phone = String(body.phone ?? '').trim();
      const gender = String(body.gender ?? 'Prefer not to say').trim();
      const dateOfBirth = String(body.dateOfBirth ?? '').trim();
      const address = String(body.address ?? '').trim();
      const departmentId = body.departmentId ? Number(body.departmentId) : null;
      const designation = String(body.designation ?? '').trim();
      const joiningDate = String(body.joiningDate ?? '').trim();
      const salary = Number(body.salary ?? 0);
      const employmentType = String(body.employmentType ?? 'Full-Time').trim();
      const status = String(body.status ?? 'Active').trim();
      const profilePhoto = sanitizeImageUrl(body.profilePhoto);

      if (fullName.length < 2) {
        res.status(400).json({ error: 'Full name is required (min 2 characters).' });
        return;
      }
      if (!isValidEmail(email)) {
        res.status(400).json({ error: 'A valid email address is required.' });
        return;
      }
      if (!phone) {
        res.status(400).json({ error: 'Phone number is required.' });
        return;
      }
      if (!isValidDateYmd(dateOfBirth) || !isValidDateYmd(joiningDate)) {
        res.status(400).json({ error: 'Valid YYYY-MM-DD dates are required for birth date and joining date.' });
        return;
      }
      if (!address || !designation) {
        res.status(400).json({ error: 'Address and designation are required.' });
        return;
      }
      if (Number.isNaN(salary) || salary < 0) {
        res.status(400).json({ error: 'Salary must be a non-negative number.' });
        return;
      }

      const existingEmail = await db
        .select({ id: employees.id })
        .from(employees)
        .where(eq(employees.email, email))
        .limit(1);
      if (existingEmail[0]) {
        res.status(409).json({ error: 'An employee with this email already exists.' });
        return;
      }

      const employeeCode =
        body.employeeCode && String(body.employeeCode).trim()
          ? String(body.employeeCode).trim().toUpperCase()
          : await generateNextEmployeeCode();

      const [created] = await db
        .insert(employees)
        .values({
          employeeCode,
          fullName,
          profilePhoto,
          email,
          phone,
          gender,
          dateOfBirth,
          address,
          departmentId,
          designation,
          joiningDate,
          salary,
          employmentType,
          status: status === 'Inactive' ? 'Inactive' : 'Active',
        })
        .returning();

      // Optional portal login creation
      const portalPassword = String(body.portalPassword ?? '');
      let portalRole = String(body.portalRole ?? 'employee') as UserRole;
      if (authUser.role !== 'super_admin' && portalRole === 'super_admin') {
        portalRole = 'employee';
      }
      if (portalPassword.length >= 8) {
        const existingUser = await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.email, email))
          .limit(1);
        if (!existingUser[0]) {
          await db.insert(users).values({
            uid: `local_${crypto.randomUUID()}`,
            email,
            fullName,
            passwordHash: hashPassword(portalPassword),
            role: ['super_admin', 'hr_manager', 'employee'].includes(portalRole)
              ? portalRole
              : 'employee',
            employeeId: created.id,
            avatarUrl: profilePhoto,
            isActive: created.status === 'Active',
          });
        }
      }

      await logActivity(
        authUser.fullName,
        authUser.role,
        'Added Employee',
        'employee',
        `Onboarded ${created.fullName} (${created.employeeCode}) as ${created.designation}`
      );

      const fullProfile = await getEmployeeProfileById(created.id);
      res.status(201).json(fullProfile);
    } catch (error) {
      console.error('Create employee error:', error);
      res.status(500).json({ error: 'Failed to create employee record.' });
    }
  }
);

app.put(
  '/api/employees/:id',
  requireAuth,
  requireRole('super_admin', 'hr_manager'),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (Number.isNaN(id)) {
        res.status(400).json({ error: 'Invalid employee ID.' });
        return;
      }

      const existing = await db
        .select()
        .from(employees)
        .where(eq(employees.id, id))
        .limit(1);
      if (!existing[0]) {
        res.status(404).json({ error: 'Employee not found.' });
        return;
      }

      const body = req.body ?? {};
      const fullName = String(body.fullName ?? existing[0].fullName).trim();
      const email = String(body.email ?? existing[0].email).trim().toLowerCase();
      const phone = String(body.phone ?? existing[0].phone).trim();
      const gender = String(body.gender ?? existing[0].gender).trim();
      const dateOfBirth = String(body.dateOfBirth ?? existing[0].dateOfBirth).trim();
      const address = String(body.address ?? existing[0].address).trim();
      const departmentId =
        body.departmentId === null || body.departmentId === ''
          ? null
          : Number(body.departmentId ?? existing[0].departmentId);
      const designation = String(body.designation ?? existing[0].designation).trim();
      const joiningDate = String(body.joiningDate ?? existing[0].joiningDate).trim();
      const salary = Number(body.salary ?? existing[0].salary);
      const employmentType = String(body.employmentType ?? existing[0].employmentType).trim();
      const status = String(body.status ?? existing[0].status).trim() === 'Inactive'
        ? 'Inactive'
        : 'Active';
      const profilePhoto =
        body.profilePhoto !== undefined
          ? sanitizeImageUrl(body.profilePhoto)
          : existing[0].profilePhoto ?? '';

      if (!isValidEmail(email)) {
        res.status(400).json({ error: 'Valid email is required.' });
        return;
      }
      if (Number.isNaN(salary) || salary < 0) {
        res.status(400).json({ error: 'Salary must be a non-negative number.' });
        return;
      }

      const [updated] = await db
        .update(employees)
        .set({
          fullName,
          profilePhoto,
          email,
          phone,
          gender,
          dateOfBirth,
          address,
          departmentId,
          designation,
          joiningDate,
          salary,
          employmentType,
          status,
          updatedAt: new Date(),
        })
        .where(eq(employees.id, id))
        .returning();

      await db
        .update(users)
        .set({
          fullName,
          email,
          avatarUrl: profilePhoto,
          isActive: status === 'Active',
          updatedAt: new Date(),
        })
        .where(eq(users.employeeId, id));

      await logActivity(
        req.authUser!.fullName,
        req.authUser!.role,
        'Updated Employee',
        'employee',
        `Updated profile for ${updated.fullName} (${updated.employeeCode})`
      );

      const fullProfile = await getEmployeeProfileById(updated.id);
      res.json(fullProfile);
    } catch (error) {
      console.error('Update employee error:', error);
      res.status(500).json({ error: 'Failed to update employee record.' });
    }
  }
);

app.delete(
  '/api/employees/:id',
  requireAuth,
  requireRole('super_admin', 'hr_manager'),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (Number.isNaN(id)) {
        res.status(400).json({ error: 'Invalid employee ID.' });
        return;
      }

      if (req.authUser?.employeeId === id) {
        res.status(400).json({ error: 'You cannot delete your own active employee profile.' });
        return;
      }

      const [deleted] = await db
        .delete(employees)
        .where(eq(employees.id, id))
        .returning();

      if (!deleted) {
        res.status(404).json({ error: 'Employee not found.' });
        return;
      }

      await logActivity(
        req.authUser!.fullName,
        req.authUser!.role,
        'Removed Employee',
        'employee',
        `Deleted employee ${deleted.fullName} (${deleted.employeeCode})`
      );

      res.json({ deleted: true, id: deleted.id });
    } catch (error) {
      console.error('Delete employee error:', error);
      res.status(500).json({ error: 'Failed to delete employee.' });
    }
  }
);

// ========================
// DEPARTMENTS CRUD
// ========================
app.get('/api/departments', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureInitialData();
    const allDepts = await db.select().from(departments).orderBy(departments.name);
    const allEmps = await db.select().from(employees);

    const empMap = new Map(allEmps.map((e) => [e.id, e]));
    const includeEmployees = req.authUser!.role !== 'employee';

    const result = allDepts.map((dept) => {
      const deptEmployees = allEmps.filter((e) => e.departmentId === dept.id);
      const head = dept.headEmployeeId ? empMap.get(dept.headEmployeeId) : null;
      return {
        ...dept,
        headName: head?.fullName ?? 'Unassigned',
        headCode: head?.employeeCode ?? '',
        employeeCount: deptEmployees.length,
        activeCount: deptEmployees.filter((e) => e.status === 'Active').length,
        employees: includeEmployees
          ? deptEmployees.map((e) => ({
              id: e.id,
              employeeCode: e.employeeCode,
              fullName: e.fullName,
              designation: e.designation,
              email: e.email,
              status: e.status,
              profilePhoto: e.profilePhoto,
            }))
          : [],
      };
    });

    res.json(result);
  } catch (error) {
    console.error('Get departments error:', error);
    res.status(500).json({ error: 'Failed to load departments.' });
  }
});

app.post(
  '/api/departments',
  requireAuth,
  requireRole('super_admin', 'hr_manager'),
  async (req: AuthRequest, res: Response) => {
    try {
      const name = String(req.body?.name ?? '').trim();
      const code = String(req.body?.code ?? '').trim().toUpperCase();
      const description = String(req.body?.description ?? '').trim();
      const headEmployeeId = req.body?.headEmployeeId
        ? Number(req.body.headEmployeeId)
        : null;

      if (name.length < 2 || code.length < 2) {
        res.status(400).json({ error: 'Department name and code are required.' });
        return;
      }

      const [created] = await db
        .insert(departments)
        .values({ name, code, description, headEmployeeId })
        .returning();

      await logActivity(
        req.authUser!.fullName,
        req.authUser!.role,
        'Created Department',
        'department',
        `Added department ${created.name} (${created.code})`
      );

      res.status(201).json(created);
    } catch (error) {
      console.error('Create department error:', error);
      res.status(500).json({ error: 'Failed to create department (name/code must be unique).' });
    }
  }
);

app.put(
  '/api/departments/:id',
  requireAuth,
  requireRole('super_admin', 'hr_manager'),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (Number.isNaN(id)) {
        res.status(400).json({ error: 'Invalid department ID.' });
        return;
      }
      const name = String(req.body?.name ?? '').trim();
      const code = String(req.body?.code ?? '').trim().toUpperCase();
      const description = String(req.body?.description ?? '').trim();
      const headEmployeeId =
        req.body?.headEmployeeId === null || req.body?.headEmployeeId === ''
          ? null
          : Number(req.body.headEmployeeId);

      if (name.length < 2 || code.length < 2) {
        res.status(400).json({ error: 'Department name and code are required.' });
        return;
      }

      const [updated] = await db
        .update(departments)
        .set({ name, code, description, headEmployeeId })
        .where(eq(departments.id, id))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Department not found.' });
        return;
      }

      await logActivity(
        req.authUser!.fullName,
        req.authUser!.role,
        'Updated Department',
        'department',
        `Updated department ${updated.name} (${updated.code})`
      );

      res.json(updated);
    } catch (error) {
      console.error('Update department error:', error);
      res.status(500).json({ error: 'Failed to update department.' });
    }
  }
);

app.delete(
  '/api/departments/:id',
  requireAuth,
  requireRole('super_admin', 'hr_manager'),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (Number.isNaN(id)) {
        res.status(400).json({ error: 'Invalid department ID.' });
        return;
      }

      const [deleted] = await db
        .delete(departments)
        .where(eq(departments.id, id))
        .returning();

      if (!deleted) {
        res.status(404).json({ error: 'Department not found.' });
        return;
      }

      await logActivity(
        req.authUser!.fullName,
        req.authUser!.role,
        'Deleted Department',
        'department',
        `Removed department ${deleted.name}`
      );

      res.json({ deleted: true, id: deleted.id });
    } catch (error) {
      console.error('Delete department error:', error);
      res.status(500).json({ error: 'Failed to delete department.' });
    }
  }
);

// ========================
// ATTENDANCE MANAGEMENT
// ========================
app.get('/api/attendance', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureInitialData();
    const authUser = req.authUser!;
    const dateFilter = String(req.query.date ?? '').trim();
    const monthFilter = req.query.month ? Number(req.query.month) : null;
    const yearFilter = req.query.year ? Number(req.query.year) : null;
    const statusFilter = String(req.query.status ?? '').trim();
    const requestedEmpId = req.query.employeeId ? Number(req.query.employeeId) : null;

    const allEmps = await db.select().from(employees);
    const allDepts = await db.select().from(departments);
    const deptMap = new Map(allDepts.map((d) => [d.id, d.name]));
    const empMap = new Map(allEmps.map((e) => [e.id, e]));

    const rows = await db
      .select()
      .from(attendance)
      .orderBy(desc(attendance.date), desc(attendance.id));

    const filtered = rows
      .filter((row) => {
        if (authUser.role === 'employee') {
          if (!authUser.employeeId || row.employeeId !== authUser.employeeId) return false;
        } else if (requestedEmpId && row.employeeId !== requestedEmpId) {
          return false;
        }

        if (dateFilter && row.date !== dateFilter) return false;
        if (monthFilter && yearFilter) {
          const prefix = `${yearFilter}-${String(monthFilter).padStart(2, '0')}`;
          if (!row.date.startsWith(prefix)) return false;
        }
        if (statusFilter && row.status !== statusFilter) return false;
        return true;
      })
      .map((row) => {
        const emp = empMap.get(row.employeeId);
        return {
          ...row,
          employeeName: emp?.fullName ?? 'Unknown',
          employeeCode: emp?.employeeCode ?? '',
          departmentName:
            emp?.departmentId ? deptMap.get(emp.departmentId) ?? 'Unassigned' : 'Unassigned',
        };
      });

    res.json(filtered);
  } catch (error) {
    console.error('Get attendance error:', error);
    res.status(500).json({ error: 'Failed to load attendance records.' });
  }
});

app.post('/api/attendance/check-in', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const authUser = req.authUser!;
    let targetEmpId = authUser.employeeId;

    if (
      (authUser.role === 'super_admin' || authUser.role === 'hr_manager') &&
      req.body?.employeeId
    ) {
      targetEmpId = Number(req.body.employeeId);
    }

    if (!targetEmpId) {
      res.status(400).json({ error: 'No linked employee profile found for check-in.' });
      return;
    }

    const now = new Date();
    const todayStr = formatDateYMD(now);
    const checkInTime =
      req.body?.checkIn && /^\d{2}:\d{2}$/.test(String(req.body.checkIn))
        ? String(req.body.checkIn)
        : formatTimeHHMM(now);

    const existing = await db
      .select()
      .from(attendance)
      .where(and(eq(attendance.employeeId, targetEmpId), eq(attendance.date, todayStr)))
      .limit(1);

    if (existing[0]) {
      res.status(409).json({ error: 'Check-in has already been recorded for today.' });
      return;
    }

    const late = isLateCheckIn(checkInTime);
    const [created] = await db
      .insert(attendance)
      .values({
        employeeId: targetEmpId,
        date: todayStr,
        checkIn: checkInTime,
        checkOut: '',
        status: late ? 'Late' : 'Present',
        isLate: late,
        workHours: 0,
        notes: late ? 'Checked in after 09:30' : 'On time',
      })
      .returning();

    await logActivity(
      authUser.fullName,
      authUser.role,
      'Checked In',
      'attendance',
      `Recorded check-in at ${checkInTime} (${created.status})`
    );

    res.status(201).json(created);
  } catch (error) {
    console.error('Check-in error:', error);
    res.status(500).json({ error: 'Failed to record check-in.' });
  }
});

app.post('/api/attendance/check-out', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const authUser = req.authUser!;
    let targetEmpId = authUser.employeeId;

    if (
      (authUser.role === 'super_admin' || authUser.role === 'hr_manager') &&
      req.body?.employeeId
    ) {
      targetEmpId = Number(req.body.employeeId);
    }

    if (!targetEmpId) {
      res.status(400).json({ error: 'No linked employee profile found for check-out.' });
      return;
    }

    const now = new Date();
    const todayStr = formatDateYMD(now);
    const checkOutTime =
      req.body?.checkOut && /^\d{2}:\d{2}$/.test(String(req.body.checkOut))
        ? String(req.body.checkOut)
        : formatTimeHHMM(now);

    const existing = await db
      .select()
      .from(attendance)
      .where(and(eq(attendance.employeeId, targetEmpId), eq(attendance.date, todayStr)))
      .limit(1);

    if (!existing[0]) {
      res.status(404).json({ error: 'No check-in record found for today.' });
      return;
    }

    const hours = calculateWorkHours(existing[0].checkIn ?? '', checkOutTime);
    const updatedStatus =
      hours > 0 && hours < 4.5 ? 'Half Day' : existing[0].status;

    const [updated] = await db
      .update(attendance)
      .set({
        checkOut: checkOutTime,
        workHours: hours,
        status: updatedStatus,
      })
      .where(eq(attendance.id, existing[0].id))
      .returning();

    await logActivity(
      authUser.fullName,
      authUser.role,
      'Checked Out',
      'attendance',
      `Recorded check-out at ${checkOutTime} (${hours} hrs)`
    );

    res.json(updated);
  } catch (error) {
    console.error('Check-out error:', error);
    res.status(500).json({ error: 'Failed to record check-out.' });
  }
});

app.post(
  '/api/attendance',
  requireAuth,
  requireRole('super_admin', 'hr_manager'),
  async (req: AuthRequest, res: Response) => {
    try {
      const employeeId = Number(req.body?.employeeId);
      const date = String(req.body?.date ?? '').trim();
      const checkIn = String(req.body?.checkIn ?? '').trim();
      const checkOut = String(req.body?.checkOut ?? '').trim();
      const status = String(req.body?.status ?? 'Present').trim();
      const notes = String(req.body?.notes ?? '').trim();

      if (Number.isNaN(employeeId) || !isValidDateYmd(date)) {
        res.status(400).json({ error: 'Valid employee and YYYY-MM-DD date are required.' });
        return;
      }

      const isLate = status === 'Late' || (checkIn ? isLateCheckIn(checkIn) : false);
      const workHours = calculateWorkHours(checkIn, checkOut);

      const existing = await db
        .select()
        .from(attendance)
        .where(and(eq(attendance.employeeId, employeeId), eq(attendance.date, date)))
        .limit(1);

      let saved;
      if (existing[0]) {
        [saved] = await db
          .update(attendance)
          .set({ checkIn, checkOut, status, isLate, workHours, notes })
          .where(eq(attendance.id, existing[0].id))
          .returning();
      } else {
        [saved] = await db
          .insert(attendance)
          .values({ employeeId, date, checkIn, checkOut, status, isLate, workHours, notes })
          .returning();
      }

      await logActivity(
        req.authUser!.fullName,
        req.authUser!.role,
        'Recorded Attendance',
        'attendance',
        `Logged ${status} attendance on ${date}`
      );

      res.status(201).json(saved);
    } catch (error) {
      console.error('Upsert attendance error:', error);
      res.status(500).json({ error: 'Failed to save attendance entry.' });
    }
  }
);

app.delete(
  '/api/attendance/:id',
  requireAuth,
  requireRole('super_admin', 'hr_manager'),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (Number.isNaN(id)) {
        res.status(400).json({ error: 'Invalid attendance ID.' });
        return;
      }
      const [deleted] = await db
        .delete(attendance)
        .where(eq(attendance.id, id))
        .returning();
      if (!deleted) {
        res.status(404).json({ error: 'Attendance record not found.' });
        return;
      }
      res.json({ deleted: true, id });
    } catch (error) {
      console.error('Delete attendance error:', error);
      res.status(500).json({ error: 'Failed to delete attendance record.' });
    }
  }
);

// ========================
// LEAVE MANAGEMENT
// ========================
app.get('/api/leaves', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureInitialData();
    const authUser = req.authUser!;
    const statusFilter = String(req.query.status ?? '').trim();
    const typeFilter = String(req.query.leaveType ?? '').trim();

    const allEmps = await db.select().from(employees);
    const allDepts = await db.select().from(departments);
    const deptMap = new Map(allDepts.map((d) => [d.id, d.name]));
    const empMap = new Map(allEmps.map((e) => [e.id, e]));

    const rows = await db.select().from(leaves).orderBy(desc(leaves.id));

    const filtered = rows
      .filter((row) => {
        if (authUser.role === 'employee') {
          if (!authUser.employeeId || row.employeeId !== authUser.employeeId) return false;
        }
        if (statusFilter && row.status !== statusFilter) return false;
        if (typeFilter && row.leaveType !== typeFilter) return false;
        return true;
      })
      .map((row) => {
        const emp = empMap.get(row.employeeId);
        return {
          ...row,
          employeeName: emp?.fullName ?? 'Unknown',
          employeeCode: emp?.employeeCode ?? '',
          departmentName:
            emp?.departmentId ? deptMap.get(emp.departmentId) ?? 'Unassigned' : 'Unassigned',
          casualLeaveBalance: emp?.casualLeaveBalance ?? 0,
          sickLeaveBalance: emp?.sickLeaveBalance ?? 0,
          earnedLeaveBalance: emp?.earnedLeaveBalance ?? 0,
        };
      });

    res.json(filtered);
  } catch (error) {
    console.error('Get leaves error:', error);
    res.status(500).json({ error: 'Failed to load leave requests.' });
  }
});

app.post('/api/leaves', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const authUser = req.authUser!;
    let employeeId = authUser.employeeId;
    if (
      (authUser.role === 'super_admin' || authUser.role === 'hr_manager') &&
      req.body?.employeeId
    ) {
      employeeId = Number(req.body.employeeId);
    }

    if (!employeeId) {
      res.status(400).json({ error: 'No linked employee profile found.' });
      return;
    }

    const leaveType = String(req.body?.leaveType ?? '').trim();
    const startDate = String(req.body?.startDate ?? '').trim();
    const endDate = String(req.body?.endDate ?? '').trim();
    const reason = String(req.body?.reason ?? '').trim();

    if (!['Casual', 'Sick', 'Earned'].includes(leaveType)) {
      res.status(400).json({ error: 'Leave type must be Casual, Sick, or Earned.' });
      return;
    }
    if (!isValidDateYmd(startDate) || !isValidDateYmd(endDate)) {
      res.status(400).json({ error: 'Valid YYYY-MM-DD start and end dates are required.' });
      return;
    }
    const daysCount = calculateDaysInclusive(startDate, endDate);
    if (daysCount <= 0) {
      res.status(400).json({ error: 'End date must be on or after start date.' });
      return;
    }
    if (reason.length < 4) {
      res.status(400).json({ error: 'Please provide a brief reason for your leave.' });
      return;
    }

    const empRows = await db
      .select()
      .from(employees)
      .where(eq(employees.id, employeeId))
      .limit(1);
    const emp = empRows[0];
    if (!emp) {
      res.status(404).json({ error: 'Employee record not found.' });
      return;
    }

    const balance =
      leaveType === 'Casual'
        ? emp.casualLeaveBalance
        : leaveType === 'Sick'
          ? emp.sickLeaveBalance
          : emp.earnedLeaveBalance;

    if (daysCount > balance) {
      res.status(400).json({
        error: `Insufficient ${leaveType} leave balance (${balance} days available, ${daysCount} requested).`,
      });
      return;
    }

    const [created] = await db
      .insert(leaves)
      .values({
        employeeId,
        leaveType,
        startDate,
        endDate,
        daysCount,
        reason,
        status: 'Pending',
      })
      .returning();

    await logActivity(
      authUser.fullName,
      authUser.role,
      'Applied for Leave',
      'leave',
      `${emp.fullName} requested ${daysCount} day(s) of ${leaveType} leave (${startDate} to ${endDate})`
    );

    res.status(201).json(created);
  } catch (error) {
    console.error('Create leave error:', error);
    res.status(500).json({ error: 'Failed to submit leave request.' });
  }
});

app.patch(
  '/api/leaves/:id/review',
  requireAuth,
  requireRole('super_admin', 'hr_manager'),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (Number.isNaN(id)) {
        res.status(400).json({ error: 'Invalid leave request ID.' });
        return;
      }

      const decision = String(req.body?.status ?? '').trim();
      const reviewNotes = String(req.body?.reviewNotes ?? '').trim();

      if (!['Approved', 'Rejected'].includes(decision)) {
        res.status(400).json({ error: 'Decision must be Approved or Rejected.' });
        return;
      }

      const existingRows = await db
        .select()
        .from(leaves)
        .where(eq(leaves.id, id))
        .limit(1);
      const leaveReq = existingRows[0];
      if (!leaveReq) {
        res.status(404).json({ error: 'Leave request not found.' });
        return;
      }
      if (leaveReq.status !== 'Pending') {
        res.status(409).json({ error: 'This leave request has already been reviewed.' });
        return;
      }

      const empRows = await db
        .select()
        .from(employees)
        .where(eq(employees.id, leaveReq.employeeId))
        .limit(1);
      const emp = empRows[0];

      if (decision === 'Approved' && emp) {
        if (leaveReq.leaveType === 'Casual') {
          await db
            .update(employees)
            .set({
              casualLeaveBalance: Math.max(0, emp.casualLeaveBalance - leaveReq.daysCount),
            })
            .where(eq(employees.id, emp.id));
        } else if (leaveReq.leaveType === 'Sick') {
          await db
            .update(employees)
            .set({
              sickLeaveBalance: Math.max(0, emp.sickLeaveBalance - leaveReq.daysCount),
            })
            .where(eq(employees.id, emp.id));
        } else {
          await db
            .update(employees)
            .set({
              earnedLeaveBalance: Math.max(0, emp.earnedLeaveBalance - leaveReq.daysCount),
            })
            .where(eq(employees.id, emp.id));
        }
      }

      const [updated] = await db
        .update(leaves)
        .set({
          status: decision,
          reviewedBy: req.authUser!.id,
          reviewNotes,
          reviewedAt: new Date(),
        })
        .where(eq(leaves.id, id))
        .returning();

      await logActivity(
        req.authUser!.fullName,
        req.authUser!.role,
        `${decision} Leave`,
        'leave',
        `${decision} ${leaveReq.daysCount}-day ${leaveReq.leaveType} leave for ${emp?.fullName ?? 'Employee'}`
      );

      res.json(updated);
    } catch (error) {
      console.error('Review leave error:', error);
      res.status(500).json({ error: 'Failed to update leave decision.' });
    }
  }
);

app.delete('/api/leaves/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (Number.isNaN(id)) {
      res.status(400).json({ error: 'Invalid leave ID.' });
      return;
    }

    const existingRows = await db
      .select()
      .from(leaves)
      .where(eq(leaves.id, id))
      .limit(1);
    const leaveReq = existingRows[0];
    if (!leaveReq) {
      res.status(404).json({ error: 'Leave request not found.' });
      return;
    }

    if (req.authUser!.role === 'employee') {
      if (leaveReq.employeeId !== req.authUser!.employeeId) {
        res.status(403).json({ error: 'You can only cancel your own leave requests.' });
        return;
      }
      if (leaveReq.status !== 'Pending') {
        res.status(400).json({ error: 'Only pending leave requests can be cancelled.' });
        return;
      }
    }

    await db.delete(leaves).where(eq(leaves.id, id));
    res.json({ deleted: true, id });
  } catch (error) {
    console.error('Delete leave error:', error);
    res.status(500).json({ error: 'Failed to cancel leave request.' });
  }
});

// ========================
// PAYROLL MANAGEMENT
// ========================
app.get('/api/payroll', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureInitialData();
    const authUser = req.authUser!;
    const monthFilter = req.query.month ? Number(req.query.month) : null;
    const yearFilter = req.query.year ? Number(req.query.year) : null;
    const statusFilter = String(req.query.paymentStatus ?? '').trim();

    const allEmps = await db.select().from(employees);
    const allDepts = await db.select().from(departments);
    const deptMap = new Map(allDepts.map((d) => [d.id, d.name]));
    const empMap = new Map(allEmps.map((e) => [e.id, e]));

    const rows = await db
      .select()
      .from(payrolls)
      .orderBy(desc(payrolls.year), desc(payrolls.month), desc(payrolls.id));

    const filtered = rows
      .filter((row) => {
        if (authUser.role === 'employee') {
          if (!authUser.employeeId || row.employeeId !== authUser.employeeId) return false;
        }
        if (monthFilter && row.month !== monthFilter) return false;
        if (yearFilter && row.year !== yearFilter) return false;
        if (statusFilter && row.paymentStatus !== statusFilter) return false;
        return true;
      })
      .map((row) => {
        const emp = empMap.get(row.employeeId);
        return {
          ...row,
          employeeName: emp?.fullName ?? 'Unknown',
          employeeCode: emp?.employeeCode ?? '',
          designation: emp?.designation ?? '',
          email: emp?.email ?? '',
          departmentName:
            emp?.departmentId ? deptMap.get(emp.departmentId) ?? 'Unassigned' : 'Unassigned',
        };
      });

    res.json(filtered);
  } catch (error) {
    console.error('Get payroll error:', error);
    res.status(500).json({ error: 'Failed to load payroll records.' });
  }
});

app.post(
  '/api/payroll/generate',
  requireAuth,
  requireRole('super_admin', 'hr_manager'),
  async (req: AuthRequest, res: Response) => {
    try {
      const month = Number(req.body?.month);
      const year = Number(req.body?.year);
      const allowanceRate = Number(req.body?.allowancePercent ?? 15) / 100;
      const deductionRate = Number(req.body?.deductionPercent ?? 8) / 100;

      if (
        Number.isNaN(month) ||
        month < 1 ||
        month > 12 ||
        Number.isNaN(year) ||
        year < 2000
      ) {
        res.status(400).json({ error: 'Valid month (1-12) and year are required.' });
        return;
      }

      const activeEmps = await db
        .select()
        .from(employees)
        .where(eq(employees.status, 'Active'));

      let createdCount = 0;
      for (const emp of activeEmps) {
        const existing = await db
          .select({ id: payrolls.id })
          .from(payrolls)
          .where(
            and(
              eq(payrolls.employeeId, emp.id),
              eq(payrolls.month, month),
              eq(payrolls.year, year)
            )
          )
          .limit(1);
        if (existing[0]) continue;

        const basicSalary = Number(emp.salary || 0);
        const allowances = Math.round(basicSalary * Math.max(0, allowanceRate));
        const deductions = Math.round(basicSalary * Math.max(0, deductionRate));
        const netSalary = Math.max(0, basicSalary + allowances - deductions);

        await db.insert(payrolls).values({
          employeeId: emp.id,
          month,
          year,
          basicSalary,
          allowances,
          deductions,
          bonus: 0,
          netSalary,
          paymentStatus: 'Processed',
          notes: `Monthly payroll generated for ${month}/${year}`,
        });
        createdCount++;
      }

      await logActivity(
        req.authUser!.fullName,
        req.authUser!.role,
        'Generated Monthly Payroll',
        'payroll',
        `Generated ${createdCount} payroll slip(s) for ${month}/${year}`
      );

      res.status(201).json({ generated: createdCount, month, year });
    } catch (error) {
      console.error('Generate payroll error:', error);
      res.status(500).json({ error: 'Failed to generate monthly payroll.' });
    }
  }
);

app.post(
  '/api/payroll',
  requireAuth,
  requireRole('super_admin', 'hr_manager'),
  async (req: AuthRequest, res: Response) => {
    try {
      const employeeId = Number(req.body?.employeeId);
      const month = Number(req.body?.month);
      const year = Number(req.body?.year);
      const basicSalary = Number(req.body?.basicSalary ?? 0);
      const allowances = Number(req.body?.allowances ?? 0);
      const deductions = Number(req.body?.deductions ?? 0);
      const bonus = Number(req.body?.bonus ?? 0);
      const paymentStatus = String(req.body?.paymentStatus ?? 'Processed').trim();
      const notes = String(req.body?.notes ?? '').trim();

      if (
        Number.isNaN(employeeId) ||
        Number.isNaN(month) ||
        month < 1 ||
        month > 12 ||
        Number.isNaN(year)
      ) {
        res.status(400).json({ error: 'Valid employee, month, and year are required.' });
        return;
      }

      const netSalary = Math.max(0, basicSalary + allowances + bonus - deductions);

      const existing = await db
        .select()
        .from(payrolls)
        .where(
          and(
            eq(payrolls.employeeId, employeeId),
            eq(payrolls.month, month),
            eq(payrolls.year, year)
          )
        )
        .limit(1);

      if (existing[0]) {
        res.status(409).json({
          error: 'Payroll already exists for this employee in the selected month and year.',
        });
        return;
      }

      const [created] = await db
        .insert(payrolls)
        .values({
          employeeId,
          month,
          year,
          basicSalary,
          allowances,
          deductions,
          bonus,
          netSalary,
          paymentStatus,
          paidAt: paymentStatus === 'Paid' ? new Date() : null,
          notes,
        })
        .returning();

      await logActivity(
        req.authUser!.fullName,
        req.authUser!.role,
        'Created Payroll Entry',
        'payroll',
        `Created payroll for ${month}/${year} (Net: $${netSalary.toFixed(2)})`
      );

      res.status(201).json(created);
    } catch (error) {
      console.error('Create payroll error:', error);
      res.status(500).json({ error: 'Failed to save payroll record.' });
    }
  }
);

app.put(
  '/api/payroll/:id',
  requireAuth,
  requireRole('super_admin', 'hr_manager'),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (Number.isNaN(id)) {
        res.status(400).json({ error: 'Invalid payroll ID.' });
        return;
      }

      const existingRows = await db
        .select()
        .from(payrolls)
        .where(eq(payrolls.id, id))
        .limit(1);
      if (!existingRows[0]) {
        res.status(404).json({ error: 'Payroll record not found.' });
        return;
      }

      const curr = existingRows[0];
      const basicSalary = Number(req.body?.basicSalary ?? curr.basicSalary);
      const allowances = Number(req.body?.allowances ?? curr.allowances);
      const deductions = Number(req.body?.deductions ?? curr.deductions);
      const bonus = Number(req.body?.bonus ?? curr.bonus);
      const paymentStatus = String(req.body?.paymentStatus ?? curr.paymentStatus).trim();
      const notes = String(req.body?.notes ?? curr.notes ?? '').trim();

      const netSalary = Math.max(0, basicSalary + allowances + bonus - deductions);

      const [updated] = await db
        .update(payrolls)
        .set({
          basicSalary,
          allowances,
          deductions,
          bonus,
          netSalary,
          paymentStatus,
          paidAt:
            paymentStatus === 'Paid'
              ? curr.paidAt ?? new Date()
              : null,
          notes,
        })
        .where(eq(payrolls.id, id))
        .returning();

      await logActivity(
        req.authUser!.fullName,
        req.authUser!.role,
        'Updated Payroll Entry',
        'payroll',
        `Updated payroll #${id} (${paymentStatus}, Net: $${netSalary.toFixed(2)})`
      );

      res.json(updated);
    } catch (error) {
      console.error('Update payroll error:', error);
      res.status(500).json({ error: 'Failed to update payroll record.' });
    }
  }
);

app.delete(
  '/api/payroll/:id',
  requireAuth,
  requireRole('super_admin', 'hr_manager'),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (Number.isNaN(id)) {
        res.status(400).json({ error: 'Invalid payroll ID.' });
        return;
      }

      const [deleted] = await db
        .delete(payrolls)
        .where(eq(payrolls.id, id))
        .returning();
      if (!deleted) {
        res.status(404).json({ error: 'Payroll record not found.' });
        return;
      }
      res.json({ deleted: true, id });
    } catch (error) {
      console.error('Delete payroll error:', error);
      res.status(500).json({ error: 'Failed to delete payroll record.' });
    }
  }
);

// ========================
// REPORTS ENDPOINT
// ========================
app.get(
  '/api/reports',
  requireAuth,
  requireRole('super_admin', 'hr_manager'),
  async (req: AuthRequest, res: Response) => {
    try {
      await ensureInitialData();
      const type = String(req.query.type ?? 'employee');
      const departmentId = req.query.departmentId ? Number(req.query.departmentId) : null;
      const month = req.query.month ? Number(req.query.month) : null;
      const year = req.query.year ? Number(req.query.year) : null;
      const startDate = String(req.query.startDate ?? '').trim();
      const endDate = String(req.query.endDate ?? '').trim();

      const allEmps = await db.select().from(employees);
      const allDepts = await db.select().from(departments);
      const deptMap = new Map(allDepts.map((d) => [d.id, d.name]));
      const empMap = new Map(allEmps.map((e) => [e.id, e]));

      if (type === 'employee') {
        const rows = allEmps
          .filter((e) => !departmentId || e.departmentId === departmentId)
          .map((e) => ({
            employeeCode: e.employeeCode,
            fullName: e.fullName,
            email: e.email,
            phone: e.phone,
            department: e.departmentId ? deptMap.get(e.departmentId) ?? 'Unassigned' : 'Unassigned',
            designation: e.designation,
            employmentType: e.employmentType,
            joiningDate: e.joiningDate,
            salary: e.salary,
            status: e.status,
          }));
        res.json({ type, rows });
        return;
      }

      if (type === 'attendance') {
        const allAtt = await db
          .select()
          .from(attendance)
          .orderBy(desc(attendance.date));
        const rows = allAtt
          .filter((a) => {
            const emp = empMap.get(a.employeeId);
            if (departmentId && emp?.departmentId !== departmentId) return false;
            if (startDate && a.date < startDate) return false;
            if (endDate && a.date > endDate) return false;
            if (month && year) {
              const prefix = `${year}-${String(month).padStart(2, '0')}`;
              if (!a.date.startsWith(prefix)) return false;
            }
            return true;
          })
          .map((a) => {
            const emp = empMap.get(a.employeeId);
            return {
              date: a.date,
              employeeCode: emp?.employeeCode ?? '',
              fullName: emp?.fullName ?? 'Unknown',
              department: emp?.departmentId
                ? deptMap.get(emp.departmentId) ?? 'Unassigned'
                : 'Unassigned',
              checkIn: a.checkIn || '-',
              checkOut: a.checkOut || '-',
              workHours: a.workHours,
              status: a.status,
            };
          });
        res.json({ type, rows });
        return;
      }

      if (type === 'leave') {
        const allLeaves = await db.select().from(leaves).orderBy(desc(leaves.id));
        const rows = allLeaves
          .filter((l) => {
            const emp = empMap.get(l.employeeId);
            if (departmentId && emp?.departmentId !== departmentId) return false;
            if (startDate && l.startDate < startDate) return false;
            if (endDate && l.endDate > endDate) return false;
            return true;
          })
          .map((l) => {
            const emp = empMap.get(l.employeeId);
            return {
              employeeCode: emp?.employeeCode ?? '',
              fullName: emp?.fullName ?? 'Unknown',
              department: emp?.departmentId
                ? deptMap.get(emp.departmentId) ?? 'Unassigned'
                : 'Unassigned',
              leaveType: l.leaveType,
              startDate: l.startDate,
              endDate: l.endDate,
              daysCount: l.daysCount,
              status: l.status,
              reason: l.reason,
            };
          });
        res.json({ type, rows });
        return;
      }

      if (type === 'payroll') {
        const allPayrolls = await db
          .select()
          .from(payrolls)
          .orderBy(desc(payrolls.year), desc(payrolls.month));
        const rows = allPayrolls
          .filter((p) => {
            const emp = empMap.get(p.employeeId);
            if (departmentId && emp?.departmentId !== departmentId) return false;
            if (month && p.month !== month) return false;
            if (year && p.year !== year) return false;
            return true;
          })
          .map((p) => {
            const emp = empMap.get(p.employeeId);
            return {
              period: `${p.year}-${String(p.month).padStart(2, '0')}`,
              employeeCode: emp?.employeeCode ?? '',
              fullName: emp?.fullName ?? 'Unknown',
              department: emp?.departmentId
                ? deptMap.get(emp.departmentId) ?? 'Unassigned'
                : 'Unassigned',
              basicSalary: p.basicSalary,
              allowances: p.allowances,
              bonus: p.bonus,
              deductions: p.deductions,
              netSalary: p.netSalary,
              paymentStatus: p.paymentStatus,
            };
          });
        res.json({ type, rows });
        return;
      }

      // Department-wise summary report
      const rows = allDepts.map((dept) => {
        const deptEmps = allEmps.filter((e) => e.departmentId === dept.id);
        const head = dept.headEmployeeId ? empMap.get(dept.headEmployeeId) : null;
        const activeCount = deptEmps.filter((e) => e.status === 'Active').length;
        const totalSalary = deptEmps.reduce((sum, e) => sum + Number(e.salary || 0), 0);
        const avgSalary = deptEmps.length > 0 ? Math.round(totalSalary / deptEmps.length) : 0;
        return {
          code: dept.code,
          department: dept.name,
          head: head?.fullName ?? 'Unassigned',
          totalEmployees: deptEmps.length,
          activeEmployees: activeCount,
          inactiveEmployees: deptEmps.length - activeCount,
          totalMonthlyPayroll: totalSalary,
          averageSalary: avgSalary,
        };
      });
      res.json({ type: 'department', rows });
    } catch (error) {
      console.error('Reports error:', error);
      res.status(500).json({ error: 'Failed to generate report.' });
    }
  }
);

// ========================
// USER ROLES & ACCESS MANAGEMENT (SUPER ADMIN ONLY)
// ========================
app.get(
  '/api/users',
  requireAuth,
  requireRole('super_admin'),
  async (_req: AuthRequest, res: Response) => {
    try {
      const allUsers = await db
        .select({
          id: users.id,
          uid: users.uid,
          email: users.email,
          fullName: users.fullName,
          role: users.role,
          employeeId: users.employeeId,
          avatarUrl: users.avatarUrl,
          isActive: users.isActive,
          createdAt: users.createdAt,
        })
        .from(users)
        .orderBy(desc(users.id));

      const allEmps = await db.select().from(employees);
      const empMap = new Map(allEmps.map((e) => [e.id, e]));

      res.json(
        allUsers.map((u) => {
          const emp = u.employeeId ? empMap.get(u.employeeId) : null;
          return {
            ...u,
            employeeCode: emp?.employeeCode ?? null,
            designation: emp?.designation ?? null,
          };
        })
      );
    } catch (error) {
      console.error('Get users error:', error);
      res.status(500).json({ error: 'Failed to load user accounts.' });
    }
  }
);

app.post(
  '/api/users',
  requireAuth,
  requireRole('super_admin'),
  async (req: AuthRequest, res: Response) => {
    try {
      const email = String(req.body?.email ?? '').trim().toLowerCase();
      const fullName = String(req.body?.fullName ?? '').trim();
      const password = String(req.body?.password ?? '');
      const role = String(req.body?.role ?? 'employee').trim() as UserRole;
      const employeeId = req.body?.employeeId ? Number(req.body.employeeId) : null;

      if (!isValidEmail(email) || fullName.length < 2) {
        res.status(400).json({ error: 'Valid name and email are required.' });
        return;
      }
      if (password.length < 8) {
        res.status(400).json({ error: 'Password must be at least 8 characters.' });
        return;
      }
      if (!['super_admin', 'hr_manager', 'employee'].includes(role)) {
        res.status(400).json({ error: 'Invalid role selected.' });
        return;
      }

      const existing = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      if (existing[0]) {
        res.status(409).json({ error: 'A user account with this email already exists.' });
        return;
      }

      let linkedEmpId = employeeId;
      if (!linkedEmpId) {
        const matchedEmp = await db
          .select({ id: employees.id })
          .from(employees)
          .where(eq(employees.email, email))
          .limit(1);
        linkedEmpId = matchedEmp[0]?.id ?? null;
      }

      const [created] = await db
        .insert(users)
        .values({
          uid: `local_${crypto.randomUUID()}`,
          email,
          fullName,
          passwordHash: hashPassword(password),
          role,
          employeeId: linkedEmpId,
          isActive: true,
        })
        .returning({
          id: users.id,
          uid: users.uid,
          email: users.email,
          fullName: users.fullName,
          role: users.role,
          employeeId: users.employeeId,
          isActive: users.isActive,
          createdAt: users.createdAt,
        });

      await logActivity(
        req.authUser!.fullName,
        req.authUser!.role,
        'Provisioned User Account',
        'auth',
        `Created ${role} login for ${created.email}`
      );

      res.status(201).json(created);
    } catch (error) {
      console.error('Create user error:', error);
      res.status(500).json({ error: 'Failed to create user account.' });
    }
  }
);

app.patch(
  '/api/users/:id',
  requireAuth,
  requireRole('super_admin'),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (Number.isNaN(id)) {
        res.status(400).json({ error: 'Invalid user ID.' });
        return;
      }

      const existing = await db
        .select()
        .from(users)
        .where(eq(users.id, id))
        .limit(1);
      if (!existing[0]) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }

      const nextRole = req.body?.role
        ? (String(req.body.role) as UserRole)
        : (existing[0].role as UserRole);
      if (!['super_admin', 'hr_manager', 'employee'].includes(nextRole)) {
        res.status(400).json({ error: 'Invalid role.' });
        return;
      }

      if (req.authUser!.id === id && nextRole !== 'super_admin') {
        res.status(400).json({ error: 'You cannot downgrade your own Super Admin role.' });
        return;
      }

      const nextActive =
        typeof req.body?.isActive === 'boolean'
          ? req.body.isActive
          : existing[0].isActive;
      if (req.authUser!.id === id && !nextActive) {
        res.status(400).json({ error: 'You cannot deactivate your own active account.' });
        return;
      }

      const nextPasswordHash =
        req.body?.password && String(req.body.password).length >= 8
          ? hashPassword(String(req.body.password))
          : existing[0].passwordHash;

      const [updated] = await db
        .update(users)
        .set({
          role: nextRole,
          isActive: nextActive,
          passwordHash: nextPasswordHash,
          updatedAt: new Date(),
        })
        .where(eq(users.id, id))
        .returning({
          id: users.id,
          uid: users.uid,
          email: users.email,
          fullName: users.fullName,
          role: users.role,
          employeeId: users.employeeId,
          isActive: users.isActive,
        });

      await logActivity(
        req.authUser!.fullName,
        req.authUser!.role,
        'Updated Access Policy',
        'auth',
        `Updated role (${updated.role}) & status for ${updated.email}`
      );

      res.json(updated);
    } catch (error) {
      console.error('Update user error:', error);
      res.status(500).json({ error: 'Failed to update user access.' });
    }
  }
);

// Global error fallback for /api
app.use('/api', (err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('Unhandled API error:', err);
  res.status(500).json({ error: 'An unexpected server error occurred.' });
});

async function startServer(): Promise<void> {
  const port = Number(process.env.PORT ?? 3000);
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Meridian EMS server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
