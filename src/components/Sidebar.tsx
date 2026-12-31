import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Building2,
  Calendar,
  ClipboardList,
  FolderKanban,
  IdCard,
  LayoutDashboard,
  LogOut,
  Loader2,
  MessageSquare,
  Phone,
  Settings,
  Shield,
  StickyNote,
  User,
  Users,
  Activity,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';

interface SidebarProps {
  collapsed: boolean;
  alertsBadge?: number;
  criticalIssuesBadge?: number;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

interface SidebarNavItem {
  id: string;
  label: string;
  path: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
  badgeTone?: 'crimson' | 'accent';
  matchPrefix?: boolean;
}

interface SidebarGroup {
  title: string;
  items: SidebarNavItem[];
}

function getCompanyInitials(name?: string | null): string {
  if (!name) return 'PA';
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'PA';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

export const Sidebar: React.FC<SidebarProps> = ({
  collapsed,
  alertsBadge = 0,
  criticalIssuesBadge = 0,
  mobileOpen = false,
  onCloseMobile,
}) => {
  const { currentUser, isSuperAdmin, company, hasPermission, logout, isLoggingOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [hoverExpanded, setHoverExpanded] = useState(false);
  const isCollapsed = collapsed && !hoverExpanded;

  useEffect(() => {
    if (!mobileOpen) return;
    onCloseMobile?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile?.();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const isEmployeeCornerEnabled = Boolean(
    currentUser && !isSuperAdmin && company?.employeeCornerEnabled === true
  );

  const groups: SidebarGroup[] = isSuperAdmin
    ? [
        {
          title: 'Platform',
          items: [
            {
              id: 'companies',
              label: 'Companies',
              path: '/super-admin/companies',
              icon: Building2,
              matchPrefix: true,
            },
            {
              id: 'settings',
              label: 'Settings & Security',
              path: '/settings',
              icon: Settings,
            },
          ],
        },
      ]
    : [
        {
          title: 'Workspace',
          items: [
            {
              id: 'dashboard',
              label: 'Dashboard',
              path: '/dashboard',
              icon: LayoutDashboard,
              badge: alertsBadge > 0 ? alertsBadge : undefined,
              badgeTone: 'accent',
            },
            {
              id: 'projects',
              label: 'Projects',
              path: '/projects',
              icon: FolderKanban,
              matchPrefix: true,
            },
            {
              id: 'self-notes',
              label: 'Self Notes',
              path: '/self-notes',
              icon: StickyNote,
            },
            ...(isEmployeeCornerEnabled
              ? [
                  {
                    id: 'employee-corner',
                    label: 'Employee Corner',
                    path: '/employee-corner',
                    icon: IdCard,
                  },
                ]
              : []),
          ],
        },
        {
          title: 'Operations',
          items: [
            {
              id: 'general-tasks',
              label: 'General Tasks',
              path: '/general-tasks',
              icon: ClipboardList,
            },
            {
              id: 'issues',
              label: 'Issues',
              path: '/issues',
              icon: AlertCircle,
              badge: criticalIssuesBadge > 0 ? criticalIssuesBadge : undefined,
              badgeTone: 'crimson',
            },
            {
              id: 'workload',
              label: 'Workload & Leave',
              path: '/workload',
              icon: Activity,
            },
            {
              id: 'calendar',
              label: 'Calendar',
              path: '/calendar',
              icon: Calendar,
            },
            {
              id: 'chat',
              label: 'Chat',
              path: '/chat',
              icon: MessageSquare,
            },
            {
              id: 'calls',
              label: 'Calls',
              path: '/calls',
              icon: Phone,
            },
          ],
        },
        ...(hasPermission('add_user')
          ? [
              {
                title: 'Administration',
                items: [
                  {
                    id: 'users',
                    label: 'Users & Roles',
                    path: '/users',
                    icon: Users,
                    matchPrefix: true,
                  },
                ],
              },
            ]
          : []),
      ];

  const isItemActive = (item: SidebarNavItem): boolean => {
    if (item.path === '/dashboard' && (location.pathname === '/' || location.pathname === '/alerts')) {
      return true;
    }
    if (item.matchPrefix) {
      return location.pathname === item.path || location.pathname.startsWith(`${item.path}/`);
    }
    return location.pathname === item.path;
  };

  const userInitials = getCompanyInitials(currentUser?.name);

  const handleNavigate = (path: string, isDrawer: boolean) => {
    navigate(path);
    if (isDrawer) onCloseMobile?.();
  };

  const renderSidebarBody = (isDrawer: boolean) => {
    const collapsedState = isDrawer ? false : isCollapsed;

    return (
      <>
        {/* Top Identity Zone */}
        <div
          className={`h-14 border-b border-line flex items-center shrink-0 transition-colors ${
            collapsedState ? 'justify-center px-2' : 'px-4 gap-3 justify-between'
          }`}
        >
          <div
            onClick={() => handleNavigate(isSuperAdmin ? '/super-admin/companies' : '/dashboard', isDrawer)}
            className={`flex items-center min-w-0 flex-1 cursor-pointer hover:opacity-90 ${
              collapsedState ? 'justify-center' : 'gap-3'
            }`}
            title={isSuperAdmin ? 'Platform SuperAdmin' : company?.name || 'Workspace'}
          >
            <div className="w-9 h-9 rounded-xl p-[1.5px] bg-gradient-to-br from-[#A8245B] to-[#D49446] shrink-0 shadow-xs">
              <div className="w-full h-full rounded-[10px] bg-surface flex items-center justify-center overflow-hidden">
                {isSuperAdmin ? (
                  <Shield className="w-4 h-4 text-accent" />
                ) : company?.logoUrl ? (
                  <img
                    src={company.logoUrl}
                    alt={company.name}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="font-display text-xs font-bold text-ink">
                    {getCompanyInitials(company?.name)}
                  </span>
                )}
              </div>
            </div>

            {!collapsedState && (
              <div className="min-w-0 flex-1">
                {isSuperAdmin ? (
                  <div className="space-y-0.5">
                    <div className="font-display text-sm font-bold text-ink truncate">
                      PugArch
                    </div>
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-accent-soft text-accent border border-accent-border uppercase tracking-wider">
                      SuperAdmin
                    </span>
                  </div>
                ) : (
                  <div className="space-y-0.5">
                    <div className="font-display text-sm font-bold text-ink truncate">
                      {company?.name || 'Workspace'}
                    </div>
                    <div className="text-[10px] text-muted uppercase tracking-wider font-semibold">
                      Operations Portal
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {isDrawer && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              className="p-2 rounded-lg text-muted hover:text-ink hover:bg-surface-hover cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Middle Scrollable Nav Zone */}
        <nav className="flex-1 overflow-y-auto px-2.5 py-4 space-y-5">
          {groups.map((group, groupIdx) => (
            <div key={group.title}>
              {!collapsedState ? (
                <div className="px-2.5 mb-1.5 text-[10px] font-bold uppercase tracking-wider text-muted">
                  {group.title}
                </div>
              ) : (
                groupIdx > 0 && <div className="border-t border-line/80 mx-2 mb-2.5" />
              )}

              <div className="space-y-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = isItemActive(item);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNavigate(item.path, isDrawer)}
                      title={collapsedState ? item.label : undefined}
                      className={`relative w-full flex items-center rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                        collapsedState ? 'justify-center px-0 py-2.5' : 'gap-3 px-3 py-2.5'
                      } ${
                        active
                          ? 'bg-accent-soft text-ink'
                          : 'text-muted hover:text-ink hover:bg-surface-hover'
                      }`}
                    >
                      {active && (
                        <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-gradient-to-b from-[#A8245B] to-[#D49446]" />
                      )}

                      <div className="relative shrink-0">
                        <Icon
                          className={`w-4 h-4 ${
                            active ? 'text-accent' : 'text-current'
                          }`}
                        />
                        {collapsedState && item.badge !== undefined && (
                          <span
                            className={`absolute -top-1.5 -right-1.5 min-w-[14px] h-3.5 px-1 rounded-full text-[9px] font-bold flex items-center justify-center ${
                              item.badgeTone === 'crimson'
                                ? 'bg-[#C8223A] text-white'
                                : 'bg-brand text-white'
                            }`}
                          >
                            {item.badge > 99 ? '99+' : item.badge}
                          </span>
                        )}
                      </div>

                      {!collapsedState && (
                        <>
                          <span className="truncate flex-1 text-left">{item.label}</span>
                          {item.badge !== undefined && (
                            <span
                              className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                                item.badgeTone === 'crimson'
                                  ? 'bg-[#C8223A] text-white'
                                  : 'bg-brand text-white'
                              }`}
                            >
                              {item.badge > 99 ? '99+' : item.badge}
                            </span>
                          )}
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Bottom Account Dock */}
        <div className="border-t border-line p-3 shrink-0">
          {collapsedState ? (
            <div className="flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={() => handleNavigate(isSuperAdmin ? '/settings' : '/profile', isDrawer)}
                title={`${currentUser?.name || 'Account'} (${currentUser?.role || ''})`}
                className="w-9 h-9 rounded-xl bg-surface-subtle hover:bg-surface-hover border border-line flex items-center justify-center text-xs font-bold text-ink cursor-pointer"
              >
                {currentUser?.avatarUrl ? (
                  <img
                    src={currentUser.avatarUrl}
                    alt={currentUser.name}
                    className="w-full h-full rounded-xl object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  userInitials
                )}
              </button>
              <button
                type="button"
                disabled={isLoggingOut}
                onClick={async () => {
                  await logout();
                  handleNavigate('/login', isDrawer);
                }}
                title="Sign Out"
                aria-label="Sign Out"
                className="w-9 h-9 rounded-xl bg-surface-subtle hover:bg-surface-hover border border-line flex items-center justify-center text-muted hover:text-[#C8223A] cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isLoggingOut ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <LogOut className="w-4 h-4" />
                )}
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => handleNavigate(isSuperAdmin ? '/settings' : '/profile', isDrawer)}
                className="flex items-center gap-2.5 min-w-0 flex-1 text-left p-1.5 -m-1.5 rounded-xl hover:bg-surface-hover transition-colors cursor-pointer"
              >
                <div className="w-8 h-8 rounded-xl bg-surface-subtle border border-line flex items-center justify-center text-xs font-bold text-ink shrink-0 overflow-hidden">
                  {currentUser?.avatarUrl ? (
                    <img
                      src={currentUser.avatarUrl}
                      alt={currentUser.name}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    userInitials
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-ink truncate">
                    {currentUser?.name || 'User'}
                  </div>
                  <div className="text-[10px] text-muted truncate">
                    {currentUser?.role || ''}
                  </div>
                </div>
              </button>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => handleNavigate('/settings', isDrawer)}
                  title="Settings & Security"
                  aria-label="Settings & Security"
                  className="p-2 rounded-lg text-muted hover:text-ink hover:bg-surface-hover cursor-pointer transition-colors"
                >
                  {isSuperAdmin ? (
                    <Settings className="w-4 h-4" />
                  ) : (
                    <User className="w-4 h-4" />
                  )}
                </button>
                <button
                  type="button"
                  disabled={isLoggingOut}
                  onClick={async () => {
                    await logout();
                    handleNavigate('/login', isDrawer);
                  }}
                  title="Sign Out"
                  aria-label="Sign Out"
                  className="p-2 rounded-lg text-muted hover:text-[#C8223A] hover:bg-surface-hover cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isLoggingOut ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <LogOut className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      </>
    );
  };

  return (
    <>
      <aside
        aria-label="Primary Sidebar"
        onMouseEnter={() => {
          if (collapsed) setHoverExpanded(true);
        }}
        onMouseLeave={() => setHoverExpanded(false)}
        className={`hidden lg:flex flex-col shrink-0 bg-surface border-r border-line transition-all duration-200 select-none ${
          isCollapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        {renderSidebarBody(false)}
      </aside>

      {mobileOpen &&
        createPortal(
          <div className="lg:hidden fixed inset-0 z-[90] flex">
            <div
              className="fixed inset-0 bg-black/60 backdrop-blur-xs"
              onClick={onCloseMobile}
              aria-hidden="true"
            />
            <aside
              aria-label="Mobile Navigation Drawer"
              className="relative z-10 w-72 max-w-[85vw] h-full bg-surface border-r border-line flex flex-col shadow-2xl select-none"
            >
              {renderSidebarBody(true)}
            </aside>
          </div>,
          document.body
        )}
    </>
  );
};
