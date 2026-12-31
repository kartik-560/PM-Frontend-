import React, { useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useQuery, useMutation } from '@tanstack/react-query';
import {
  ArrowLeft,
  Shield,
  CheckCircle2,
  Clock,
  Mail,
  Phone,
  Building2,
  Calendar,
  AlertCircle,
  Plus,
  Loader2,
  Check,
  X,
  Info,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiFetch } from '../lib/api.ts';
import { queryClient } from '../lib/queryClient.ts';

interface PermissionItem {
  key: string;
  name: string;
  isEnabled: boolean;
  canToggle: boolean;
}

interface UserDetailData {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  role: string;
  roleId?: string | null;
  roleRank: number;
  department: string | null;
  managerId?: string | null;
  manager?: { id: string; name: string; email: string; role: string } | null;
  isSignupCompleted: boolean;
  createdAt?: string;
  updatedAt?: string;
  isUnrestricted: boolean;
  permissionState: {
    targetUserId: string;
    isUnrestricted: boolean;
    permissions: PermissionItem[];
  };
}

export const UserDetailView: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { currentUser, isUnrestricted } = useAuth();

  // Add module inline form state (unrestricted only)
  const [showAddModule, setShowAddModule] = useState(false);
  const [moduleName, setModuleName] = useState('');
  const [moduleKey, setModuleKey] = useState('');
  const [keyManuallyEdited, setKeyManuallyEdited] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);
  const [configSuccess, setConfigSuccess] = useState<string | null>(null);

  // Key currently mutating (for granular switch spinners)
  const [togglingKey, setTogglingKey] = useState<string | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);

  // Fetch target user details + permissionState
  const {
    data: user,
    isLoading,
    error,
    refetch,
  } = useQuery<UserDetailData>({
    queryKey: ['user-detail', currentUser?.id, id],
    queryFn: async ({ signal }) => {
      const res = await apiFetch(`/api/users/${id}`, { signal });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to load user details');
      }
      return data;
    },
    enabled: Boolean(currentUser?.id && id),
    staleTime: 10_000,
  });

  // Toggle single permission mutation with optimistic cache update
  const toggleMutation = useMutation({
    mutationFn: async ({ key, isEnabled }: { key: string; isEnabled: boolean }) => {
      const res = await apiFetch(`/api/permissions/users/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, isEnabled }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update permission');
      }
      return data;
    },
    onMutate: async ({ key, isEnabled }) => {
      setTogglingKey(key);
      setMutationError(null);

      // Cancel outgoing refetches
      await queryClient.cancelQueries({ queryKey: ['user-detail', currentUser?.id, id] });

      // Snapshot previous value
      const previous = queryClient.getQueryData<UserDetailData>(['user-detail', currentUser?.id, id]);

      // Optimistically update cache
      if (previous) {
        queryClient.setQueryData<UserDetailData>(['user-detail', currentUser?.id, id], {
          ...previous,
          permissionState: {
            ...previous.permissionState,
            permissions: (previous.permissionState?.permissions || []).map((p) =>
              p.key === key ? { ...p, isEnabled } : p
            ),
          },
        });
      }

      return { previous };
    },
    onError: (err: any, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(['user-detail', currentUser?.id, id], context.previous);
      }
      setMutationError(err.message || 'Permission update failed');
    },
    onSuccess: (updatedState) => {
      if (user) {
        queryClient.setQueryData<UserDetailData>(['user-detail', currentUser?.id, id], {
          ...user,
          permissionState: updatedState,
        });
      }
    },
    onSettled: () => {
      setTogglingKey(null);
    },
  });

  // Create configuration module mutation (restricted to unrestricted users)
  const addModuleMutation = useMutation({
    mutationFn: async ({ name, key }: { name: string; key: string }) => {
      const res = await apiFetch('/api/permissions/configurations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, key }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to create configuration');
      }
      return data;
    },
    onSuccess: (created) => {
      setConfigSuccess(`Module "${created.name}" created successfully.`);
      setModuleName('');
      setModuleKey('');
      setKeyManuallyEdited(false);
      setConfigError(null);
      // Invalidate target user details to pull in the new configuration
      queryClient.invalidateQueries({ queryKey: ['user-detail', currentUser?.id, id] });
      setTimeout(() => {
        setShowAddModule(false);
        setConfigSuccess(null);
      }, 2000);
    },
    onError: (err: any) => {
      setConfigError(err.message || 'Failed to create module');
    },
  });

  const handleModuleNameChange = (val: string) => {
    setModuleName(val);
    if (!keyManuallyEdited) {
      const slug = val
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
      setModuleKey(slug);
    }
  };

  const handleAddModuleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setConfigError(null);
    setConfigSuccess(null);

    const cleanName = moduleName.trim();
    const cleanKey = moduleKey.trim().toLowerCase();

    if (!cleanName || cleanName.length > 100) {
      setConfigError('Module name must be between 1 and 100 characters.');
      return;
    }

    const keyRegex = /^[a-z][a-z0-9_]{1,63}$/;
    if (!keyRegex.test(cleanKey)) {
      setConfigError('Key must be 2–64 characters, start with a letter, and contain only lowercase letters, digits, or underscores.');
      return;
    }

    addModuleMutation.mutate({ name: cleanName, key: cleanKey });
  };

  const isSelf = currentUser?.id === user?.id;

  return (
    <div className="space-y-4 sm:space-y-6 max-w-5xl mx-auto pb-12">
      {/* Top Bar Navigation */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <Link
          to="/users"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted hover:text-accent transition-colors py-1 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Users</span>
        </Link>
      </div>

      {/* Loading State: Inline Skeleton */}
      {isLoading && (
        <div className="space-y-4 animate-pulse">
          <div className="p-6 rounded-2xl bg-surface-subtle border border-line space-y-4">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-full bg-[#E5DDCF]" />
              <div className="space-y-2 flex-1">
                <div className="h-5 bg-[#E5DDCF] rounded-md w-1/3" />
                <div className="h-4 bg-[#E5DDCF] rounded-md w-1/4" />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-4 border-t border-line">
              <div className="h-10 bg-[#E5DDCF] rounded-xl" />
              <div className="h-10 bg-[#E5DDCF] rounded-xl" />
              <div className="h-10 bg-[#E5DDCF] rounded-xl" />
              <div className="h-10 bg-[#E5DDCF] rounded-xl" />
            </div>
          </div>

          <div className="p-6 rounded-2xl bg-surface-subtle border border-line space-y-3">
            <div className="h-5 bg-[#E5DDCF] rounded-md w-1/4" />
            <div className="h-16 bg-[#E5DDCF] rounded-xl" />
            <div className="h-16 bg-[#E5DDCF] rounded-xl" />
          </div>
        </div>
      )}

      {/* Error / Unauthorized State */}
      {error && !isLoading && (
        <div className="p-6 sm:p-8 rounded-2xl bg-white border border-[#FEE2E2] shadow-xs text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-[#FEE2E2] text-[#DC2626] flex items-center justify-center mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-ink">Unable to Load User Profile</h2>
          <p className="text-xs text-muted max-w-md mx-auto">
            {(error as Error).message || 'You may not have sufficient hierarchy permissions to view this user profile.'}
          </p>
          <div className="pt-2">
            <button
              onClick={() => navigate('/users')}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-brand text-white hover:bg-brand-hover transition-all cursor-pointer shadow-2xs"
            >
              Return to User Management
            </button>
          </div>
        </div>
      )}

      {/* User Detail Content */}
      {user && !isLoading && (
        <div className="space-y-4 sm:space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left (lg:col-span-4): Sticky User Identity & Reporting Hierarchy */}
            <aside className="lg:col-span-4 lg:sticky lg:top-4 crest-surface rounded-xl overflow-hidden">
              <div
                className="h-1.5 w-full"
                style={{
                  background: 'linear-gradient(90deg, #4B0E3A 0%, #A8245B 50%, #D49446 100%)',
                }}
              />
              <div className="p-5 space-y-5">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-14 h-14 rounded-2xl p-[1.5px] bg-gradient-to-br from-[#A8245B] via-[#D84326] to-[#D49446] shrink-0">
                    <div className="w-full h-full rounded-[14px] bg-surface-subtle flex items-center justify-center text-base font-bold text-ink">
                      {user.name
                        .split(' ')
                        .map((n) => n[0])
                        .slice(0, 2)
                        .join('')
                        .toUpperCase()}
                    </div>
                  </div>
                  <div className="min-w-0 space-y-1">
                    <h1 className="text-base sm:text-lg font-bold text-ink truncate">{user.name}</h1>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${user.isUnrestricted || user.roleRank === 1
                          ? 'bg-accent-soft text-brand border-brand/35'
                          : user.roleRank <= 2
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            : 'bg-surface-subtle text-muted border-line'
                          }`}
                      >
                        {user.role} (Rank {user.roleRank})
                      </span>
                      {user.isSignupCompleted ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                          <CheckCircle2 className="w-3 h-3" />
                          Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                          <Clock className="w-3 h-3" />
                          Pending
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Reporting Hierarchy */}
                <div className="p-3.5 rounded-xl bg-surface-subtle/70 border border-line space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-muted">
                    Reporting Hierarchy
                  </div>
                  <div className="text-xs text-ink">
                    {user.manager ? (
                      <span>
                        Reports to <strong className="text-ink">{user.manager.name}</strong>{' '}
                        <span className="text-muted">({user.manager.role})</span>
                      </span>
                    ) : (
                      <span className="text-muted italic">Top-Level / Executive</span>
                    )}
                  </div>
                </div>

                {/* Profile Metadata */}
                <div className="space-y-2.5 pt-1 border-t border-line">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-muted flex items-center gap-1.5">
                      <Mail className="w-3.5 h-3.5 text-accent" /> Email
                    </span>
                    <span className="font-medium text-ink truncate max-w-[180px]">{user.email}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-muted flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-accent" /> Phone
                    </span>
                    <span className="font-medium text-ink tabular-nums">
                      {user.phone ? `+91 ${user.phone}` : 'Not registered'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-muted flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-accent" /> Department
                    </span>
                    <span className="font-medium text-ink">{user.department || 'Operations'}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-muted flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-accent" /> Joined
                    </span>
                    <span className="font-medium text-ink tabular-nums">
                      {user.createdAt
                        ? new Date(user.createdAt).toLocaleDateString('en-GB', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })
                        : 'N/A'}
                    </span>
                  </div>
                </div>
              </div>
            </aside>

            {/* Right (lg:col-span-8): Module-Grouped Permissions Matrix */}
            <div className="lg:col-span-8 space-y-4">
              <div className="crest-surface rounded-xl p-5 flex items-center justify-between gap-3 flex-wrap">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <Shield className="w-4 h-4 text-accent" />
                    <h2 className="text-sm sm:text-base font-bold text-ink">
                      Module-Grouped Permissions Matrix
                    </h2>
                  </div>
                  <p className="text-xs text-muted">
                    Operational privileges and action access grouped by workspace module.
                  </p>
                </div>

                {isUnrestricted && (
                  <button
                    onClick={() => {
                      setShowAddModule(!showAddModule);
                      setConfigError(null);
                      setConfigSuccess(null);
                    }}
                    className="px-3 py-1.5 rounded-xl border border-line bg-surface-subtle hover:bg-surface-hover text-ink text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-accent" />
                    <span>Add Module</span>
                  </button>
                )}
              </div>

              {mutationError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{mutationError}</span>
                </div>
              )}

              {isUnrestricted && showAddModule && (
                <form
                  onSubmit={handleAddModuleSubmit}
                  className="crest-surface p-5 rounded-xl space-y-3.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-ink flex items-center gap-1.5">
                      <Shield className="w-3.5 h-3.5 text-accent" />
                      Register New Permission Module
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAddModule(false)}
                      className="text-muted hover:text-ink p-1 rounded-lg transition-colors cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-muted mb-1">
                        Module Display Name <span className="text-accent">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. Export Reports"
                        maxLength={100}
                        value={moduleName}
                        onChange={(e) => handleModuleNameChange(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-line bg-surface-subtle text-xs text-ink placeholder:text-muted/60 focus:outline-hidden focus:border-brand"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-muted mb-1">
                        Module Key <span className="text-accent">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. export_reports"
                        value={moduleKey}
                        onChange={(e) => {
                          setKeyManuallyEdited(true);
                          setModuleKey(e.target.value.toLowerCase());
                        }}
                        className="w-full px-3 py-2 rounded-xl border border-line bg-surface-subtle text-xs font-mono text-ink placeholder:text-muted/60 focus:outline-hidden focus:border-brand"
                      />
                    </div>
                  </div>

                  {configError && (
                    <div className="text-[11px] text-rose-400 font-medium flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{configError}</span>
                    </div>
                  )}

                  {configSuccess && (
                    <div className="text-[11px] text-emerald-400 font-medium flex items-center gap-1">
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>{configSuccess}</span>
                    </div>
                  )}

                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setShowAddModule(false)}
                      className="px-3 py-1.5 rounded-lg border border-line bg-surface-subtle text-xs font-semibold text-muted hover:text-ink transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={addModuleMutation.isPending}
                      className="crest-btn-primary px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      {addModuleMutation.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>Save Module</span>
                    </button>
                  </div>
                </form>
              )}

              {user.isUnrestricted ? (
                <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300 flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
                  <span className="font-medium">
                    Unrestricted Access &mdash; This role automatically bypasses permission checks and possesses full operational authority across all current and future modules.
                  </span>
                </div>
              ) : isSelf ? (
                <div className="p-3.5 rounded-xl bg-surface-subtle border border-line text-xs text-muted flex items-center gap-2">
                  <Info className="w-4 h-4 shrink-0 text-accent" />
                  <span>You cannot modify your own permissions.</span>
                </div>
              ) : null}

              {(!user.permissionState?.permissions || user.permissionState.permissions.length === 0) &&
                !user.isUnrestricted ? (
                <div className="crest-surface py-10 text-center text-xs text-muted rounded-xl border border-dashed border-line">
                  No permission modules configured yet.
                  {isUnrestricted && (
                    <div className="mt-1 text-accent font-semibold">
                      Click &ldquo;+ Add Module&rdquo; above to register your first permission key.
                    </div>
                  )}
                </div>
              ) : !user.isUnrestricted ? (
                <div className="space-y-4">
                  {(() => {
                    const grouped: Record<string, PermissionItem[]> = {
                      'Projects & Execution': [],
                      'Issues, Risks & Governance': [],
                      'Team & Administration': [],
                      'Custom & Other Modules': [],
                    };
                    for (const item of user.permissionState.permissions) {
                      const k = item.key.toLowerCase();
                      if (k.includes('project') || k.includes('task') || k.includes('phase') || k.includes('calendar')) {
                        grouped['Projects & Execution'].push(item);
                      } else if (k.includes('issue') || k.includes('risk') || k.includes('budget') || k.includes('approval') || k.includes('baseline')) {
                        grouped['Issues, Risks & Governance'].push(item);
                      } else if (k.includes('user') || k.includes('role') || k.includes('permission') || k.includes('leave') || k.includes('workload') || k.includes('company_reminder')) {
                        grouped['Team & Administration'].push(item);
                      } else {
                        grouped['Custom & Other Modules'].push(item);
                      }
                    }

                    return Object.entries(grouped)
                      .filter(([, items]) => items.length > 0)
                      .map(([groupName, items]) => (
                        <div key={groupName} className="crest-surface rounded-xl overflow-hidden">
                          <div className="px-4 py-3 bg-surface-subtle/80 border-b border-line flex items-center justify-between">
                            <span className="text-xs font-bold uppercase tracking-wider text-ink">
                              {groupName}
                            </span>
                            <span className="text-[11px] text-muted tabular-nums">
                              {items.filter((i) => i.isEnabled).length} / {items.length} enabled
                            </span>
                          </div>
                          <div className="divide-y divide-line">
                            {items.map((item) => {
                              const isMutatingThis = togglingKey === item.key;
                              const isDisabled = !item.canToggle || isSelf || toggleMutation.isPending;

                              return (
                                <div
                                  key={item.key}
                                  className="px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-surface-hover/40 transition-colors"
                                >
                                  <div className="space-y-0.5 min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className="text-xs sm:text-sm font-semibold text-ink">
                                        {item.name}
                                      </span>
                                      <code className="text-[10px] font-mono bg-surface-subtle text-muted px-1.5 py-0.5 rounded border border-line">
                                        {item.key}
                                      </code>
                                    </div>
                                    <p className="text-[11px] text-muted">
                                      {item.key === 'add_project_member' && (
                                        <span className="block text-muted mb-0.5">
                                          Can add active users to projects they belong to (add-only)
                                        </span>
                                      )}
                                      {item.key === 'assign_general_tasks' && (
                                        <span className="block text-muted mb-0.5">
                                          Allows creating and assigning standalone general tasks to any company member.
                                        </span>
                                      )}
                                      {item.key === 'view_all_general_tasks' && (
                                        <span className="block text-muted mb-0.5">
                                          Allows viewing, filtering, grouping, and managing team general tasks across the company.
                                        </span>
                                      )}
                                      {item.key === 'add_same_rank_user' && (
                                        <span className="block text-muted mb-0.5">
                                          Allows pre-registering and bulk-importing new users at your own role rank (add-only; cannot edit, delete, change roles, or modify permissions of same-rank users).
                                        </span>
                                      )}
                                      {item.key === 'manage_company_reminders' && (
                                        <span className="block text-muted mb-0.5">
                                          Allows creating, editing, pausing, and testing scheduled broadcast reminders for company members.
                                        </span>
                                      )}
                                      {item.isEnabled
                                        ? 'Enabled for this user'
                                        : 'Disabled (cannot perform this action)'}
                                      {!item.canToggle && !isSelf && (
                                        <span className="text-accent ml-1.5 font-medium">
                                          (Insufficient privileges to grant/revoke)
                                        </span>
                                      )}
                                    </p>
                                  </div>

                                  <div className="shrink-0 flex items-center gap-2">
                                    {isMutatingThis && (
                                      <Loader2 className="w-3.5 h-3.5 text-accent animate-spin" />
                                    )}
                                    <button
                                      type="button"
                                      role="switch"
                                      aria-checked={item.isEnabled}
                                      disabled={isDisabled}
                                      title={
                                        isSelf
                                          ? 'You cannot modify your own permissions'
                                          : !item.canToggle
                                            ? 'You do not hold this permission to grant or revoke it'
                                            : item.isEnabled
                                              ? 'Click to revoke'
                                              : 'Click to grant'
                                      }
                                      onClick={() => {
                                        if (!isDisabled) {
                                          toggleMutation.mutate({
                                            key: item.key,
                                            isEnabled: !item.isEnabled,
                                          });
                                        }
                                      }}
                                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border transition-colors duration-200 ease-in-out focus:outline-hidden ${item.isEnabled
                                        ? 'bg-brand border-[#C22B69]'
                                        : 'bg-surface-subtle border-line'
                                        } ${isDisabled ? 'opacity-50 cursor-not-allowed' : ''}`}
                                    >
                                      <span
                                        aria-hidden="true"
                                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${item.isEnabled ? 'translate-x-5' : 'translate-x-0'
                                          }`}
                                      />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ));
                  })()}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
