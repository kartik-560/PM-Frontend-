import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.tsx';
import { useTheme } from '../context/ThemeContext.tsx';
import {
  Bell,
  Building2,
  Calendar,
  ChevronDown,
  Download,
  IdCard,
  LogOut,
  Loader2,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Shield,
  Sun,
  User,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { UserManagementModal } from './UserManagementModal.tsx';
import { usePwaInstall } from '../utils/pwaInstall.ts';

interface TopNavProps {
  onOpenNotifications?: () => void;
  onOpenCalendar?: () => void;
  unreadCount?: number;
  sidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
  onOpenMobileNav?: () => void;
}

function getRouteTitle(pathname: string, isSuperAdmin: boolean): string {
  if (isSuperAdmin) {
    if (pathname.startsWith('/settings')) return 'Settings & Security';
    return 'Platform Companies';
  }
  if (pathname === '/' || pathname === '/dashboard' || pathname === '/alerts' || pathname === '/notifications') {
    return 'Dashboard';
  }
  if (pathname === '/projects') return 'Projects';
  if (pathname.startsWith('/projects/')) return 'Project Workspace';
  if (pathname === '/employee-corner') return 'Employee Corner';
  if (pathname === '/general-tasks') return 'General Tasks';
  if (pathname === '/issues') return 'Issues';
  if (pathname === '/workload') return 'Workload & Leave';
  if (pathname === '/calendar') return 'Calendar';
  if (pathname === '/self-notes') return 'Self Notes';
  if (pathname === '/chat') return 'Chat';
  if (pathname === '/calls') return 'Calls';
  if (pathname === '/profile') return 'Account Profile';
  if (pathname === '/settings') return 'Settings & Security';
  if (pathname.startsWith('/users')) return 'Users & Roles';
  return 'Workspace';
}

function getInitials(name?: string | null): string {
  if (!name) return 'U';
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'U';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

export const TopNav: React.FC<TopNavProps> = ({
  onOpenNotifications,
  onOpenCalendar,
  unreadCount = 0,
  sidebarCollapsed = false,
  onToggleSidebar,
  onOpenMobileNav,
}) => {
  const { currentUser, logout, isLoading, isLoggingOut, isSuperAdmin, isExecutive, roleRank, company, hasPermission } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { standalone, iosSafari, canPromptInstall, triggerInstall } = usePwaInstall();
  const [showInstallHelp, setShowInstallHelp] = useState(false);
  const isEmployeeCornerEnabled = Boolean(
    currentUser && !isSuperAdmin && company?.employeeCornerEnabled === true
  );
  const navigate = useNavigate();
  const location = useLocation();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isUserManagementOpen, setIsUserManagementOpen] = useState(false);

  const routeTitle = getRouteTitle(location.pathname, isSuperAdmin);

  const getRoleBadgeStyle = () => {
    if (isSuperAdmin) {
      return 'bg-accent-soft text-accent border border-accent-border font-semibold';
    }
    if (isExecutive) {
      return 'bg-accent-soft text-accent border border-accent-border font-semibold';
    }
    if (roleRank <= 2) {
      return 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-semibold';
    }
    return 'bg-surface-subtle text-ink-secondary border border-line-strong';
  };

  const getRoleLabel = () => {
    if (isSuperAdmin) return 'SuperAdmin';
    return currentUser?.role || 'Member';
  };

  return (
    <>
      <header
        id="top-nav-bar"
        className="h-14 shrink-0 border-b border-line bg-canvas/85 backdrop-blur-md px-4 lg:px-6 flex items-center justify-between gap-3 z-30"
      >
        {/* Left: Mobile Menu Button (< lg) + Sidebar Toggle (lg+) + Contextual Title / Mobile Company Identity */}
        <div className="flex items-center gap-3 min-w-0">
          {onOpenMobileNav && (
            <button
              type="button"
              onClick={onOpenMobileNav}
              className="inline-flex lg:hidden items-center justify-center w-9 h-9 rounded-lg bg-surface-subtle hover:bg-surface-hover border border-line text-muted hover:text-ink transition-colors cursor-pointer shrink-0"
              title="Open navigation menu"
              aria-label="Open navigation menu"
            >
              <Menu className="w-4 h-4" />
            </button>
          )}
          {onToggleSidebar && (
            <button
              type="button"
              onClick={onToggleSidebar}
              className="hidden lg:inline-flex items-center justify-center w-9 h-9 rounded-lg bg-surface-subtle hover:bg-surface-hover border border-line text-muted hover:text-ink transition-colors cursor-pointer shrink-0"
              title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
          )}

          {/* Mobile Identity + Route */}
          <div
            onClick={() => navigate(isSuperAdmin ? '/super-admin/companies' : '/dashboard')}
            className="flex lg:hidden items-center gap-2.5 min-w-0 cursor-pointer select-none"
          >
            <div className="w-8 h-8 rounded-lg p-[1.5px] bg-gradient-to-br from-[#A8245B] to-[#D49446] shrink-0">
              <div className="w-full h-full rounded-[6.5px] bg-surface flex items-center justify-center overflow-hidden">
                {isSuperAdmin ? (
                  <Shield className="w-3.5 h-3.5 text-accent" />
                ) : company?.logoUrl ? (
                  <img
                    src={company.logoUrl}
                    alt={company.name}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="font-display text-[11px] font-bold text-ink">
                    {getInitials(company?.name)}
                  </span>
                )}
              </div>
            </div>
            <div className="min-w-0">
              <div className="font-display text-xs font-bold text-ink truncate">
                {isSuperAdmin ? 'SuperAdmin' : company?.name || 'Workspace'}
              </div>
              <div className="text-[10px] text-muted truncate">{routeTitle}</div>
            </div>
          </div>

          {/* Desktop Route Title */}
          <div className="hidden lg:flex items-center gap-2 min-w-0">
            <h1 className="font-display text-sm font-bold text-ink tracking-tight truncate">
              {routeTitle}
            </h1>
          </div>
        </div>

        {/* Right: Install App (when available) + Theme Switcher + Notification Bell (tenant users) + Compact User Menu */}
        <div className="flex items-center gap-2 shrink-0">
          {canPromptInstall && (
            <button
              type="button"
              onClick={() => void triggerInstall()}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-brand text-[var(--theme-on-brand)] hover:opacity-90 text-xs font-semibold transition-opacity cursor-pointer"
              title="Install PugArch App"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Install App</span>
            </button>
          )}
          <button
            id="top-nav-theme-toggle"
            type="button"
            onClick={toggleTheme}
            className="w-9 h-9 rounded-lg bg-surface-subtle hover:bg-surface-hover border border-line text-muted hover:text-ink transition-colors flex items-center justify-center cursor-pointer"
            title={theme === 'dark' ? 'Switch to Light theme' : 'Switch to Dark theme'}
            aria-label={theme === 'dark' ? 'Switch to Light theme' : 'Switch to Dark theme'}
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 text-accent" />
            ) : (
              <Moon className="w-4 h-4 text-brand" />
            )}
          </button>

          {!isSuperAdmin && onOpenNotifications && (
            <button
              id="top-nav-notifications-btn"
              type="button"
              onClick={onOpenNotifications}
              className="relative w-9 h-9 rounded-lg bg-surface-subtle hover:bg-surface-hover border border-line text-muted hover:text-ink transition-colors flex items-center justify-center cursor-pointer"
              title="Notifications"
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-bold bg-[#C8223A] text-white flex items-center justify-center shadow-xs tabular-nums">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>
          )}

          {/* Compact User Avatar Menu */}
          <div className="relative">
            <button
              id="user-profile-button"
              type="button"
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              disabled={isLoading}
              className="flex items-center gap-2 pl-1 pr-2 py-1 rounded-full bg-surface-subtle hover:bg-surface-hover border border-line transition-colors min-h-[36px] cursor-pointer"
              title="Account Profile"
            >
              <div className="w-7 h-7 rounded-full bg-surface border border-line flex items-center justify-center text-[11px] font-bold text-ink overflow-hidden shrink-0">
                {currentUser?.avatarUrl ? (
                  <img
                    src={currentUser.avatarUrl}
                    alt={currentUser.name}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  getInitials(currentUser?.name)
                )}
              </div>
              <span className="hidden sm:inline text-xs font-semibold text-ink truncate max-w-[110px]">
                {currentUser?.name || 'Account'}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-muted" />
            </button>

            {/* Desktop Popover Dropdown (sm+) */}
            {isMenuOpen && (
              <div
                id="user-profile-dropdown-desktop"
                className="hidden sm:block absolute right-0 top-full mt-2 w-72 z-50 rounded-2xl bg-surface shadow-2xl border border-line p-4 space-y-3"
              >
                <div className="flex items-center justify-between pb-2 border-b border-line">
                  <h4 className="font-semibold text-sm text-ink flex items-center gap-1.5">
                    <Shield className="w-4 h-4 text-accent" />
                    Account Profile
                  </h4>
                  <button
                    type="button"
                    onClick={() => setIsMenuOpen(false)}
                    className="text-xs text-muted hover:text-ink p-1 rounded-md cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-full bg-surface-subtle border border-line flex items-center justify-center text-sm font-bold text-ink overflow-hidden shrink-0">
                    {currentUser?.avatarUrl ? (
                      <img
                        src={currentUser.avatarUrl}
                        alt={currentUser.name}
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      getInitials(currentUser?.name)
                    )}
                  </div>
                  <div className="space-y-0.5 min-w-0 flex-1">
                    <div className="text-sm font-bold text-ink truncate">
                      {currentUser?.name}
                    </div>
                    <div className="text-xs text-muted truncate">
                      {currentUser?.email}
                    </div>
                    <span className={`inline-block text-[10px] px-2 py-0.5 rounded-full ${getRoleBadgeStyle()}`}>
                      {getRoleLabel()}
                    </span>
                  </div>
                </div>

                {!isSuperAdmin && company?.name && (
                  <div className="pt-2 border-t border-line text-xs text-muted flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-muted shrink-0" />
                    Company: <strong className="text-ink truncate">{company.name}</strong>
                  </div>
                )}

                <div className="pt-2 border-t border-line text-[11px] text-muted bg-surface-subtle p-2.5 rounded-xl space-y-1">
                  <div className="font-semibold text-ink flex items-center gap-1">
                    <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
                    Server-Enforced Access
                  </div>
                  <p className="text-[10px] text-muted leading-relaxed">
                    Role and permissions are verified by the server on every request.
                  </p>
                </div>

                {/* Navigation Links */}
                <div className="pt-2 border-t border-line space-y-1">
                  {isSuperAdmin ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setIsMenuOpen(false);
                          navigate('/super-admin/companies');
                        }}
                        className="w-full py-2 px-3 rounded-xl bg-surface-subtle hover:bg-surface-hover text-ink text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer"
                      >
                        <Building2 className="w-4 h-4 text-accent" />
                        Companies
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsMenuOpen(false);
                          navigate('/settings');
                        }}
                        className="w-full py-2 px-3 rounded-xl bg-surface-subtle hover:bg-surface-hover text-ink text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer"
                      >
                        <Settings className="w-4 h-4 text-muted" />
                        Settings &amp; Security
                      </button>
                    </>
                  ) : (
                    <>
                      {isEmployeeCornerEnabled && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsMenuOpen(false);
                            navigate('/employee-corner');
                          }}
                          className="w-full py-2 px-3 rounded-xl bg-surface-subtle hover:bg-surface-hover text-ink text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer"
                        >
                          <IdCard className="w-4 h-4 text-accent" />
                          Employee Corner
                        </button>
                      )}
                      {onOpenCalendar && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsMenuOpen(false);
                            onOpenCalendar();
                          }}
                          className="w-full py-2 px-3 rounded-xl bg-surface-subtle hover:bg-surface-hover text-ink text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer"
                        >
                          <Calendar className="w-4 h-4 text-muted" />
                          Calendar
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setIsMenuOpen(false);
                          navigate('/profile');
                        }}
                        className="w-full py-2 px-3 rounded-xl bg-surface-subtle hover:bg-surface-hover text-ink text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer"
                      >
                        <User className="w-4 h-4 text-accent" />
                        Account Profile
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsMenuOpen(false);
                          navigate('/settings');
                        }}
                        className="w-full py-2 px-3 rounded-xl bg-surface-subtle hover:bg-surface-hover text-ink text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer"
                      >
                        <Settings className="w-4 h-4 text-muted" />
                        Settings &amp; Preferences
                      </button>
                      {!standalone && (
                        <div className="space-y-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              if (canPromptInstall) {
                                setIsMenuOpen(false);
                                void triggerInstall();
                              } else {
                                setShowInstallHelp((prev) => !prev);
                              }
                            }}
                            className="w-full py-2 px-3 rounded-xl bg-surface-subtle hover:bg-surface-hover text-ink text-xs font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer"
                          >
                            <span className="flex items-center gap-2">
                              <Download className="w-4 h-4 text-brand" />
                              Install App
                            </span>
                            {canPromptInstall && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-brand/15 text-brand">
                                Ready
                              </span>
                            )}
                          </button>
                          {showInstallHelp && !canPromptInstall && (
                            <p className="px-3 py-2 rounded-lg bg-surface-subtle border border-line text-[11px] text-muted leading-relaxed">
                              {iosSafari
                                ? 'In Safari, tap Share then "Add to Home Screen".'
                                : 'In Chrome or Edge, click the Install icon in the address bar, or open Menu (⋮) → Cast, save, and share → Install page as app.'}
                            </p>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>

                {!isSuperAdmin && hasPermission('add_user') && (
                  <button
                    id="desktop-open-user-mgmt-btn"
                    type="button"
                    onClick={() => {
                      setIsMenuOpen(false);
                      navigate('/users');
                    }}
                    className="w-full py-2.5 px-3 rounded-xl bg-success-soft hover:opacity-90 text-success text-xs font-semibold flex items-center justify-center gap-1.5 border border-success/30 transition-colors cursor-pointer"
                  >
                    <Users className="w-4 h-4" />
                    Users &amp; Roles
                  </button>
                )}

                <button
                  id="user-logout-btn-desktop"
                  type="button"
                  disabled={isLoggingOut}
                  onClick={async () => {
                    setIsMenuOpen(false);
                    await logout();
                    navigate('/login');
                  }}
                  className="w-full py-2.5 px-3 rounded-xl bg-danger-soft hover:opacity-90 text-danger text-xs font-semibold flex items-center justify-center gap-1.5 border border-danger/30 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isLoggingOut ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Signing out...
                    </>
                  ) : (
                    <>
                      <LogOut className="w-4 h-4" />
                      Sign Out
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Bottom Sheet rendered in Portal */}
      {isMenuOpen &&
        createPortal(
          <div className="sm:hidden fixed inset-0 z-[100] flex flex-col justify-end">
            <div
              className="fixed inset-0 bg-black/70 backdrop-blur-xs transition-opacity"
              onClick={() => setIsMenuOpen(false)}
            />

            <div
              id="user-profile-dropdown"
              className="relative z-10 w-full bg-surface rounded-t-3xl shadow-2xl border-t border-line p-5 pb-8 space-y-4 max-h-[85vh] overflow-y-auto"
            >
              <div className="w-12 h-1.5 rounded-full bg-line-strong mx-auto" />

              <div className="flex items-center justify-between pb-2 border-b border-line">
                <h4 className="font-semibold text-base text-ink flex items-center gap-2">
                  <Shield className="w-5 h-5 text-accent" />
                  Account Profile
                </h4>
                <button
                  type="button"
                  onClick={() => setIsMenuOpen(false)}
                  className="text-xs font-medium text-muted hover:text-ink p-1.5 rounded-lg bg-surface-subtle border border-line cursor-pointer flex items-center gap-1"
                >
                  <X className="w-4 h-4" />
                  Close
                </button>
              </div>

              <div className="flex items-center gap-3.5 pt-1">
                <div className="w-12 h-12 rounded-full bg-surface-subtle border border-line flex items-center justify-center text-sm font-bold text-ink overflow-hidden shrink-0">
                  {currentUser?.avatarUrl ? (
                    <img
                      src={currentUser.avatarUrl}
                      alt={currentUser.name}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    getInitials(currentUser?.name)
                  )}
                </div>
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="text-base font-bold text-ink truncate">
                    {currentUser?.name}
                  </div>
                  <div className="text-xs text-muted truncate">
                    {currentUser?.email}
                  </div>
                  <span className={`inline-block text-[11px] font-medium px-2.5 py-0.5 rounded-full ${getRoleBadgeStyle()}`}>
                    {getRoleLabel()}
                  </span>
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-line">
                {isSuperAdmin ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setIsMenuOpen(false);
                        navigate('/super-admin/companies');
                      }}
                      className="w-full py-2.5 px-3 rounded-xl bg-surface-subtle text-ink text-xs font-semibold flex items-center gap-2 border border-line"
                    >
                      <Building2 className="w-4 h-4 text-accent" />
                      Companies
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsMenuOpen(false);
                        navigate('/settings');
                      }}
                      className="w-full py-2.5 px-3 rounded-xl bg-surface-subtle text-ink text-xs font-semibold flex items-center gap-2 border border-line"
                    >
                      <Settings className="w-4 h-4 text-muted" />
                      Settings &amp; Security
                    </button>
                  </>
                ) : (
                  <>
                    {isEmployeeCornerEnabled && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsMenuOpen(false);
                          navigate('/employee-corner');
                        }}
                        className="w-full py-2.5 px-3 rounded-xl bg-surface-subtle text-ink text-xs font-semibold flex items-center gap-2 border border-line"
                      >
                        <IdCard className="w-4 h-4 text-accent" />
                        Employee Corner
                      </button>
                    )}
                    {onOpenCalendar && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsMenuOpen(false);
                          onOpenCalendar();
                        }}
                        className="w-full py-2.5 px-3 rounded-xl bg-surface-subtle text-ink text-xs font-semibold flex items-center gap-2 border border-line"
                      >
                        <Calendar className="w-4 h-4 text-muted" />
                        Calendar
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setIsMenuOpen(false);
                        navigate('/profile');
                      }}
                      className="w-full py-2.5 px-3 rounded-xl bg-surface-subtle text-ink text-xs font-semibold flex items-center gap-2 border border-line"
                    >
                      <User className="w-4 h-4 text-accent" />
                      Account Profile
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsMenuOpen(false);
                        navigate('/settings');
                      }}
                      className="w-full py-2.5 px-3 rounded-xl bg-surface-subtle text-ink text-xs font-semibold flex items-center gap-2 border border-line"
                    >
                      <Settings className="w-4 h-4 text-muted" />
                      Settings &amp; Preferences
                    </button>
                  </>
                )}
              </div>

              {!isSuperAdmin && hasPermission('add_user') && (
                <button
                  id="mobile-open-user-mgmt-btn"
                  type="button"
                  onClick={() => {
                    setIsMenuOpen(false);
                    navigate('/users');
                  }}
                  className="w-full py-3 px-4 rounded-xl bg-success-soft text-success text-xs font-semibold flex items-center justify-center gap-2 border border-success/30 cursor-pointer min-h-[44px]"
                >
                  <Users className="w-4 h-4" />
                  Users &amp; Roles
                </button>
              )}

              <button
                id="user-logout-btn"
                type="button"
                disabled={isLoggingOut}
                onClick={async () => {
                  setIsMenuOpen(false);
                  await logout();
                  navigate('/login');
                }}
                className="w-full py-3 px-4 rounded-xl bg-danger-soft text-danger text-sm font-bold flex items-center justify-center gap-2 border border-danger/30 cursor-pointer min-h-[44px] disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isLoggingOut ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Signing out...
                  </>
                ) : (
                  <>
                    <LogOut className="w-4 h-4" />
                    Sign Out
                  </>
                )}
              </button>
            </div>
          </div>,
          document.body
        )}

      <UserManagementModal
        isOpen={isUserManagementOpen}
        onClose={() => setIsUserManagementOpen(false)}
      />
    </>
  );
};
