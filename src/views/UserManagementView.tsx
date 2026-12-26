import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, useLocation, useParams } from 'react-router-dom';
import {
  Users,
  UserPlus,
  Search,
  CheckCircle2,
  Clock,
  Phone,
  Mail,
  Building2,
  Shield,
  AlertCircle,
  ArrowLeft,
  ChevronRight,
  Filter,
  Network,
  Edit2,
  Trash2,
  Plus,
  ArrowUpDown,
  ChevronDown,
  X,
  RotateCcw,
  Loader2,
  Upload,
  Send,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { RoleDefinition, User } from '../types.ts';
import { useUsersManagementQuery, useUsersSummaryQuery, useUsersListQuery, useRolesQuery, invalidateUserQueries } from '../lib/queries.ts';
import { queryClient } from '../lib/queryClient.ts';
import { useDebounce } from '../lib/useDebounce.ts';
import { BulkUserUploadModal } from '../components/BulkUserUploadModal.tsx';
import { SoftSelect } from '../components/SoftSelect.tsx';

interface ManagedUser {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  role: string;
  roleId?: string | null;
  roleRank?: number;
  isExecutive?: boolean;
  canManageUsers?: boolean;
  managerId?: string | null;
  manager?: { id: string; name: string; role: string } | null;
  roleDefinition?: { id: string; name: string; rank: number; isExecutive: boolean; canManageUsers: boolean } | null;
  department?: string | null;
  avatarUrl?: string | null;
  isSignupCompleted: boolean;
  createdAt?: string;
  deletedAt?: string | null;
  deletedById?: string | null;
  deletedBy?: { id: string; name: string } | null;
}

export const UserManagementView: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { id: routeUserId } = useParams<{ id: string }>();
  const { currentUser, company, directory = [], preRegisterUser, isExecutive, canManageUsers, isUnrestricted, roleRank: currentUserRank, hasPermission } = useAuth();
  const canAddUsers = Boolean(isUnrestricted || hasPermission('add_user'));
  const canAddSameRank = Boolean(
    isUnrestricted || (currentUserRank ?? 999) <= 1 || hasPermission('add_same_rank_user')
  );
  const isCEOUser = Boolean(isUnrestricted || isExecutive);

  // Determine active tab based on route pathname
  const isCreateRoute = location.pathname === '/users/register';
  const isPendingRoute = location.pathname === '/users/pending';
  const isHierarchyRoute = location.pathname === '/users/hierarchy' && isCEOUser;

  const [activeTab, setActiveTab] = useState<'list' | 'create' | 'hierarchy'>(
    isCreateRoute ? 'create' : isHierarchyRoute ? 'hierarchy' : 'list'
  );
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'completed' | 'deleted'>(
    isPendingRoute ? 'pending' : 'all'
  );
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [directoryStatusFilter, setDirectoryStatusFilter] = useState<'all' | 'active' | 'pending'>('all');

  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebounce(searchQuery, 300);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const { data: summaryData } = useUsersSummaryQuery(currentUser?.id);
  const { data: usersData = [], isLoading: usersLoading, error: usersErr } = useUsersManagementQuery(
    currentUser?.id,
    {
      search: debouncedSearch,
      status: statusFilter !== 'all' ? statusFilter : undefined,
    }
  );
  const { data: rolesData = [], isLoading: rolesLoading } = useRolesQuery(currentUser?.id, false);
  const { data: allActiveUsers = [] } = useUsersListQuery(currentUser?.id);

  const users = usersData as ManagedUser[];
  const roles = useMemo(
    () => (rolesData as RoleDefinition[]).filter((r) => !r.isSuperAdmin),
    [rolesData]
  );
  // Strictly below rank for management/filtering/editing (for rank > 1)
  const assignableRoles = useMemo(
    () =>
      roles.filter((r) => {
        if (!r.isActive) return false;
        if (isUnrestricted || (currentUserRank ?? 999) <= 1) {
          return r.rank >= (currentUserRank ?? 1);
        }
        return r.rank > (currentUserRank ?? 999) && !r.bypassPermissions;
      }),
    [roles, isUnrestricted, currentUserRank]
  );

  // Roles allowed for Pre-Register / Bulk Import (includes same rank when add_same_rank_user is held)
  const preRegisterRoles = useMemo(
    () =>
      roles.filter((r) => {
        if (!r.isActive) return false;
        if (isUnrestricted || (currentUserRank ?? 999) <= 1) {
          return r.rank >= (currentUserRank ?? 1);
        }
        if (canAddSameRank) {
          return r.rank >= (currentUserRank ?? 999) && !r.bypassPermissions;
        }
        return r.rank > (currentUserRank ?? 999) && !r.bypassPermissions;
      }),
    [roles, isUnrestricted, currentUserRank, canAddSameRank]
  );
  const loading = usersLoading || rolesLoading;
  const [mutationError, setMutationError] = useState<string | null>(null);
  const error = mutationError || (usersErr ? (usersErr as Error).message : null);

  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearch, statusFilter]);
  const [selectedUserDetail, setSelectedUserDetail] = useState<ManagedUser | null>(null);

  // Pre-registration form state
  const [formName, setFormName] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formDept, setFormDept] = useState('Operations');
  const [formRoleId, setFormRoleId] = useState<string>('');
  const [formManagerId, setFormManagerId] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Role Management State
  const [showRoleModal, setShowRoleModal] = useState(false);
  const [editingRoleId, setEditingRoleId] = useState<string | null>(null);
  const [roleFormName, setRoleFormName] = useState('');
  const [roleFormRank, setRoleFormRank] = useState<number>(3);
  const [roleFormIsExecutive, setRoleFormIsExecutive] = useState(false);
  const [roleFormCanManageUsers, setRoleFormCanManageUsers] = useState(false);
  const [roleFormBypassPermissions, setRoleFormBypassPermissions] = useState(false);
  const [roleFormAutoAddToProjects, setRoleFormAutoAddToProjects] = useState(false);
  const [roleFormIsActive, setRoleFormIsActive] = useState(true);
  const [roleSubmitting, setRoleSubmitting] = useState(false);
  const [roleFeedback, setRoleFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [roleListError, setRoleListError] = useState<string | null>(null);

  // User Reassignment Modal State
  const [reassignUser, setReassignUser] = useState<ManagedUser | null>(null);
  const [reassignRoleId, setReassignRoleId] = useState<string>('');
  const [reassignManagerId, setReassignManagerId] = useState<string>('');
  const [reassignSubmitting, setReassignSubmitting] = useState(false);
  const [reassignFeedback, setReassignFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Soft Delete, Restore, Bulk Upload & Resend Invite State
  const [deleteTargetUser, setDeleteTargetUser] = useState<ManagedUser | null>(null);
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [restoringUserId, setRestoringUserId] = useState<string | null>(null);
  const [showBulkUploadModal, setShowBulkUploadModal] = useState(false);
  const [resendingUserId, setResendingUserId] = useState<string | null>(null);
  const [resettingOtpUserId, setResettingOtpUserId] = useState<string | null>(null);
  const [resendSuccess, setResendSuccess] = useState<string | null>(null);

  const canModifyTargetUser = (targetUser: ManagedUser): boolean => {
    if (!canManageUsers || targetUser.id === currentUser?.id) return false;
    if (isUnrestricted) return true;
    const targetRank = targetUser.roleDefinition?.rank ?? targetUser.roleRank ?? 999;
    const myRank = currentUserRank ?? 999;
    return myRank < targetRank;
  };

  // Full list of completed users who can serve as reporting managers (independent of current tab's statusFilter)
  const eligibleManagers = useMemo(() => {
    const list = (allActiveUsers.length > 0 ? allActiveUsers : directory) as User[];
    return list.filter((u) => {
      if (u.isSignupCompleted === false) return false;
      const targetRoleId = reassignUser ? reassignRoleId : formRoleId;
      const targetRole = roles.find((r) => r.id === targetRoleId);
      if (targetRole?.rank !== undefined) {
        const mgrRank = u.roleDefinition?.rank ?? u.roleRank ?? 3;
        return mgrRank < targetRole.rank;
      }
      return true;
    });
  }, [allActiveUsers, directory, reassignUser, reassignRoleId, formRoleId, roles]);

  const fetchUsersAndRoles = async () => {
    invalidateUserQueries(queryClient, currentUser?.id);
  };

  useEffect(() => {
    if (preRegisterRoles.length > 0 && !preRegisterRoles.some((r) => r.id === formRoleId)) {
      const defaultRole =
        preRegisterRoles.find((r) => !r.isExecutive && !r.canManageUsers) ||
        preRegisterRoles[preRegisterRoles.length - 1];
      setFormRoleId(defaultRole.id);
    } else if (preRegisterRoles.length === 0 && formRoleId) {
      setFormRoleId('');
    }
  }, [preRegisterRoles, formRoleId]);

  // Sync tab and filter when route changes
  useEffect(() => {
    if (location.pathname === '/users/register') {
      setActiveTab('create');
    } else if (location.pathname === '/users/hierarchy') {
      if (isCEOUser) {
        setActiveTab('hierarchy');
      } else {
        navigate('/users', { replace: true });
        setActiveTab('list');
      }
    } else {
      setActiveTab('list');
      if (location.pathname === '/users/pending') {
        setStatusFilter('pending');
      } else if (location.pathname === '/users') {
        setStatusFilter('all');
      }
    }
  }, [location.pathname]);

  // Check if route has :id
  useEffect(() => {
    if (routeUserId && users.length > 0) {
      const match = users.find((u) => u.id === routeUserId);
      if (match) {
        setSelectedUserDetail(match);
      }
    }
  }, [routeUserId, users]);

  const handlePreRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    if (!formName.trim() || !formEmail.trim() || !formPhone.trim()) {
      setFormError('Please fill in Full Name, Email, and Phone Number.');
      return;
    }

    const cleanPhone = formPhone.replace(/\D/g, '');
    if (cleanPhone.length !== 10) {
      setFormError('Please enter a valid 10-digit mobile phone number (numbers only, no symbols or country code).');
      return;
    }

    setSubmitting(true);
    try {
      const selectedRole = preRegisterRoles.find((r) => r.id === formRoleId) || roles.find((r) => r.id === formRoleId);
      const res = await preRegisterUser({
        name: formName.trim(),
        email: formEmail.trim(),
        phone: cleanPhone,
        department: formDept.trim(),
        role: selectedRole?.name || 'Team Member',
        roleId: formRoleId || undefined,
        managerId: formManagerId || undefined,
      });

      if (!res.success) {
        setFormError(res.error || 'Pre-registration failed');
      } else {
        setFormSuccess(
          `User "${formName}" was successfully pre-registered. They can now complete signup using their email and phone.`
        );
        setFormName('');
        setFormEmail('');
        setFormPhone('');
        await fetchUsersAndRoles();
      }
    } catch (err: any) {
      setFormError(err.message || 'Failed to pre-register user');
    } finally {
      setSubmitting(false);
    }
  };

  // Open Role Modal for Create or Edit
  const openCreateRole = () => {
    setEditingRoleId(null);
    setRoleFormName('');
    const maxRank = roles.reduce((max, r) => Math.max(max, r.rank), 0);
    setRoleFormRank(maxRank + 1);
    setRoleFormIsExecutive(false);
    setRoleFormCanManageUsers(false);
    setRoleFormBypassPermissions(false);
    setRoleFormAutoAddToProjects(false);
    setRoleFormIsActive(true);
    setRoleFeedback(null);
    setShowRoleModal(true);
  };

  const openEditRole = (role: RoleDefinition) => {
    setEditingRoleId(role.id);
    setRoleFormName(role.name);
    setRoleFormRank(role.rank);
    setRoleFormIsExecutive(role.isExecutive);
    setRoleFormCanManageUsers(role.canManageUsers);
    setRoleFormBypassPermissions(Boolean(role.bypassPermissions));
    setRoleFormAutoAddToProjects(Boolean(role.autoAddToProjects));
    setRoleFormIsActive(role.isActive);
    setRoleFeedback(null);
    setShowRoleModal(true);
  };

  const handleSaveRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleFormName.trim()) {
      setRoleFeedback({ type: 'error', message: 'Role name is required.' });
      return;
    }

    setRoleSubmitting(true);
    setRoleFeedback(null);
    try {
      if (editingRoleId) {
        // Update existing role
        const res = await apiFetch(`/api/roles/${editingRoleId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: roleFormName.trim(),
            rank: Number(roleFormRank),
            isExecutive: roleFormIsExecutive,
            canManageUsers: roleFormCanManageUsers,
            bypassPermissions: roleFormBypassPermissions,
            autoAddToProjects: roleFormAutoAddToProjects,
            isActive: roleFormIsActive,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to update role');
        setRoleFeedback({ type: 'success', message: `Role "${data.name}" updated successfully.` });
      } else {
        // Create new role
        const res = await apiFetch('/api/roles', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: roleFormName.trim(),
            rank: Number(roleFormRank),
            isExecutive: roleFormIsExecutive,
            canManageUsers: roleFormCanManageUsers,
            bypassPermissions: roleFormBypassPermissions,
            autoAddToProjects: roleFormAutoAddToProjects,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to create role');
        setRoleFeedback({ type: 'success', message: `Role "${data.name}" created successfully.` });
      }
      await fetchUsersAndRoles();
      setTimeout(() => setShowRoleModal(false), 800);
    } catch (err: any) {
      setRoleFeedback({ type: 'error', message: err.message || 'Operation failed' });
    } finally {
      setRoleSubmitting(false);
    }
  };

  const handleDeleteRole = async (role: RoleDefinition) => {
    if (role.isSystemRole) return;
    setRoleListError(null);
    if (!window.confirm(`Are you sure you want to remove role "${role.name}"?`)) {
      return;
    }
    try {
      const res = await apiFetch(`/api/roles/${role.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to remove role');
      await fetchUsersAndRoles();
    } catch (err: any) {
      setRoleListError(err.message || 'Failed to delete role');
    }
  };

  // Open Reassign Modal for User
  const openReassignUser = (user: ManagedUser) => {
    setReassignUser(user);
    setReassignRoleId(user.roleId || (roles.find((r) => r.name === user.role)?.id || ''));
    setReassignManagerId(user.managerId || '');
    setReassignFeedback(null);
  };

  const handleSaveReassignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reassignUser) return;

    setReassignSubmitting(true);
    setReassignFeedback(null);
    try {
      // 1. Update role if changed
      if (reassignRoleId) {
        const roleRes = await apiFetch(`/api/users/${reassignUser.id}/role`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ roleId: reassignRoleId }),
        });
        const roleData = await roleRes.json();
        if (!roleRes.ok) throw new Error(roleData.error || 'Failed to update user role');
      }

      // 2. Update manager
      const mgrRes = await apiFetch(`/api/users/${reassignUser.id}/manager`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ managerId: reassignManagerId || null }),
      });
      const mgrData = await mgrRes.json();
      if (!mgrRes.ok) throw new Error(mgrData.error || 'Failed to update reporting manager');

      setReassignFeedback({ type: 'success', message: 'User role and reporting manager successfully updated.' });
      await fetchUsersAndRoles();
      setTimeout(() => setReassignUser(null), 800);
    } catch (err: any) {
      setReassignFeedback({ type: 'error', message: err.message || 'Reassignment failed' });
    } finally {
      setReassignSubmitting(false);
    }
  };

  const handleConfirmDeleteUser = async () => {
    if (!deleteTargetUser) return;
    setDeleteSubmitting(true);
    setDeleteError(null);
    try {
      const res = await apiFetch(`/api/users/${deleteTargetUser.id}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDeleteError(data.error || 'Failed to delete user');
        return;
      }
      setDeleteTargetUser(null);
      setDeleteError(null);
      setMutationError(null);
      invalidateUserQueries(queryClient, currentUser?.id);
    } catch (err: any) {
      setDeleteError(err?.message || 'Failed to delete user');
    } finally {
      setDeleteSubmitting(false);
    }
  };

  const handleRestoreUser = async (user: ManagedUser) => {
    setRestoringUserId(user.id);
    setMutationError(null);
    try {
      const res = await apiFetch(`/api/users/${user.id}/restore`, {
        method: 'PATCH',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMutationError(data.error || 'Failed to restore user');
        return;
      }
      invalidateUserQueries(queryClient, currentUser?.id);
    } catch (err: any) {
      setMutationError(err?.message || 'Failed to restore user');
    } finally {
      setRestoringUserId(null);
    }
  };

  const handleResendInvite = async (user: ManagedUser) => {
    setResendingUserId(user.id);
    setMutationError(null);
    setResendSuccess(null);
    try {
      const res = await apiFetch(`/api/users/${user.id}/resend-invite`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ portalUrl: window.location.origin }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMutationError(data.error || 'Failed to resend invitation email');
        return;
      }
      setResendSuccess(`Invitation resent to ${user.email} (verification limit reset)`);
    } catch (err: any) {
      setMutationError(err?.message || 'Failed to resend invitation email');
    } finally {
      setResendingUserId(null);
    }
  };

  const handleResetOtpLimit = async (user: ManagedUser) => {
    setResettingOtpUserId(user.id);
    setMutationError(null);
    setResendSuccess(null);
    try {
      const res = await apiFetch(`/api/users/${user.id}/reset-otp-limit`, {
        method: 'POST',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMutationError(data.error || 'Failed to reset verification limit');
        return;
      }
      setResendSuccess(`Verification OTP limit reset for ${user.email}`);
    } catch (err: any) {
      setMutationError(err?.message || 'Failed to reset verification limit');
    } finally {
      setResettingOtpUserId(null);
    }
  };

  const availableRoleOptions = useMemo(() => {
    const names = new Set<string>();
    preRegisterRoles.forEach((r) => {
      if (r.name) names.add(r.name);
    });
    users.forEach((u) => {
      const rName = u.roleDefinition?.name || u.role;
      if (rName) names.add(rName);
    });
    return Array.from(names);
  }, [preRegisterRoles, users]);

  const filteredUsers = users.filter((u) => {
    const matchesSearch =
      u.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (u.phone && u.phone.includes(searchQuery)) ||
      (u.department && u.department.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (u.role && u.role.toLowerCase().includes(searchQuery.toLowerCase()));

    if (!matchesSearch) return false;

    if (roleFilter !== 'ALL') {
      const userRoleName = u.roleDefinition?.name || u.role;
      if (userRoleName !== roleFilter) return false;
    }

    if (statusFilter === 'deleted') return Boolean(u.deletedAt);
    if (statusFilter === 'pending') return !u.isSignupCompleted;
    if (statusFilter === 'completed') return u.isSignupCompleted;
    if (statusFilter === 'all') {
      if (directoryStatusFilter === 'active') return u.isSignupCompleted;
      if (directoryStatusFilter === 'pending') return !u.isSignupCompleted;
    }
    return true;
  });

  const totalPages = Math.ceil(filteredUsers.length / pageSize) || 1;
  const paginatedUsers = filteredUsers.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const pendingCount = users.filter((u) => !u.isSignupCompleted).length;

  const activeSeatCount =
    (summaryData as any)?.seatCapacity?.used ?? summaryData?.totalUsers ?? users.length;
  const maxSeats =
    (summaryData as any)?.seatCapacity?.max ??
    summaryData?.maxUsers ??
    ((company as any)?.maxUsers as number | null | undefined);
  const seatUsagePct = maxSeats && maxSeats > 0 ? Math.min(100, Math.round((activeSeatCount / maxSeats) * 100)) : null;

  return (
    <div className="space-y-6">
      {/* Top Header & Seat Capacity Meter */}
      <div className="crest-surface rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => navigate('/dashboard')}
              className="p-2 rounded-lg bg-surface-subtle border border-line text-muted hover:text-ink hover:bg-surface-hover transition-colors cursor-pointer shrink-0"
              title="Back to Dashboard"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-muted mb-0.5">
                <span className="truncate">{company?.name || 'Organization'}</span>
                <ChevronRight className="w-3 h-3 text-muted shrink-0" />
                <span className="font-semibold text-ink">Team &amp; Access Control</span>
              </div>
              <h1 className="text-xl sm:text-2xl font-bold text-ink tracking-tight">
                Directory &amp; Roles
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {/* Seat Capacity Meter */}
            <div
              title="Total company seats used across all roles"
              className="px-3.5 py-2 rounded-xl bg-surface-subtle border border-line min-w-[180px] space-y-1.5"
            >
              <div className="flex items-center justify-between text-[11px] tabular-nums">
                <span className="font-semibold text-muted">Seat Capacity</span>
                <span className="font-bold text-ink">
                  {activeSeatCount} / {maxSeats != null ? maxSeats : '∞'}
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-surface overflow-hidden border border-line/70">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${seatUsagePct ?? 35}%`,
                    background:
                      seatUsagePct !== null && seatUsagePct >= 90
                        ? '#C8223A'
                        : 'linear-gradient(90deg, #A8245B 0%, #D49446 100%)',
                  }}
                />
              </div>
            </div>

            {canAddUsers && (
              <button
                id="btn-bulk-upload-users"
                type="button"
                onClick={() => setShowBulkUploadModal(true)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer bg-surface-subtle hover:bg-surface-hover text-ink border border-line"
              >
                <Upload className="w-3.5 h-3.5 text-accent" />
                Bulk Import
              </button>
            )}

            <button
              id="tab-btn-users-register"
              onClick={() => {
                navigate('/users/register');
                setActiveTab('create');
              }}
              className="crest-btn-primary px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Pre-Register User
            </button>
          </div>
        </div>

        {/* Clean Underline Tabs */}
        <div className="flex items-center gap-1 border-t border-line pt-3 overflow-x-auto no-scrollbar">
          <button
            id="tab-btn-users-list"
            onClick={() => {
              navigate('/users');
              setActiveTab('list');
              setStatusFilter('all');
            }}
            className={`px-3.5 py-2 text-xs font-semibold border-b-2 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'list' && statusFilter === 'all'
                ? 'border-[#A8245B] text-ink'
                : 'border-transparent text-muted hover:text-ink'
            }`}
          >
            <Users className="w-3.5 h-3.5 text-accent" />
            Active Users ({summaryData?.totalUsers ?? users.length})
          </button>

          <button
            id="tab-btn-users-pending"
            onClick={() => {
              navigate('/users/pending');
              setActiveTab('list');
              setStatusFilter('pending');
            }}
            className={`px-3.5 py-2 text-xs font-semibold border-b-2 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'list' && statusFilter === 'pending'
                ? 'border-[#D49446] text-ink'
                : 'border-transparent text-muted hover:text-ink'
            }`}
          >
            <Clock className="w-3.5 h-3.5 text-[#D49446]" />
            Pending ({summaryData?.pendingUsers ?? pendingCount})
          </button>

          {canManageUsers && (
            <button
              id="tab-btn-users-deleted"
              onClick={() => {
                navigate('/users');
                setActiveTab('list');
                setStatusFilter('deleted');
              }}
              className={`px-3.5 py-2 text-xs font-semibold border-b-2 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'list' && statusFilter === 'deleted'
                  ? 'border-rose-500 text-ink'
                  : 'border-transparent text-muted hover:text-ink'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5 text-rose-400" />
              Deleted Users ({summaryData?.deletedUsers ?? 0})
            </button>
          )}

          {isCEOUser && (
            <button
              id="tab-btn-users-hierarchy"
              onClick={() => {
                navigate('/users/hierarchy');
                setActiveTab('hierarchy');
              }}
              className={`px-3.5 py-2 text-xs font-semibold border-b-2 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'hierarchy'
                  ? 'border-[#A8245B] text-ink'
                  : 'border-transparent text-muted hover:text-ink'
              }`}
            >
              <Network className="w-3.5 h-3.5 text-accent" />
              Roles ({roles.length})
            </button>
          )}
        </div>
      </div>

      {/* Main Content Area */}
      <div className="crest-surface rounded-xl overflow-hidden">
        {activeTab === 'list' ? (
          /* USER DIRECTORY TAB */
          <div className="p-4 sm:p-6 space-y-4">
            {/* Search and Stats */}
            <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3.5 top-3 text-muted" />
                <input
                  type="text"
                  placeholder="Search by name, email, phone, role, or department..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-9 py-2.5 rounded-xl border border-line-strong bg-surface text-xs text-ink placeholder-muted focus:outline-hidden focus:border-accent"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3 top-3 text-muted hover:text-ink cursor-pointer"
                    title="Clear search"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2.5 flex-wrap">
                {statusFilter === 'all' && (
                  <div className="flex items-center gap-1 p-1 rounded-lg bg-surface-subtle border border-line">
                    {[
                      { key: 'all', label: 'All' },
                      { key: 'active', label: 'Active' },
                      { key: 'pending', label: 'Pending' },
                    ].map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => {
                          setDirectoryStatusFilter(opt.key as 'all' | 'active' | 'pending');
                          setCurrentPage(1);
                        }}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                          directoryStatusFilter === opt.key
                            ? 'bg-brand text-white shadow-2xs'
                            : 'text-muted hover:text-ink'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}

                <SoftSelect
                  aria-label="Filter by role"
                  value={roleFilter}
                  onChange={(val) => {
                    setRoleFilter(val);
                    setCurrentPage(1);
                  }}
                  options={[
                    { value: 'ALL', label: 'All Roles' },
                    ...availableRoleOptions.map((roleName) => ({
                      value: roleName,
                      label: roleName,
                    })),
                  ]}
                />

                <SoftSelect
                  aria-label="Users per page"
                  value={String(pageSize)}
                  onChange={(val) => {
                    setPageSize(Number(val));
                    setCurrentPage(1);
                  }}
                  options={[
                    { value: '10', label: '10 / page' },
                    { value: '20', label: '20 / page' },
                    { value: '50', label: '50 / page' },
                  ]}
                />

                <span className="text-xs font-semibold text-muted whitespace-nowrap tabular-nums">
                  Showing {filteredUsers.length} of {users.length} members
                </span>
              </div>
            </div>

            {resendSuccess && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{resendSuccess}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setResendSuccess(null)}
                  className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {loading ? (
              <div className="py-12 text-center text-xs text-muted">Loading organizational directory...</div>
            ) : error ? (
              <div className="p-4 rounded-xl bg-[#FEE2E2] border border-[#FECACA] text-xs text-[#991B1B] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            ) : filteredUsers.length === 0 ? (
              <div className="py-12 text-center text-xs text-muted bg-surface-subtle rounded-2xl border border-dashed border-line-strong">
                {statusFilter === 'deleted' && !searchQuery
                  ? 'No deleted users'
                  : 'No members found matching your search.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {paginatedUsers.map((u) => {
                  const roleRank = u.roleDefinition?.rank ?? u.roleRank ?? 3;
                  const isExec = u.roleDefinition?.isExecutive ?? Boolean(u.isExecutive);

                  return (
                    <div
                      key={u.id}
                      onClick={() => navigate(`/users/${u.id}`)}
                      className="p-4 rounded-2xl border border-line bg-surface-subtle hover:border-accent hover:shadow-xs transition-all flex flex-col justify-between gap-3 shadow-2xs cursor-pointer group"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={
                                u.avatarUrl ||
                                `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(u.name)}`
                              }
                              alt={u.name}
                              className="w-10 h-10 rounded-full border border-line-strong shrink-0 object-cover"
                            />
                            <div className="min-w-0">
                              <h4 className="text-xs font-bold text-ink truncate">{u.name}</h4>
                              <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                                <span
                                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                    isExec
                                      ? 'bg-accent-soft text-brand-hover border border-accent-border'
                                      : roleRank <= 2
                                      ? 'bg-[#EBF2EB] text-[#2D5A34] border border-[#C6DEC7]'
                                      : 'bg-surface-hover text-[#554E45] border border-line-strong'
                                  }`}
                                >
                                  {u.roleDefinition?.name || u.role} (Rank {roleRank})
                                </span>
                              </div>
                            </div>
                          </div>

                          {u.deletedAt ? (
                            <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#FEE2E2] text-[#991B1B] border border-[#FECACA]">
                              <Trash2 className="w-3 h-3" />
                              Deleted
                            </span>
                          ) : u.isSignupCompleted ? (
                            <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#E6F4EA] text-[#137333] border border-[#C6DEC7]">
                              <CheckCircle2 className="w-3 h-3" />
                              Active
                            </span>
                          ) : (
                            <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A]">
                              <Clock className="w-3 h-3" />
                              Pending
                            </span>
                          )}
                        </div>

                        {/* Reporting line */}
                        <div className="text-[11px] text-muted bg-surface px-2.5 py-1.5 rounded-xl border border-line">
                          <span className="font-semibold text-ink">Reports to: </span>
                          {u.manager ? (
                            <span>
                              {u.manager.name} ({u.manager.role})
                            </span>
                          ) : (
                            <span className="italic text-muted">Top-Level / Executive</span>
                          )}
                        </div>

                        <div className="space-y-1 text-[11px] text-muted pt-1">
                          <div className="flex items-center gap-1.5 truncate">
                            <Mail className="w-3.5 h-3.5 text-muted shrink-0" />
                            <span className="truncate">{u.email}</span>
                          </div>
                          <div className="flex items-center gap-1.5 truncate">
                            <Phone className="w-3.5 h-3.5 text-muted shrink-0" />
                            <span>{u.phone || 'No phone registered'}</span>
                          </div>
                          {u.department && (
                            <div className="flex items-center gap-1.5 truncate">
                              <Building2 className="w-3.5 h-3.5 text-muted shrink-0" />
                              <span>{u.department}</span>
                            </div>
                          )}
                          {u.deletedAt && (
                            <div className="mt-1.5 pt-1.5 border-t border-line text-[10px] text-[#991B1B] space-y-0.5">
                              <div>
                                Deleted on {new Date(u.deletedAt).toLocaleString()}
                              </div>
                              {u.deletedBy?.name && (
                                <div>Deleted by {u.deletedBy.name}</div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Card action buttons */}
                      {u.deletedAt ? (
                        canModifyTargetUser(u) && (
                          <div className="pt-2 border-t border-line flex justify-end">
                            <button
                              type="button"
                              disabled={restoringUserId === u.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRestoreUser(u);
                              }}
                              className="px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-[#2D5A34] hover:bg-[#234729] text-white transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-1"
                            >
                              {restoringUserId === u.id ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <RotateCcw className="w-3 h-3" />
                              )}
                              {restoringUserId === u.id ? 'Restoring...' : 'Restore User'}
                            </button>
                          </div>
                        )
                      ) : (
                        (canManageUsers || canModifyTargetUser(u)) && (
                          <div className="pt-2 border-t border-line flex items-center justify-end gap-2 flex-wrap">
                            {!u.isSignupCompleted && canAddUsers && canModifyTargetUser(u) && (
                              <>
                                <button
                                  type="button"
                                  disabled={resendingUserId === u.id || resettingOtpUserId === u.id}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleResendInvite(u);
                                  }}
                                  className="px-2.5 py-1 text-[11px] font-medium rounded-lg bg-surface hover:bg-surface-hover text-ink border border-line transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-1"
                                >
                                  {resendingUserId === u.id ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <Send className="w-3 h-3 text-accent" />
                                  )}
                                  {resendingUserId === u.id ? 'Sending...' : 'Resend Invite'}
                                </button>
                                <button
                                  type="button"
                                  disabled={resettingOtpUserId === u.id || resendingUserId === u.id}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleResetOtpLimit(u);
                                  }}
                                  title="Reset 5-attempt verification OTP limit"
                                  className="px-2.5 py-1 text-[11px] font-medium rounded-lg bg-surface hover:bg-surface-hover text-ink border border-line transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-1"
                                >
                                  {resettingOtpUserId === u.id ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <RotateCcw className="w-3 h-3 text-accent" />
                                  )}
                                  {resettingOtpUserId === u.id ? 'Resetting...' : 'Reset OTP Limit'}
                                </button>
                              </>
                            )}
                            {canModifyTargetUser(u) && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDeleteError(null);
                                  setDeleteTargetUser(u);
                                }}
                                className="px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-surface border border-[#FECACA] hover:bg-[#FEE2E2] text-[#991B1B] transition-colors cursor-pointer flex items-center gap-1"
                              >
                                <Trash2 className="w-3 h-3" />
                                Delete
                              </button>
                            )}
                            {canManageUsers && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openReassignUser(u);
                                }}
                                className="px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-surface border border-line-strong hover:border-accent text-muted hover:text-accent transition-colors cursor-pointer flex items-center gap-1"
                              >
                                <ArrowUpDown className="w-3 h-3" />
                                Assign Role &amp; Manager
                              </button>
                            )}
                          </div>
                        )
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {filteredUsers.length > pageSize && (
              <div className="flex items-center justify-between pt-4 border-t border-line text-xs text-muted">
                <div>
                  Page <span className="font-semibold text-ink">{currentPage}</span> of{' '}
                  <span className="font-semibold text-ink">{totalPages}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    disabled={currentPage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1.5 rounded-lg border border-line-strong bg-surface hover:bg-surface-subtle disabled:opacity-40 disabled:cursor-not-allowed font-medium text-ink cursor-pointer transition-colors"
                  >
                    Previous
                  </button>
                  <button
                    disabled={currentPage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    className="px-3 py-1.5 rounded-lg border border-line-strong bg-surface hover:bg-surface-subtle disabled:opacity-40 disabled:cursor-not-allowed font-medium text-ink cursor-pointer transition-colors"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : activeTab === 'hierarchy' && isCEOUser ? (
          /* HIERARCHY & ROLES TAB */
          <div className="p-4 sm:p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-line">
              <div>
                <h2 className="text-base font-bold text-ink">
                  Company Roles &mdash; {company?.name || 'Organization'}
                </h2>
                <p className="text-xs text-muted mt-0.5">
                  Roles configured here apply strictly to {company?.name || 'your company'} and govern hierarchy scopes and visibility.
                </p>
              </div>

              {canManageUsers && (
                <button
                  onClick={openCreateRole}
                  className="crest-btn-primary px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
                >
                  <Plus className="w-3.5 h-3.5" />
                  + Create New Role
                </button>
              )}
            </div>

            {/* Visual Hierarchy Tiers */}
            <div className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted">
                Configured Role Levels
              </h3>
              {roleListError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700 flex items-center justify-between gap-2">
                  <span>{roleListError}</span>
                  <button
                    type="button"
                    onClick={() => setRoleListError(null)}
                    className="text-red-700 hover:text-red-900 font-bold cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              )}
              <div className="grid grid-cols-1 gap-3">
                {roles
                  .slice()
                  .sort((a, b) => a.rank - b.rank)
                  .map((r) => {
                    const assignedUsers = users.filter((u) => u.roleDefinition?.id === r.id || u.role === r.name);
                    return (
                      <div
                        key={r.id}
                        className="p-4 rounded-2xl border border-line bg-surface-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-surface border border-line-strong flex items-center justify-center font-bold text-xs text-ink shrink-0">
                            #{r.rank}
                          </div>
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <h4 className="text-sm font-bold text-ink">{r.name}</h4>
                              {r.isSystemRole && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-surface-hover text-muted border border-line">
                                  System
                                </span>
                              )}
                              {r.isExecutive && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-accent-soft text-accent border border-accent-border">
                                  Executive Visibility
                                </span>
                              )}
                              {r.canManageUsers && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                  Can Manage Users
                                </span>
                              )}
                              {r.bypassPermissions && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                                  Unrestricted
                                </span>
                              )}
                              {!r.isActive && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600">
                                  Inactive
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-muted mt-0.5">
                              {assignedUsers.length} assigned member{assignedUsers.length === 1 ? '' : 's'}
                              {assignedUsers.length > 0 && (
                                <span className="ml-1 text-ink">
                                  ({assignedUsers.map((u) => u.name).slice(0, 3).join(', ')}
                                  {assignedUsers.length > 3 ? ` +${assignedUsers.length - 3} more` : ''})
                                </span>
                              )}
                            </p>
                          </div>
                        </div>

                        {canManageUsers && (
                          <div className="flex items-center gap-2 self-end sm:self-center">
                            <button
                              onClick={() => openEditRole(r)}
                              className="p-2 rounded-xl bg-surface border border-line-strong text-muted hover:text-ink hover:border-accent transition-colors cursor-pointer"
                              title="Edit Role Definition"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeleteRole(r)}
                              disabled={Boolean(r.isSystemRole)}
                              className="p-2 rounded-xl bg-surface border border-line-strong text-red-700 hover:bg-red-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                              title={
                                r.isSystemRole
                                  ? 'Default company admin role cannot be deleted'
                                  : 'Delete Role'
                              }
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            </div>

            {/* Organizational Reporting Structure Map */}
            <div className="p-4 rounded-xl bg-surface-subtle border border-line space-y-2">
              <h4 className="text-xs font-bold text-ink">How Dynamic Access Control Works:</h4>
              <ul className="text-xs text-muted space-y-1 list-disc list-inside">
                <li>
                  <strong className="text-ink">Executive Leadership (Rank 1):</strong> Complete organization-wide visibility into all projects, tasks, employees, workloads, and analytics.
                </li>
                <li>
                  <strong className="text-ink">Managers &amp; Leads (Configurable Ranks):</strong> Visibility over direct and recursive subordinates within their assigned and authorized projects. Excludes workloads of higher-ranking leaders and unrelated organizational projects.
                </li>
                <li>
                  <strong className="text-ink">Operational Members &amp; Interns:</strong> Strictly limited to their own assigned workload and authorized project details.
                </li>
              </ul>
            </div>
          </div>
        ) : (
          /* PRE-REGISTER TAB */
          <div className="p-4 sm:p-8 max-w-xl mx-auto space-y-6">
            <div>
              <h2 className="text-base font-bold text-ink">Pre-Register New Team Member</h2>
              <p className="text-xs text-muted mt-1">
                Authorized registration: Candidates cannot sign up until their name, corporate email, mobile phone, and role hierarchy are configured here.
              </p>
            </div>

            {formSuccess && (
              <div className="p-3.5 rounded-xl bg-[#E6F4EA] border border-[#C6DEC7] text-xs text-[#137333] flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{formSuccess}</span>
              </div>
            )}

            {formError && (
              <div className="p-3.5 rounded-xl bg-[#FEE2E2] border border-[#FECACA] text-xs text-[#991B1B] flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handlePreRegister} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Full Name <span className="text-accent">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Jordan Reed"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-line-strong bg-surface text-xs text-ink focus:outline-hidden focus:border-accent min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Corporate Email Address <span className="text-accent">*</span>
                </label>
                <input
                  type="email"
                  required
                  placeholder="e.g. jordan.reed@fernandfoley.internal"
                  value={formEmail}
                  onChange={(e) => setFormEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-line-strong bg-surface text-xs text-ink focus:outline-hidden focus:border-accent min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Mobile Phone Number <span className="text-accent">*</span>
                </label>
                <input
                  type="tel"
                  required
                  maxLength={10}
                  inputMode="numeric"
                  pattern="[0-9]{10}"
                  placeholder="e.g. 8985557000"
                  value={formPhone}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
                    setFormPhone(digits);
                  }}
                  onKeyDown={(e) => {
                    if (
                      ['Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'Tab', 'Enter'].includes(e.key) ||
                      e.ctrlKey ||
                      e.metaKey
                    ) {
                      return;
                    }
                    if (!/^\d$/.test(e.key)) {
                      e.preventDefault();
                    }
                  }}
                  onPaste={(e) => {
                    e.preventDefault();
                    const text = e.clipboardData.getData('text');
                    const digits = text.replace(/\D/g, '').slice(0, 10);
                    setFormPhone(digits);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-line-strong bg-surface text-xs text-ink focus:outline-hidden focus:border-accent min-h-[44px]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Department
                  </label>
                  <SoftSelect
                    value={formDept}
                    onChange={(val) => setFormDept(val)}
                    className="w-full [&>button]:min-h-[44px]"
                    options={[
                      { value: 'Executive Leadership', label: 'Executive Leadership' },
                      { value: 'Operations', label: 'Operations' },
                      { value: 'Development', label: 'Development' },
                      { value: 'Q&A', label: 'Q&A' },
                      { value: 'Project Management', label: 'Project Management' },
                    ]}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Assigned Role
                  </label>
                  <SoftSelect
                    value={formRoleId}
                    onChange={(val) => setFormRoleId(val)}
                    disabled={preRegisterRoles.length === 0}
                    placeholder="No assignable roles available."
                    className="w-full [&>button]:min-h-[44px]"
                    options={preRegisterRoles.map((r) => ({
                      value: r.id,
                      label: `${r.name} (Rank ${r.rank}${r.isExecutive ? ' • Executive' : ''})`,
                    }))}
                  />
                  {preRegisterRoles.length === 0 && (
                    <p className="text-[11px] text-rose-500 mt-1">No assignable roles available.</p>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Reporting Manager
                </label>
                <SoftSelect
                  value={formManagerId}
                  onChange={(val) => setFormManagerId(val)}
                  className="w-full [&>button]:min-h-[44px]"
                  options={[
                    { value: '', label: 'None (Top-Level / Self-Managed)' },
                    ...eligibleManagers.map((u) => ({
                      value: u.id,
                      label: `${u.name} — ${u.role} (${u.email})`,
                    })),
                  ]}
                />
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={submitting || preRegisterRoles.length === 0}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#2D5A34] hover:bg-[#234729] text-white text-xs font-semibold flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer min-h-[44px] disabled:opacity-50"
                >
                  <UserPlus className="w-4 h-4" />
                  {submitting
                    ? 'Registering Candidate...'
                    : preRegisterRoles.length === 0
                      ? 'No assignable roles available.'
                      : 'Pre-Register User & Authorize Signup'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>

      {/* Role Create / Edit Slide-Over Drawer */}
      {showRoleModal && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-xs"
          onClick={() => setShowRoleModal(false)}
        >
          <div
            className="fixed inset-y-0 right-0 w-full max-w-md crest-drawer flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 flex items-center justify-between px-6 py-4 bg-surface-subtle/90 border-b border-line">
              <h3 className="text-sm font-bold text-ink">
                {editingRoleId ? 'Edit Role Definition' : 'Create New Organizational Role'}
              </h3>
              <button
                onClick={() => setShowRoleModal(false)}
                className="text-muted hover:text-ink p-1.5 rounded-lg hover:bg-surface-hover text-xs font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {roleFeedback && (
                <div
                  className={`p-3 rounded-xl text-xs flex items-center gap-2 border ${
                    roleFeedback.type === 'success'
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                      : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                  }`}
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{roleFeedback.message}</span>
                </div>
              )}

              <form id="role-drawer-form" onSubmit={handleSaveRole} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Role Title</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Lead Architect, VP of Engineering"
                    value={roleFormName}
                    onChange={(e) => setRoleFormName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-line bg-surface-subtle text-xs text-ink focus:outline-hidden focus:border-brand"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Hierarchy Rank (Lower number = Higher authority)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    max="10"
                    required
                  value={roleFormRank}
                  onChange={(e) => setRoleFormRank(parseFloat(e.target.value) || 1)}
                  className="w-full px-3 py-2 rounded-xl border border-line-strong bg-surface text-xs text-ink focus:outline-hidden focus:border-accent"
                />
                <span className="text-[10px] text-muted mt-0.5 block">
                  Example: 1 = Company Admin, 2 = Project Manager, 3 = Team Member
                </span>
              </div>

              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2 cursor-pointer text-xs text-ink">
                  <input
                    type="checkbox"
                    checked={roleFormIsExecutive}
                    onChange={(e) => setRoleFormIsExecutive(e.target.checked)}
                    className="rounded border-line-strong text-accent focus:ring-accent"
                  />
                  <span className="font-semibold">Executive Level (Company-wide visibility)</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer text-xs text-ink">
                  <input
                    type="checkbox"
                    checked={roleFormCanManageUsers}
                    onChange={(e) => setRoleFormCanManageUsers(e.target.checked)}
                    className="rounded border-line-strong text-accent focus:ring-accent"
                  />
                  <span className="font-semibold">Can Manage Users &amp; Directory Pre-Registration</span>
                </label>

                {isUnrestricted && (
                  <label className="flex items-center gap-2 cursor-pointer text-xs text-ink">
                    <input
                      type="checkbox"
                      checked={roleFormBypassPermissions}
                      onChange={(e) => setRoleFormBypassPermissions(e.target.checked)}
                      className="rounded border-line-strong text-accent focus:ring-accent"
                    />
                    <span className="font-semibold">Bypass Permissions (Full tenant admin access)</span>
                  </label>
                )}

                <label className="flex items-center gap-2 cursor-pointer text-xs text-ink">
                  <input
                    type="checkbox"
                    checked={roleFormAutoAddToProjects}
                    onChange={(e) => setRoleFormAutoAddToProjects(e.target.checked)}
                    className="rounded border-line-strong text-accent focus:ring-accent"
                  />
                  <span className="font-semibold">Auto-Add to New Company Projects</span>
                </label>

                {editingRoleId && (
                  <label className="flex items-center gap-2 cursor-pointer text-xs text-ink">
                    <input
                      type="checkbox"
                      checked={roleFormIsActive}
                      onChange={(e) => setRoleFormIsActive(e.target.checked)}
                      className="rounded border-line-strong text-accent focus:ring-accent"
                    />
                    <span className="font-semibold">Active Role</span>
                  </label>
                )}
              </div>

              </form>
            </div>

            <div className="shrink-0 flex items-center justify-end gap-2 px-6 py-4 bg-surface-subtle/90 border-t border-line">
              <button
                type="button"
                onClick={() => setShowRoleModal(false)}
                className="px-3.5 py-2 rounded-xl border border-line bg-surface hover:bg-surface-hover text-xs font-semibold text-muted hover:text-ink cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="role-drawer-form"
                disabled={roleSubmitting}
                className="crest-btn-primary px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {roleSubmitting ? 'Saving...' : editingRoleId ? 'Save Changes' : 'Create Role'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* User Reassignment Modal */}
      {reassignUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs">
          <div className="bg-surface rounded-3xl border border-line shadow-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-line">
              <div>
                <h3 className="text-sm font-bold text-ink">Assign Role &amp; Manager</h3>
                <p className="text-xs text-muted mt-0.5">{reassignUser.name}</p>
              </div>
              <button
                onClick={() => setReassignUser(null)}
                className="text-muted hover:text-ink text-xs font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            {reassignFeedback && (
              <div
                className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
                  reassignFeedback.type === 'success'
                    ? 'bg-[#E6F4EA] border border-[#C6DEC7] text-[#137333]'
                    : 'bg-[#FEE2E2] border border-[#FECACA] text-[#991B1B]'
                }`}
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{reassignFeedback.message}</span>
              </div>
            )}

            <form onSubmit={handleSaveReassignment} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Assigned Role</label>
                <SoftSelect
                  value={reassignRoleId}
                  onChange={(val) => setReassignRoleId(val)}
                  className="w-full [&>button]:py-2"
                  options={assignableRoles.map((r) => ({
                    value: r.id,
                    label: `${r.name} (Rank ${r.rank}${r.isExecutive ? ' • Executive' : ''})`,
                  }))}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Reporting Manager</label>
                <SoftSelect
                  value={reassignManagerId}
                  onChange={(val) => setReassignManagerId(val)}
                  className="w-full [&>button]:py-2"
                  options={[
                    { value: '', label: 'None (Top-Level / Self-Managed)' },
                    ...eligibleManagers
                      .filter((u) => u.id !== reassignUser.id)
                      .map((u) => ({
                        value: u.id,
                        label: `${u.name} — ${u.role} (${u.email})`,
                      })),
                  ]}
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-line">
                <button
                  type="button"
                  onClick={() => setReassignUser(null)}
                  className="px-3 py-2 rounded-xl border border-line-strong text-xs font-semibold text-muted hover:bg-surface-subtle cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={reassignSubmitting}
                  className="px-4 py-2 rounded-xl bg-[#2D5A34] hover:bg-[#234729] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {reassignSubmitting ? 'Updating...' : 'Save Assignment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Soft Delete Confirmation Modal */}
      {deleteTargetUser && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-surface rounded-3xl border border-line-strong shadow-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-line">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-[#FEE2E2] text-[#991B1B] flex items-center justify-center">
                  <Trash2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-ink">Delete User</h3>
                  <p className="text-xs text-muted mt-0.5">
                    {deleteTargetUser.name} ({deleteTargetUser.email})
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={deleteSubmitting}
                onClick={() => {
                  setDeleteTargetUser(null);
                  setDeleteError(null);
                }}
                className="text-muted hover:text-ink text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-muted leading-relaxed">
              This user will immediately lose access to the platform. Their tasks and history will be preserved and the account can be restored from the Deleted tab.
            </p>

            {deleteError && (
              <div className="p-3 rounded-xl bg-[#FEE2E2] border border-[#FECACA] text-xs text-[#991B1B] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{deleteError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-line">
              <button
                type="button"
                disabled={deleteSubmitting}
                onClick={() => {
                  setDeleteTargetUser(null);
                  setDeleteError(null);
                }}
                className="px-3 py-2 rounded-xl border border-line-strong text-xs font-semibold text-muted hover:bg-surface-subtle cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteSubmitting}
                onClick={handleConfirmDeleteUser}
                className="px-4 py-2 rounded-xl bg-[#991B1B] hover:bg-[#7F1D1D] text-white text-xs font-semibold cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
              >
                {deleteSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {deleteSubmitting ? 'Deleting...' : 'Delete User'}
              </button>
            </div>
          </div>
        </div>
      )}

      <BulkUserUploadModal
        isOpen={showBulkUploadModal}
        onClose={() => setShowBulkUploadModal(false)}
        currentUserId={currentUser?.id}
      />
    </div>
  );
};
