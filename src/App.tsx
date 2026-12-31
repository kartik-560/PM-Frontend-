/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { Routes, Route, useNavigate, useLocation, useParams, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { ThemeProvider } from './context/ThemeContext.tsx';
import { CallProvider } from './context/CallContext.tsx';
import { TopNav } from './components/TopNav.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { BottomNav } from './components/BottomNav.tsx';
import type { NavTab } from './components/BottomNav.tsx';
import { NotificationsModal } from './components/NotificationsModal.tsx';
import { GlobalReminderPopup } from './components/GlobalReminderPopup.tsx';
import { InstallPwaBanner } from './components/InstallPwaBanner.tsx';
import { AuthView } from './views/AuthView.tsx';
import { AlertsView } from './views/AlertsView.tsx';
import { ProjectsView } from './views/ProjectsView.tsx';
import { ProjectDetailView } from './views/ProjectDetailView.tsx';
import { IssuesView } from './views/IssuesView.tsx';
import { IssueDetailView } from './views/IssueDetailView.tsx';
import { GeneralTasksView } from './views/GeneralTasksView.tsx';
import { WorkloadView } from './views/WorkloadView.tsx';
import { ChatView } from './views/ChatView.tsx';
import { CallsView } from './views/CallsView.tsx';
import { CalendarView } from './views/CalendarView.tsx';
import { SelfNotesView } from './views/SelfNotesView.tsx';
import { UserManagementView } from './views/UserManagementView.tsx';
import { UserDetailView } from './views/UserDetailView.tsx';
import { ProfileView } from './views/ProfileView.tsx';
import { SettingsView } from './views/SettingsView.tsx';
import { EmployeeCornerView } from './views/EmployeeCornerView.tsx';
import { SuperAdminCompaniesView } from './views/SuperAdminCompaniesView.tsx';
import { NotFoundView } from './views/NotFoundView.tsx';
import { getSocket } from './lib/socket.ts';
import { apiFetch } from './lib/api.ts';
import { useBadgesQuery, useNotificationUnreadCountQuery, queryKeys } from './lib/queries.ts';
import { queryClient } from './lib/queryClient.ts';

// Map URL pathnames to NavTab values
const pathToTab: Record<string, NavTab> = {
  '/dashboard': 'alerts',
  '/alerts': 'alerts',
  '/projects': 'projects',
  '/general-tasks': 'general-tasks',
  '/issues': 'issues',
  '/chat': 'chat',
  '/calls': 'calls',
};

const tabToPath: Record<NavTab, string> = {
  alerts: '/dashboard',
  projects: '/projects',
  'general-tasks': '/general-tasks',
  issues: '/issues',
  chat: '/chat',
  calls: '/calls',
};

// ─── Loading Screen ──────────────────────────────────────────────────────────
function LoadingScreen({
  title = 'Loading workspace',
  subtitle = 'Preparing your session...',
}: {
  title?: string;
  subtitle?: string;
} = {}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-screen w-full bg-canvas bg-crest-ambient flex flex-col items-center justify-center relative overflow-hidden px-6"
    >
      {/* Atmospheric Backdrop */}
      <div
        aria-hidden="true"
        className="absolute w-72 h-72 rounded-full blur-3xl opacity-25 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle, rgba(212, 148, 70, 0.55) 0%, rgba(168, 36, 91, 0.72) 45%, rgba(75, 14, 58, 0.85) 78%, transparent 100%)',
        }}
      />
      <div
        aria-hidden="true"
        className="absolute w-44 h-44 rounded-full border border-line/40 pointer-events-none"
      />

      {/* Center Geometric Orbital Spinner */}
      <div className="relative flex flex-col items-center gap-6 z-10">
        <div className="relative w-16 h-16 flex items-center justify-center">
          {/* Outer track + primary gradient arc */}
          <svg
            viewBox="0 0 64 64"
            className="w-16 h-16 crest-loader-spin"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="crest-orbital-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#A8245B" />
                <stop offset="55%" stopColor="#D84326" />
                <stop offset="100%" stopColor="#D49446" />
              </linearGradient>
            </defs>
            <circle
              cx="32"
              cy="32"
              r="28"
              fill="none"
              stroke="#2B2033"
              strokeWidth="2.5"
            />
            <circle
              cx="32"
              cy="32"
              r="28"
              fill="none"
              stroke="url(#crest-orbital-grad)"
              strokeWidth="2.75"
              strokeLinecap="round"
              strokeDasharray="64 112"
            />
          </svg>

          {/* Counter-rotating inner dashed hairline ring */}
          <svg
            viewBox="0 0 40 40"
            className="absolute w-10 h-10 crest-loader-spin-reverse"
            aria-hidden="true"
          >
            <circle
              cx="20"
              cy="20"
              r="17"
              fill="none"
              stroke="rgba(159, 146, 166, 0.35)"
              strokeWidth="1.25"
              strokeDasharray="3.5 4.5"
              strokeLinecap="round"
            />
          </svg>

          {/* Breathing center core dot */}
          <div
            aria-hidden="true"
            className="absolute w-2.5 h-2.5 rounded-full crest-loader-pulse"
            style={{
              background: 'linear-gradient(135deg, #A8245B 0%, #D84326 55%, #D49446 100%)',
              boxShadow: '0 0 18px rgba(212, 148, 70, 0.55)',
            }}
          />
        </div>

        {/* Indeterminate Progress Track */}
        <div
          aria-hidden="true"
          className="w-48 h-1 rounded-full bg-surface-subtle border border-line/60 overflow-hidden"
        >
          <div
            className="h-full w-1/2 rounded-full crest-loader-slide"
            style={{
              background: 'linear-gradient(90deg, #A8245B 0%, #D84326 55%, #D49446 100%)',
            }}
          />
        </div>

        {/* Neutral Typography */}
        <div className="flex flex-col items-center gap-1 text-center">
          <p className="font-display text-sm font-medium tracking-wide text-ink/90">
            {title}
          </p>
          <p className="text-xs text-muted">
            {subtitle}
          </p>
        </div>
      </div>
    </div>
  );
}

