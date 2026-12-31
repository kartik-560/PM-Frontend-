import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { CompanySummary, User } from '../types.ts';
import { apiFetch, clearAuthToken, setAuthToken } from '../lib/api.ts';
import { disconnectSocket, getSocket } from '../lib/socket.ts';
import { queryClient } from '../lib/queryClient.ts';
import { invalidateUserQueries } from '../lib/queries.ts';
import {
  cleanupDesktopPushOnLogout,
  getDesktopPushState,
  isDesktopPushSupported,
} from '../services/pushService.ts';

function clearTenantStorage() {
  if (typeof window === 'undefined') return;
  try {
    const keysToClear = ['ff_signup_email', 'ff_signup_phone', 'ff_signup_name', 'ff_email_verified'];
    for (const k of keysToClear) {
      window.sessionStorage.removeItem(k);
    }
    const lsKeys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && (k.startsWith('ff_') || k.startsWith('pm_') || k.startsWith('tenant_'))) {
        lsKeys.push(k);
      }
    }
    for (const k of lsKeys) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // Ignore storage errors
  }
}

interface AuthContextType {
  currentUser: User | null;
  directory: User[];
  isLoading: boolean;
  isInitialLoading: boolean;
  isLoggingOut: boolean;
  authNotice: string | null;
  clearAuthNotice: () => void;
  login: (credentials: {
    identifier?: string;
    email?: string;
    phone?: string;
    userId?: string;
    password?: string;
  }) => Promise<{ success: boolean; error?: string }>;
  sendVerificationCode: (data: { email: string; phone: string }) => Promise<{ success: boolean; error?: string; devCode?: string; message?: string; isEmailVerified?: boolean; alreadyVerified?: boolean }>;
  verifyEmailOtp: (data: { email: string; phone?: string; code: string }) => Promise<{ success: boolean; error?: string; message?: string; isEmailVerified?: boolean; remainingAttempts?: number }>;
  resendVerificationCode: (data: { email: string; phone?: string }) => Promise<{ success: boolean; error?: string; devCode?: string; message?: string; remainingSeconds?: number }>;
  signup: (data: { email: string; phone: string; password: string; confirmPassword?: string; code?: string; name?: string }) => Promise<{ success: boolean; error?: string }>;
  forgotPassword: (data: { identifier: string }) => Promise<{ success: boolean; error?: string; devCode?: string; message?: string }>;
  resetPassword: (data: { identifier: string; code: string; newPassword: string; confirmPassword?: string }) => Promise<{ success: boolean; error?: string; message?: string }>;
  preRegisterUser: (data: { name: string; email: string; phone: string; department?: string; role?: string; roleId?: string; managerId?: string; portalUrl?: string }) => Promise<{ success: boolean; error?: string; user?: User }>;
  updateProfile: (data: { name: string; email?: string; phone?: string; department?: string }) => Promise<{ success: boolean; error?: string; user?: User }>;
  logout: () => Promise<void>;
  switchUser: (userId: string) => Promise<void>;
  refreshUser: () => Promise<void>;
  isSuperAdmin: boolean;
  companyId: number | null;
  company: CompanySummary | null;
  isExecutive: boolean;
  canManageUsers: boolean;
  roleRank: number;
  isCEO: boolean;
  isCTO: boolean;
  isProjectOwner: boolean;
  isEmployee: boolean;
  isUnrestricted: boolean;
  autoAddToProjects: boolean;
  permissions: string[];
  hasPermission: (key: string) => boolean;
  canAccessBudget: boolean;
  canManageOrgCalendar: boolean;
  canManageCompanyReminders: boolean;
  canAssignGeneralTasks: boolean;
  canManageAllGeneralTasks: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [directory, setDirectory] = useState<User[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const lastTenantIdentityRef = useRef<string | null>(null);

  const clearAuthNotice = useCallback(() => {
    setAuthNotice(null);
  }, []);

  const resetSessionState = useCallback((notice?: string) => {
    clearAuthToken();
    disconnectSocket();
    queryClient.clear();
    clearTenantStorage();
    lastTenantIdentityRef.current = null;
    setCurrentUser(null);
    setDirectory([]);
    if (notice) {
      setAuthNotice(notice);
    }
  }, []);

  const fetchSession = useCallback(async () => {
    try {
      const res = await apiFetch('/api/auth/me');
      if (res.ok) {
        const data = await res.json();
        if (data.token) {
          setAuthToken(data.token);
        }
        const user: User | null = data.currentUser || null;
        const identityKey = user ? `${user.id}:${user.companyId ?? 'superadmin'}` : null;
        if (lastTenantIdentityRef.current && identityKey && lastTenantIdentityRef.current !== identityKey) {
          queryClient.clear();
          clearTenantStorage();
        }
        lastTenantIdentityRef.current = identityKey;
        setCurrentUser(user);
        setDirectory(data.directory || []);
        if (user?.id && !user.isSuperAdmin) {
          getSocket(user.id);
          if (isDesktopPushSupported() && Notification.permission === 'granted') {
            void getDesktopPushState(user.id);
          }
        }
      } else if (res.status === 401) {
        resetSessionState();
      } else if (res.status === 403) {
        const errData = await res.json().catch(() => ({}));
        resetSessionState(
          errData?.error || 'Your company account is suspended. Contact platform support.'
        );
      }
    } catch (err) {
      console.error('Failed to load auth session:', err);
    } finally {
      setIsLoading(false);
      setIsInitialLoading(false);
    }
  }, [resetSessionState]);

  useEffect(() => {
    fetchSession();
  }, [fetchSession]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleSuspended = (event: Event) => {
      const customEvent = event as CustomEvent<{ message?: string }>;
      resetSessionState(
        customEvent.detail?.message ||
          'Your company account is suspended. Contact platform support.'
      );
    };
    window.addEventListener('ff:company-suspended', handleSuspended);
    return () => {
      window.removeEventListener('ff:company-suspended', handleSuspended);
    };
  }, [resetSessionState]);

