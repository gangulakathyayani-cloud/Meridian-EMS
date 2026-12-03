import { count, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  activityLogs,
  attendance,
  departments,
  employees,
  leaves,
  payrolls,
} from './schema.ts';

let seedPromise: Promise<void> | null = null;

function formatDate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export async function ensureInitialData(): Promise<void> {
  if (seedPromise) {
    return seedPromise;
  }

  seedPromise = (async () => {
    try {
      const [{ value: deptCount }] = await db
        .select({ value: count() })
        .from(departments);

      if (deptCount > 0) {
        return;
      }

      const insertedDepts = await db
        .insert(departments)
        .values([
          {
            name: 'Engineering',
            code: 'ENG',
            description: 'Core platform architecture, web engineering, and cloud infrastructure.',
          },
          {
            name: 'People Operations',
            code: 'HR',
            description: 'Talent acquisition, employee relations, compliance, and culture.',
          },
          {
            name: 'Finance & Payroll',
            code: 'FIN',
            description: 'Compensation administration, treasury, and statutory reporting.',
          },
          {
            name: 'Product Design',
            code: 'DES',
            description: 'User research, design systems, and enterprise UX.',
          },
          {
            name: 'Operations',
            code: 'OPS',
            description: 'Workplace logistics, vendor management, and internal IT.',
          },
        ])
        .returning();

      const deptByCode = new Map(insertedDepts.map((d) => [d.code, d.id]));

      const insertedEmployees = await db
        .insert(employees)
        .values([
          {
            employeeCode: 'EMP-1001',
            fullName: 'Elena Rostova',
            profilePhoto: '/src/assets/images/avatar_elena_rostova_1796269662626.jpg',
            email: 'elena.rostova@meridian-ems.io',
            phone: '+1 (415) 890-2411',
            gender: 'Female',
            dateOfBirth: '1987-04-18',
            address: '742 Evergreen Terrace, Suite 4B, San Francisco, CA',
            departmentId: deptByCode.get('HR') ?? null,
            designation: 'Chief People Officer',
            joiningDate: '2021-03-15',
            salary: 14500,
            employmentType: 'Full-Time',
            status: 'Active',
            casualLeaveBalance: 11,
            sickLeaveBalance: 10,
            earnedLeaveBalance: 14,
          },
          {
            employeeCode: 'EMP-1002',
            fullName: 'Marcus Chen',
            profilePhoto: '/src/assets/images/avatar_marcus_chen_1796269662926.jpg',
            email: 'marcus.chen@meridian-ems.io',
            phone: '+1 (415) 742-9910',
            gender: 'Male',
            dateOfBirth: '1990-09-12',
            address: '1280 Market Street, Apt 904, San Francisco, CA',
            departmentId: deptByCode.get('ENG') ?? null,
            designation: 'VP of Engineering',
            joiningDate: '2021-06-01',
            salary: 15200,
            employmentType: 'Full-Time',
            status: 'Active',
            casualLeaveBalance: 12,
            sickLeaveBalance: 9,
            earnedLeaveBalance: 15,
          },
          {
            employeeCode: 'EMP-1003',
            fullName: 'Priya Nair',
            profilePhoto: '/src/assets/images/avatar_priya_nair_1796269662336.jpg',
            email: 'priya.nair@meridian-ems.io',
            phone: '+1 (415) 603-4822',
            gender: 'Female',
            dateOfBirth: '1993-11-27',
            address: '450 Hayes Street, Apt 302, San Francisco, CA',
            departmentId: deptByCode.get('HR') ?? null,
            designation: 'HR Operations Manager',
            joiningDate: '2022-02-14',
            salary: 9400,
            employmentType: 'Full-Time',
            status: 'Active',
            casualLeaveBalance: 10,
            sickLeaveBalance: 10,
            earnedLeaveBalance: 13,
          },
          {
            employeeCode: 'EMP-1004',
            fullName: 'David Okafor',
            profilePhoto: '/src/assets/images/avatar_david_okafor_1796269663134.jpg',
            email: 'david.okafor@meridian-ems.io',
            phone: '+1 (415) 519-7734',
            gender: 'Male',
            dateOfBirth: '1984-07-05',
            address: '219 Brannan Street, Unit 12, San Francisco, CA',
            departmentId: deptByCode.get('FIN') ?? null,
            designation: 'Payroll & Finance Lead',
            joiningDate: '2021-10-11',
            salary: 11800,
            employmentType: 'Full-Time',
            status: 'Active',
            casualLeaveBalance: 12,
            sickLeaveBalance: 8,
            earnedLeaveBalance: 15,
          },
          {
            employeeCode: 'EMP-1005',
            fullName: 'Sofia Alvarez',
            profilePhoto: '/src/assets/images/avatar_sofia_alvarez_1796269662410.jpg',
            email: 'sofia.alvarez@meridian-ems.io',
            phone: '+1 (415) 391-6205',
            gender: 'Female',
            dateOfBirth: '1996-01-22',
            address: '890 Valencia Street, Apt 5A, San Francisco, CA',
            departmentId: deptByCode.get('DES') ?? null,
            designation: 'Lead Product Designer',
            joiningDate: '2023-01-09',
            salary: 10200,
            employmentType: 'Full-Time',
            status: 'Active',
            casualLeaveBalance: 9,
            sickLeaveBalance: 10,
            earnedLeaveBalance: 12,
          },
          {
            employeeCode: 'EMP-1006',
            fullName: 'Liam Gallagher',
            profilePhoto: '',
            email: 'liam.gallagher@meridian-ems.io',
            phone: '+1 (415) 482-1190',
            gender: 'Male',
            dateOfBirth: '1994-05-30',
            address: '310 Mission Street, Apt 7C, San Francisco, CA',
            departmentId: deptByCode.get('ENG') ?? null,
            designation: 'Senior Backend Engineer',
            joiningDate: '2023-05-15',
            salary: 10800,
            employmentType: 'Full-Time',
            status: 'Active',
            casualLeaveBalance: 12,
            sickLeaveBalance: 10,
            earnedLeaveBalance: 15,
          },
          {
            employeeCode: 'EMP-1007',
            fullName: 'Hannah Brooks',
            profilePhoto: '',
            email: 'hannah.brooks@meridian-ems.io',
            phone: '+1 (415) 901-3348',
            gender: 'Female',
            dateOfBirth: '1995-08-14',
            address: '55 Spear Street, Suite 210, San Francisco, CA',
            departmentId: deptByCode.get('OPS') ?? null,
            designation: 'Workplace Operations Specialist',
            joiningDate: '2024-03-04',
            salary: 7400,
            employmentType: 'Contract',
            status: 'Active',
            casualLeaveBalance: 8,
            sickLeaveBalance: 9,
            earnedLeaveBalance: 10,
          },
          {
            employeeCode: 'EMP-1008',
            fullName: 'Noah Lindqvist',
            profilePhoto: '',
            email: 'noah.lindqvist@meridian-ems.io',
            phone: '+1 (415) 227-8840',
            gender: 'Male',
            dateOfBirth: '1992-12-03',
            address: '1400 Folsom Street, Apt 2D, San Francisco, CA',
            departmentId: deptByCode.get('ENG') ?? null,
            designation: 'Frontend Engineer',
            joiningDate: '2022-09-19',
            salary: 9200,
            employmentType: 'Full-Time',
            status: 'Inactive',
            casualLeaveBalance: 12,
            sickLeaveBalance: 10,
            earnedLeaveBalance: 15,
          },
        ])
        .returning();

      const empByCode = new Map(insertedEmployees.map((e) => [e.employeeCode, e]));

      // Assign department heads
      await db
        .update(departments)
        .set({ headEmployeeId: empByCode.get('EMP-1002')?.id ?? null })
        .where(eq(departments.code, 'ENG'));
      await db
        .update(departments)
        .set({ headEmployeeId: empByCode.get('EMP-1001')?.id ?? null })
        .where(eq(departments.code, 'HR'));
      await db
        .update(departments)
        .set({ headEmployeeId: empByCode.get('EMP-1004')?.id ?? null })
        .where(eq(departments.code, 'FIN'));
      await db
        .update(departments)
        .set({ headEmployeeId: empByCode.get('EMP-1005')?.id ?? null })
        .where(eq(departments.code, 'DES'));
      await db
        .update(departments)
        .set({ headEmployeeId: empByCode.get('EMP-1007')?.id ?? null })
        .where(eq(departments.code, 'OPS'));

      // Seed 14 days of realistic attendance for active employees
      const today = new Date();
      const activeEmployees = insertedEmployees.filter((e) => e.status === 'Active');
      const attendanceRows: Array<typeof attendance.$inferInsert> = [];

      for (let offset = 14; offset >= 0; offset--) {
        const d = new Date(today);
        d.setDate(today.getDate() - offset);
        const dayOfWeek = d.getDay();
        if (dayOfWeek === 0 || dayOfWeek === 6) continue; // skip weekends

        const dateStr = formatDate(d);
        activeEmployees.forEach((emp, idx) => {
          // Make one employee on leave today and realistic variation on earlier days
          if (offset === 0 && emp.employeeCode === 'EMP-1007') {
            attendanceRows.push({
              employeeId: emp.id,
              date: dateStr,
              checkIn: '',
              checkOut: '',
              status: 'Absent',
              isLate: false,
              workHours: 0,
              notes: 'Approved leave',
            });
            return;
          }
          if (offset === 0 && emp.employeeCode === 'EMP-1006') {
            attendanceRows.push({
              employeeId: emp.id,
              date: dateStr,
              checkIn: '09:46',
              checkOut: '',
              status: 'Late',
              isLate: true,
              workHours: 0,
              notes: 'Arrived after 09:30 threshold',
            });
            return;
          }
          if (offset === 0) {
            attendanceRows.push({
              employeeId: emp.id,
              date: dateStr,
              checkIn: `09:0${(idx % 5) + 1}`,
              checkOut: '',
              status: 'Present',
              isLate: false,
              workHours: 0,
              notes: 'Active shift',
            });
            return;
          }

          const mod = (offset + idx) % 11;
          if (mod === 0) {
            attendanceRows.push({
              employeeId: emp.id,
              date: dateStr,
              checkIn: '09:42',
              checkOut: '18:05',
              status: 'Late',
              isLate: true,
              workHours: 8.4,
              notes: 'Transit delay',
            });
          } else if (mod === 5) {
            attendanceRows.push({
              employeeId: emp.id,
              date: dateStr,
              checkIn: '09:10',
              checkOut: '13:15',
              status: 'Half Day',
              isLate: false,
              workHours: 4.1,
              notes: 'Half-day schedule',
            });
          } else if (mod === 9) {
            attendanceRows.push({
              employeeId: emp.id,
              date: dateStr,
              checkIn: '',
              checkOut: '',
              status: 'Absent',
              isLate: false,
              workHours: 0,
              notes: 'Unplanned absence',
            });
          } else {
            attendanceRows.push({
              employeeId: emp.id,
              date: dateStr,
              checkIn: `08:5${idx % 9}`,
              checkOut: `17:4${idx % 9}`,
              status: 'Present',
              isLate: false,
              workHours: 8.8,
              notes: '',
            });
          }
        });
      }

      if (attendanceRows.length > 0) {
        await db.insert(attendance).values(attendanceRows);
      }

      // Seed realistic leave requests (including one active today for EMP-1007 and pending approvals)
      const todayStr = formatDate(today);
      const nextWeek = new Date(today);
      nextWeek.setDate(today.getDate() + 5);
      const nextWeekEnd = new Date(today);
      nextWeekEnd.setDate(today.getDate() + 7);

      const twoDaysAgo = new Date(today);
      twoDaysAgo.setDate(today.getDate() - 2);

      await db.insert(leaves).values([
        {
          employeeId: empByCode.get('EMP-1007')!.id,
          leaveType: 'Casual',
          startDate: todayStr,
          endDate: todayStr,
          daysCount: 1,
          reason: 'Family personal appointment',
          status: 'Approved',
          reviewNotes: 'Approved by HR Operations',
          reviewedAt: twoDaysAgo,
        },
        {
          employeeId: empByCode.get('EMP-1005')!.id,
          leaveType: 'Earned',
          startDate: formatDate(nextWeek),
          endDate: formatDate(nextWeekEnd),
          daysCount: 3,
          reason: 'Scheduled annual break',
          status: 'Pending',
        },
        {
          employeeId: empByCode.get('EMP-1006')!.id,
          leaveType: 'Sick',
          startDate: formatDate(twoDaysAgo),
          endDate: formatDate(twoDaysAgo),
          daysCount: 1,
          reason: 'Dental procedure recovery',
          status: 'Approved',
          reviewNotes: 'Approved automatically under sick leave policy',
          reviewedAt: twoDaysAgo,
        },
        {
          employeeId: empByCode.get('EMP-1003')!.id,
          leaveType: 'Casual',
          startDate: formatDate(nextWeek),
          endDate: formatDate(nextWeek),
          daysCount: 1,
          reason: 'Home relocation paperwork',
          status: 'Pending',
        },
      ]);

      // Seed payroll for previous month (Paid) and current month (Processed)
      const currentMonth = today.getMonth() + 1;
      const currentYear = today.getFullYear();
      const prevDate = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const prevMonth = prevDate.getMonth() + 1;
      const prevYear = prevDate.getFullYear();

      const payrollRows: Array<typeof payrolls.$inferInsert> = [];
      for (const emp of activeEmployees) {
        const allowances = Math.round(emp.salary * 0.15);
        const deductions = Math.round(emp.salary * 0.08);
        const bonusPrev = emp.employeeCode === 'EMP-1002' ? 1200 : 0;
        payrollRows.push({
          employeeId: emp.id,
          month: prevMonth,
          year: prevYear,
          basicSalary: emp.salary,
          allowances,
          deductions,
          bonus: bonusPrev,
          netSalary: emp.salary + allowances + bonusPrev - deductions,
          paymentStatus: 'Paid',
          paidAt: new Date(prevYear, prevMonth - 1, 28),
          notes: 'Monthly payroll cycle settled',
        });

        const bonusCurr = emp.employeeCode === 'EMP-1005' ? 800 : 0;
        payrollRows.push({
          employeeId: emp.id,
          month: currentMonth,
          year: currentYear,
          basicSalary: emp.salary,
          allowances,
          deductions,
          bonus: bonusCurr,
          netSalary: emp.salary + allowances + bonusCurr - deductions,
          paymentStatus: 'Processed',
          notes: 'Scheduled for end-of-month disbursement',
        });
      }

      await db.insert(payrolls).values(payrollRows);

      // Seed activity logs
      await db.insert(activityLogs).values([
        {
          actorName: 'David Okafor',
          actorRole: 'hr_manager',
          action: 'Generated Monthly Payroll',
          entityType: 'payroll',
          description: `Processed ${activeEmployees.length} active payroll records for ${currentMonth}/${currentYear}`,
        },
        {
          actorName: 'Priya Nair',
          actorRole: 'hr_manager',
          action: 'Approved Leave Request',
          entityType: 'leave',
          description: 'Approved 1-day Casual leave for Hannah Brooks (EMP-1007)',
        },
        {
          actorName: 'Elena Rostova',
          actorRole: 'super_admin',
          action: 'Updated Department Roster',
          entityType: 'department',
          description: 'Confirmed department leads across all 5 organizational units',
        },
      ]);
    } catch (error) {
      seedPromise = null;
      console.error('Error during initial seed check:', error);
      throw new Error('Failed to initialize workspace records.', { cause: error });
    }
  })();

  return seedPromise;
}