// ─── Route Guards ────────────────────────────────────────────────────────────

// 1. Protected Route: Requires authentication and completed signup
function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { currentUser, isInitialLoading } = useAuth();
  const location = useLocation();

  if (isInitialLoading) {
    return <LoadingScreen />;
  }

  if (!currentUser || currentUser.isSignupCompleted === false) {
    // Preserve intended destination path in state
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <>{children}</>;
}

// 2. HR/CEO Protected Route: Requires CEO executive privileges
function CEOProtectedRoute({ children }: { children: React.ReactNode }) {
  const { currentUser, isCEO, isInitialLoading } = useAuth();
  const location = useLocation();

  if (isInitialLoading) {
    return <LoadingScreen />;
  }

  if (!currentUser || currentUser.isSignupCompleted === false) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (!isCEO) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
}

// 2b. Reusable Permission Protected Route: Requires specific permission or bypass
function PermissionProtectedRoute({
  permission,
  children,
}: {
  permission: string;
  children: React.ReactNode;
}) {
  const { currentUser, isInitialLoading, hasPermission } = useAuth();
  const location = useLocation();

  if (isInitialLoading) {
    return <LoadingScreen />;
  }

  if (!currentUser || currentUser.isSignupCompleted === false) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (!hasPermission(permission)) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
}

// 3. Public Only Route: Redirects already-authenticated users to their dashboard
function PublicOnlyRoute({ children }: { children: React.ReactNode }) {
  const { currentUser, isInitialLoading } = useAuth();
  const location = useLocation();

  if (isInitialLoading) {
    return <LoadingScreen />;
  }

  if (currentUser && currentUser.isSignupCompleted) {
    if (currentUser.isSuperAdmin) {
      return <Navigate to="/super-admin/companies" replace />;
    }
    const fromPath = (location.state as any)?.from?.pathname;
    const destination =
      fromPath && !fromPath.startsWith('/super-admin') ? fromPath : '/dashboard';
    return <Navigate to={destination} replace />;
  }

  return <>{children}</>;
}