  const login = async (credentials: {
    identifier?: string;
    email?: string;
    phone?: string;
    userId?: string;
    password?: string;
  }): Promise<{ success: boolean; error?: string }> => {
    try {
      const { userId: _ignoredUserId, ...safeCredentials } = credentials;
      const res = await apiFetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(safeCredentials),
      });
      const data = await res.json();
      if (!res.ok) {
        return { success: false, error: data.error || 'Authentication failed' };
      }
      setAuthNotice(null);
      if (data.token) {
        setAuthToken(data.token);
      }
      queryClient.clear();
      clearTenantStorage();
      const loggedInUser: User | null = data.user || null;
      lastTenantIdentityRef.current = loggedInUser
        ? `${loggedInUser.id}:${loggedInUser.companyId ?? 'superadmin'}`
        : null;
      setCurrentUser(loggedInUser);
      if (loggedInUser?.id && !loggedInUser.isSuperAdmin) {
        getSocket(loggedInUser.id);
      }
      await fetchSession();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Login failed' };
    }
  };

  const sendVerificationCode = async (data: {
    email: string;
    phone: string;
  }): Promise<{
    success: boolean;
    error?: string;
    devCode?: string;
    message?: string;
    isEmailVerified?: boolean;
    alreadyVerified?: boolean;
  }> => {
    try {
      const res = await apiFetch('/api/auth/register/send-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      const resData = await res.json();
      if (!res.ok) {
        return {
          success: false,
          error: resData.error || 'Failed to send verification code',
          isEmailVerified: resData.isEmailVerified || (resData.error && resData.error.toLowerCase().includes('already been verified')),
          alreadyVerified: resData.alreadyVerified || resData.isEmailVerified,
        };
      }
      return {
        success: true,
        devCode: resData.devCode,
        message: resData.message,
        isEmailVerified: resData.isEmailVerified,
        alreadyVerified: resData.alreadyVerified,
      };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error while sending verification code' };
    }
  };

  const verifyEmailOtp = async (data: {
    email: string;
    phone?: string;
    code: string;
  }): Promise<{
    success: boolean;
    error?: string;
    message?: string;
    isEmailVerified?: boolean;
    remainingAttempts?: number;
  }> => {
    try {
      const res = await apiFetch('/api/auth/register/verify-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      const resData = await res.json();
      if (!res.ok) {
        return {
          success: false,
          error: resData.error || 'Failed to verify verification code',
          remainingAttempts: resData.remainingAttempts,
        };
      }
      return {
        success: true,
        message: resData.message,
        isEmailVerified: resData.isEmailVerified,
      };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error while verifying code' };
    }
  };

  const resendVerificationCode = async (data: {
    email: string;
    phone?: string;
  }): Promise<{
    success: boolean;
    error?: string;
    devCode?: string;
    message?: string;
    remainingSeconds?: number;
  }> => {
    try {
      const res = await apiFetch('/api/auth/register/resend-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      const resData = await res.json();
      if (!res.ok) {
        return {
          success: false,
          error: resData.error || 'Failed to resend verification code',
          remainingSeconds: resData.remainingSeconds,
        };
      }
      return {
        success: true,
        devCode: resData.devCode,
        message: resData.message,
      };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error while resending code' };
    }
  };

  const signup = async (data: {
    email: string;
    phone: string;
    password: string;
    confirmPassword?: string;
    code?: string;
    name?: string;
  }): Promise<{ success: boolean; error?: string }> => {
    try {
      const res = await apiFetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      const resData = await res.json();
      if (!res.ok) {
        return { success: false, error: resData.error || 'Account creation failed' };
      }
      queryClient.clear();
      clearTenantStorage();
      if (resData.token) {
        setAuthToken(resData.token);
      }
      setCurrentUser(resData.user);
      await fetchSession();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Signup failed' };
    }
  };

  const forgotPassword = async (data: {
    identifier: string;
  }): Promise<{ success: boolean; error?: string; devCode?: string; message?: string }> => {
    try {
      const res = await apiFetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      const resData = await res.json();
      if (!res.ok) {
        return { success: false, error: resData.error || 'Password recovery request failed' };
      }
      return { success: true, devCode: resData.devCode, message: resData.message };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error' };
    }
  };

  const resetPassword = async (data: {
    identifier: string;
    code: string;
    newPassword: string;
    confirmPassword?: string;
  }): Promise<{ success: boolean; error?: string; message?: string }> => {
    try {
      const res = await apiFetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      const resData = await res.json();
      if (!res.ok) {
        return { success: false, error: resData.error || 'Password reset failed' };
      }
      return { success: true, message: resData.message };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error' };
    }
  };

  const preRegisterUser = async (data: {
    name: string;
    email: string;
    phone: string;
    department?: string;
    role?: string;
    roleId?: string;
    managerId?: string;
    portalUrl?: string;
  }): Promise<{ success: boolean; error?: string; user?: User }> => {
    try {
      const clientOrigin = typeof window !== 'undefined' ? window.location.origin : undefined;
      const res = await apiFetch('/api/users/pre-register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...data,
          portalUrl: data.portalUrl || clientOrigin,
        }),
      });
      const resData = await res.json();
      if (!res.ok) {
        return { success: false, error: resData.error || 'Failed to pre-register user' };
      }
      invalidateUserQueries(queryClient, currentUser?.id);
      return { success: true, user: resData.user };
    } catch (err: any) {
      return { success: false, error: err.message || 'Pre-registration failed' };
    }
  };

  const updateProfile = async (data: {
    name: string;
    email?: string;
    phone?: string;
    department?: string;
  }): Promise<{ success: boolean; error?: string; user?: User }> => {
    try {
      setIsLoading(true);
      const res = await apiFetch('/api/users/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      const resData = await res.json();
      if (!res.ok) {
        return { success: false, error: resData.error || 'Failed to update profile' };
      }
      if (resData.user) {
        setCurrentUser(resData.user);
      }
      // Re-fetch session so directory, top navigation and socket are kept in sync
      invalidateUserQueries(queryClient, currentUser?.id);
      await fetchSession();
      return { success: true, user: resData.user };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error updating profile' };
    } finally {
      setIsLoading(false);
    }
  };

  const logout = async (): Promise<void> => {
    try {
      setIsLoggingOut(true);
      setIsLoading(true);
      const endpoint = await cleanupDesktopPushOnLogout();
      await apiFetch('/api/auth/logout', {
        method: 'POST',
        headers: endpoint ? { 'Content-Type': 'application/json' } : undefined,
        body: endpoint ? JSON.stringify({ endpoint }) : undefined,
      });
    } catch (err) {
      console.error('Logout error:', err);
    } finally {
      resetSessionState();
      setIsLoading(false);
      setIsLoggingOut(false);
    }
  };

  const switchUser = async (_userId: string) => {
    await logout();
  };

  const refreshUser = async () => {
    await fetchSession();
  };

  const isSuperAdmin = Boolean(currentUser?.isSuperAdmin);
  const companyId = currentUser?.companyId ?? null;
  const company = currentUser?.company ?? null;
  const isExecutive = Boolean(currentUser?.isExecutive);
  const canManageUsers = Boolean(currentUser?.canManageUsers ?? isExecutive);
  const roleRank = currentUser?.roleRank ?? (isSuperAdmin ? 0 : isExecutive ? 1 : 3);
  const isCEO = isExecutive;
  const isCTO = !isSuperAdmin && roleRank <= 2;
  const isProjectOwner = isCTO;
  const isEmployee = !isSuperAdmin && roleRank >= 3;
  const isUnrestricted = Boolean(currentUser?.bypassPermissions);
  const autoAddToProjects = Boolean((currentUser as any)?.autoAddToProjects ?? (currentUser as any)?.roleDefinition?.autoAddToProjects);
  const permissions = currentUser?.permissions ?? [];
  const hasPermission = (key: string): boolean => {
    if (isSuperAdmin) return false;
    if (Boolean(currentUser?.bypassPermissions)) return true;
    return Boolean(currentUser?.permissions?.includes(key));
  };
  const canAccessBudget = Boolean(!isSuperAdmin && (isUnrestricted || isExecutive || roleRank <= 2 || hasPermission('view_budget')));
  const canManageOrgCalendar = Boolean(!isSuperAdmin && (isUnrestricted || isExecutive || hasPermission('manage_calendar')));
  const canManageCompanyReminders = Boolean(!isSuperAdmin && (isUnrestricted || isExecutive || roleRank <= 2 || hasPermission('manage_company_reminders')));
  const roleLower = String(currentUser?.role || '').trim().toLowerCase();
  const canAssignGeneralTasks = Boolean(
    !isSuperAdmin &&
      (Boolean((currentUser as any)?.canAssignGeneralTasks) ||
        isUnrestricted ||
        hasPermission('assign_general_tasks') ||
        isExecutive ||
        roleLower === 'ceo' ||
        roleLower === 'cto')
  );
  const canManageAllGeneralTasks = Boolean(
    !isSuperAdmin &&
      (Boolean((currentUser as any)?.canManageAllGeneralTasks) ||
        isUnrestricted ||
        isExecutive ||
        roleLower === 'ceo')
  );

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        directory,
        isLoading,
        isInitialLoading,
        isLoggingOut,
        authNotice,
        clearAuthNotice,
        login,
        sendVerificationCode,
        verifyEmailOtp,
        resendVerificationCode,
        signup,
        forgotPassword,
        resetPassword,
        preRegisterUser,
        updateProfile,
        logout,
        switchUser,
        refreshUser,
        isSuperAdmin,
        companyId,
        company,
        isExecutive,
        canManageUsers,
        roleRank,
        isCEO,
        isCTO,
        isProjectOwner,
        isEmployee,
        isUnrestricted,
        autoAddToProjects,
        permissions,
        hasPermission,
        canAccessBudget,
        canManageOrgCalendar,
        canManageCompanyReminders,
        canAssignGeneralTasks,
        canManageAllGeneralTasks,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
