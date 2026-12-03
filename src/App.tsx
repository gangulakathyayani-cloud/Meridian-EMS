import { onAuthStateChanged, signOut } from 'firebase/auth';
import {
  BarChart3,
  Building2,
  CalendarCheck2,
  CalendarOff,
  DollarSign,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  ShieldCheck,
  Sun,
  UserCircle,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AccessRolesView } from './components/AccessRolesView';
import { AttendanceView } from './components/AttendanceView';
import { AuthScreen } from './components/AuthScreen';
import { DashboardView } from './components/DashboardView';
import { DepartmentsView } from './components/DepartmentsView';
import { EmployeesView } from './components/EmployeesView';
import { LeavesView } from './components/LeavesView';
import { PayrollView } from './components/PayrollView';
import { ReportsView } from './components/ReportsView';
import { Avatar } from './components/ui/Avatar';
import { ToastProvider, useToast } from './components/ui/ToastContext';
import { apiRequest, getAuthToken, setAuthToken } from './lib/api';
import { auth } from './lib/firebase';
import type { AuthUser, Employee, UserRole } from './types/ems';

interface NavItem {
  id: string;
  label: string;
  icon: typeof LayoutDashboard;
  roles: UserRole[];
}

const ROLE_DISPLAY: Record<UserRole, string> = {
  super_admin: 'Super Admin',
  hr_manager: 'HR Manager',
  employee: 'Employee',
};

function EmsWorkspace() {
  const { showToast } = useToast();
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  });

  const [bootstrapping, setBootstrapping] = useState(true);
  const [hasUsers, setHasUsers] = useState(true);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [darkMode]);

  useEffect(() => {
    let active = true;

    async function init() {
      try {
        const status = await apiRequest<{ hasUsers: boolean }>('/api/auth/status');
        if (active) setHasUsers(status.hasUsers);
      } catch {
        // Ignore; auth status check is best-effort
      }

      const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
        if (!active) return;
        if (firebaseUser && !getAuthToken()) {
          try {
            const idToken = await firebaseUser.getIdToken();
            const res = await apiRequest<{
              token: string;
              user: AuthUser;
              employee: Employee | null;
            }>('/api/auth/google', {
              method: 'POST',
              body: JSON.stringify({ idToken }),
            });
            if (!active) return;
            setAuthToken(res.token);
            setUser(res.user);
            setEmployee(res.employee);
          } catch {
            // Token exchange failed; stay on login screen
          }
        }
        if (active) setBootstrapping(false);
      });

      return unsubscribe;
    }

    let cleanup: (() => void) | undefined;
    void init().then((unsub) => {
      cleanup = unsub;
    });

    return () => {
      active = false;
      if (cleanup) cleanup();
    };
  }, []);

  const navItems: NavItem[] = useMemo(() => {
    const isEmployeeOnly = user?.role === 'employee';
    const all: NavItem[] = [
      {
        id: 'dashboard',
        label: 'Dashboard',
        icon: LayoutDashboard,
        roles: ['super_admin', 'hr_manager', 'employee'],
      },
      {
        id: 'employees',
        label: isEmployeeOnly ? 'My Profile' : 'Employees',
        icon: isEmployeeOnly ? UserCircle : Users,
        roles: ['super_admin', 'hr_manager', 'employee'],
      },
      {
        id: 'departments',
        label: 'Departments',
        icon: Building2,
        roles: ['super_admin', 'hr_manager'],
      },
      {
        id: 'attendance',
        label: isEmployeeOnly ? 'My Attendance' : 'Attendance',
        icon: CalendarCheck2,
        roles: ['super_admin', 'hr_manager', 'employee'],
      },
      {
        id: 'leaves',
        label: isEmployeeOnly ? 'My Leaves' : 'Leave Management',
        icon: CalendarOff,
        roles: ['super_admin', 'hr_manager', 'employee'],
      },
      {
        id: 'payroll',
        label: isEmployeeOnly ? 'Salary Slips' : 'Payroll',
        icon: DollarSign,
        roles: ['super_admin', 'hr_manager', 'employee'],
      },
      {
        id: 'reports',
        label: 'Reports',
        icon: BarChart3,
        roles: ['super_admin', 'hr_manager'],
      },
      {
        id: 'access',
        label: 'Access & Roles',
        icon: ShieldCheck,
        roles: ['super_admin'],
      },
    ];
    return user ? all.filter((item) => item.roles.includes(user.role)) : [];
  }, [user]);

  useEffect(() => {
    if (user && !navItems.some((n) => n.id === activeTab)) {
      setActiveTab('dashboard');
    }
  }, [activeTab, navItems, user]);

  const handleLogout = useCallback(async () => {
    setAuthToken(null);
    setUser(null);
    setEmployee(null);
    try {
      await signOut(auth);
    } catch {
      // Ignore Firebase signOut error for local password sessions
    }
    showToast('Signed out securely.', 'info');
  }, [showToast]);

  if (bootstrapping) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <Building2 className="w-8 h-8 text-blue-700 dark:text-blue-400" />
          <p className="text-sm text-slate-600 dark:text-slate-400">Loading Meridian EMS...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        hasUsers={hasUsers}
        darkMode={darkMode}
        onToggleTheme={() => setDarkMode((d) => !d)}
        onAuthenticated={({ user: authUser, employee: linkedEmp }) => {
          setUser(authUser);
          setEmployee(linkedEmp);
          setActiveTab('dashboard');
        }}
      />
    );
  }

  const currentNav = navItems.find((n) => n.id === activeTab) ?? navItems[0];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 whitespace-nowrap">
            <Building2 className="w-5 h-5 text-blue-700 dark:text-blue-400 shrink-0" />
            <span className="text-base font-bold tracking-tight">Meridian EMS</span>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Primary Navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = item.id === activeTab;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <Avatar
              src={employee?.profilePhoto || user.avatarUrl}
              name={user.fullName}
              size="md"
            />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {user.fullName}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {ROLE_DISPLAY[user.role]}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="mt-3 w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 px-4 sm:px-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-400 dark:text-slate-500">
                Meridian EMS
              </span>
              <span className="hidden sm:inline text-slate-300 dark:text-slate-700">/</span>
              <h1 className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {currentNav?.label ?? 'Dashboard'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden md:inline text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
              {user.email} · {ROLE_DISPLAY[user.role]}
            </span>
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{darkMode ? 'Light' : 'Dark'}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {activeTab === 'dashboard' && (
            <DashboardView user={user} onNavigate={setActiveTab} />
          )}
          {activeTab === 'employees' && <EmployeesView user={user} />}
          {activeTab === 'departments' && <DepartmentsView user={user} />}
          {activeTab === 'attendance' && <AttendanceView user={user} />}
          {activeTab === 'leaves' && (
            <LeavesView user={user} currentEmployee={employee} />
          )}
          {activeTab === 'payroll' && <PayrollView user={user} />}
          {activeTab === 'reports' && <ReportsView />}
          {activeTab === 'access' && user.role === 'super_admin' && (
            <AccessRolesView currentUser={user} />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <EmsWorkspace />
    </ToastProvider>
  );
}