// ─── Project Detail Page ─────────────────────────────────────────────────────
function ProjectDetailPage({
  onSelectProject,
  mainScrollRef,
}: {
  onSelectProject: (id: string, tab?: string) => void;
  mainScrollRef: React.RefObject<HTMLElement>;
}) {
  const { projectId } = useParams<{ projectId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const initialTab = (location.state as { initialTab?: string } | null)?.initialTab ?? 'phases';

  const scrollToTop = () => {
    if (mainScrollRef.current) mainScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    else window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (!projectId) return <Navigate to="/projects" replace />;

  return (
    <ProjectDetailView
      projectId={projectId}
      initialTab={initialTab}
      onBack={() => {
        navigate('/projects');
        scrollToTop();
      }}
    />
  );
}

// ─── Calendar Page ────────────────────────────────────────────────────────────
function CalendarPage({
  onSelectProject,
  mainScrollRef,
}: {
  onSelectProject: (id: string, tab?: string) => void;
  mainScrollRef: React.RefObject<HTMLElement>;
}) {
  const navigate = useNavigate();
  const scrollToTop = () => {
    if (mainScrollRef.current) mainScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    else window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  return (
    <CalendarView
      onSelectProject={(id, tab) => {
        onSelectProject(id, tab);
        navigate(`/projects/${id}`);
        scrollToTop();
      }}
      onBack={() => {
        navigate('/dashboard');
        scrollToTop();
      }}
    />
  );
}

// ─── Authenticated Application Shell ─────────────────────────────────────────
function AuthenticatedLayout() {
  const { currentUser, isSuperAdmin } = useAuth();
  const isEmployeeCornerEnabled = Boolean(
    currentUser && !isSuperAdmin && currentUser.company?.employeeCornerEnabled === true
  );
  const navigate = useNavigate();
  const location = useLocation();

  const [alertsBadge, setAlertsBadge] = useState<number>(0);
  const [criticalIssuesBadge, setCriticalIssuesBadge] = useState<number>(0);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('ui_sidebar_collapsed') !== 'false';
    } catch {
      return true;
    }
  });
  const mainScrollRef = useRef<HTMLElement>(null);

  const handleToggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('ui_sidebar_collapsed', String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const scrollToTop = () => {
    if (mainScrollRef.current) mainScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    else window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Derive active bottom tab from current URL
  const currentPath = location.pathname;
  const isProjectDetail = currentPath.startsWith('/projects/');
  const isIssueDetail = currentPath.startsWith('/issues/');
  const activeTab: NavTab = isProjectDetail
    ? 'projects'
    : isIssueDetail
      ? 'issues'
      : pathToTab[currentPath] ?? 'alerts';

  // Lightweight unread notification count for top brand bar (tenant users only)
  const { data: unreadCountData } = useNotificationUnreadCountQuery(
    isSuperAdmin ? undefined : currentUser?.id
  );
  const unreadNotificationsCount = unreadCountData?.unreadCount ?? 0;

  // Real-time notification updates (tenant users only)
  useEffect(() => {
    if (!currentUser || isSuperAdmin) return;
    const socket = getSocket(currentUser.id);
    const handleNewNotification = () => {
      queryClient.invalidateQueries({ queryKey: ['notification-unread-count', currentUser.id] });
      queryClient.invalidateQueries({ queryKey: queryKeys.notifications(currentUser.id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.badges(currentUser.id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.alerts(currentUser.id) });
    };
    socket.on('notification:new', handleNewNotification);
    return () => {
      socket.off('notification:new', handleNewNotification);
    };
  }, [currentUser, isSuperAdmin]);

  // TanStack Query for badge counts (tenant users only)
  const { data: badgesData } = useBadgesQuery(isSuperAdmin ? undefined : currentUser?.id);

  useEffect(() => {
    if (badgesData) {
      setAlertsBadge(badgesData.alertsBadge || 0);
      setCriticalIssuesBadge(badgesData.criticalIssuesBadge || 0);
    }
  }, [badgesData]);

  const handleTabChange = (tab: NavTab) => {
    navigate(tabToPath[tab]);
    scrollToTop();
  };

  const handleSelectProject = (projectId: string, initialTab: string = 'phases') => {
    setIsNotificationsOpen(false);
    navigate(`/projects/${projectId}`, { state: { initialTab } });
    scrollToTop();
  };

  const handleShowCalendar = () => {
    setIsNotificationsOpen(false);
    navigate('/calendar');
    scrollToTop();
  };

  if (isSuperAdmin) {
    return (
      <div className="min-h-[100dvh] lg:h-screen lg:overflow-hidden bg-canvas text-ink flex flex-col lg:flex-row antialiased selection:bg-accent-soft selection:text-accent">
        <Sidebar
          collapsed={sidebarCollapsed}
          mobileOpen={mobileNavOpen}
          onCloseMobile={() => setMobileNavOpen(false)}
        />

        <div className="flex-1 flex flex-col min-w-0 min-h-0 lg:overflow-hidden">
          <TopNav
            sidebarCollapsed={sidebarCollapsed}
            onToggleSidebar={handleToggleSidebar}
            onOpenMobileNav={() => setMobileNavOpen(true)}
          />
          <main
            ref={mainScrollRef}
            className="flex-1 min-h-0 w-full overflow-y-auto overflow-x-hidden bg-crest-ambient"
            style={{ WebkitOverflowScrolling: 'touch' }}
          >
            <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-12">
              <Routes>
                <Route path="/super-admin/companies" element={<SuperAdminCompaniesView />} />
                <Route path="/settings" element={<SettingsView />} />
                <Route path="*" element={<Navigate to="/super-admin/companies" replace />} />
              </Routes>
            </div>
          </main>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] lg:h-screen lg:overflow-hidden bg-canvas text-ink flex flex-col lg:flex-row antialiased selection:bg-accent-soft selection:text-accent">
      {/* Desktop Grouped Collapsible Left Sidebar */}
      <Sidebar
        collapsed={sidebarCollapsed}
        alertsBadge={alertsBadge}
        criticalIssuesBadge={criticalIssuesBadge}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      {/* Right Workspace Column */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 lg:overflow-hidden">
        <TopNav
          onOpenNotifications={() => setIsNotificationsOpen(true)}
          onOpenCalendar={handleShowCalendar}
          unreadCount={unreadNotificationsCount}
          sidebarCollapsed={sidebarCollapsed}
          onToggleSidebar={handleToggleSidebar}
          onOpenMobileNav={() => setMobileNavOpen(true)}
        />

        {/* Independently Scrolling Main Workspace */}
        <main
          ref={mainScrollRef}
          className="flex-1 min-h-0 w-full overflow-y-auto overflow-x-hidden bg-crest-ambient"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-20 lg:pb-10">
            <Routes>
            {/* Default root redirects to /dashboard */}
            <Route path="/" element={<Navigate to="/dashboard" replace />} />

            {/* Legacy alias redirect */}
            <Route path="/alerts" element={<Navigate to="/dashboard" replace />} />

            {/* Authenticated Application Routes */}
            <Route
              path="/dashboard"
              element={
                <AlertsView
                  onSelectProject={handleSelectProject}
                  onShowCalendar={handleShowCalendar}
                />
              }
            />
            <Route
              path="/projects"
              element={<ProjectsView onSelectProject={handleSelectProject} />}
            />
            <Route
              path="/projects/:projectId"
              element={
                <ProjectDetailPage
                  onSelectProject={handleSelectProject}
                  mainScrollRef={mainScrollRef}
                />
              }
            />
            <Route
              path="/general-tasks"
              element={<GeneralTasksView />}
            />
            <Route
              path="/issues"
              element={<IssuesView onSelectProject={handleSelectProject} />}
            />
            <Route path="/issues/:issueId" element={<IssueDetailView />} />
            <Route path="/workload" element={<WorkloadView />} />
            <Route path="/chat" element={<ChatView />} />
            <Route path="/calls" element={<CallsView />} />
            <Route path="/self-notes" element={<SelfNotesView />} />
            <Route
              path="/calendar"
              element={
                <CalendarPage
                  onSelectProject={handleSelectProject}
                  mainScrollRef={mainScrollRef}
                />
              }
            />
            <Route path="/profile" element={<ProfileView />} />
            <Route path="/settings" element={<SettingsView />} />
            <Route
              path="/employee-corner"
              element={
                isEmployeeCornerEnabled ? (
                  <EmployeeCornerView />
                ) : (
                  <Navigate to="/dashboard" replace />
                )
              }
            />
            <Route
              path="/notifications"
              element={
                <AlertsView
                  onSelectProject={handleSelectProject}
                  onShowCalendar={handleShowCalendar}
                />
              }
            />

            {/* User Management Protected Routes (governed dynamically by 'add_user' permission) */}
            <Route
              path="/users"
              element={
                <PermissionProtectedRoute permission="add_user">
                  <UserManagementView />
                </PermissionProtectedRoute>
              }
            />
            <Route
              path="/users/register"
              element={
                <PermissionProtectedRoute permission="add_user">
                  <UserManagementView />
                </PermissionProtectedRoute>
              }
            />
            <Route
              path="/users/pending"
              element={
                <PermissionProtectedRoute permission="add_user">
                  <UserManagementView />
                </PermissionProtectedRoute>
              }
            />
            <Route
              path="/users/hierarchy"
              element={
                <PermissionProtectedRoute permission="add_user">
                  <UserManagementView />
                </PermissionProtectedRoute>
              }
            />
            <Route
              path="/users/:id"
              element={
                <PermissionProtectedRoute permission="add_user">
                  <UserDetailView />
                </PermissionProtectedRoute>
              }
            />

            {/* Fallback to dashboard */}
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </div>
      </main>
    </div>

      {/* Mobile-Only Bottom Tab Navigation (< lg) */}
      <BottomNav
        activeTab={activeTab}
        onTabChange={handleTabChange}
        alertsCount={alertsBadge}
        criticalIssuesCount={criticalIssuesBadge}
      />

      {/* Real-time Notifications Drawer */}
      <NotificationsModal
        isOpen={isNotificationsOpen}
        onClose={() => setIsNotificationsOpen(false)}
        onSelectProject={handleSelectProject}
      />

      {/* Global Timed Reminder Alert Popup */}
      <GlobalReminderPopup />

      {/* PWA Install Prompt Banner */}
      <InstallPwaBanner />
    </div>
  );
}

// ─── Main Route Switcher ─────────────────────────────────────────────────────
function AppRoutes() {
  return (
    <Routes>
      {/* Public Authentication Routes */}
      <Route
        path="/login"
        element={
          <PublicOnlyRoute>
            <AuthView />
          </PublicOnlyRoute>
        }
      />
      <Route
        path="/signup"
        element={
          <PublicOnlyRoute>
            <AuthView />
          </PublicOnlyRoute>
        }
      />
      <Route
        path="/forgot-password"
        element={
          <PublicOnlyRoute>
            <AuthView />
          </PublicOnlyRoute>
        }
      />
      <Route
        path="/reset-password"
        element={
          <PublicOnlyRoute>
            <AuthView />
          </PublicOnlyRoute>
        }
      />
      <Route
        path="/verify-account"
        element={
          <PublicOnlyRoute>
            <AuthView />
          </PublicOnlyRoute>
        }
      />

      {/* Protected Application Workspace */}
      <Route
        element={
          <ProtectedRoute>
            <CallProvider>
              <AuthenticatedLayout />
            </CallProvider>
          </ProtectedRoute>
        }
      >
        <Route path="/" element={null} />
        <Route path="/alerts" element={null} />
        <Route path="/dashboard" element={null} />
        <Route path="/projects" element={null} />
        <Route path="/projects/:projectId" element={null} />
        <Route path="/general-tasks" element={null} />
        <Route path="/issues" element={null} />
        <Route path="/issues/:issueId" element={null} />
        <Route path="/workload" element={null} />
        <Route path="/chat" element={null} />
        <Route path="/calls" element={null} />
        <Route path="/self-notes" element={null} />
        <Route path="/calendar" element={null} />
        <Route path="/profile" element={null} />
        <Route path="/settings" element={null} />
        <Route path="/employee-corner" element={null} />
        <Route path="/notifications" element={null} />
        <Route path="/users" element={null} />
        <Route path="/users/register" element={null} />
        <Route path="/users/pending" element={null} />
        <Route path="/users/hierarchy" element={null} />
        <Route path="/users/:id" element={null} />
        <Route path="/super-admin/companies" element={null} />
      </Route>

      {/* Full-Screen Gamified 404 Catch-All */}
      <Route path="*" element={<NotFoundView />} />
    </Routes>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <LogoutOverlay />
        <AppRoutes />
      </AuthProvider>
    </ThemeProvider>
  );
}

function LogoutOverlay() {
  const { isLoggingOut } = useAuth();
  if (!isLoggingOut) return null;
  return (
    <div className="fixed inset-0 z-[9999] animate-in fade-in duration-150">
      <LoadingScreen title="Signing out" subtitle="Closing your session securely..." />
    </div>
  );
}
