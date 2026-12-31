import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiFetch, apiUrl } from '../lib/api.ts';
import { useUsersListQuery, invalidateProjectQueries, useProjectDetailQuery, useProjectSubProjectsQuery, useProjectMemberCandidatesQuery, queryKeys } from '../lib/queries.ts';
import { queryClient } from '../lib/queryClient.ts';
import { Project, Phase, Task, Issue, IssueState, Risk, QualityCheck, IssueAttachment, SubProject, SubProjectType } from '../types.ts';
import { StatusBadge, PriorityBadge, SeverityBadge, TaskStateBadge } from '../components/StatusBadge.tsx';
import { RaiseIssueModal } from '../components/RaiseIssueModal.tsx';
import { IssueEvidenceViewer } from '../components/IssueEvidenceViewer.tsx';
import { IssueTableList } from '../components/IssueTableList.tsx';
import { exportIssuesToExcel } from '../services/issueExportService.ts';
import { MultiAssigneeSelect, AssignableUserOption } from '../components/MultiAssigneeSelect.tsx';
import { ProjectChatTab } from '../components/ProjectChatTab.tsx';
import { ProjectBudgetTab } from '../components/ProjectBudgetTab.tsx';
import { ProjectDocumentsTab } from '../components/ProjectDocumentsTab.tsx';
import { ProjectChangeLogTab } from '../components/ProjectChangeLogTab.tsx';
import { ProjectLogoBadge } from '../components/ProjectLogoBadge.tsx';
import { ProjectFormDrawer } from '../components/ProjectFormDrawer.tsx';
import { SoftSelect } from '../components/SoftSelect.tsx';
import { uploadProjectLogo } from '../utils/projectLogo.ts';
import { getAvatarColorClass } from '../utils/avatarColors.ts';
import { formatCurrency } from '../lib/currency.ts';
import {
  addDaysToDayString,
  getLocalTodayString,
  matchesTaskDateFilter,
  normalizeTaskFrequencyLabel,
  TaskDateFilterField,
  TaskDateFilterPreset,
  toLocalDayString,
} from '../utils/taskDateFilter.ts';
import {
  ArrowLeft,
  Search,
  SlidersHorizontal,
  Calendar,
  DollarSign,
  UserCheck,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Plus,
  Edit2,
  Trash2,
  RotateCcw,
  Archive,
  ArchiveRestore,
  Lock,
  Clock,
  ShieldCheck,
  Flag,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  FileText,
  FileSpreadsheet,
  FileImage,
  File as FileIcon,
  Paperclip,
  AlertOctagon,
  X,
  History,
  Users,
  Loader2,
  Layers,
  MessageSquare,
  MoreHorizontal,
  Camera,
  Mail,
} from 'lucide-react';
import { isExecutiveViewer } from '../utils/roleHelpers.ts';

function normalizeDisplayName(name: string): string {
  const trimmed = (name || '').trim();
  if (!trimmed) return 'Unknown User';
  if (trimmed === trimmed.toUpperCase() && /[A-Z]/.test(trimmed)) {
    return trimmed
      .toLowerCase()
      .replace(/\b\w/g, (ch) => ch.toUpperCase());
  }
  return trimmed;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatStatusEnum(raw?: string | null): { label: string; pillClass: string } {
  const s = (raw || '').trim().toUpperCase();
  if (s === 'ON_TRACK' || s === 'ON TRACK') {
    return {
      label: 'On Track',
      pillClass:
        'bg-emerald-50 text-emerald-700 border-emerald-200 [[data-theme="dark"]_&]:bg-emerald-500/15 [[data-theme="dark"]_&]:text-emerald-300 [[data-theme="dark"]_&]:border-emerald-500/30',
    };
  }
  if (s === 'AT_RISK' || s === 'AT RISK') {
    return {
      label: 'At Risk',
      pillClass:
        'bg-amber-50 text-amber-800 border-amber-200 [[data-theme="dark"]_&]:bg-amber-500/15 [[data-theme="dark"]_&]:text-amber-300 [[data-theme="dark"]_&]:border-amber-500/30',
    };
  }
  if (s === 'DELAYED' || s === 'OFF_TRACK' || s === 'OFF TRACK') {
    return {
      label: 'Delayed',
      pillClass:
        'bg-rose-50 text-rose-700 border-rose-200 [[data-theme="dark"]_&]:bg-rose-500/15 [[data-theme="dark"]_&]:text-rose-300 [[data-theme="dark"]_&]:border-rose-500/30',
    };
  }
  if (s === 'COMPLETED' || s === 'DONE') {
    return {
      label: 'Completed',
      pillClass:
        'bg-blue-50 text-blue-700 border-blue-200 [[data-theme="dark"]_&]:bg-blue-500/15 [[data-theme="dark"]_&]:text-blue-300 [[data-theme="dark"]_&]:border-blue-500/30',
    };
  }
  if (s === 'AUTO' || s === 'AUTO_CALCULATED' || s === 'AUTO-CALCULATED') {
    return {
      label: 'Auto-Calculated',
      pillClass: 'bg-surface-subtle text-muted border-line',
    };
  }
  return {
    label: raw || 'Unknown',
    pillClass: 'bg-surface-subtle text-ink border-line',
  };
}

function formatDateWithTz(iso?: string | null): string {
  if (!iso) return 'Not set';
  const dt = new Date(iso);
  if (isNaN(dt.getTime())) return 'Not set';
  return dt.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  });
}

function formatShortDate(iso?: string | null): string {
  if (!iso) return 'Not set';
  const dt = new Date(iso);
  if (isNaN(dt.getTime())) return 'Not set';
  return dt.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

interface ProjectDetailViewProps {
  projectId: string;
  initialTab?: string;
  onBack: () => void;
}

const getTodayDateString = () => {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const getTomorrowDateString = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const ProjectDetailView: React.FC<ProjectDetailViewProps> = ({
  projectId,
  initialTab = 'phases',
  onBack,
}) => {
  const { currentUser, isCEO, isCTO, isProjectOwner, isEmployee, isUnrestricted, isExecutive, autoAddToProjects, canAccessBudget, hasPermission } = useAuth();
  const { data: usersList = [] } = useUsersListQuery(currentUser?.id);

  const {
    data: detailData,
    isLoading: detailLoading,
    error: detailError,
    refetch: refetchProjectDetail,
  } = useProjectDetailQuery(projectId, currentUser?.id);

  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [logoSaving, setLogoSaving] = useState(false);
  const [logoActionError, setLogoActionError] = useState<string | null>(null);
  const [showEditProjectDrawer, setShowEditProjectDrawer] = useState(false);
  const detailLogoInputRef = useRef<HTMLInputElement | null>(null);

  // Sub-Projects Management State
  const { data: subProjectsData = [] } = useProjectSubProjectsQuery(projectId, currentUser?.id);
  const subProjectsList: SubProject[] = subProjectsData.length > 0 ? subProjectsData : (project?.subProjects || []);
  const [showSubProjectForm, setShowSubProjectForm] = useState(false);
  const [editingSubProject, setEditingSubProject] = useState<SubProject | null>(null);
  const [spName, setSpName] = useState('');
  const [spType, setSpType] = useState<SubProjectType>('APP');
  const [spDescription, setSpDescription] = useState('');
  const [spSubmitting, setSpSubmitting] = useState(false);
  const [spError, setSpError] = useState<string | null>(null);
  const [deleteSubProjectTarget, setDeleteSubProjectTarget] = useState<SubProject | null>(null);
  const [deleteSubProjectSubmitting, setDeleteSubProjectSubmitting] = useState(false);
  const [deleteSubProjectError, setDeleteSubProjectError] = useState<string | null>(null);
  const [issueSubProjectFilter, setIssueSubProjectFilter] = useState<string>('ALL');
  const [issueStateFilter, setIssueStateFilter] = useState<'ALL' | 'OPEN' | 'PENDING_VERIFICATION' | 'CLOSED'>('ALL');
  const [issueSeverityFilter, setIssueSeverityFilter] = useState<'ALL' | 'Critical' | 'Major' | 'Minor'>('ALL');
  const [issueRaisedByFilter, setIssueRaisedByFilter] = useState<string>('ALL');
  const [issueAssignedToMe, setIssueAssignedToMe] = useState(false);
  const [issueDatePreset, setIssueDatePreset] = useState<'ALL' | 'TODAY' | 'WEEK' | 'MONTH' | 'CUSTOM'>('ALL');
  const [issueCustomDate, setIssueCustomDate] = useState<string>('');
  const [issueSearch, setIssueSearch] = useState<string>('');
  const [showMobileIssueFilters, setShowMobileIssueFilters] = useState(false);
  const [issuePage, setIssuePage] = useState(1);
  const [issuePageSize, setIssuePageSize] = useState(10);
  const [selectedIssueIds, setSelectedIssueIds] = useState<string[]>([]);

  useEffect(() => {
    setIssuePage(1);
    setSelectedIssueIds([]);
  }, [
    projectId,
    issueSubProjectFilter,
    issueStateFilter,
    issueSeverityFilter,
    issueRaisedByFilter,
    issueAssignedToMe,
    issueDatePreset,
    issueCustomDate,
    issueSearch,
    issuePageSize,
  ]);
  const mobileIssueFilterRef = useRef<HTMLDivElement>(null);
  const [editingIssueItem, setEditingIssueItem] = useState<Issue | null>(null);
  const [reopenAssigneeId, setReopenAssigneeId] = useState<string>('');
  const [issueActionLoadingId, setIssueActionLoadingId] = useState<string | null>(null);

  // Membership Management State
  const [showAddMemberModal, setShowAddMemberModal] = useState(false);
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [memberSearch, setMemberSearch] = useState('');
  const [newMemberRole, setNewMemberRole] = useState('Member');
  const [memberSubmitting, setMemberSubmitting] = useState(false);
  const [addMemberError, setAddMemberError] = useState<string | null>(null);
  const [editingMemberRoleId, setEditingMemberRoleId] = useState<string | null>(null);
  const [updatingMemberRoleId, setUpdatingMemberRoleId] = useState<string | null>(null);

  // Ownership Transfer Modal State
  const [showTransferOwnershipModal, setShowTransferOwnershipModal] = useState(false);
  const [transferNewOwnerId, setTransferNewOwnerId] = useState('');
  const [transferSubmitting, setTransferSubmitting] = useState(false);
  const [transferError, setTransferError] = useState<string | null>(null);

  const canAddMembersEarly = Boolean(
    isCEO ||
    isUnrestricted ||
    isCTO ||
    isExecutive ||
    (currentUser?.roleDefinition?.rank ?? 99) <= 2 ||
    (project?.ownerId && currentUser?.id && project.ownerId === currentUser.id) ||
    (hasPermission('add_project_member') &&
      Boolean(
        project?.ownerId === currentUser?.id ||
        project?.memberships?.some((m: any) => (m.userId || m.user?.id) === currentUser?.id)
      ))
  );
  const { data: memberCandidates = [], isLoading: candidatesLoading } = useProjectMemberCandidatesQuery(
    projectId,
    showAddMemberModal && canAddMembersEarly
  );

  const projectMembers = React.useMemo(() => {
    if (!project) return [];
    const map = new Map<
      string,
      {
        id: string;
        name: string;
        email?: string | null;
        roleName: string;
        roleRank?: number;
        isExecutive?: boolean;
        isIntern: boolean;
        membershipType: string;
        avatarUrl?: string | null;
        taskCount: number;
        activeTaskCount: number;
      }
    >();

    if (project.owner) {
      const isIntern = ((project.owner as any).roleDefinition?.rank ?? 3) >= 4;
      map.set(project.owner.id, {
        id: project.owner.id,
        name: normalizeDisplayName(project.owner.name),
        email: project.owner.email,
        roleName:
          (project.owner as any).roleDefinition?.name ||
          (project.owner as any).role ||
          'Project Owner',
        roleRank: (project.owner as any).roleDefinition?.rank ?? 3,
        isExecutive: Boolean((project.owner as any).roleDefinition?.isExecutive),
        isIntern,
        membershipType: 'Project Owner',
        avatarUrl: project.owner.avatarUrl,
        taskCount: 0,
        activeTaskCount: 0,
      });
    }

    project.memberships?.forEach((m: any) => {
      if (m.user && !map.has(m.user.id)) {
        const isIntern = (m.user.roleDefinition?.rank ?? 3) >= 4;
        const rawMembership = m.role || 'Member';
        map.set(m.user.id, {
          id: m.user.id,
          name: normalizeDisplayName(m.user.name),
          email: m.user.email,
          roleName: m.user.roleDefinition?.name || m.user.role || 'Member',
          roleRank: m.user.roleDefinition?.rank ?? 3,
          isExecutive: Boolean(m.user.roleDefinition?.isExecutive),
          isIntern,
          membershipType: rawMembership === 'Owner' ? 'Project Owner' : rawMembership,
          avatarUrl: m.user.avatarUrl,
          taskCount: 0,
          activeTaskCount: 0,
        });
      }
    });

    project.phases?.forEach((ph) => {
      ph.tasks?.forEach((t) => {
        if (t.assignee) {
          if (!map.has(t.assignee.id)) {
            const isIntern = ((t.assignee as any).roleDefinition?.rank ?? 3) >= 4;
            map.set(t.assignee.id, {
              id: t.assignee.id,
              name: normalizeDisplayName(t.assignee.name),
              email: (t.assignee as any).email || null,
              roleName:
                (t.assignee as any).roleDefinition?.name ||
                (t.assignee as any).role ||
                'Contributor',
              roleRank: (t.assignee as any).roleDefinition?.rank ?? 3,
              isExecutive: Boolean((t.assignee as any).roleDefinition?.isExecutive),
              isIntern,
              membershipType: 'Contributor',
              avatarUrl: t.assignee.avatarUrl,
              taskCount: 0,
              activeTaskCount: 0,
            });
          }
          const entry = map.get(t.assignee.id)!;
          entry.taskCount++;
          if (t.state !== 'Completed') {
            entry.activeTaskCount++;
          }
        }
      });
    });

    return Array.from(map.values()).sort((a, b) => {
      const rankWeight = (m: typeof a) =>
        m.id === project.ownerId || m.membershipType === 'Project Owner'
          ? 0
          : m.membershipType === 'Lead'
            ? 1
            : 2;
      const rw = rankWeight(a) - rankWeight(b);
      if (rw !== 0) return rw;
      if (b.activeTaskCount !== a.activeTaskCount) return b.activeTaskCount - a.activeTaskCount;
      return a.name.localeCompare(b.name);
    });
  }, [project]);
  const [teamFilter, setTeamFilter] = useState<'ALL' | 'ACTIVE'>('ALL');
  const [teamSearch, setTeamSearch] = useState('');
  const [changeLogInitialCategory, setChangeLogInitialCategory] = useState<'ALL' | 'STATUS'>('ALL');
  const [activeTab, setActiveTab] = useState<
    | 'overview'
    | 'phases'
    | 'issues'
    | 'risks'
    | 'budget'
    | 'documents'
    | 'chat'
    | 'changelog'
  >((initialTab as any) === 'tasks' ? 'phases' : (initialTab as any) || 'phases');

  useEffect(() => {
    if (activeTab === 'budget' && !canAccessBudget) {
      setActiveTab('overview');
    }
  }, [activeTab, canAccessBudget]);

  // Modals & Action states
  const [toastMessage, setToastMessage] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [showOverrideModal, setShowOverrideModal] = useState(false);
  const [overrideStatus, setOverrideStatus] = useState('ON_TRACK');
  const [overrideReason, setOverrideReason] = useState('');

  const [editingProjectName, setEditingProjectName] = useState(false);
  const [projectNameDraft, setProjectNameDraft] = useState('');
  const [projectNameSaving, setProjectNameSaving] = useState(false);

  const [showNewPhaseModal, setShowNewPhaseModal] = useState(false);
  const [newPhaseName, setNewPhaseName] = useState('');
  const [newPhaseStart, setNewPhaseStart] = useState(() => getLocalTodayString());
  const [newPhaseEnd, setNewPhaseEnd] = useState('');

  const [showNewTaskModal, setShowNewTaskModal] = useState(false);
  const [selectedPhaseId, setSelectedPhaseId] = useState<string>('');

  interface TaskDraftRow {
    id: string;
    title: string;
    description: string;
    assigneeIds: string[];
    priority: 'Low' | 'Normal' | 'High';
    frequency: 'ONCE' | 'DAILY' | 'WEEKLY';
    startDate: string;
    endDate: string;
    plannedHours: number;
    dailyHours: string;
    isPrivate: boolean;
    error?: string | null;
  }

  const createEmptyTaskRow = (overrides?: Partial<TaskDraftRow>): TaskDraftRow => ({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: '',
    description: '',
    assigneeIds: [],
    priority: 'Normal',
    frequency: 'ONCE',
    startDate: getTodayDateString(),
    endDate: '',
    plannedHours: 8,
    dailyHours: '4',
    isPrivate: false,
    error: null,
    ...overrides,
  });

  const [taskRows, setTaskRows] = useState<TaskDraftRow[]>(() => [createEmptyTaskRow()]);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [editTaskForm, setEditTaskForm] = useState<{
    title: string;
    description: string;
    assigneeIds: string[];
    priority: 'Low' | 'Normal' | 'High';
    frequency: 'ONCE' | 'DAILY' | 'WEEKLY';
    startDate: string;
    endDate: string;
    plannedHours: number;
    dailyHours: string;
    isPrivate: boolean;
    error: string | null;
  }>({
    title: '',
    description: '',
    assigneeIds: [],
    priority: 'Normal',
    frequency: 'ONCE',
    startDate: '',
    endDate: '',
    plannedHours: 8,
    dailyHours: '4',
    isPrivate: false,
    error: null,
  });
  const executiveView = isExecutiveViewer(currentUser);
  const hasUserChangedTaskFilterRef = useRef(false);
  const [taskSearch, setTaskSearch] = useState('');
  const [taskAssigneeScope, setTaskAssigneeScope] = useState<'SELF' | 'OTHERS' | 'ALL'>(() =>
    isExecutiveViewer(currentUser) ? 'ALL' : 'SELF'
  );
  const [taskMemberFilter, setTaskMemberFilter] = useState<string>('ALL');
  const [selectedPhaseFilter, setSelectedPhaseFilter] = useState<'ALL' | string>('ALL');
  const [collapsedPhases, setCollapsedPhases] = useState<Record<string, boolean>>({});
  const [dateFilterPreset, setDateFilterPreset] = useState<TaskDateFilterPreset>(() =>
    isExecutiveViewer(currentUser) ? 'ALL' : 'TODAY'
  );
  const [dateFilterField, setDateFilterField] = useState<TaskDateFilterField>('dueDate');
  const [showCustomDatePicker, setShowCustomDatePicker] = useState(false);
  const [showHeaderActionsMenu, setShowHeaderActionsMenu] = useState(false);
  const [openPhaseMenuId, setOpenPhaseMenuId] = useState<string | null>(null);
  const [phaseActionConfirm, setPhaseActionConfirm] = useState<{
    type: 'archive' | 'delete';
    phaseId: string;
    phaseName: string;
    taskCount: number;
  } | null>(null);
  const [editingPhaseTarget, setEditingPhaseTarget] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [editingPhaseName, setEditingPhaseName] = useState('');
  const [savingPhaseName, setSavingPhaseName] = useState(false);

  useEffect(() => {
    setSelectedPhaseFilter('ALL');
    setCollapsedPhases({});
    hasUserChangedTaskFilterRef.current = false;
    setTaskAssigneeScope(isExecutiveViewer(currentUser) ? 'ALL' : 'SELF');
    setDateFilterPreset(isExecutiveViewer(currentUser) ? 'ALL' : 'TODAY');
    setDateFilterField('dueDate');
    setTaskMemberFilter('ALL');
    setCustomDateFilter('');
    setShowCustomDatePicker(false);
    setTaskSearch('');
  }, [projectId]);

  useEffect(() => {
    if (!currentUser || hasUserChangedTaskFilterRef.current) return;
    setTaskAssigneeScope(isExecutiveViewer(currentUser) ? 'ALL' : 'SELF');
    setDateFilterPreset(isExecutiveViewer(currentUser) ? 'ALL' : 'TODAY');
  }, [currentUser?.id]);
  const [customDateFilter, setCustomDateFilter] = useState<string>('');
  const [showMobileTaskFilters, setShowMobileTaskFilters] = useState(false);
  const [openTaskStateMenuId, setOpenTaskStateMenuId] = useState<string | null>(null);
  const mobileTaskFilterRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showMobileTaskFilters && !showMobileIssueFilters && !openTaskStateMenuId && !showHeaderActionsMenu && !openPhaseMenuId) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        showMobileTaskFilters &&
        mobileTaskFilterRef.current &&
        !mobileTaskFilterRef.current.contains(e.target as Node)
      ) {
        setShowMobileTaskFilters(false);
      }
      if (
        showMobileIssueFilters &&
        mobileIssueFilterRef.current &&
        !mobileIssueFilterRef.current.contains(e.target as Node)
      ) {
        setShowMobileIssueFilters(false);
      }
      if (
        openTaskStateMenuId &&
        !(e.target as HTMLElement)?.closest?.('[data-task-state-menu]')
      ) {
        setOpenTaskStateMenuId(null);
      }
      if (
        showHeaderActionsMenu &&
        !(e.target as HTMLElement)?.closest?.('[data-header-actions-menu]')
      ) {
        setShowHeaderActionsMenu(false);
      }
      if (
        openPhaseMenuId &&
        !(e.target as HTMLElement)?.closest?.('[data-phase-actions-menu]')
      ) {
        setOpenPhaseMenuId(null);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowMobileTaskFilters(false);
        setShowMobileIssueFilters(false);
        setOpenTaskStateMenuId(null);
        setShowHeaderActionsMenu(false);
        setOpenPhaseMenuId(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [showMobileTaskFilters, showMobileIssueFilters, openTaskStateMenuId, showHeaderActionsMenu, openPhaseMenuId]);

  const computeInclusiveDays = (startStr: string, endStr: string): number => {
    if (!startStr || !endStr) return 1;
    const s = new Date(startStr);
    const e = new Date(endStr);
    if (isNaN(s.getTime()) || isNaN(e.getTime())) return 1;
    const sUtc = Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate());
    const eUtc = Date.UTC(e.getUTCFullYear(), e.getUTCMonth(), e.getUTCDate());
    return Math.max(1, Math.floor((eUtc - sUtc) / 86400000) + 1);
  };

  const [showNewIssueModal, setShowNewIssueModal] = useState(false);
  const [selectedEvidence, setSelectedEvidence] = useState<{ issueId: string; attachment: IssueAttachment } | null>(null);
  const [expandedSteps, setExpandedSteps] = useState<Record<string, boolean>>({});
  const [isExportingIssues, setIsExportingIssues] = useState(false);
  const [deleteConfirmIssue, setDeleteConfirmIssue] = useState<Issue | null>(null);
  const [deletingIssueId, setDeletingIssueId] = useState<string | null>(null);

  const [showNewRiskModal, setShowNewRiskModal] = useState(false);
  const [newRiskDesc, setNewRiskDesc] = useState('');
  const [newRiskSeverity, setNewRiskSeverity] = useState<'Low' | 'Medium' | 'High'>('Medium');
  const [newRiskMitigation, setNewRiskMitigation] = useState('');

  const [showReopenModal, setShowReopenModal] = useState(false);
  const [reopenIssueId, setReopenIssueId] = useState<string | null>(null);
  const [reopenComment, setReopenComment] = useState('');

  const [expandedTasks, setExpandedTasks] = useState<Record<string, boolean>>({});
  const [submitting, setSubmitting] = useState(false);
  const [deletingPhaseId, setDeletingPhaseId] = useState<string | null>(null);
  const [deletingTaskId, setDeletingTaskId] = useState<string | null>(null);
  const [togglingDailyTaskId, setTogglingDailyTaskId] = useState<string | null>(null);
  const submittingRef = useRef(false);
  const [assignableUsers, setAssignableUsers] = useState<AssignableUserOption[]>([]);

  const showToast = (type: 'error' | 'success', text: string) => {
    setToastMessage({ type, text });
    setTimeout(() => setToastMessage(null), 5000);
  };

  const fetchProject = async (
    showLoading = false,
    mutationScope?: {
      tasks?: boolean;
      issues?: boolean;
      risks?: boolean;
      budget?: boolean;
      documents?: boolean;
      statusOverride?: boolean;
      members?: boolean;
      charter?: boolean;
    }
  ) => {
    if (mutationScope) {
      invalidateProjectQueries(queryClient, currentUser?.id, projectId, mutationScope);
    }
    const result = await refetchProjectDetail();
    if (result.data) {
      setProject(result.data);
    }
  };

  useEffect(() => {
    if (detailData) {
      setProject(detailData);
      setLoading(false);
      setError(null);
      setNewPhaseStart((prev) => prev || getLocalTodayString());
      setNewPhaseEnd((prev) => prev || detailData.endDate.slice(0, 10));
    } else if (detailError) {
      setError((detailError as Error).message || 'Failed to load project details');
      setLoading(false);
    }
  }, [detailData, detailError]);

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedMemberIds.length === 0) return;
    setMemberSubmitting(true);
    setAddMemberError(null);
    try {
      const res = await apiFetch(`/api/projects/${projectId}/members`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userIds: selectedMemberIds, role: newMemberRole }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAddMemberError(data.error || 'Failed to add members');
        return;
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.projectDetail(currentUser?.id, projectId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.projectMemberCandidates(projectId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.projectAssignableMembers(currentUser?.id, projectId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.projectMembers(currentUser?.id, projectId) }),
      ]);

      const addedCount = typeof data.addedCount === 'number' ? data.addedCount : selectedMemberIds.length;
      const skippedCount = typeof data.skippedCount === 'number' ? data.skippedCount : 0;
      const toastMsg =
        skippedCount > 0
          ? `Added ${addedCount} member${addedCount === 1 ? '' : 's'} (${skippedCount} already in project or skipped)`
          : `Added ${addedCount} project member${addedCount === 1 ? '' : 's'} successfully`;

      showToast('success', toastMsg);
      setShowAddMemberModal(false);
      setSelectedMemberIds([]);
      setMemberSearch('');
      setNewMemberRole('Member');
      setAddMemberError(null);
      fetchProject(false, { members: true });
    } catch (err: any) {
      setAddMemberError(err?.message || 'Failed to add members');
    } finally {
      setMemberSubmitting(false);
    }
  };

  const handleTransferOwnership = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferNewOwnerId) return;
    setTransferSubmitting(true);
    setTransferError(null);
    try {
      const res = await apiFetch(`/api/projects/${projectId}/transfer-ownership`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newOwnerId: transferNewOwnerId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setTransferError(data.error || 'Failed to transfer project ownership');
        return;
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.projectDetail(currentUser?.id, projectId) }),
        queryClient.invalidateQueries({ queryKey: ['projects', currentUser?.id] }),
        queryClient.invalidateQueries({ queryKey: queryKeys.projectMemberCandidates(projectId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.projectAssignableMembers(currentUser?.id, projectId) }),
      ]);

      showToast('success', 'Project ownership transferred successfully');
      setShowTransferOwnershipModal(false);
      setTransferNewOwnerId('');
      setTransferError(null);
      fetchProject(false);
    } catch (err: any) {
      setTransferError(err?.message || 'Failed to transfer project ownership');
    } finally {
      setTransferSubmitting(false);
    }
  };

  const handleUpdateMemberRole = async (memberUserId: string, memberName: string, newRole: string) => {
    setUpdatingMemberRoleId(memberUserId);
    try {
      const res = await apiFetch(`/api/projects/${projectId}/members/${memberUserId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: newRole }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to update member role');

      showToast('success', `Updated ${memberName}'s project role to ${newRole}`);
      setEditingMemberRoleId(null);
      fetchProject(false, { members: true });
    } catch (err: any) {
      showToast('error', err.message || 'Failed to update member role');
    } finally {
      setUpdatingMemberRoleId(null);
    }
  };

  const handleDetailLogoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoSaving(true);
    setLogoActionError(null);
    try {
      const uploadedUrl = await uploadProjectLogo(file);
      const res = await apiFetch(`/api/projects/${projectId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ logoUrl: uploadedUrl }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to save project logo');

      setProject((prev) => (prev ? { ...prev, logoUrl: uploadedUrl } : prev));
      invalidateProjectQueries(queryClient, currentUser?.id, projectId);
      fetchProject(false);
      showToast('success', 'Project logo updated');
    } catch (err: any) {
      const msg = err?.message || 'Failed to update project logo';
      setLogoActionError(msg);
      showToast('error', msg);
    } finally {
      setLogoSaving(false);
      if (detailLogoInputRef.current) {
        detailLogoInputRef.current.value = '';
      }
    }
  };

  const handleRemoveDetailLogo = async () => {
    setLogoSaving(true);
    setLogoActionError(null);
    try {
      const res = await apiFetch(`/api/projects/${projectId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ logoUrl: null }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to remove project logo');

      setProject((prev) => (prev ? { ...prev, logoUrl: null } : prev));
      invalidateProjectQueries(queryClient, currentUser?.id, projectId);
      fetchProject(false);
      showToast('success', 'Project logo removed');
    } catch (err: any) {
      const msg = err?.message || 'Failed to remove project logo';
      setLogoActionError(msg);
      showToast('error', msg);
    } finally {
      setLogoSaving(false);
    }
  };

  const openAddSubProject = () => {
    setEditingSubProject(null);
    setSpName('');
    setSpType('APP');
    setSpDescription('');
    setSpError(null);
    setShowSubProjectForm(true);
  };

  const openEditSubProject = (sp: SubProject) => {
    setEditingSubProject(sp);
    setSpName(sp.name);
    setSpType((sp.type as SubProjectType) || 'APP');
    setSpDescription(sp.description || '');
    setSpError(null);
    setShowSubProjectForm(true);
  };

  const handleSaveSubProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!spName.trim()) {
      setSpError('Sub-project name is required.');
      return;
    }
    setSpSubmitting(true);
    setSpError(null);
    try {
      const url = editingSubProject
        ? `/api/projects/${projectId}/sub-projects/${editingSubProject.id}`
        : `/api/projects/${projectId}/sub-projects`;
      const method = editingSubProject ? 'PATCH' : 'POST';
      const res = await apiFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: spName.trim(),
          type: spType,
          description: spDescription.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSpError(data.error || 'Failed to save sub-project');
        return;
      }
      setShowSubProjectForm(false);
      setEditingSubProject(null);
      setSpName('');
      setSpDescription('');
      invalidateProjectQueries(queryClient, currentUser?.id, projectId, { subProjects: true });
      fetchProject(false);
      showToast('success', editingSubProject ? 'Sub-project updated' : 'Sub-project added');
    } catch (err: any) {
      setSpError(err?.message || 'Failed to save sub-project');
    } finally {
      setSpSubmitting(false);
    }
  };

  const handleConfirmDeleteSubProject = async () => {
    if (!deleteSubProjectTarget) return;
    setDeleteSubProjectSubmitting(true);
    setDeleteSubProjectError(null);
    try {
      const res = await apiFetch(`/api/projects/${projectId}/sub-projects/${deleteSubProjectTarget.id}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDeleteSubProjectError(data.error || 'Failed to delete sub-project');
        return;
      }
      setDeleteSubProjectTarget(null);
      invalidateProjectQueries(queryClient, currentUser?.id, projectId, { subProjects: true, issues: true });
      fetchProject(false);
      showToast('success', 'Sub-project deleted');
    } catch (err: any) {
      setDeleteSubProjectError(err?.message || 'Failed to delete sub-project');
    } finally {
      setDeleteSubProjectSubmitting(false);
    }
  };

  const handleRemoveMember = async (memberUserId: string, memberName: string) => {
    if (!isCEO && !isUnrestricted) {
      const targetMember = projectMembers.find((m) => m.id === memberUserId);
      if (
        targetMember &&
        (targetMember.isExecutive ||
          (targetMember.roleRank !== undefined && targetMember.roleRank <= 2))
      ) {
        showToast('error', 'Project owners cannot remove executive leadership from project membership.');
        return;
      }
    }
    if (!window.confirm(`Are you sure you want to remove ${memberName} from this project?`)) return;
    try {
      const res = await apiFetch(`/api/projects/${projectId}/members/${memberUserId}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to remove member');

      showToast('success', `${memberName} removed from project`);
      fetchProject(false, { members: true });
    } catch (err: any) {
      showToast('error', err.message);
    }
  };

  // STATUS OVERRIDE SUBMISSION
  const handleStatusOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideReason.trim()) {
      showToast('error', 'A justification reason is required for status override.');
      return;
    }

    const previousOverride = project?.statusOverride;
    const previousMetrics = project?.metrics;

    // 1. Instant local state update FIRST
    setProject((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        statusOverride: overrideStatus,
        metrics: prev.metrics
          ? {
            ...prev.metrics,
            status: overrideStatus as any,
            isOverridden: true,
          }
          : prev.metrics,
      };
    });
    setShowOverrideModal(false);

    try {
      const res = await apiFetch(`/api/projects/${projectId}/status-override`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: overrideStatus, reason: overrideReason.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        // Revert on error
        setProject((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            statusOverride: previousOverride || null,
            metrics: previousMetrics || prev.metrics,
          };
        });
        throw new Error(data.error || 'Failed to override status');
      }

      showToast('success', `Status overridden to ${overrideStatus}`);
      setOverrideReason('');
      fetchProject(false, { statusOverride: true });
    } catch (err: any) {
      showToast('error', err.message);
    }
  };

  // REMOVE STATUS OVERRIDE
  const handleRemoveOverride = async () => {
    const previousOverride = project?.statusOverride;
    const previousMetrics = project?.metrics;

    // Instant local state update
    setProject((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        statusOverride: null,
        metrics: prev.metrics
          ? {
            ...prev.metrics,
            isOverridden: false,
          }
          : prev.metrics,
      };
    });
    setShowOverrideModal(false);

    try {
      const res = await apiFetch(`/api/projects/${projectId}/status-override`, { method: 'DELETE' });
      if (!res.ok) {
        setProject((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            statusOverride: previousOverride || null,
            metrics: previousMetrics || prev.metrics,
          };
        });
        throw new Error('Failed to reset override');
      }

      showToast('success', 'Status override cleared. Project status restored to automatic calculation.');
      fetchProject(false, { statusOverride: true });
    } catch (err: any) {
      showToast('error', err.message);
    }
  };

  // CREATE PHASE
  const handleCreatePhase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPhaseName.trim()) {
      showToast('error', 'Phase name is required');
      return;
    }
    if (newPhaseStart && newPhaseEnd && newPhaseEnd < newPhaseStart) {
      showToast('error', 'End date cannot be earlier than start date.');
      return;
    }
    if (submittingRef.current || submitting) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const res = await apiFetch(`/api/projects/${projectId}/phases`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newPhaseName.trim(),
          plannedStart: newPhaseStart,
          plannedEnd: newPhaseEnd,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create phase');

      // Immediate local state update with API response
      const createdPhase: Phase = {
        ...data,
        tasks: data.tasks || [],
      };
      setProject((prev) => {
        if (!prev) return prev;
        const exists = (prev.phases || []).some((ph) => ph.id === createdPhase.id);
        const updatedPhases = exists
          ? prev.phases
          : [...(prev.phases || []), createdPhase].sort((a, b) => (a.order || 0) - (b.order || 0));
        return {
          ...prev,
          phases: updatedPhases,
        };
      });

      showToast('success', `Phase "${newPhaseName}" created`);
      setShowNewPhaseModal(false);
      setNewPhaseName('');
      fetchProject(false, { tasks: true });
    } catch (err: any) {
      showToast('error', err.message);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  // RENAME PHASE
  const handleRenamePhase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPhaseTarget || savingPhaseName) return;
    const trimmed = editingPhaseName.trim();
    if (!trimmed) {
      showToast('error', 'Phase name cannot be empty.');
      return;
    }
    if (trimmed === editingPhaseTarget.name) {
      setEditingPhaseTarget(null);
      return;
    }
    setSavingPhaseName(true);
    try {
      const res = await apiFetch(`/api/phases/${editingPhaseTarget.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update phase name');
      }
      setProject((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          phases: prev.phases.map((p) =>
            p.id === editingPhaseTarget.id ? { ...p, name: data.name || trimmed } : p
          ),
        };
      });
      setEditingPhaseTarget(null);
      showToast('success', 'Phase name updated.');
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to update phase name');
    } finally {
      setSavingPhaseName(false);
    }
  };

  // ARCHIVE PHASE
  const handleArchivePhase = async (phaseId: string) => {
    try {
      const res = await apiFetch(`/api/phases/${phaseId}/archive`, { method: 'POST' });
      if (!res.ok) throw new Error('Failed to archive phase');

      // Immediate local state update
      setProject((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          phases: (prev.phases || []).map((ph) =>
            ph.id === phaseId ? { ...ph, isArchived: true } : ph
          ),
        };
      });

      showToast('success', 'Phase archived successfully');
      fetchProject(false, { tasks: true });
    } catch (err: any) {
      showToast('error', err.message);
    }
  };

  // UNARCHIVE PHASE
  const handleUnarchivePhase = async (phaseId: string) => {
    try {
      const res = await apiFetch(`/api/phases/${phaseId}/unarchive`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to unarchive phase');

      setProject((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          phases: (prev.phases || []).map((ph) =>
            ph.id === phaseId ? { ...ph, isArchived: false } : ph
          ),
        };
      });

      showToast('success', 'Phase restored to active');
      fetchProject(false, { tasks: true });
    } catch (err: any) {
      showToast('error', err.message || 'Failed to unarchive phase');
    }
  };

  // DELETE PHASE
  const handleDeletePhase = async (phaseId: string) => {
    if (deletingPhaseId === phaseId) return;
    setDeletingPhaseId(phaseId);
    try {
      const res = await apiFetch(`/api/phases/${phaseId}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Cannot delete phase');

      // Immediate local state update
      setProject((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          phases: (prev.phases || []).filter((ph) => ph.id !== phaseId),
        };
      });

      showToast('success', 'Empty phase deleted');
      fetchProject(false, { tasks: true });
    } catch (err: any) {
      showToast('error', err.message);
    } finally {
      setDeletingPhaseId(null);
    }
  };

  // DELETE TASK
  const handleDeleteTask = async (taskId: string, phaseId: string, taskTitle: string) => {
    if (deletingTaskId === taskId) return;
    if (!window.confirm(`Delete task "${taskTitle}"?`)) return;
    setDeletingTaskId(taskId);
    try {
      const res = await apiFetch(`/api/tasks/${taskId}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete task');

      setProject((prev) => {
        if (!prev) return prev;
        const updatedPhases = (prev.phases || []).map((ph) =>
          ph.id === phaseId
            ? { ...ph, tasks: (ph.tasks || []).filter((t) => t.id !== taskId) }
            : ph
        );
        const allTasks = updatedPhases.flatMap((ph) => ph.tasks || []);
        const completedTasks = allTasks.filter((t) => t.state === 'Completed').length;
        const totalTasks = allTasks.length;
        const progress = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

        return {
          ...prev,
          phases: updatedPhases,
          metrics: prev.metrics
            ? {
              ...prev.metrics,
              progress,
              completedTasks,
              totalTasks,
            }
            : prev.metrics,
        };
      });

      showToast('success', `Task "${taskTitle}" deleted`);
      fetchProject(false, { tasks: true });
    } catch (err: any) {
      showToast('error', err.message);
    } finally {
      setDeletingTaskId(null);
    }
  };

  // CREATE TASK (SINGLE OR BATCH)
  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (taskRows.length === 0) return;

    const canAssignOthers = Boolean(
      isUnrestricted || autoAddToProjects || (project?.ownerId && currentUser?.id && project.ownerId === currentUser.id)
    );

    let hasValidationError = false;
    const validatedRows = taskRows.map((row) => {
      const trimmedTitle = row.title.trim();
      if (!trimmedTitle) {
        hasValidationError = true;
        return { ...row, error: 'Task title is required.' };
      }
      if (trimmedTitle.length > 120) {
        hasValidationError = true;
        return { ...row, error: 'Task title cannot exceed 120 characters.' };
      }
      if (row.startDate && row.endDate && row.endDate < row.startDate) {
        hasValidationError = true;
        return { ...row, error: 'End date cannot be earlier than start date.' };
      }

      const effectiveAssigneeIds = row.isPrivate
        ? currentUser?.id
          ? [currentUser.id]
          : []
        : canAssignOthers
          ? row.assigneeIds
          : currentUser?.id
            ? [currentUser.id]
            : [];

      if (effectiveAssigneeIds.length === 0) {
        hasValidationError = true;
        return {
          ...row,
          error: 'Please select at least one assignee.',
        };
      }

      for (const uid of effectiveAssigneeIds) {
        const assigned = assignableUsers.find((u) => u.id === uid);
        if (assigned?.isOnLeave) {
          hasValidationError = true;
          return {
            ...row,
            error: `Cannot assign task to ${assigned.name}: User is currently on approved leave.`,
          };
        }
      }

      if (row.frequency === 'DAILY') {
        const parsedDailyHours = parseFloat(row.dailyHours);
        if (!parsedDailyHours || parsedDailyHours < 0.5 || parsedDailyHours > 24) {
          hasValidationError = true;
          return {
            ...row,
            error: 'Hours / Day must be between 0.5 and 24 for daily tasks.',
          };
        }
      }

      if (row.plannedHours < 0 || row.plannedHours > 999 || isNaN(row.plannedHours)) {
        hasValidationError = true;
        return { ...row, error: 'Planned hours must be between 0 and 999.' };
      }

      return { ...row, error: null };
    });

    if (hasValidationError) {
      setTaskRows(validatedRows);
      showToast('error', 'Please fix the highlighted task row errors before submitting.');
      return;
    }

    if (submittingRef.current || submitting) return;
    submittingRef.current = true;
    setSubmitting(true);

    try {
      const preparePayload = (row: TaskDraftRow) => {
        const effectiveAssigneeIds = row.isPrivate
          ? currentUser?.id
            ? [currentUser.id]
            : []
          : canAssignOthers
            ? row.assigneeIds
            : currentUser?.id
              ? [currentUser.id]
              : [];
        const startStr = row.startDate || getTodayDateString();
        const endStr = row.endDate || startStr;
        const parsedDailyHours = row.frequency === 'DAILY' ? parseFloat(row.dailyHours) : null;
        const inclusiveDays = computeInclusiveDays(startStr, endStr);
        const computedPlannedHours =
          row.frequency === 'DAILY' && parsedDailyHours
            ? Math.min(999, Math.round(inclusiveDays * parsedDailyHours))
            : Number(row.plannedHours);

        return {
          title: row.title.trim(),
          description: row.description.trim() || null,
          assigneeId: effectiveAssigneeIds.length === 1 ? effectiveAssigneeIds[0] : undefined,
          assigneeIds: effectiveAssigneeIds,
          priority: row.priority,
          startDate: startStr,
          endDate: endStr,
          plannedStart: startStr,
          plannedEnd: endStr,
          plannedHours: computedPlannedHours,
          frequency: row.frequency,
          dailyHours: row.frequency === 'DAILY' ? parsedDailyHours : null,
          isPrivate: row.isPrivate,
        };
      };

      let res: Response;
      if (validatedRows.length === 1) {
        res = await apiFetch('/api/tasks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            phaseId: selectedPhaseId,
            ...preparePayload(validatedRows[0]),
          }),
        });
      } else {
        res = await apiFetch(`/api/projects/${projectId}/phases/${selectedPhaseId}/tasks/bulk`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tasks: validatedRows.map(preparePayload),
          }),
        });
      }

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create task(s)');

      const createdList: Task[] = Array.isArray(data.tasks) && data.tasks.length > 0 ? data.tasks : [data];

      // Immediate local state update with API response
      setProject((prev) => {
        if (!prev) return prev;
        const targetPhaseId = createdList[0]?.phaseId || selectedPhaseId;
        const updatedPhases = prev.phases.map((ph) => {
          if (ph.id === targetPhaseId) {
            const existingIds = new Set((ph.tasks || []).map((t) => t.id));
            const newItems = createdList.filter((t) => !existingIds.has(t.id));
            return {
              ...ph,
              tasks: [...(ph.tasks || []), ...newItems],
            };
          }
          return ph;
        });

        const allTasks = updatedPhases.flatMap((ph) => ph.tasks || []);
        const completedTasks = allTasks.filter((t) => t.state === 'Completed').length;
        const totalTasks = allTasks.length;
        const progress = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

        return {
          ...prev,
          phases: updatedPhases,
          metrics: prev.metrics
            ? {
              ...prev.metrics,
              progress,
              completedTasks,
              totalTasks,
            }
            : prev.metrics,
        };
      });

      const createdCount = data.createdCount ?? createdList.length;
      showToast(
        'success',
        validatedRows.length > 1
          ? `Created ${createdCount} task${createdCount === 1 ? '' : 's'} successfully`
          : createdCount > 1
            ? `Task assigned to ${createdCount} members`
            : `Task "${validatedRows[0].title.trim()}" created`
      );
      setShowNewTaskModal(false);
      setTaskRows([createEmptyTaskRow()]);
      invalidateProjectQueries(queryClient, currentUser?.id, projectId, { tasks: true });
      fetchProject(false, { tasks: true });
    } catch (err: any) {
      showToast('error', err.message);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleSaveProjectName = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!project) return;
    const trimmed = projectNameDraft.trim();
    if (!trimmed) {
      showToast('error', 'Project name cannot be empty.');
      return;
    }
    if (trimmed.length > 150) {
      showToast('error', 'Project name cannot exceed 150 characters.');
      return;
    }
    if (trimmed === project.name) {
      setEditingProjectName(false);
      return;
    }
    if (projectNameSaving) return;
    setProjectNameSaving(true);
    try {
      const res = await apiFetch(`/api/projects/${projectId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast('error', data.error || 'Failed to update project name');
        return;
      }
      setProject((prev) => (prev ? { ...prev, name: data.name || trimmed } : prev));
      setEditingProjectName(false);
      showToast('success', 'Project name updated');
      invalidateProjectQueries(queryClient, currentUser?.id, projectId);
      fetchProject(false, { charter: true });
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to update project name');
    } finally {
      setProjectNameSaving(false);
    }
  };

  // EDIT TASK
  const openEditTaskModal = (task: Task) => {
    setAssignableUsers(usersList as any);
    const startStr = ((task as any).startDate || task.plannedStart || '').slice(0, 10);
    const endStr = (task.plannedEnd || '').slice(0, 10);
    setEditingTask(task);
    setEditTaskForm({
      title: task.title || '',
      description: task.description || '',
      assigneeIds: task.assigneeId ? [task.assigneeId] : [],
      priority: task.priority || 'Normal',
      frequency: normalizeTaskFrequencyLabel(task.frequency),
      startDate: startStr,
      endDate: endStr,
      plannedHours: task.plannedHours ?? 0,
      dailyHours: task.dailyHours != null ? String(task.dailyHours) : '4',
      isPrivate: Boolean(task.isPrivate),
      error: null,
    });
  };

  const handleUpdateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTask) return;

    const trimmedTitle = editTaskForm.title.trim();
    if (!trimmedTitle) {
      setEditTaskForm((prev) => ({ ...prev, error: 'Task title is required.' }));
      return;
    }
    if (trimmedTitle.length > 120) {
      setEditTaskForm((prev) => ({ ...prev, error: 'Task title cannot exceed 120 characters.' }));
      return;
    }
    if (editTaskForm.startDate && editTaskForm.endDate && editTaskForm.endDate < editTaskForm.startDate) {
      setEditTaskForm((prev) => ({ ...prev, error: 'End date cannot be earlier than start date.' }));
      return;
    }

    const parsedDailyHours = editTaskForm.frequency === 'DAILY' ? parseFloat(editTaskForm.dailyHours) : null;
    if (editTaskForm.frequency === 'DAILY' && (!parsedDailyHours || parsedDailyHours < 0.5 || parsedDailyHours > 24)) {
      setEditTaskForm((prev) => ({ ...prev, error: 'Hours / Day must be between 0.5 and 24 for daily tasks.' }));
      return;
    }

    const startStr = editTaskForm.startDate || getTodayDateString();
    const endStr = editTaskForm.endDate || startStr;
    const inclusiveDays = computeInclusiveDays(startStr, endStr);
    const computedPlannedHours =
      editTaskForm.frequency === 'DAILY' && parsedDailyHours
        ? Math.min(999, Math.round(inclusiveDays * parsedDailyHours))
        : Number(editTaskForm.plannedHours);

    if (submittingRef.current || submitting) return;
    submittingRef.current = true;
    setSubmitting(true);

    try {
      const payload: Record<string, any> = {
        title: trimmedTitle,
        description: editTaskForm.description.trim() || null,
        priority: editTaskForm.priority,
        frequency: editTaskForm.frequency,
        startDate: startStr,
        endDate: endStr,
        plannedStart: startStr,
        plannedEnd: endStr,
        plannedHours: computedPlannedHours,
        dailyHours: editTaskForm.frequency === 'DAILY' ? parsedDailyHours : null,
      };
      if (editingTask.createdById === currentUser?.id) {
        payload.isPrivate = editTaskForm.isPrivate;
      }
      if (editTaskForm.isPrivate) {
        payload.assigneeIds = currentUser?.id ? [currentUser.id] : [];
        payload.assigneeId = currentUser?.id || null;
      } else if (canAssignOthers) {
        payload.assigneeIds = editTaskForm.assigneeIds;
        payload.assigneeId = editTaskForm.assigneeIds[0] || null;
      }

      const res = await apiFetch(`/api/tasks/${editingTask.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setEditTaskForm((prev) => ({ ...prev, error: data.error || 'Failed to update task' }));
        return;
      }

      const extraCreated: Task[] = Array.isArray(data.createdTasks) ? data.createdTasks : [];

      setProject((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          phases: prev.phases.map((ph) => {
            const updatedTasks = ph.tasks.map((t) =>
              t.id === editingTask.id ? { ...t, ...data } : t
            );
            if (ph.id === editingTask.phaseId && extraCreated.length > 0) {
              const existingIds = new Set(updatedTasks.map((t) => t.id));
              const newItems = extraCreated.filter((t) => !existingIds.has(t.id));
              return { ...ph, tasks: [...updatedTasks, ...newItems] };
            }
            return { ...ph, tasks: updatedTasks };
          }),
        };
      });

      showToast('success', 'Task updated successfully');
      setEditingTask(null);
      invalidateProjectQueries(queryClient, currentUser?.id, projectId, { tasks: true });
      fetchProject(false, { tasks: true });
    } catch (err: any) {
      setEditTaskForm((prev) => ({ ...prev, error: err?.message || 'Failed to update task' }));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  // TOGGLE DAILY TASK COMPLETION FOR TODAY
  const handleToggleDailyComplete = async (task: Task) => {
    if (togglingDailyTaskId === task.id) return;
    setTogglingDailyTaskId(task.id);
    const todayStr = getTodayDateString();
    try {
      const res = await apiFetch(`/api/tasks/${task.id}/daily-toggle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: todayStr }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update daily completion');

      setProject((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          phases: prev.phases.map((ph) =>
            ph.id === task.phaseId
              ? { ...ph, tasks: ph.tasks.map((t) => (t.id === task.id ? { ...t, ...data } : t)) }
              : ph
          ),
        };
      });

      const isNowDone = Array.isArray(data.completedDates) && data.completedDates.includes(todayStr);
      showToast('success', isNowDone ? 'Marked done for today' : 'Unmarked for today');
      fetchProject(false, { tasks: true });
    } catch (err: any) {
      showToast('error', err.message);
    } finally {
      setTogglingDailyTaskId(null);
    }
  };

  // UPDATE TASK STATE (Strict completion rules!)
  const handleTaskStateChange = async (taskId: string, newState: string) => {
    // 1. Instant optimistic local state update
    let previousState: string = 'Not started';
    setProject((prev) => {
      if (!prev) return prev;
      const updatedPhases = prev.phases.map((ph) => ({
        ...ph,
        tasks: ph.tasks.map((t) => {
          if (t.id === taskId) {
            previousState = t.state;
            return { ...t, state: newState as any };
          }
          return t;
        }),
      }));

      const allTasks = updatedPhases.flatMap((ph) => ph.tasks || []);
      const completedTasks = allTasks.filter((t) => t.state === 'Completed').length;
      const totalTasks = allTasks.length;
      const progress = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

      return {
        ...prev,
        phases: updatedPhases,
        metrics: prev.metrics
          ? {
            ...prev.metrics,
            progress,
            completedTasks,
            totalTasks,
          }
          : prev.metrics,
      };
    });

    try {
      const res = await apiFetch(`/api/tasks/${taskId}/state`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state: newState }),
      });
      const data = await res.json();
      if (!res.ok) {
        // Business rule failure: revert state and expand task to reveal quality checks / blocker
        setExpandedTasks((prev) => ({ ...prev, [taskId]: true }));
        setProject((prev) => {
          if (!prev) return prev;
          const updatedPhases = prev.phases.map((ph) => ({
            ...ph,
            tasks: ph.tasks.map((t) => (t.id === taskId ? { ...t, state: previousState as any } : t)),
          }));
          const allTasks = updatedPhases.flatMap((ph) => ph.tasks || []);
          const completedTasks = allTasks.filter((t) => t.state === 'Completed').length;
          const totalTasks = allTasks.length;
          const progress = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;
          return {
            ...prev,
            phases: updatedPhases,
            metrics: prev.metrics
              ? { ...prev.metrics, progress, completedTasks, totalTasks }
              : prev.metrics,
          };
        });
        throw new Error(data.error || 'Failed to update task state');
      }

      // Merge verified server response into state
      setProject((prev) => {
        if (!prev) return prev;
        const updatedPhases = prev.phases.map((ph) => ({
          ...ph,
          tasks: ph.tasks.map((t) => (t.id === taskId ? { ...t, ...data } : t)),
        }));

        const allTasks = updatedPhases.flatMap((ph) => ph.tasks || []);
        const completedTasks = allTasks.filter((t) => t.state === 'Completed').length;
        const totalTasks = allTasks.length;
        const progress = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

        return {
          ...prev,
          phases: updatedPhases,
          metrics: prev.metrics
            ? {
              ...prev.metrics,
              progress,
              completedTasks,
              totalTasks,
            }
            : prev.metrics,
        };
      });

      showToast('success', `Task state updated to ${newState}`);
      fetchProject(false, { tasks: true });
    } catch (err: any) {
      showToast('error', err.message);
    }
  };

  // TOGGLE QUALITY CHECK
  const handleToggleQualityCheck = async (checkId: string) => {
    try {
      const res = await apiFetch(`/api/tasks/quality-checks/${checkId}/toggle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to toggle check');

      // Immediate local state update for quality check
      setProject((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          phases: prev.phases.map((ph) => ({
            ...ph,
            tasks: ph.tasks.map((t) => ({
              ...t,
              qualityChecks: (t.qualityChecks || []).map((qc) =>
                qc.id === checkId ? { ...qc, ...data } : qc
              ),
            })),
          })),
        };
      });

      fetchProject(false, { tasks: true });
    } catch (err: any) {
      showToast('error', err.message);
    }
  };

  // ADD QUALITY CHECK TO TASK
  const handleAddQualityCheck = async (taskId: string, label: string, mandatory: boolean) => {
    try {
      const res = await apiFetch(`/api/tasks/${taskId}/quality-checks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label, mandatory }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to add check');

      // Immediate local state update
      setProject((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          phases: prev.phases.map((ph) => ({
            ...ph,
            tasks: ph.tasks.map((t) =>
              t.id === taskId
                ? { ...t, qualityChecks: [...(t.qualityChecks || []), data] }
                : t
            ),
          })),
        };
      });

      showToast('success', 'Quality check added');
      fetchProject(false, { tasks: true });
    } catch (err: any) {
      showToast('error', err.message);
    }
  };

  // TOGGLE TASK RISK FLAG
  const handleToggleRiskFlag = async (task: Task) => {
    try {
      if (task.hasRiskFlag) {
        await apiFetch(`/api/tasks/${task.id}/risk-flag`, { method: 'DELETE' });
        setProject((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            phases: prev.phases.map((ph) => ({
              ...ph,
              tasks: ph.tasks.map((t) =>
                t.id === task.id ? { ...t, hasRiskFlag: false, riskFlagReason: null } : t
              ),
            })),
          };
        });
        showToast('success', 'Task risk flag cleared');
      } else {
        const reason = window.prompt('Provide reason for flagging risk on this task:') || 'Execution risk noted';
        await apiFetch(`/api/tasks/${task.id}/risk-flag`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reason }),
        });
        setProject((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            phases: prev.phases.map((ph) => ({
              ...ph,
              tasks: ph.tasks.map((t) =>
                t.id === task.id ? { ...t, hasRiskFlag: true, riskFlagReason: reason } : t
              ),
            })),
          };
        });
        showToast('success', 'Task risk flagged');
      }
      fetchProject(false, { tasks: true, risks: true });
    } catch (err: any) {
      showToast('error', err.message);
    }
  };

  // MARK ISSUE RESOLVED (OPEN -> PENDING_VERIFICATION)
  const handleMarkIssueResolved = async (issueId: string) => {
    try {
      setIssueActionLoadingId(issueId);
      const res = await apiFetch(`/api/issues/${issueId}/mark-resolved`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to mark issue resolved');

      setProject((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          issues: (prev.issues || []).map((i) =>
            i.id === issueId ? { ...i, state: 'Pending Verification' as IssueState } : i
          ),
        };
      });

      showToast('success', 'Issue marked resolved and sent to reporter for verification.');
      fetchProject(false, { issues: true });
    } catch (err: any) {
      showToast('error', err.message || 'Failed to mark issue resolved');
    } finally {
      setIssueActionLoadingId(null);
    }
  };

  // VERIFY & CLOSE ISSUE (PENDING_VERIFICATION -> CLOSED)
  const handleVerifyCloseIssue = async (issueId: string) => {
    try {
      setIssueActionLoadingId(issueId);
      const res = await apiFetch(`/api/issues/${issueId}/verify-close`, {
        method: 'POST',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to verify and close issue');

      setProject((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          issues: (prev.issues || []).map((i) =>
            i.id === issueId ? { ...i, state: 'Closed' as IssueState, closedAt: new Date().toISOString() } : i
          ),
        };
      });

      showToast('success', 'Issue verified and closed.');
      fetchProject(false, { issues: true });
    } catch (err: any) {
      showToast('error', err.message || 'Failed to verify and close issue');
    } finally {
      setIssueActionLoadingId(null);
    }
  };

  // CLOSE ISSUE
  const handleCloseIssue = async (issueId: string) => {
    try {
      const res = await apiFetch(`/api/issues/${issueId}/close`, { method: 'POST' });
      if (!res.ok) throw new Error('Failed to close issue');

      // Immediate local state update
      setProject((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          issues: (prev.issues || []).map((i) =>
            i.id === issueId ? { ...i, state: 'Closed' as any, closedAt: new Date().toISOString() } : i
          ),
        };
      });

      showToast('success', 'Issue marked closed');
      fetchProject(false, { issues: true });
    } catch (err: any) {
      showToast('error', err.message);
    }
  };

  // DELETE ISSUE (permanently deletes from DB and Cloudinary)
  const handleConfirmDeleteIssue = async () => {
    const issue = deleteConfirmIssue;
    if (!issue) return;

    try {
      setDeletingIssueId(issue.id);
      const res = await apiFetch(`/api/issues/${issue.id}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to delete issue');
      }
      setDeleteConfirmIssue(null);
      setProject((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          issues: (prev.issues || []).filter((i) => i.id !== issue.id),
        };
      });
      showToast('success', 'Issue and evidence files deleted permanently from cloud storage.');
      fetchProject(false, { issues: true });
    } catch (err: any) {
      showToast('error', err.message || 'Failed to delete issue');
    } finally {
      setDeletingIssueId(null);
    }
  };

  const toggleSelectProjectIssue = (issueId: string) => {
    setSelectedIssueIds((prev) =>
      prev.includes(issueId) ? prev.filter((id) => id !== issueId) : [...prev, issueId]
    );
  };

  const handleExportProjectIssues = async () => {
    if (!project || isExportingIssues || project.issues.length === 0) return;
    try {
      setIsExportingIssues(true);
      const safeName = project.name.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'Project';
      if (selectedIssueIds.length > 0) {
        await exportIssuesToExcel(
          { ids: selectedIssueIds },
          `Project_${safeName}_Issues.xlsx`
        );
      } else {
        await exportIssuesToExcel(
          {
            projectId: project.id,
            subProjectId: issueSubProjectFilter,
            severity: issueSeverityFilter,
            state: issueStateFilter,
            search: issueSearch.trim() || undefined,
            assignedToMe: issueAssignedToMe || undefined,
          },
          `Project_${safeName}_Issues.xlsx`
        );
      }
      showToast('success', 'Project issues exported to Excel.');
    } catch (err: any) {
      showToast('error', err.message || 'Failed to export project issues.');
    } finally {
      setIsExportingIssues(false);
    }
  };

  // REOPEN / NOT RESOLVED / REASSIGN ISSUE
  const handleReopenIssueSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || submitting) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const res = await apiFetch(`/api/issues/${reopenIssueId}/reopen`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reason: reopenComment.trim() || undefined,
          comment: reopenComment.trim() || undefined,
          assigneeId: reopenAssigneeId || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to reopen issue');

      setProject((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          issues: (prev.issues || []).map((i) =>
            i.id === reopenIssueId
              ? {
                ...i,
                state: 'Open' as IssueState,
                closedAt: null,
                assigneeId: data.issue?.assigneeId ?? i.assigneeId,
                assignee: data.issue?.assignee ?? i.assignee,
                reopenComment: reopenComment.trim() || i.reopenComment,
              }
              : i
          ),
        };
      });

      showToast('success', 'Issue reopened and assignee notified.');
      setShowReopenModal(false);
      setReopenComment('');
      setReopenAssigneeId('');
      setReopenIssueId(null);
      fetchProject(false, { issues: true });
    } catch (err: any) {
      showToast('error', err.message);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  // CREATE RISK
  const handleCreateRisk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRiskDesc.trim()) {
      showToast('error', 'Risk description is required');
      return;
    }
    if (submittingRef.current || submitting) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const res = await apiFetch('/api/risks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          description: newRiskDesc.trim(),
          severity: newRiskSeverity,
          mitigation: newRiskMitigation.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to record risk');

      // Immediate local state update
      setProject((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          risks: [data, ...(prev.risks || [])],
        };
      });

      showToast('success', 'Risk recorded in register');
      setShowNewRiskModal(false);
      setNewRiskDesc('');
      setNewRiskMitigation('');
      fetchProject(false, { risks: true });
    } catch (err: any) {
      showToast('error', err.message);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  // CLOSE RISK
  const handleCloseRisk = async (riskId: string) => {
    try {
      const res = await apiFetch(`/api/risks/${riskId}/close`, { method: 'POST' });
      if (!res.ok) throw new Error('Failed to close risk');

      // Immediate local state update
      setProject((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          risks: (prev.risks || []).map((r) =>
            r.id === riskId ? { ...r, closedAt: new Date().toISOString() } : r
          ),
        };
      });

      showToast('success', 'Risk closed');
      fetchProject(false, { risks: true });
    } catch (err: any) {
      showToast('error', err.message);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4 pb-24">
        <div className="h-6 w-32 bg-surface-hover rounded-md animate-pulse" />
        <div className="h-40 w-full bg-surface rounded-2xl border border-line animate-pulse" />
      </div>
    );
  }

  if (error || !project) {
    return (
      <div className="p-8 rounded-2xl bg-surface border border-line text-center space-y-3">
        <AlertCircle className="w-10 h-10 text-[#B3261E] mx-auto" />
        <h3 className="font-display text-lg font-bold text-ink">Unable to load project</h3>
        <p className="text-xs text-muted max-w-sm mx-auto">{error || 'Project not found'}</p>
        <button
          onClick={onBack}
          className="mt-2 px-4 py-2 rounded-lg bg-brand hover:bg-brand-hover text-white text-xs font-semibold"
        >
          Back to Projects
        </button>
      </div>
    );
  }

  const metrics = project.metrics!;
  const isActualProjectOwner = Boolean(project?.ownerId && currentUser?.id && project.ownerId === currentUser.id);
  const canAssignOthers = Boolean(isUnrestricted || autoAddToProjects || isActualProjectOwner);
  const hasManagementRank = (currentUser?.roleDefinition?.rank ?? 99) <= 2;
  const canManage = isCEO || isUnrestricted || isCTO || hasManagementRank || isActualProjectOwner;
  // Any authenticated project member can create tasks (Employee, ProjectOwner, CTO, CEO)
  const isProjectMember = project.memberships?.some((m) => m.user.id === currentUser?.id) ?? false;
  const isCurrentUserMember = Boolean(
    project.ownerId === currentUser?.id ||
    project.memberships?.some((m: any) => (m.userId || m.user?.id) === currentUser?.id)
  );
  const canAddMembers = Boolean(
    canManage ||
    isUnrestricted ||
    isExecutive ||
    (hasPermission('add_project_member') && isCurrentUserMember)
  );
  const canTransferOwnership = Boolean(
    project.ownerId === currentUser?.id || isUnrestricted || isExecutive
  );
  const canCreateTask = canManage || isProjectMember;

  const eligibleTransferMembers = (project.memberships || []).filter((m: any) => {
    const mUserId = m.userId || m.user?.id;
    return mUserId && mUserId !== project.ownerId && !m.user?.deletedAt;
  });

  return (
    <div className="space-y-5 pb-24">
      {/* Toast Notification */}
      {toastMessage && (
        <div
          className={`fixed top-16 right-4 left-4 sm:left-auto z-50 px-4 py-3 rounded-xl shadow-xl border max-w-md text-xs font-semibold flex items-center justify-between gap-3 bg-surface ${toastMessage.type === 'error'
              ? 'text-danger border-danger/40'
              : 'text-success border-success/40'
            }`}
        >
          <div className="flex items-center gap-2">
            {toastMessage.type === 'error' ? (
              <AlertCircle className="w-4 h-4 text-danger shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
            )}
            <span>{toastMessage.text}</span>
          </div>
          <button onClick={() => setToastMessage(null)} className="opacity-70 hover:opacity-100 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Sticky Compact Project Header */}
      <div className="crest-surface rounded-xl p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 min-w-0 flex-1">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={onBack}
                className="p-2 rounded-lg bg-surface-subtle hover:bg-surface-hover border border-line text-muted hover:text-ink transition-colors cursor-pointer shrink-0"
                title="Back to All Projects"
                aria-label="Back to All Projects"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>

              <div className="shrink-0 relative group">
                <ProjectLogoBadge
                  name={project.name}
                  logoUrl={project.logoUrl}
                  sizeClass="w-10 h-10 sm:w-11 sm:h-11"
                  imageContainerClass="h-10 sm:h-11 max-w-[110px] sm:max-w-[120px] px-2 py-1"
                  roundedClass="rounded-xl"
                  textClass="text-sm"
                />
                {canManage && (
                  <>
                    <input
                      ref={detailLogoInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleDetailLogoChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={logoSaving}
                      onClick={() => detailLogoInputRef.current?.click()}
                      title={logoSaving ? 'Saving logo...' : 'Change project logo'}
                      className="absolute inset-0 rounded-xl bg-black/55 text-white opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity flex items-center justify-center cursor-pointer disabled:opacity-50"
                    >
                      <Camera className="w-4 h-4" />
                    </button>
                  </>
                )}
              </div>

              {/* Mobile Title + Status right beside logo */}
              <div className="sm:hidden min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <h1 className="text-base font-bold text-ink tracking-tight truncate">
                    {project.name}
                  </h1>
                  <StatusBadge
                    status={metrics.status}
                    isOverridden={metrics.isOverridden}
                    overrideInfo={
                      project.statusLogs?.[0]
                        ? {
                          fromStatus: project.statusLogs[0].fromStatus,
                          toStatus: project.statusLogs[0].toStatus,
                          reason: project.statusLogs[0].reason,
                          userName: project.statusLogs[0].user?.name,
                          createdAt: project.statusLogs[0].createdAt,
                        }
                        : null
                    }
                    size="sm"
                  />
                </div>
              </div>
            </div>

            <div className="min-w-0 flex-1">
              <div className="hidden sm:flex items-center gap-2 flex-wrap">
                {editingProjectName ? (
                  <form onSubmit={handleSaveProjectName} className="flex items-center gap-2 flex-wrap">
                    <input
                      type="text"
                      autoFocus
                      maxLength={150}
                      value={projectNameDraft}
                      onChange={(e) => setProjectNameDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          setEditingProjectName(false);
                        }
                      }}
                      disabled={projectNameSaving}
                      className="text-base sm:text-lg font-bold text-ink px-2.5 py-1 rounded-lg border border-line bg-surface-subtle focus:outline-hidden focus:border-brand min-w-[200px]"
                    />
                    <button
                      type="submit"
                      disabled={projectNameSaving}
                      className="crest-btn-primary px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
                    >
                      {projectNameSaving ? 'Saving...' : 'Save'}
                    </button>
                    <button
                      type="button"
                      disabled={projectNameSaving}
                      onClick={() => setEditingProjectName(false)}
                      className="px-2.5 py-1 rounded-lg bg-surface-subtle border border-line text-xs font-semibold text-muted hover:text-ink cursor-pointer"
                    >
                      Cancel
                    </button>
                  </form>
                ) : (
                  <>
                    <h1 className="text-lg sm:text-xl font-bold text-ink tracking-tight truncate">
                      {project.name}
                    </h1>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => {
                          setProjectNameDraft(project.name);
                          setEditingProjectName(true);
                        }}
                        title="Edit project name"
                        className="p-1 rounded-md text-muted hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer shrink-0"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <StatusBadge
                      status={metrics.status}
                      isOverridden={metrics.isOverridden}
                      overrideInfo={
                        project.statusLogs?.[0]
                          ? {
                            fromStatus: project.statusLogs[0].fromStatus,
                            toStatus: project.statusLogs[0].toStatus,
                            reason: project.statusLogs[0].reason,
                            userName: project.statusLogs[0].user?.name,
                            createdAt: project.statusLogs[0].createdAt,
                          }
                          : null
                      }
                      size="sm"
                    />
                  </>
                )}
              </div>

              <div className="grid grid-cols-2 gap-x-3 gap-y-1 sm:flex sm:items-center sm:flex-wrap sm:gap-x-3 text-[11px] sm:text-xs text-muted mt-0.5 tabular-nums">
                <span className="truncate">
                  Sponsor: <strong className="text-ink">{project.sponsor || 'Self'}</strong>
                </span>
                <span className="hidden sm:inline">&bull;</span>
                <span className="truncate">
                  {new Date(project.startDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} –{' '}
                  {new Date(project.endDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                </span>
                <span className="hidden sm:inline">&bull;</span>
                <span className="truncate">
                  Owner: <strong className="text-ink">{project.owner?.name}</strong>
                </span>
                {canAccessBudget && ((project.plannedBudget || 0) > 0 || (project.spendToDate || 0) > 0) && (
                  <>
                    <span className="hidden sm:inline">&bull;</span>
                    <span className="truncate">
                      Budget: <strong className="text-ink">{formatCurrency(project.spendToDate)}</strong> / {formatCurrency(project.plannedBudget)}
                    </span>
                  </>
                )}
                {canAccessBudget && (project.plannedBudget || 0) <= 0 && (project.spendToDate || 0) <= 0 && !executiveView && (
                  <>
                    <span className="hidden sm:inline">&bull;</span>
                    <span className="truncate">
                      Budget: <span className="text-muted">Not set</span>
                    </span>
                  </>
                )}
              </div>
              {logoActionError && (
                <p className="text-xs text-rose-400 font-medium pt-0.5">{logoActionError}</p>
              )}
            </div>
          </div>

          {/* Right Contextual Actions & Compact Progress */}
          <div className="flex items-center justify-between md:justify-end gap-3 shrink-0 pt-2.5 border-t border-line md:border-t-0 md:pt-0">
            <div className="w-32 sm:w-40 space-y-1">
              <div className="flex items-center justify-between text-[11px] tabular-nums">
                <span className="text-muted">Progress</span>
                <span className="font-bold text-ink">{metrics.progress}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-surface-subtle overflow-hidden border border-line">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${Math.min(100, Math.max(0, metrics.progress))}%`,
                    background: 'linear-gradient(90deg, #A8245B 0%, #D49446 100%)',
                  }}
                />
              </div>
            </div>

            {canManage && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowEditProjectDrawer(true)}
                  className="px-3 py-2 rounded-xl bg-surface-subtle hover:bg-surface-hover border border-line text-xs font-semibold text-ink inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  title="Edit project details"
                >
                  <Edit2 className="w-3.5 h-3.5 text-muted" />
                  <span className="hidden sm:inline">Edit Project</span>
                </button>
                <div className="relative" data-header-actions-menu>
                  <button
                    id="project-header-actions-button"
                    type="button"
                    onClick={() => setShowHeaderActionsMenu((prev) => !prev)}
                    className="p-2 rounded-xl bg-surface-subtle hover:bg-surface-hover border border-line text-muted hover:text-ink transition-colors cursor-pointer"
                    title="Project actions"
                    aria-label="Project actions"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>
                  {showHeaderActionsMenu && (
                    <div className="absolute right-0 top-full mt-1.5 w-48 rounded-xl bg-surface border border-line shadow-xl py-1.5 z-50">
                      <button
                        type="button"
                        onClick={() => {
                          setShowHeaderActionsMenu(false);
                          setShowEditProjectDrawer(true);
                        }}
                        className="w-full text-left px-3 py-2 text-xs font-medium text-ink hover:bg-surface-hover flex items-center gap-2 cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5 text-muted" />
                        <span>Edit Project Details</span>
                      </button>
                      <button
                        id="status-override-button"
                        type="button"
                        onClick={() => {
                          setShowHeaderActionsMenu(false);
                          setShowOverrideModal(true);
                        }}
                        className="w-full text-left px-3 py-2 text-xs font-medium text-ink hover:bg-surface-hover flex items-center gap-2 cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5 text-accent" />
                        <span>Override Status</span>
                      </button>
                      <button
                        type="button"
                        disabled={logoSaving}
                        onClick={() => {
                          setShowHeaderActionsMenu(false);
                          detailLogoInputRef.current?.click();
                        }}
                        className="w-full text-left px-3 py-2 text-xs font-medium text-ink hover:bg-surface-hover flex items-center gap-2 cursor-pointer disabled:opacity-50"
                      >
                        <Camera className="w-3.5 h-3.5 text-muted" />
                        <span>{project.logoUrl ? 'Change Logo' : 'Upload Logo'}</span>
                      </button>
                      {project.logoUrl && (
                        <button
                          type="button"
                          disabled={logoSaving}
                          onClick={() => {
                            setShowHeaderActionsMenu(false);
                            void handleRemoveDetailLogo();
                          }}
                          className="w-full text-left px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 flex items-center gap-2 cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove Logo</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Compact 4-Card Executive KPI Strip */}
      {(() => {
        const allProjectTasks = project.phases.flatMap((ph) => ph.tasks);
        const todayStr = getLocalTodayString();
        const doneCount = metrics.summary?.done ?? allProjectTasks.filter((t) => t.state === 'Completed').length;
        const activeCount = metrics.summary?.active ?? (allProjectTasks.length - doneCount);
        const overdueTasksCount =
          metrics.summary?.overdue ??
          allProjectTasks.filter((t) => {
            if (t.state === 'Completed') return false;
            const end = toLocalDayString((t as any).endDate ?? t.plannedEnd);
            return Boolean(end && end < todayStr);
          }).length;
        const riskFlaggedCount =
          metrics.summary?.riskFlagged ??
          allProjectTasks.filter((t) => Boolean((t as any).hasRiskFlag) && t.state !== 'Completed').length;
        const openIssuesCount = metrics.summary?.openIssues ?? project.issues.filter((i) => i.state !== 'Closed').length;
        const criticalIssuesCount =
          metrics.summary?.criticalIssues ??
          project.issues.filter((i) => (i.severity === 'Critical' || i.severity === 'Major') && i.state !== 'Closed').length;
        const openRisksCount = metrics.summary?.openRisks ?? project.risks.filter((r) => !r.closedAt).length;

        const endDay = toLocalDayString(project.endDate);
        let daysDelta = 0;
        if (endDay) {
          const [ey, em, ed] = endDay.split('-').map(Number);
          const [ty, tm, td] = todayStr.split('-').map(Number);
          const eUtc = Date.UTC(ey, (em || 1) - 1, ed || 1);
          const tUtc = Date.UTC(ty, (tm || 1) - 1, td || 1);
          daysDelta = Math.round((eUtc - tUtc) / 86400000);
        }

        const hasBudget = canAccessBudget && (project.plannedBudget || 0) > 0;
        const budgetPct = hasBudget ? Math.round(((project.spendToDate || 0) / project.plannedBudget) * 100) : 0;

        return (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {/* 1. Progress & Task Split */}
            <div className="crest-surface rounded-xl p-3.5 space-y-1">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted">
                <span>Progress</span>
                <CheckCircle2 className="w-3.5 h-3.5 text-brand" />
              </div>
              <div className="text-xl font-bold text-ink tabular-nums">{metrics.progress}%</div>
              <div className="text-[11px] text-muted tabular-nums">
                {doneCount} Done &middot; {activeCount} Active
                {overdueTasksCount > 0 && (
                  <span className="text-rose-600 dark:text-rose-400 font-semibold">
                    {' '}&middot; {overdueTasksCount} Overdue
                  </span>
                )}
              </div>
            </div>

            {/* 2. Schedule Health */}
            <div className="crest-surface rounded-xl p-3.5 space-y-1">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted">
                <span>Schedule Health</span>
                <Clock className={`w-3.5 h-3.5 ${daysDelta < 0 || overdueTasksCount > 0 ? 'text-amber-500' : 'text-emerald-500'}`} />
              </div>
              <div className="flex items-baseline gap-2">
                <span className={`text-xl font-bold tabular-nums ${daysDelta < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-ink'}`}>
                  {daysDelta < 0 ? `${Math.abs(daysDelta)}d overdue` : `${daysDelta}d left`}
                </span>
              </div>
              <div className="text-[11px] text-muted tabular-nums">
                {overdueTasksCount} overdue {overdueTasksCount === 1 ? 'task' : 'tasks'}
              </div>
            </div>

            {/* 3. Issues & Risks */}
            <button
              type="button"
              onClick={() => setActiveTab('issues')}
              className="crest-surface rounded-xl p-3.5 space-y-1 text-left hover:border-brand/40 transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted">
                <span>Issues &amp; Risks</span>
                <AlertTriangle className={`w-3.5 h-3.5 ${criticalIssuesCount > 0 ? 'text-rose-500' : 'text-amber-500'}`} />
              </div>
              <div className="text-xl font-bold text-ink tabular-nums">
                {openIssuesCount} Open Issues
              </div>
              <div className="text-[11px] text-muted tabular-nums">
                {criticalIssuesCount > 0 && (
                  <span className="text-rose-600 dark:text-rose-400 font-semibold">
                    {criticalIssuesCount} Critical/High &middot;{' '}
                  </span>
                )}
                {openRisksCount} Open {openRisksCount === 1 ? 'Risk' : 'Risks'}
              </div>
            </button>

            {/* 4. Budget or Risk-Flagged */}
            {hasBudget ? (
              <button
                type="button"
                onClick={() => setActiveTab('budget')}
                className="crest-surface rounded-xl p-3.5 space-y-1 text-left hover:border-brand/40 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted">
                  <span>Budget Utilized</span>
                  <DollarSign className={`w-3.5 h-3.5 ${budgetPct > 100 ? 'text-rose-500' : 'text-brand'}`} />
                </div>
                <div className={`text-xl font-bold tabular-nums ${budgetPct > 100 ? 'text-rose-600 dark:text-rose-400' : 'text-ink'}`}>
                  {budgetPct}%
                </div>
                <div className="text-[11px] text-muted tabular-nums truncate">
                  {formatCurrency(project.spendToDate)} / {formatCurrency(project.plannedBudget)}
                  {budgetPct > 100 ? ' (Over budget)' : ''}
                </div>
              </button>
            ) : (
              <div className="crest-surface rounded-xl p-3.5 space-y-1">
                <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted">
                  <span>Risk-Flagged Tasks</span>
                  <Flag className={`w-3.5 h-3.5 ${riskFlaggedCount > 0 ? 'text-amber-500' : 'text-muted'}`} />
                </div>
                <div className="text-xl font-bold text-ink tabular-nums">
                  {riskFlaggedCount} Risk-Flagged
                </div>
                <div className="text-[11px] text-muted tabular-nums">
                  {openRisksCount} Open {openRisksCount === 1 ? 'Risk' : 'Risks'}
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* Mobile Tab Strip (lg:hidden) */}
      <div className="lg:hidden flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {[
          { key: 'phases', label: 'Phases & Tasks', count: project.phases.length },
          { key: 'overview', label: 'Overview' },
          { key: 'issues', label: 'Issues', count: project.issues.filter((i) => i.state !== 'Closed').length },
          { key: 'risks', label: 'Risks', count: project.risks.filter((r) => !r.closedAt).length },
          ...(canAccessBudget ? [{ key: 'budget', label: 'Budget' }] : []),
          { key: 'documents', label: 'Documents' },
          { key: 'chat', label: 'Discussion' },
          { key: 'changelog', label: 'Change Log' },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key as any)}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer flex items-center gap-1.5 shrink-0 ${activeTab === tab.key
                ? 'crest-btn-primary'
                : 'bg-surface border border-line text-muted hover:text-ink'
              }`}
          >
            <span>{tab.label}</span>
            {tab.count !== undefined && (
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-black/25 tabular-nums">
                {tab.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Two-Column Workspace Body */}
      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* Left Vertical Grouped Sub-Nav (lg+) */}
        <aside className="hidden lg:flex lg:w-56 shrink-0 flex-col gap-5 sticky top-4 self-start crest-surface rounded-xl p-3">
          {[
            {
              group: 'Execution',
              items: [
                { key: 'overview', label: 'Overview & Charter', icon: FileText },
                { key: 'phases', label: 'Phases & Tasks', icon: Layers, count: project.phases.length },
                {
                  key: 'issues',
                  label: 'Issues',
                  icon: AlertOctagon,
                  count: project.issues.filter((i) => i.state !== 'Closed').length,
                },
                {
                  key: 'risks',
                  label: 'Risks',
                  icon: AlertTriangle,
                  count: project.risks.filter((r) => !r.closedAt).length,
                },
              ],
            },
            {
              group: 'Governance',
              items: [
                ...(canAccessBudget ? [{ key: 'budget', label: 'Budget', icon: DollarSign }] : []),
                { key: 'documents', label: 'Documents', icon: Paperclip },
              ],
            },
            {
              group: 'Activity',
              items: [
                { key: 'chat', label: 'Discussion', icon: MessageSquare },
                { key: 'changelog', label: 'Change Log', icon: History },
              ],
            },
          ].map((section) => (
            <div key={section.group} className="space-y-1">
              <div className="px-2.5 text-[10px] font-bold uppercase tracking-wider text-muted/70">
                {section.group}
              </div>
              <div className="space-y-0.5">
                {section.items.map((tab) => {
                  const Icon = tab.icon;
                  const isActive = activeTab === tab.key;
                  return (
                    <button
                      key={tab.key}
                      id={`tab-btn-${tab.key}`}
                      type="button"
                      onClick={() => setActiveTab(tab.key as any)}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${isActive
                          ? 'bg-accent-soft text-ink border-l-2 border-brand'
                          : 'text-muted hover:text-ink hover:bg-surface-subtle border-l-2 border-transparent'
                        }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-accent' : 'text-muted'}`} />
                        <span className="truncate">{tab.label}</span>
                      </span>
                      {'count' in tab && tab.count !== undefined && (
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded-full tabular-nums shrink-0 ${isActive
                              ? 'bg-brand text-white'
                              : 'bg-surface-subtle text-muted border border-line'
                            }`}
                        >
                          {tab.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </aside>

        {/* Right Content Stage */}
        <div className="flex-1 min-w-0 w-full">

          {/* TAB 1: PHASES & TASKS */}
          {activeTab === 'phases' && (
            <div className="space-y-4 sm:space-y-6">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base sm:text-lg font-bold text-ink">
                  Execution Phases ({project.phases.length})
                </h3>
                {canManage && (
                  <button
                    id="add-phase-button"
                    onClick={() => {
                      const today = getLocalTodayString();
                      setNewPhaseStart(today);
                      if (project?.endDate) {
                        const projectEnd = project.endDate.slice(0, 10);
                        setNewPhaseEnd(projectEnd >= today ? projectEnd : today);
                      }
                      setShowNewPhaseModal(true);
                    }}
                    className="px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-lg bg-brand hover:bg-brand-hover text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer min-h-[36px] sm:min-h-[44px] shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Phase
                  </button>
                )}
              </div>

              {project.phases.length === 0 && (
                <div className="p-8 rounded-2xl bg-surface border border-line text-center space-y-2">
                  <p className="text-xs text-muted">No phases have been created for this project yet.</p>
                </div>
              )}

              {project.phases.length > 0 && (() => {
                const memberTaskCounts = new Map<string, number>();
                let unassignedTaskCount = 0;
                let myTaskCount = 0;
                const memberMap = new Map<string, { id: string; name: string }>();

                for (const m of project.memberships || []) {
                  if (m.user?.id) {
                    memberMap.set(m.user.id, { id: m.user.id, name: m.user.name });
                  }
                }
                for (const p of project.phases) {
                  for (const t of p.tasks) {
                    if (!t.assigneeId) {
                      unassignedTaskCount += 1;
                    } else {
                      memberTaskCounts.set(t.assigneeId, (memberTaskCounts.get(t.assigneeId) || 0) + 1);
                      if (currentUser?.id && t.assigneeId === currentUser.id) {
                        myTaskCount += 1;
                      }
                      if (t.assignee?.id && !memberMap.has(t.assignee.id)) {
                        memberMap.set(t.assignee.id, { id: t.assignee.id, name: t.assignee.name });
                      }
                    }
                  }
                }
                const sortedMemberOptions = Array.from(memberMap.values()).sort((a, b) =>
                  a.name.localeCompare(b.name)
                );

                const combinedAssigneeValue =
                  taskMemberFilter !== 'ALL'
                    ? taskMemberFilter === 'ME'
                      ? 'SELF'
                      : taskMemberFilter
                    : taskAssigneeScope;

                const handleCombinedAssigneeChange = (val: string) => {
                  hasUserChangedTaskFilterRef.current = true;
                  if (val === 'ALL' || val === 'SELF' || val === 'OTHERS') {
                    setTaskAssigneeScope(val);
                    setTaskMemberFilter('ALL');
                  } else {
                    setTaskAssigneeScope('ALL');
                    setTaskMemberFilter(val);
                  }
                };

                const assigneeOptions = [
                  { value: 'ALL', label: 'All Assignees' },
                  { value: 'SELF', label: `My Tasks (${myTaskCount})` },
                  { value: 'OTHERS', label: 'Others' },
                  { value: 'UNASSIGNED', label: `Unassigned (${unassignedTaskCount})` },
                  ...sortedMemberOptions.map((m) => ({
                    value: m.id,
                    label: `${m.name} (${memberTaskCounts.get(m.id) || 0})`,
                  })),
                ];

                const scheduleValue = showCustomDatePicker || customDateFilter ? 'CUSTOM' : dateFilterPreset;
                const handleScheduleChange = (val: string) => {
                  hasUserChangedTaskFilterRef.current = true;
                  if (val === 'CUSTOM') {
                    setShowCustomDatePicker(true);
                    if (!customDateFilter) {
                      setCustomDateFilter(getLocalTodayString());
                    }
                  } else {
                    setShowCustomDatePicker(false);
                    setCustomDateFilter('');
                    setDateFilterPreset(val as TaskDateFilterPreset);
                  }
                };

                const scheduleOptions = [
                  { value: 'ALL', label: 'All Dates' },
                  { value: 'TODAY', label: 'Today' },
                  { value: 'OVERDUE', label: 'Overdue' },
                  { value: 'WEEK', label: 'This Week' },
                  { value: 'DAILY_ONLY', label: 'Daily Only' },
                  { value: 'QUARTER', label: 'Next 90d' },
                  { value: 'CUSTOM', label: 'Pick Date...' },
                ];

                const phaseOptions = [
                  { value: 'ALL', label: `All Phases (${project.phases.length})` },
                  ...project.phases.map((ph) => ({
                    value: ph.id,
                    label: `Phase ${ph.order}: ${ph.name}${ph.isArchived ? ' (Archived)' : ''}`,
                  })),
                ];

                const activePhasesList = project.phases.filter((ph) => !ph.isArchived);
                const firstActiveWithTasksId =
                  activePhasesList.find((ph) => ph.tasks.some((t) => t.state !== 'Completed'))?.id ||
                  activePhasesList[0]?.id;
                const isPhaseExpandedByDefault = (ph: (typeof project.phases)[number]) => {
                  if (ph.isArchived) return false;
                  if (activePhasesList.length >= 4) {
                    return ph.id === firstActiveWithTasksId;
                  }
                  return true;
                };
                const areAllExpanded = project.phases.every((ph) =>
                  ph.id in collapsedPhases ? !collapsedPhases[ph.id] : isPhaseExpandedByDefault(ph)
                );

                const defaultScope = executiveView ? 'ALL' : 'SELF';
                const defaultDatePreset: TaskDateFilterPreset = executiveView ? 'ALL' : 'TODAY';
                const hasDateFilterActive = dateFilterPreset !== 'ALL' || Boolean(customDateFilter);
                const hasNonDefaultFilters =
                  taskAssigneeScope !== defaultScope ||
                  taskMemberFilter !== 'ALL' ||
                  selectedPhaseFilter !== 'ALL' ||
                  dateFilterPreset !== defaultDatePreset ||
                  dateFilterField !== 'dueDate' ||
                  hasDateFilterActive ||
                  Boolean(taskSearch.trim());

                const resetToRoleDefault = () => {
                  hasUserChangedTaskFilterRef.current = false;
                  setTaskAssigneeScope(defaultScope);
                  setTaskMemberFilter('ALL');
                  setSelectedPhaseFilter('ALL');
                  setDateFilterPreset(defaultDatePreset);
                  setDateFilterField('dueDate');
                  setCustomDateFilter('');
                  setShowCustomDatePicker(false);
                  setTaskSearch('');
                  setShowMobileTaskFilters(false);
                };

                const todayKeyForLabel = getLocalTodayString();
                const assigneeLabel =
                  assigneeOptions.find((o) => o.value === combinedAssigneeValue)?.label || 'All Assignees';
                const scheduleLabel = customDateFilter
                  ? `${dateFilterField === 'createdAt' ? 'Added' : 'Due'}: ${customDateFilter}`
                  : dateFilterPreset === 'TODAY'
                    ? `Today · ${dateFilterField === 'createdAt' ? 'Added Date' : 'Due Date'} (${todayKeyForLabel})`
                    : dateFilterPreset === 'OVERDUE'
                      ? 'Overdue'
                      : `${scheduleOptions.find((o) => o.value === dateFilterPreset)?.label || 'All Dates'}${dateFilterField === 'createdAt' ? ' · Added Date' : ''
                      }`;

                return (
                  <div className="space-y-2">
                    {/* Single-Row Compact Responsive Toolbar */}
                    <div className="bg-surface border border-line rounded-xl p-2.5 flex flex-wrap items-center gap-2">
                      <div className="relative flex-1 min-w-[200px]">
                        <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={taskSearch}
                          onChange={(e) => {
                            hasUserChangedTaskFilterRef.current = true;
                            setTaskSearch(e.target.value);
                          }}
                          placeholder="Search tasks by title, description, or assignee..."
                          className="w-full pl-8 pr-7 py-1.5 rounded-lg border border-line bg-surface-subtle text-xs text-ink placeholder:text-muted min-h-[36px] focus:outline-hidden focus:border-accent"
                        />
                        {taskSearch && (
                          <button
                            type="button"
                            onClick={() => setTaskSearch('')}
                            aria-label="Clear task search"
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-ink cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <SoftSelect
                        value={combinedAssigneeValue}
                        onChange={handleCombinedAssigneeChange}
                        aria-label="Filter tasks by assignee"
                        className="shrink-0 min-w-[140px] [&>button]:h-9 [&>button]:min-h-[36px] [&>button]:rounded-lg [&>button]:px-3 [&>button]:text-xs"
                        options={assigneeOptions}
                      />

                      <SoftSelect
                        value={scheduleValue}
                        onChange={handleScheduleChange}
                        aria-label="Filter tasks by schedule"
                        className="shrink-0 min-w-[130px] [&>button]:h-9 [&>button]:min-h-[36px] [&>button]:rounded-lg [&>button]:px-3 [&>button]:text-xs"
                        options={scheduleOptions}
                      />

                      <SoftSelect
                        value={dateFilterField}
                        onChange={(val) => {
                          hasUserChangedTaskFilterRef.current = true;
                          setDateFilterField(val as TaskDateFilterField);
                        }}
                        aria-label="Filter by due date or added date"
                        className="shrink-0 min-w-[132px] [&>button]:h-9 [&>button]:min-h-[36px] [&>button]:rounded-lg [&>button]:px-3 [&>button]:text-xs"
                        options={[
                          { value: 'dueDate', label: 'By Due Date' },
                          { value: 'createdAt', label: 'By Added Date' },
                        ]}
                      />

                      {(showCustomDatePicker || customDateFilter) && (
                        <input
                          type="date"
                          value={customDateFilter}
                          onChange={(e) => {
                            hasUserChangedTaskFilterRef.current = true;
                            setCustomDateFilter(e.target.value);
                          }}
                          aria-label="Pick specific task date"
                          className="px-2.5 py-1 rounded-lg border border-line bg-surface-subtle text-xs text-ink h-9 focus:outline-hidden focus:border-accent"
                        />
                      )}

                      {project.phases.length > 1 && (
                        <SoftSelect
                          value={selectedPhaseFilter}
                          onChange={(val) => {
                            hasUserChangedTaskFilterRef.current = true;
                            setSelectedPhaseFilter(val);
                            if (val !== 'ALL') {
                              setCollapsedPhases((prev) => ({ ...prev, [val]: false }));
                            }
                          }}
                          aria-label="Filter by phase"
                          className="shrink-0 min-w-[150px] max-w-[220px] [&>button]:h-9 [&>button]:min-h-[36px] [&>button]:rounded-lg [&>button]:px-3 [&>button]:text-xs"
                          options={phaseOptions}
                        />
                      )}

                      {selectedPhaseFilter === 'ALL' && (
                        <button
                          type="button"
                          onClick={() => {
                            const nextCollapsed: Record<string, boolean> = {};
                            project.phases.forEach((ph) => {
                              nextCollapsed[ph.id] = areAllExpanded;
                            });
                            setCollapsedPhases(nextCollapsed);
                          }}
                          className="shrink-0 h-9 px-3 rounded-lg bg-surface-subtle hover:bg-surface-hover border border-line text-xs font-semibold text-ink cursor-pointer transition-colors"
                        >
                          {areAllExpanded ? 'Collapse All' : 'Expand All'}
                        </button>
                      )}
                    </div>

                    {/* Active Filters Strip (shown ONLY when non-default filters or search are active) */}
                    {hasNonDefaultFilters && (
                      <div className="bg-surface-subtle border border-line rounded-xl px-3 py-2 flex items-center justify-between gap-2 flex-wrap text-xs">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-muted font-medium">Active filters:</span>
                          {combinedAssigneeValue !== defaultScope && (
                            <span className="px-2 py-0.5 rounded-md bg-accent-soft text-accent font-semibold">
                              {assigneeLabel}
                            </span>
                          )}
                          {(dateFilterPreset !== 'ALL' || Boolean(customDateFilter)) && (
                            <span className="px-2 py-0.5 rounded-md bg-accent-soft text-accent font-semibold">
                              {scheduleLabel}
                            </span>
                          )}
                          {selectedPhaseFilter !== 'ALL' && (
                            <span className="px-2 py-0.5 rounded-md bg-accent-soft text-accent font-semibold">
                              {phaseOptions.find((p) => p.value === selectedPhaseFilter)?.label || 'Phase'}
                            </span>
                          )}
                          {taskSearch.trim() && (
                            <span className="px-2 py-0.5 rounded-md bg-surface border border-line text-ink font-medium">
                              &ldquo;{taskSearch.trim()}&rdquo;
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={resetToRoleDefault}
                          className="text-xs font-semibold text-accent hover:underline cursor-pointer shrink-0"
                        >
                          Reset
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="space-y-3.5 sm:space-y-4">
                {(() => {
                  const isTaskListFiltered =
                    taskAssigneeScope !== 'ALL' ||
                    taskMemberFilter !== 'ALL' ||
                    dateFilterPreset !== 'ALL' ||
                    Boolean(customDateFilter) ||
                    Boolean(taskSearch.trim());
                  const searchLower = taskSearch.trim().toLowerCase();

                  const todayDayStr = getLocalTodayString();
                  const phaseEntries = project.phases.map((phase) => {
                    const completedTasksCount = phase.tasks.filter((t) => t.state === 'Completed').length;
                    const totalTasksCount = phase.tasks.length;
                    const phasePct = totalTasksCount > 0 ? Math.round((completedTasksCount / totalTasksCount) * 100) : 0;
                    const visibleTasks = phase.tasks.filter((t) => {
                      if (taskAssigneeScope === 'SELF') {
                        if (!currentUser?.id || t.assigneeId !== currentUser.id) return false;
                      } else if (taskAssigneeScope === 'OTHERS') {
                        if (currentUser?.id && t.assigneeId === currentUser.id) return false;
                      }
                      if (taskMemberFilter === 'ME') {
                        if (!currentUser?.id || t.assigneeId !== currentUser.id) return false;
                      } else if (taskMemberFilter === 'UNASSIGNED') {
                        if (t.assigneeId) return false;
                      } else if (taskMemberFilter !== 'ALL') {
                        if (t.assigneeId !== taskMemberFilter) return false;
                      }
                      if (!matchesTaskDateFilter(t, dateFilterPreset, customDateFilter || undefined, dateFilterField)) {
                        return false;
                      }
                      if (searchLower) {
                        const titleMatch = t.title.toLowerCase().includes(searchLower);
                        const descMatch = (t.description || '').toLowerCase().includes(searchLower);
                        const assigneeMatch = (t.assignee?.name || '').toLowerCase().includes(searchLower);
                        if (!titleMatch && !descMatch && !assigneeMatch) return false;
                      }
                      return true;
                    });
                    const activeTasksCount = totalTasksCount - completedTasksCount;
                    const overdueTasksCount = phase.tasks.filter((t) => {
                      if (t.state === 'Completed') return false;
                      const end = toLocalDayString((t as any).endDate ?? t.plannedEnd);
                      return Boolean(end && end < todayDayStr);
                    }).length;
                    return {
                      phase,
                      completedTasksCount,
                      activeTasksCount,
                      overdueTasksCount,
                      totalTasksCount,
                      phasePct,
                      visibleTasks,
                    };
                  });

                  const activePhasesList = project.phases.filter((ph) => !ph.isArchived);
                  const firstActiveWithTasksId =
                    activePhasesList.find((ph) =>
                      ph.tasks.some((t) => t.state !== 'Completed')
                    )?.id || activePhasesList[0]?.id;

                  const isPhaseExpanded = (phase: (typeof project.phases)[number]) => {
                    if (selectedPhaseFilter !== 'ALL') return true;
                    if (searchLower.length > 0) return true;
                    if (phase.id in collapsedPhases) return !collapsedPhases[phase.id];
                    if (phase.isArchived) return false;
                    if (activePhasesList.length >= 4) {
                      return phase.id === firstActiveWithTasksId;
                    }
                    return true;
                  };

                  const phaseFilteredEntries =
                    selectedPhaseFilter !== 'ALL'
                      ? phaseEntries.filter((entry) => entry.phase.id === selectedPhaseFilter)
                      : phaseEntries;

                  const renderedPhases =
                    taskMemberFilter !== 'ALL'
                      ? phaseFilteredEntries.filter((entry) => entry.visibleTasks.length > 0)
                      : phaseFilteredEntries;

                  const selectedMemberDisplay =
                    taskMemberFilter === 'ME'
                      ? 'you'
                      : taskMemberFilter === 'UNASSIGNED'
                        ? 'Unassigned'
                        : project.memberships?.find((m) => m.user?.id === taskMemberFilter)?.user?.name ||
                        project.phases.flatMap((p) => p.tasks).find((t) => t.assigneeId === taskMemberFilter)?.assignee?.name ||
                        'this member';

                  if (taskMemberFilter !== 'ALL' && renderedPhases.length === 0) {
                    return (
                      <div className="p-8 rounded-2xl bg-surface border border-line text-center space-y-2.5">
                        <p className="text-xs text-muted">
                          No tasks assigned to <strong className="text-ink">{selectedMemberDisplay}</strong> match the current filters.
                        </p>
                        <button
                          type="button"
                          onClick={() => setTaskMemberFilter('ALL')}
                          className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-accent-soft text-accent hover:opacity-90 cursor-pointer"
                        >
                          Show All Members
                        </button>
                      </div>
                    );
                  }

                  const totalVisibleTasksAcrossPhases = renderedPhases.reduce(
                    (sum, entry) => sum + entry.visibleTasks.length,
                    0
                  );
                  const totalProjectTaskCount = project.phases.reduce((sum, ph) => sum + ph.tasks.length, 0);

                  return (
                    <>
                      {isTaskListFiltered && totalProjectTaskCount > 0 && totalVisibleTasksAcrossPhases === 0 && (
                        <div className="p-5 rounded-2xl bg-surface border border-line text-center space-y-2.5">
                          <p className="text-xs text-muted">
                            {taskAssigneeScope === 'SELF' && dateFilterPreset === 'TODAY'
                              ? `No tasks assigned to you for Today (${totalProjectTaskCount} total tasks in this project).`
                              : `0 of ${totalProjectTaskCount} project tasks match your active filters.`}
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              hasUserChangedTaskFilterRef.current = true;
                              setTaskAssigneeScope('ALL');
                              setTaskMemberFilter('ALL');
                              setSelectedPhaseFilter('ALL');
                              setCustomDateFilter('');
                              setShowCustomDatePicker(false);
                              setDateFilterPreset('ALL');
                              setTaskSearch('');
                            }}
                            className="px-4 py-2 rounded-xl text-xs font-semibold bg-brand text-[var(--theme-on-brand)] hover:opacity-90 cursor-pointer"
                          >
                            Show all {totalProjectTaskCount} project tasks
                          </button>
                        </div>
                      )}
                      {renderedPhases.map(({ phase, completedTasksCount, activeTasksCount, overdueTasksCount, totalTasksCount, phasePct, visibleTasks }) => {
                        const expanded = isPhaseExpanded(phase);
                        const isPhaseMenuOpen = openPhaseMenuId === phase.id;
                        return (
                          <div
                            key={phase.id}
                            id={`phase-card-${phase.id}`}
                            className="crest-surface rounded-xl overflow-visible"
                          >
                            {/* Slim Collapsible Phase Header Bar */}
                            <div
                              role="button"
                              tabIndex={0}
                              aria-expanded={expanded}
                              onClick={() =>
                                setCollapsedPhases((prev) => ({
                                  ...prev,
                                  [phase.id]: expanded,
                                }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  setCollapsedPhases((prev) => ({
                                    ...prev,
                                    [phase.id]: expanded,
                                  }));
                                }
                              }}
                              className={`px-4 py-3 bg-surface-subtle/90 rounded-t-xl ${expanded ? 'border-b border-line' : 'rounded-b-xl'
                                } flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer select-none hover:bg-surface-hover/50 transition-colors`}
                            >
                              <div className="space-y-1.5 min-w-0 flex-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-muted shrink-0">
                                    {expanded ? (
                                      <ChevronDown className="w-4 h-4" />
                                    ) : (
                                      <ChevronRight className="w-4 h-4" />
                                    )}
                                  </span>
                                  <span className="text-[10px] font-bold text-brand bg-accent-soft border border-brand/35 px-2 py-0.5 rounded-md shrink-0 tabular-nums">
                                    Phase {phase.order}
                                  </span>
                                  <h4 className="font-bold text-sm text-ink truncate">
                                    {phase.name}
                                  </h4>
                                  <span
                                    className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border shrink-0 tabular-nums ${activeTasksCount > 0
                                        ? 'bg-amber-500/15 text-amber-300 border-amber-500/30 [[data-theme="light"]_&]:bg-amber-100 [[data-theme="light"]_&]:text-amber-800 [[data-theme="light"]_&]:border-amber-300'
                                        : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 [[data-theme="light"]_&]:bg-emerald-100 [[data-theme="light"]_&]:text-emerald-800 [[data-theme="light"]_&]:border-emerald-300'
                                      }`}
                                  >
                                    {activeTasksCount} active
                                  </span>
                                  {phase.isArchived && (
                                    <span className="text-[10px] bg-surface border border-line text-muted px-2 py-0.5 rounded-full shrink-0">
                                      Archived
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-2.5 flex-wrap text-[11px] text-muted tabular-nums pl-6">
                                  <span>
                                    {new Date(phase.plannedStart).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} –{' '}
                                    {new Date(phase.plannedEnd).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                                  </span>
                                  <span>&bull;</span>
                                  <span>
                                    {activeTasksCount} active &middot; {completedTasksCount} done
                                    {overdueTasksCount > 0 && (
                                      <span className="text-rose-600 dark:text-rose-400 font-semibold">
                                        {' '}&middot; {overdueTasksCount} overdue
                                      </span>
                                    )}
                                    {isTaskListFiltered && visibleTasks.length !== totalTasksCount && (
                                      <span className="text-ink font-medium">
                                        {' '}&middot; Showing {visibleTasks.length} of {totalTasksCount}
                                      </span>
                                    )}
                                  </span>
                                  <div className="w-24 h-1.5 rounded-full bg-surface border border-line overflow-hidden hidden sm:block">
                                    <div
                                      className="h-full rounded-full transition-all"
                                      style={{
                                        width: `${Math.min(100, Math.max(0, phasePct))}%`,
                                        background: 'linear-gradient(90deg, #A8245B 0%, #D49446 100%)',
                                      }}
                                    />
                                  </div>
                                </div>
                              </div>

                              <div
                                className="flex items-center gap-1.5 shrink-0 self-start sm:self-auto"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {canCreateTask && (
                                  <button
                                    id={`add-task-btn-${phase.id}`}
                                    onClick={() => {
                                      setSelectedPhaseId(phase.id);
                                      setTaskRows([
                                        createEmptyTaskRow({
                                          assigneeIds: canAssignOthers ? [] : currentUser?.id ? [currentUser.id] : [],
                                        }),
                                      ]);
                                      setShowNewTaskModal(true);
                                      setAssignableUsers(usersList as any);
                                    }}
                                    className="px-3 py-1.5 rounded-lg bg-surface hover:bg-surface-hover border border-line text-xs font-semibold text-ink flex items-center gap-1 cursor-pointer transition-colors"
                                  >
                                    <Plus className="w-3.5 h-3.5 text-accent" />
                                    Task
                                  </button>
                                )}
                                {canManage && (
                                  <div className="relative" data-phase-actions-menu>
                                    <button
                                      type="button"
                                      onClick={() => setOpenPhaseMenuId(isPhaseMenuOpen ? null : phase.id)}
                                      title="Phase actions"
                                      aria-label="Phase actions"
                                      className="p-1.5 rounded-lg bg-surface hover:bg-surface-hover border border-line text-muted hover:text-ink flex items-center justify-center cursor-pointer transition-colors"
                                    >
                                      <MoreHorizontal className="w-4 h-4" />
                                    </button>
                                    {isPhaseMenuOpen && (
                                      <div className="absolute right-0 top-full mt-1.5 w-48 rounded-xl bg-surface border border-line shadow-xl py-1.5 z-50">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setOpenPhaseMenuId(null);
                                            setEditingPhaseTarget({ id: phase.id, name: phase.name });
                                            setEditingPhaseName(phase.name);
                                          }}
                                          className="w-full text-left px-3 py-2 text-xs font-medium text-ink hover:bg-surface-hover flex items-center gap-2 cursor-pointer"
                                        >
                                          <Edit2 className="w-3.5 h-3.5 text-accent" />
                                          <span>Edit Phase Name</span>
                                        </button>
                                        {phase.isArchived ? (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setOpenPhaseMenuId(null);
                                              void handleUnarchivePhase(phase.id);
                                            }}
                                            className="w-full text-left px-3 py-2 text-xs font-medium text-ink hover:bg-surface-hover flex items-center gap-2 cursor-pointer"
                                          >
                                            <ArchiveRestore className="w-3.5 h-3.5 text-brand" />
                                            <span>Unarchive Phase</span>
                                          </button>
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setOpenPhaseMenuId(null);
                                              setPhaseActionConfirm({
                                                type: 'archive',
                                                phaseId: phase.id,
                                                phaseName: phase.name,
                                                taskCount: totalTasksCount,
                                              });
                                            }}
                                            className="w-full text-left px-3 py-2 text-xs font-medium text-ink hover:bg-surface-hover flex items-center gap-2 cursor-pointer"
                                          >
                                            <Archive className="w-3.5 h-3.5 text-muted" />
                                            <span>Archive Phase</span>
                                          </button>
                                        )}
                                        <div className="my-1 border-t border-line" />
                                        <button
                                          type="button"
                                          disabled={deletingPhaseId === phase.id}
                                          onClick={() => {
                                            setOpenPhaseMenuId(null);
                                            setPhaseActionConfirm({
                                              type: 'delete',
                                              phaseId: phase.id,
                                              phaseName: phase.name,
                                              taskCount: totalTasksCount,
                                            });
                                          }}
                                          className="w-full text-left px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 flex items-center gap-2 cursor-pointer disabled:opacity-50"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                          <span>Delete Phase</span>
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Tasks List (Collapsible) */}
                            {expanded && (
                              <div className="divide-y divide-line">
                                {phase.tasks.length === 0 ? (
                                  <div className="p-4 text-xs text-muted italic text-center">
                                    No tasks in this phase yet.
                                  </div>
                                ) : visibleTasks.length === 0 ? (
                                  <div className="p-4 text-xs text-muted text-center flex items-center justify-center gap-2 flex-wrap">
                                    <span>
                                      0 of {totalTasksCount} tasks match current filter ({activeTasksCount} active, {completedTasksCount} done)
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        hasUserChangedTaskFilterRef.current = true;
                                        setTaskAssigneeScope('ALL');
                                        setTaskMemberFilter('ALL');
                                        setCustomDateFilter('');
                                        setShowCustomDatePicker(false);
                                        setDateFilterPreset('ALL');
                                        setTaskSearch('');
                                      }}
                                      className="text-accent font-semibold hover:underline cursor-pointer"
                                    >
                                      Clear filter
                                    </button>
                                  </div>
                                ) : (
                                  visibleTasks.map((task) => {
                                    const isExpanded = expandedTasks[task.id];
                                    const canEditTask =
                                      isCEO ||
                                      isUnrestricted ||
                                      (currentUser?.roleDefinition?.rank ?? 99) <= 2 ||
                                      isActualProjectOwner ||
                                      task.assigneeId === currentUser?.id;

                                    return (
                                      <div
                                        key={task.id}
                                        id={`task-row-${task.id}`}
                                        className="px-4 py-3 hover:bg-surface-hover/70 transition-colors space-y-2"
                                      >
                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                          {/* Task Info: Badges -> Title -> Meta */}
                                          <div className="space-y-1.5 flex-1 min-w-0">
                                            {/* Badges */}
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                              <TaskStateBadge state={task.state} />
                                              <PriorityBadge priority={task.priority} />
                                              {task.hasRiskFlag && (
                                                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FEE2E2] text-[#991B1B]">
                                                  <Flag className="w-3 h-3" />
                                                  Risk Flagged
                                                </span>
                                              )}
                                              {task.isPrivate && (
                                                <span
                                                  className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-accent-soft text-accent border border-accent/25"
                                                  title="Private task — visible only to you"
                                                >
                                                  <Lock className="w-2.5 h-2.5" />
                                                  Private
                                                </span>
                                              )}
                                              {normalizeTaskFrequencyLabel(task.frequency) === 'DAILY' && (
                                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-accent-soft text-accent border border-accent/20">
                                                  Daily{task.dailyHours ? ` · ${task.dailyHours}h/day` : ''} ({(task.completedDates || []).length}/
                                                  {computeInclusiveDays(task.plannedStart, task.plannedEnd)}d)
                                                </span>
                                              )}
                                              {normalizeTaskFrequencyLabel(task.frequency) === 'WEEKLY' && (
                                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 [[data-theme='dark']_&]:bg-amber-500/15 [[data-theme='dark']_&]:text-amber-300 [[data-theme='dark']_&]:border-amber-500/30">
                                                  Weekly
                                                </span>
                                              )}
                                              {task.assigneeId && task.createdById && (
                                                task.createdById === task.assigneeId ? (
                                                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-surface-subtle text-ink border border-line">
                                                    Self
                                                  </span>
                                                ) : (
                                                  <span
                                                    className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-accent-soft text-accent border border-accent/20"
                                                    title={task.createdBy?.name ? `Assigned by ${task.createdBy.name}` : undefined}
                                                  >
                                                    Assigned
                                                  </span>
                                                )
                                              )}
                                            </div>

                                            {/* Title (clickable to toggle detail panel) */}
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setExpandedTasks((prev) => ({
                                                  ...prev,
                                                  [task.id]: !prev[task.id],
                                                }))
                                              }
                                              className="text-left font-semibold text-[13px] sm:text-base text-ink hover:text-accent leading-snug break-words cursor-pointer transition-colors block w-full"
                                            >
                                              {task.title}
                                            </button>

                                            {/* Meta: Assignee, Hours, Due date */}
                                            <div className="text-[11px] sm:text-xs text-muted flex items-center gap-1.5 sm:gap-3 flex-wrap pt-0.5">
                                              <span className="inline-flex items-center gap-1.5 flex-wrap">
                                                <span>
                                                  {task.assigneeId && task.createdById && task.createdById === task.assigneeId
                                                    ? 'Self:'
                                                    : 'Assigned:'}
                                                </span>
                                                <strong className="text-ink">{task.assignee?.name || 'Unassigned'}</strong>
                                                {task.assigneeId && task.createdById && task.createdById !== task.assigneeId && task.createdBy?.name && (
                                                  <span className="text-[11px] text-muted">
                                                    (by {task.createdBy.name})
                                                  </span>
                                                )}
                                                {task.assignee && (
                                                  <span
                                                    className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${((task.assignee.roleDefinition?.rank ?? 3) >= 4)
                                                      ? 'bg-[#F3E8FF] text-[#6B21A8] border border-[#E9D5FF]'
                                                      : ((task.assignee.roleDefinition?.rank ?? 3) <= 2)
                                                        ? 'bg-[#EFF6FF] text-[#1E40AF] border border-[#BFDBFE]'
                                                        : 'bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0]'
                                                      }`}
                                                  >
                                                    {task.assignee.roleDefinition?.name || task.assignee.role}
                                                  </span>
                                                )}
                                              </span>
                                              <span>&bull;</span>
                                              <span>
                                                Planned: <strong>{task.plannedHours} hrs</strong>
                                              </span>
                                              <span>&bull;</span>
                                              <span>
                                                Due: {new Date(task.plannedEnd).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                                              </span>
                                              {task.createdAt && !Number.isNaN(new Date(task.createdAt).getTime()) && (
                                                <>
                                                  <span>&bull;</span>
                                                  <span
                                                    className="whitespace-nowrap"
                                                    title={new Date(task.createdAt).toLocaleString()}
                                                  >
                                                    Added:{' '}
                                                    {new Date(task.createdAt).toLocaleString('en-US', {
                                                      month: 'short',
                                                      day: 'numeric',
                                                      year: 'numeric',
                                                      hour: 'numeric',
                                                      minute: '2-digit',
                                                      hour12: true,
                                                    })}
                                                  </span>
                                                </>
                                              )}
                                              {task.description && (
                                                <span
                                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-muted"
                                                  title="Has task description"
                                                >
                                                  <FileText className="w-3.5 h-3.5 text-accent" />
                                                  <span>Details</span>
                                                </span>
                                              )}
                                              {task.qualityChecks && task.qualityChecks.length > 0 && (
                                                <span className="text-[#526E55] flex items-center gap-1 w-full sm:w-auto mt-0.5 sm:mt-0">
                                                  <ShieldCheck className="w-3.5 h-3.5" />
                                                  {task.qualityChecks.filter((q) => q.checkedAt).length}/{task.qualityChecks.length} checks
                                                </span>
                                              )}
                                            </div>
                                          </div>

                                          {/* Task Action Controls Row */}
                                          <div className="flex items-center justify-between sm:justify-end gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-line">
                                            {canEditTask && (
                                              <>
                                                {task.frequency === 'DAILY' ? (
                                                  <label
                                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] sm:text-xs font-semibold cursor-pointer min-h-[34px] sm:min-h-[40px] transition-colors shrink-0 ${(task.completedDates || []).includes(getTodayDateString())
                                                      ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                                                      : 'bg-surface border-line-strong text-ink hover:border-accent'
                                                      }`}
                                                    title="Mark task complete for today"
                                                  >
                                                    {togglingDailyTaskId === task.id ? (
                                                      <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
                                                    ) : (
                                                      <input
                                                        type="checkbox"
                                                        checked={(task.completedDates || []).includes(getTodayDateString())}
                                                        onChange={() => handleToggleDailyComplete(task)}
                                                        className="w-3.5 h-3.5 accent-[#2D5A34] cursor-pointer rounded"
                                                      />
                                                    )}
                                                    <span>Done today</span>
                                                  </label>
                                                ) : (
                                                  task.plannedStart?.slice(0, 10) === task.plannedEnd?.slice(0, 10) && (
                                                    <label
                                                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] sm:text-xs font-semibold cursor-pointer min-h-[34px] sm:min-h-[40px] transition-colors shrink-0 ${task.state === 'Completed'
                                                        ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                                                        : 'bg-surface border-line-strong text-ink hover:border-accent'
                                                        }`}
                                                      title="Mark 1-day task complete"
                                                    >
                                                      <input
                                                        type="checkbox"
                                                        checked={task.state === 'Completed'}
                                                        onChange={() =>
                                                          handleTaskStateChange(
                                                            task.id,
                                                            task.state === 'Completed' ? 'Not started' : 'Completed'
                                                          )
                                                        }
                                                        className="w-3.5 h-3.5 accent-[#2D5A34] cursor-pointer rounded"
                                                      />
                                                      <span>Done</span>
                                                    </label>
                                                  )
                                                )}
                                                <SoftSelect
                                                  id={`task-state-select-${task.id}`}
                                                  value={task.state}
                                                  onChange={(stateOpt) => {
                                                    if (stateOpt !== task.state) {
                                                      handleTaskStateChange(task.id, stateOpt as Task['state']);
                                                    }
                                                  }}
                                                  className="flex-1 sm:flex-none [&>button]:min-h-[34px] [&>button]:sm:min-h-[40px] [&>button]:px-2.5 [&>button]:py-1.5 [&>button]:text-[11px] [&>button]:sm:text-xs"
                                                  options={[
                                                    { value: 'Not started', label: 'Not started' },
                                                    { value: 'In progress', label: 'In progress' },
                                                    { value: 'Blocked', label: 'Blocked' },
                                                    { value: 'Completed', label: 'Completed' },
                                                  ]}
                                                />

                                                <button
                                                  type="button"
                                                  onClick={() => openEditTaskModal(task)}
                                                  className="p-2 rounded-xl border border-line bg-surface text-muted hover:text-ink hover:bg-surface-hover min-h-[36px] min-w-[36px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center cursor-pointer shrink-0"
                                                  title="Edit task"
                                                >
                                                  <Edit2 className="w-4 h-4" />
                                                </button>

                                                <button
                                                  onClick={() => handleToggleRiskFlag(task)}
                                                  className={`p-2 rounded-xl border min-h-[36px] min-w-[36px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center cursor-pointer shrink-0 ${task.hasRiskFlag
                                                    ? 'bg-[#FEE2E2] border-[#FECACA] text-[#B3261E]'
                                                    : 'bg-surface border-[#E0D9CC] text-muted hover:text-[#B3261E]'
                                                    }`}
                                                  title="Flag / unflag execution risk"
                                                >
                                                  <Flag className="w-4 h-4" />
                                                </button>
                                              </>
                                            )}

                                            {(canManage || (task.isPrivate && task.createdById === currentUser?.id)) && (
                                              <button
                                                onClick={() => handleDeleteTask(task.id, phase.id, task.title)}
                                                disabled={deletingTaskId === task.id}
                                                className="p-2 rounded-xl bg-surface border border-[#E0D9CC] text-[#991B1B] hover:bg-[#FDE8E8] min-h-[36px] min-w-[36px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center cursor-pointer shrink-0 disabled:opacity-60 disabled:cursor-not-allowed"
                                                title="Delete task"
                                              >
                                                {deletingTaskId === task.id ? (
                                                  <Loader2 className="w-4 h-4 animate-spin" />
                                                ) : (
                                                  <Trash2 className="w-4 h-4" />
                                                )}
                                              </button>
                                            )}

                                            <button
                                              onClick={() =>
                                                setExpandedTasks((prev) => ({
                                                  ...prev,
                                                  [task.id]: !prev[task.id],
                                                }))
                                              }
                                              className="p-2 rounded-xl bg-surface border border-[#E0D9CC] text-muted hover:bg-surface-subtle min-h-[36px] min-w-[36px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center cursor-pointer shrink-0"
                                              title="Expand quality checks and details"
                                            >
                                              {isExpanded ? (
                                                <ChevronUp className="w-4 h-4" />
                                              ) : (
                                                <ChevronDown className="w-4 h-4" />
                                              )}
                                            </button>
                                          </div>
                                        </div>

                                        {/* Task Expanded Details: Description, Quality Checks & Dependencies */}
                                        {isExpanded && (
                                          <div className="mt-3 pt-3 border-t border-line space-y-3 bg-surface-subtle p-3.5 rounded-xl">
                                            <div className="p-3 rounded-lg bg-surface border border-line space-y-1.5">
                                              <div className="flex items-center justify-between gap-2">
                                                <span className="text-xs font-bold text-ink flex items-center gap-1.5">
                                                  <FileText className="w-3.5 h-3.5 text-accent" />
                                                  Description
                                                </span>
                                                {canEditTask && (
                                                  <button
                                                    type="button"
                                                    onClick={() => openEditTaskModal(task)}
                                                    className="text-[11px] font-semibold text-accent hover:underline cursor-pointer"
                                                  >
                                                    Edit
                                                  </button>
                                                )}
                                              </div>
                                              {task.description ? (
                                                <p className="text-xs text-ink whitespace-pre-wrap break-words leading-relaxed">
                                                  {task.description}
                                                </p>
                                              ) : (
                                                <p className="text-xs text-muted italic">No description added.</p>
                                              )}
                                            </div>

                                            {task.riskFlagReason && (
                                              <div className="text-xs text-[#B3261E] bg-[#FEE2E2] p-2 rounded-lg font-medium">
                                                Risk note: {task.riskFlagReason}
                                              </div>
                                            )}

                                            <div className="space-y-2">
                                              <div className="flex items-center justify-between">
                                                <span className="text-xs font-bold text-ink flex items-center gap-1.5">
                                                  <ShieldCheck className="w-4 h-4 text-[#526E55]" />
                                                  Quality Checks (Mandatory checks block completion)
                                                </span>
                                              </div>

                                              <div className="space-y-1.5">
                                                {task.qualityChecks?.map((qc) => {
                                                  const isChecked = !!qc.checkedAt;
                                                  return (
                                                    <div
                                                      key={qc.id}
                                                      className="flex items-center justify-between p-2 rounded-lg bg-surface border border-[#EBE5D8] text-xs"
                                                    >
                                                      <label className="flex items-center gap-2 cursor-pointer select-none">
                                                        <input
                                                          type="checkbox"
                                                          checked={isChecked}
                                                          onChange={() => handleToggleQualityCheck(qc.id)}
                                                          className="w-4 h-4 rounded text-accent accent-accent cursor-pointer"
                                                        />
                                                        <span
                                                          className={
                                                            isChecked ? 'line-through text-muted' : 'text-ink'
                                                          }
                                                        >
                                                          {qc.label}
                                                        </span>
                                                        {qc.mandatory && (
                                                          <span className="text-[10px] font-bold text-[#B3261E] bg-[#FDE8E8] px-1.5 py-0.2 rounded-md">
                                                            Mandatory
                                                          </span>
                                                        )}
                                                      </label>

                                                      {isChecked && (
                                                        <span className="text-[10px] text-[#526E55] italic">
                                                          Verified by {qc.checker?.name || 'team'}
                                                        </span>
                                                      )}
                                                    </div>
                                                  );
                                                })}
                                              </div>

                                              {/* Quick add QC */}
                                              {canEditTask && (
                                                <div className="pt-2 flex items-center gap-2">
                                                  <button
                                                    onClick={() => {
                                                      const label = window.prompt('Enter quality verification item:');
                                                      if (label && label.trim()) {
                                                        const mandatory = window.confirm(
                                                          'Is this check MANDATORY for task completion?'
                                                        );
                                                        handleAddQualityCheck(task.id, label.trim(), mandatory);
                                                      }
                                                    }}
                                                    className="text-xs font-semibold text-accent hover:text-brand-hover flex items-center gap-1"
                                                  >
                                                    <Plus className="w-3.5 h-3.5" /> Add Quality Check
                                                  </button>
                                                </div>
                                              )}
                                            </div>
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </>
                  );
                })()}
              </div>
            </div>
          )}

          {/* TAB 2: OVERVIEW & CHARTER */}
          {activeTab === 'overview' && (() => {
            const allTasks = project.phases.flatMap((ph) => ph.tasks || []);
            const totalTasksCount = metrics.summary?.total ?? allTasks.length;
            const activeTasksCount = metrics.summary?.active ?? allTasks.filter((t) => t.state !== 'Completed').length;
            const openIssuesCount = metrics.summary?.openIssues ?? project.issues.filter((i) => i.state !== 'Closed').length;
            const openRisksCount = metrics.summary?.openRisks ?? project.risks.filter((r) => !r.closedAt).length;
            const internCount = projectMembers.filter((m) => m.isIntern).length;
            const staffCount = projectMembers.length - internCount;
            const filteredTeamMembers = projectMembers.filter((m) => {
              if (teamFilter === 'ACTIVE' && m.activeTaskCount === 0) return false;
              const q = teamSearch.trim().toLowerCase();
              if (q) {
                const nameMatch = m.name.toLowerCase().includes(q);
                const emailMatch = (m.email || '').toLowerCase().includes(q);
                const roleMatch = m.roleName.toLowerCase().includes(q);
                if (!nameMatch && !emailMatch && !roleMatch) return false;
              }
              return true;
            });

            const unassignedIssues = project.issues.filter((i) => !i.subProjectId);
            const unassignedOpenCount = unassignedIssues.filter((i) => i.state !== 'Closed').length;
            const moduleGridCols =
              subProjectsList.length === 2
                ? 'grid-cols-1 md:grid-cols-2'
                : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3';

            return (
            <div className="space-y-5 w-full max-w-6xl">
              {/* Executive Overview Summary Bar */}
              <div className="crest-surface rounded-2xl p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 flex-1">
                  <div className="p-2.5 rounded-xl bg-surface-subtle border border-line/70 space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted block">
                      Health Status
                    </span>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <StatusBadge
                        status={metrics.status}
                        isOverridden={metrics.isOverridden}
                        size="sm"
                      />
                    </div>
                  </div>

                  <div className="p-2.5 rounded-xl bg-surface-subtle border border-line/70 space-y-0.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted block">
                      Active Tasks
                    </span>
                    <div className="text-sm font-bold text-ink tabular-nums">
                      {activeTasksCount} / {totalTasksCount}
                      <span className="text-[11px] font-medium text-muted ml-1.5">
                        ({metrics.progress}% done)
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveTab('issues')}
                    className="p-2.5 rounded-xl bg-surface-subtle border border-line/70 hover:border-brand/40 text-left transition-colors cursor-pointer space-y-0.5"
                  >
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted block">
                      Issues &amp; Risks
                    </span>
                    <div className="text-sm font-bold text-ink tabular-nums">
                      {openIssuesCount} Open {openIssuesCount === 1 ? 'Issue' : 'Issues'}
                      <span className="text-[11px] font-medium text-muted ml-1.5">
                        · {openRisksCount} {openRisksCount === 1 ? 'Risk' : 'Risks'}
                      </span>
                    </div>
                  </button>

                  <div className="p-2.5 rounded-xl bg-surface-subtle border border-line/70 space-y-0.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted block">
                      Timeline
                    </span>
                    <div className="text-xs font-semibold text-ink tabular-nums">
                      {project.startDate && project.endDate
                        ? `${formatShortDate(project.startDate)} – ${formatShortDate(project.endDate)}`
                        : `Created ${formatShortDate(project.createdAt)}`}
                    </div>
                  </div>
                </div>

                {canManage && (
                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setShowEditProjectDrawer(true)}
                      className="px-3 py-2 rounded-xl border border-line-strong bg-surface hover:bg-surface-subtle text-xs font-semibold text-ink inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Edit2 className="w-3.5 h-3.5 text-brand" />
                      Edit Charter
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowOverrideModal(true)}
                      className="px-3 py-2 rounded-xl border border-line-strong bg-surface hover:bg-surface-subtle text-xs font-semibold text-ink inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 text-amber-600" />
                      Override Status
                    </button>
                  </div>
                )}
              </div>

              {/* Project Charter & Governance */}
              <div className="p-5 sm:p-6 rounded-3xl bg-surface border border-line space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h3 className="font-display text-lg font-bold text-ink flex items-center gap-2">
                    <FileText className="w-5 h-5 text-accent" />
                    Project Charter &amp; Governance
                  </h3>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => setShowEditProjectDrawer(true)}
                      className="px-3 py-1.5 rounded-lg border border-line-strong bg-surface-subtle hover:bg-surface-hover text-xs font-semibold text-ink inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Edit2 className="w-3.5 h-3.5 text-accent" />
                      Edit
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div className="md:col-span-3 p-3.5 rounded-xl bg-surface-subtle space-y-1">
                    <span className="text-muted uppercase font-bold text-[10px]">Project Goal &amp; Scope</span>
                    <p className="text-sm font-medium text-ink leading-relaxed">
                      {project.goal || 'No project goal specified.'}
                    </p>
                  </div>

                  <div className="p-3.5 rounded-xl bg-surface-subtle space-y-1">
                    <span className="text-muted uppercase font-bold text-[10px]">Client / Sponsor</span>
                    <p className="text-sm font-semibold text-ink truncate">
                      {project.sponsor || 'Internal'}
                    </p>
                  </div>

                  <div className="p-3.5 rounded-xl bg-surface-subtle space-y-1">
                    <span className="text-muted uppercase font-bold text-[10px]">Schedule Window</span>
                    <p className="text-sm font-semibold text-ink tabular-nums">
                      {formatShortDate(project.startDate)} → {formatShortDate(project.endDate)}
                    </p>
                  </div>

                  <div className="p-3.5 rounded-xl bg-surface-subtle flex items-center justify-between gap-2 flex-wrap">
                    <div className="space-y-0.5 min-w-0">
                      <span className="text-muted uppercase font-bold text-[10px] block">Project Owner</span>
                      <p className="text-sm font-semibold text-ink truncate">
                        {normalizeDisplayName(project.owner?.name || 'Unassigned')}
                      </p>
                      {project.owner?.email && (
                        <a
                          href={`mailto:${project.owner.email}`}
                          className="inline-flex items-center gap-1 text-[11px] text-brand hover:underline truncate max-w-full"
                          title={project.owner.email}
                        >
                          <Mail className="w-3 h-3 shrink-0" />
                          <span className="truncate">{project.owner.email}</span>
                        </a>
                      )}
                    </div>
                    {canTransferOwnership && (
                      <button
                        type="button"
                        onClick={() => {
                          setTransferError(null);
                          setTransferNewOwnerId('');
                          setShowTransferOwnershipModal(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-surface border border-line-strong hover:border-brand text-ink hover:text-brand transition-colors cursor-pointer shrink-0"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>Transfer</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Project Team */}
              <div className="p-5 sm:p-6 rounded-3xl bg-surface border border-line space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <h3 className="font-display text-lg font-bold text-ink flex items-center gap-2">
                      <Users className="w-5 h-5 text-accent" />
                      Project Team ({projectMembers.length})
                    </h3>
                    <p className="text-xs text-muted mt-0.5">
                      Click any contributor to view their assigned tasks in Phases &amp; Tasks.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[#F3E8FF] text-[#6B21A8] border border-[#E9D5FF]">
                      {internCount} {internCount === 1 ? 'Intern' : 'Interns'}
                    </span>
                    <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0]">
                      {staffCount} Staff
                    </span>
                    {canAddMembers && (
                      <button
                        onClick={() => {
                          setAddMemberError(null);
                          setSelectedMemberIds([]);
                          setMemberSearch('');
                          setShowAddMemberModal(true);
                        }}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-brand hover:bg-brand-hover flex items-center gap-1 cursor-pointer transition-all active:scale-95 shadow-2xs"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add Member
                      </button>
                    )}
                  </div>
                </div>

                {projectMembers.length > 6 && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                    <div className="relative flex-1 max-w-xs">
                      <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={teamSearch}
                        onChange={(e) => setTeamSearch(e.target.value)}
                        placeholder="Search team by name, email, or role..."
                        className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-surface-subtle border border-line text-xs text-ink placeholder:text-muted focus:outline-hidden focus:ring-1 focus:ring-brand"
                      />
                    </div>
                    <div className="inline-flex items-center gap-1 bg-surface-subtle p-1 rounded-xl border border-line self-start sm:self-auto">
                      {[
                        { id: 'ALL', label: `All (${projectMembers.length})` },
                        {
                          id: 'ACTIVE',
                          label: `Active Only (${projectMembers.filter((m) => m.activeTaskCount > 0).length})`,
                        },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setTeamFilter(opt.id as 'ALL' | 'ACTIVE')}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                            teamFilter === opt.id
                              ? 'bg-brand text-[var(--theme-on-brand)] shadow-2xs'
                              : 'text-muted hover:text-ink'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {filteredTeamMembers.length === 0 ? (
                  <p className="text-xs text-muted italic">
                    {projectMembers.length === 0
                      ? 'No members or assignees recorded for this project.'
                      : 'No team members match the current filter.'}
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {filteredTeamMembers.map((member) => (
                      <div
                        key={member.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          hasUserChangedTaskFilterRef.current = true;
                          setTaskAssigneeScope('ALL');
                          setTaskMemberFilter(member.id);
                          setActiveTab('phases');
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            hasUserChangedTaskFilterRef.current = true;
                            setTaskAssigneeScope('ALL');
                            setTaskMemberFilter(member.id);
                            setActiveTab('phases');
                          }
                        }}
                        className="p-3.5 rounded-2xl bg-surface-subtle border border-line hover:border-brand/40 hover:shadow-sm transition-all flex items-start justify-between gap-2.5 shadow-2xs cursor-pointer group"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          {member.avatarUrl ? (
                            <img
                              src={member.avatarUrl}
                              alt={member.name}
                              className="w-8 h-8 rounded-full border border-white shadow-2xs shrink-0 object-cover"
                            />
                          ) : (
                            <div
                              className={`w-8 h-8 rounded-full border flex items-center justify-center text-[11px] font-bold shrink-0 ${getAvatarColorClass(
                                member.id
                              )}`}
                            >
                              {getInitials(member.name)}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-ink truncate">{member.name}</div>
                            {member.email && (
                              <div
                                className="text-[11px] text-muted truncate"
                                title={member.email}
                              >
                                {member.email}
                              </div>
                            )}
                            <div
                              className="flex items-center gap-1.5 flex-wrap mt-1"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <span
                                className={`text-[9px] font-semibold px-2 py-0.5 rounded-full border ${member.isIntern
                                  ? 'bg-[#F3E8FF] text-[#6B21A8] border-[#E9D5FF]'
                                  : member.isExecutive || (member.roleRank !== undefined && member.roleRank <= 2)
                                    ? 'bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE]'
                                    : 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]'
                                  }`}
                              >
                                {member.roleName}
                              </span>
                              {canManage && member.id !== project?.ownerId ? (
                                <SoftSelect
                                  disabled={updatingMemberRoleId === member.id}
                                  value={member.membershipType}
                                  onChange={(nextRole) => {
                                    if (nextRole !== member.membershipType) {
                                      handleUpdateMemberRole(member.id, member.name, nextRole);
                                    }
                                  }}
                                  aria-label={`Edit ${member.name}'s project role`}
                                  className="[&>button]:px-2 [&>button]:py-0.5 [&>button]:text-[10px] [&>button]:rounded-lg [&>button]:gap-1"
                                  options={[
                                    { value: 'Member', label: 'Member' },
                                    { value: 'Lead', label: 'Lead' },
                                    { value: 'Contributor', label: 'Contributor' },
                                    { value: 'Reviewer', label: 'Reviewer' },
                                  ]}
                                />
                              ) : (
                                <span className="text-[10px] text-muted font-medium">
                                  {member.membershipType}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="text-right shrink-0 flex items-center gap-1.5">
                          <div>
                            <div className="text-xs font-semibold text-ink tabular-nums">
                              {member.taskCount} {member.taskCount === 1 ? 'task' : 'tasks'}
                            </div>
                            <div className="text-[10px] text-muted tabular-nums">
                              {member.activeTaskCount} active
                            </div>
                          </div>
                          {(() => {
                            const isLeadershipMember =
                              member.isExecutive ||
                              (member.roleRank !== undefined && member.roleRank <= 2);

                            const canRemove =
                              member.id !== project?.ownerId &&
                              (isCEO || isUnrestricted
                                ? true
                                : isCTO || hasManagementRank || isActualProjectOwner
                                  ? !isLeadershipMember
                                  : false);

                            if (!canRemove) return null;

                            return (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleRemoveMember(member.id, member.name);
                                }}
                                className="p-1 rounded-md text-muted hover:text-[#B3261E] hover:bg-[#FDE8E8] transition-colors cursor-pointer"
                                title={`Remove ${member.name} from project`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            );
                          })()}
                          <ChevronRight className="w-3.5 h-3.5 text-muted group-hover:text-brand group-hover:translate-x-0.5 transition-all" />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Sub-Projects / Modules */}
              <div className="p-5 sm:p-6 rounded-3xl bg-surface border border-line space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <h3 className="font-display text-lg font-bold text-ink flex items-center gap-2">
                      <ShieldCheck className="w-5 h-5 text-accent" />
                      Sub-Projects / Modules ({subProjectsList.length})
                    </h3>
                    <p className="text-xs text-muted mt-0.5">
                      Click any module to open the Issues tab filtered to that module.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    {unassignedIssues.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setIssueSubProjectFilter('ALL');
                          setActiveTab('issues');
                        }}
                        className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-surface-subtle border border-line text-muted hover:text-ink cursor-pointer"
                        title="Issues not assigned to a specific module"
                      >
                        General / Unassigned: {unassignedOpenCount} open ({unassignedIssues.length} total)
                      </button>
                    )}
                    {canManage && (
                      <button
                        type="button"
                        onClick={openAddSubProject}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-brand hover:bg-brand-hover flex items-center gap-1 cursor-pointer transition-all active:scale-95 shadow-2xs"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add Module
                      </button>
                    )}
                  </div>
                </div>

                {showSubProjectForm && canManage && (
                  <form
                    onSubmit={handleSaveSubProject}
                    className="p-4 rounded-2xl bg-surface-subtle border border-line space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold text-ink">
                        {editingSubProject ? 'Edit Module' : 'New Module'}
                      </h4>
                      <button
                        type="button"
                        onClick={() => {
                          setShowSubProjectForm(false);
                          setEditingSubProject(null);
                          setSpError(null);
                        }}
                        className="text-xs text-muted hover:text-ink cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>

                    {spError && (
                      <div className="p-2.5 rounded-xl bg-[#FEE2E2] border border-[#FECACA] text-xs text-[#991B1B] flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>{spError}</span>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        type="text"
                        required
                        maxLength={100}
                        value={spName}
                        onChange={(e) => setSpName(e.target.value)}
                        placeholder="Module name (e.g., Mobile App)"
                        className="sm:col-span-2 px-3 py-2 rounded-xl border border-line-strong bg-surface text-xs text-ink focus:outline-hidden focus:border-accent"
                      />
                      <SoftSelect
                        value={spType}
                        onChange={(val) => setSpType(val as SubProjectType)}
                        className="w-full [&>button]:py-2 [&>button]:text-xs"
                        options={[
                          { value: 'APP', label: 'App' },
                          { value: 'DASHBOARD', label: 'Dashboard' },
                          { value: 'WEB', label: 'Web' },
                          { value: 'API', label: 'API' },
                          { value: 'OTHER', label: 'Other' },
                        ]}
                      />
                    </div>

                    <input
                      type="text"
                      maxLength={300}
                      value={spDescription}
                      onChange={(e) => setSpDescription(e.target.value)}
                      placeholder="Optional short description..."
                      className="w-full px-3 py-2 rounded-xl border border-line-strong bg-surface text-xs text-ink focus:outline-hidden focus:border-accent"
                    />

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={spSubmitting}
                        onClick={() => {
                          setShowSubProjectForm(false);
                          setEditingSubProject(null);
                          setSpError(null);
                        }}
                        className="px-3 py-1.5 rounded-xl border border-line-strong bg-surface text-xs font-semibold text-muted hover:bg-surface-subtle cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={spSubmitting}
                        className="px-4 py-1.5 rounded-xl bg-brand hover:bg-brand-hover text-white text-xs font-semibold cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                      >
                        {spSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        {spSubmitting ? 'Saving...' : editingSubProject ? 'Save Changes' : 'Create Module'}
                      </button>
                    </div>
                  </form>
                )}

                {subProjectsList.length === 0 ? (
                  <p className="text-xs text-muted italic bg-surface-subtle p-4 rounded-2xl border border-dashed border-line-strong text-center">
                    No modules added yet — add apps or dashboards to tag issues precisely
                  </p>
                ) : (
                  <div className={`grid ${moduleGridCols} gap-3`}>
                    {subProjectsList.map((sp) => {
                      const typeLabel =
                        sp.type === 'APP'
                          ? 'App'
                          : sp.type === 'DASHBOARD'
                            ? 'Dashboard'
                            : sp.type === 'WEB'
                              ? 'Web'
                              : sp.type === 'API'
                                ? 'API'
                                : 'Other';
                      const spIssues = project.issues.filter((i) => i.subProjectId === sp.id);
                      const totalCount = spIssues.length || sp._count?.issues || 0;
                      const openCount = spIssues.filter((i) => i.state !== 'Closed').length;

                      return (
                        <div
                          key={sp.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => {
                            setIssueSubProjectFilter(sp.id);
                            setActiveTab('issues');
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setIssueSubProjectFilter(sp.id);
                              setActiveTab('issues');
                            }
                          }}
                          className="p-3.5 rounded-2xl bg-surface-subtle border border-line hover:border-brand/40 hover:shadow-sm transition-all flex flex-col justify-between gap-2.5 shadow-2xs cursor-pointer group"
                        >
                          <div className="space-y-1">
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-xs font-bold text-ink truncate group-hover:text-brand transition-colors">
                                {sp.name}
                              </span>
                              <span className="shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-accent-soft text-accent border border-accent-border">
                                {typeLabel}
                              </span>
                            </div>
                            {sp.description && (
                              <p className="text-[11px] text-muted line-clamp-2">{sp.description}</p>
                            )}
                          </div>

                          <div className="pt-2 border-t border-line flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 text-[11px] tabular-nums">
                              <span
                                className={`w-2 h-2 rounded-full ${
                                  openCount > 0 ? 'bg-amber-500' : 'bg-emerald-500'
                                }`}
                              />
                              <span className="font-semibold text-ink">
                                {openCount} open
                              </span>
                              <span className="text-muted">
                                / {totalCount} {totalCount === 1 ? 'issue' : 'issues'}
                              </span>
                            </div>
                            {canManage && (
                              <div
                                className="flex items-center gap-1"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  onClick={() => openEditSubProject(sp)}
                                  className="p-1.5 rounded-lg text-muted hover:text-accent hover:bg-surface transition-colors cursor-pointer"
                                  title={`Edit ${sp.name}`}
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDeleteSubProjectError(null);
                                    setDeleteSubProjectTarget(sp);
                                  }}
                                  className="p-1.5 rounded-lg text-[#991B1B] hover:bg-[#FEE2E2] transition-colors cursor-pointer"
                                  title={`Delete ${sp.name}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Latest Status Override (deduplicated from Change Log) */}
              {project.statusLogs && project.statusLogs.length > 0 && (
                <div className="p-5 sm:p-6 rounded-3xl bg-surface border border-line space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h4 className="font-display text-base font-bold text-ink flex items-center gap-2">
                      <History className="w-4 h-4 text-accent" />
                      Latest Status Override
                    </h4>
                    <button
                      type="button"
                      onClick={() => {
                        setChangeLogInitialCategory('STATUS');
                        setActiveTab('changelog');
                      }}
                      className="text-xs font-semibold text-brand hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      View full audit trail in Change Log &rarr;
                    </button>
                  </div>
                  <div className="divide-y divide-line">
                    {project.statusLogs.slice(0, 3).map((log) => {
                      const fromFmt = formatStatusEnum(log.fromStatus);
                      const toFmt = formatStatusEnum(log.toStatus);
                      const trimmedReason = (log.reason || '').trim();
                      const hasUserReason =
                        Boolean(trimmedReason) &&
                        trimmedReason.toLowerCase() !== 'no justification' &&
                        trimmedReason.toLowerCase() !== 'no justification provided';
                      return (
                        <div key={log.id} className="py-2.5 text-xs space-y-1.5">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${fromFmt.pillClass}`}>
                                {fromFmt.label}
                              </span>
                              <span className="text-muted">&rarr;</span>
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${toFmt.pillClass}`}>
                                {toFmt.label}
                              </span>
                            </div>
                            <span className="text-muted tabular-nums">
                              {formatDateWithTz(log.createdAt)}
                            </span>
                          </div>
                          {hasUserReason ? (
                            <p className="text-ink">&ldquo;{trimmedReason}&rdquo;</p>
                          ) : (
                            <p className="text-muted italic">No justification provided</p>
                          )}
                          <span className="text-[11px] text-muted block">
                            Overridden by {normalizeDisplayName(log.user?.name || 'Unknown User')}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Change Log Entries */}
              {project.changeLogs && project.changeLogs.length > 0 && (
                <div className="p-6 rounded-3xl bg-surface border border-line space-y-3">
                  <h4 className="font-display text-base font-bold text-ink">Project Change Log</h4>
                  <div className="space-y-2 text-xs">
                    {project.changeLogs.map((entry) => (
                      <div key={entry.id} className="p-2.5 rounded-xl bg-[#FAF8F2] border border-line">
                        <div className="flex items-center justify-between font-semibold text-ink">
                          <span>{entry.action}</span>
                          <span className="text-[10px] text-muted">{entry.changedBy}</span>
                        </div>
                        <p className="text-muted mt-0.5">{entry.details}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
            );
          })()}

          {/* TAB 3: ISSUES */}
          {activeTab === 'issues' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h3 className="font-display text-lg font-bold text-ink">
                  Issues Log ({project.issues.length})
                </h3>
                <div className="flex items-center gap-2 flex-wrap">
                  {selectedIssueIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedIssueIds([])}
                      className="px-2.5 py-2 rounded-lg text-xs font-medium text-muted hover:text-ink hover:bg-surface-hover border border-line transition-colors cursor-pointer min-h-[44px]"
                    >
                      Clear ({selectedIssueIds.length})
                    </button>
                  )}
                  <button
                    id="project-export-issues-btn"
                    type="button"
                    onClick={handleExportProjectIssues}
                    disabled={isExportingIssues || project.issues.length === 0}
                    className={`px-3.5 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer min-h-[44px] disabled:opacity-50 disabled:cursor-not-allowed transition-colors ${selectedIssueIds.length > 0
                        ? 'bg-accent-soft border-brand/50 text-brand hover:bg-surface-hover'
                        : 'bg-surface-subtle hover:bg-surface-hover border-line text-ink'
                      }`}
                    title={
                      selectedIssueIds.length > 0
                        ? `Export ${selectedIssueIds.length} selected issue(s) to Excel (.xlsx)`
                        : "Export this project's filtered issues to Excel (.xlsx)"
                    }
                  >
                    {isExportingIssues ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    )}
                    <span className="hidden sm:inline">
                      {isExportingIssues
                        ? 'Exporting...'
                        : selectedIssueIds.length > 0
                          ? `Export Selected (${selectedIssueIds.length})`
                          : 'Export Issues'}
                    </span>
                    <span className="sm:hidden">
                      {isExportingIssues
                        ? '...'
                        : selectedIssueIds.length > 0
                          ? `Export (${selectedIssueIds.length})`
                          : 'Export'}
                    </span>
                  </button>
                  <button
                    id="raise-issue-btn"
                    onClick={() => {
                      setEditingIssueItem(null);
                      setShowNewIssueModal(true);
                    }}
                    className="px-3.5 py-2 rounded-lg bg-brand hover:bg-brand-hover text-[var(--theme-on-brand)] text-xs font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer min-h-[44px]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Raise Issue
                  </button>
                </div>
              </div>

              <div className="text-xs text-muted">
                An issue is something that has already occurred. Critical issues trigger leadership alerts
                and force project status to Off Track.
              </div>

              {(() => {
                const today = getLocalTodayString();
                const uniqueIssueRaisers = Array.from(
                  new Map(
                    project.issues
                      .filter((iss) => Boolean(iss.raisedBy))
                      .map((iss) => [iss.raisedBy, { id: iss.raisedBy, name: iss.raiser?.name || 'Unknown' }])
                  ).values()
                );

                const hasActiveIssueFilters =
                  issueSubProjectFilter !== 'ALL' ||
                  issueStateFilter !== 'ALL' ||
                  issueSeverityFilter !== 'ALL' ||
                  issueRaisedByFilter !== 'ALL' ||
                  issueAssignedToMe ||
                  issueDatePreset !== 'ALL' ||
                  Boolean(issueCustomDate);

                const filteredIssues = project.issues.filter((issue) => {
                  if (issueSubProjectFilter === 'MAIN') {
                    if (issue.subProjectId != null) return false;
                  } else if (issueSubProjectFilter !== 'ALL' && issue.subProjectId !== issueSubProjectFilter) {
                    return false;
                  }
                  if (issueRaisedByFilter !== 'ALL' && issue.raisedBy !== issueRaisedByFilter) {
                    return false;
                  }
                  if (issueAssignedToMe && issue.assigneeId !== currentUser?.id) {
                    return false;
                  }
                  if (issueStateFilter === 'OPEN' && (issue.state === 'Closed' || issue.state === 'Pending Verification')) {
                    return false;
                  }
                  if (issueStateFilter === 'PENDING_VERIFICATION' && issue.state !== 'Pending Verification') {
                    return false;
                  }
                  if (issueStateFilter === 'CLOSED' && issue.state !== 'Closed') {
                    return false;
                  }
                  if (issueSeverityFilter !== 'ALL' && issue.severity !== issueSeverityFilter) {
                    return false;
                  }
                  if (issueDatePreset === 'CUSTOM' && issueCustomDate) {
                    const raisedDay = toLocalDayString(issue.raisedAt || (issue as any).createdAt);
                    if (raisedDay !== issueCustomDate) return false;
                  } else if (issueDatePreset !== 'ALL' && issueDatePreset !== 'CUSTOM') {
                    const raisedDay = toLocalDayString(issue.raisedAt || (issue as any).createdAt);
                    if (!raisedDay) return false;
                    if (issueDatePreset === 'TODAY' && raisedDay !== today) return false;
                    if (issueDatePreset === 'WEEK' && (raisedDay < addDaysToDayString(today, -6) || raisedDay > today)) {
                      return false;
                    }
                    if (issueDatePreset === 'MONTH' && (raisedDay < addDaysToDayString(today, -29) || raisedDay > today)) {
                      return false;
                    }
                  }
                  if (issueSearch.trim()) {
                    const q = issueSearch.trim().toLowerCase();
                    const titleMatch = issue.title.toLowerCase().includes(q);
                    const detailMatch = (issue.detail || '').toLowerCase().includes(q);
                    const assigneeMatch = (issue.assignee?.name || '').toLowerCase().includes(q);
                    if (!titleMatch && !detailMatch && !assigneeMatch) return false;
                  }
                  return true;
                });

                const activeIssueFilterCount =
                  (issueSubProjectFilter !== 'ALL' ? 1 : 0) +
                  (issueStateFilter !== 'ALL' ? 1 : 0) +
                  (issueSeverityFilter !== 'ALL' ? 1 : 0) +
                  (issueRaisedByFilter !== 'ALL' ? 1 : 0) +
                  (issueAssignedToMe ? 1 : 0) +
                  (issueDatePreset !== 'ALL' || Boolean(issueCustomDate) ? 1 : 0) +
                  (issueSearch.trim() ? 1 : 0);

                const resetIssueFilters = () => {
                  setIssueSubProjectFilter('ALL');
                  setIssueStateFilter('ALL');
                  setIssueSeverityFilter('ALL');
                  setIssueRaisedByFilter('ALL');
                  setIssueAssignedToMe(false);
                  setIssueDatePreset('ALL');
                  setIssueCustomDate('');
                  setIssueSearch('');
                  setShowMobileIssueFilters(false);
                };

                return (
                  <>
                    {/* Mobile Issues Compact Toolbar (< md) */}
                    <div ref={mobileIssueFilterRef} className="md:hidden relative space-y-2">
                      <div className="bg-surface border border-line rounded-xl p-2 flex items-center gap-2">
                        <div className="relative flex-1 min-w-0">
                          <Search className="w-3.5 h-3.5 text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={issueSearch}
                            onChange={(e) => setIssueSearch(e.target.value)}
                            placeholder="Search issues..."
                            className="w-full pl-8 pr-7 py-1.5 rounded-lg border border-line bg-surface-subtle text-xs text-ink placeholder:text-muted min-h-[36px] focus:outline-hidden focus:border-accent"
                          />
                          {issueSearch && (
                            <button
                              type="button"
                              onClick={() => setIssueSearch('')}
                              aria-label="Clear issue search"
                              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted hover:text-ink cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowMobileIssueFilters((prev) => !prev)}
                          className={`px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 min-h-[36px] shrink-0 cursor-pointer transition-colors ${activeIssueFilterCount > 0
                              ? 'bg-accent-soft text-accent border-accent/30'
                              : 'bg-surface border-line text-ink hover:bg-surface-hover'
                            }`}
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                          <span>Filters{activeIssueFilterCount > 0 ? ` (${activeIssueFilterCount})` : ''}</span>
                        </button>
                      </div>

                      {showMobileIssueFilters && (
                        <div className="absolute right-0 left-0 mt-1 z-30 bg-surface border border-line rounded-xl shadow-xl p-3 space-y-2.5">
                          <div>
                            <span className="block text-[11px] font-semibold text-muted uppercase tracking-wider mb-1">Status</span>
                            <SoftSelect
                              value={issueStateFilter}
                              onChange={(val) => setIssueStateFilter(val as any)}
                              options={[
                                { value: 'ALL', label: 'All Status' },
                                { value: 'OPEN', label: 'Open' },
                                { value: 'PENDING_VERIFICATION', label: 'Pending Verification' },
                                { value: 'CLOSED', label: 'Closed' },
                              ]}
                            />
                          </div>
                          <div>
                            <span className="block text-[11px] font-semibold text-muted uppercase tracking-wider mb-1">Severity</span>
                            <SoftSelect
                              value={issueSeverityFilter}
                              onChange={(val) => setIssueSeverityFilter(val as any)}
                              options={[
                                { value: 'ALL', label: 'All Severities' },
                                { value: 'Critical', label: 'Critical' },
                                { value: 'Major', label: 'Major' },
                                { value: 'Minor', label: 'Minor' },
                              ]}
                            />
                          </div>
                          <div>
                            <span className="block text-[11px] font-semibold text-muted uppercase tracking-wider mb-1">Scope</span>
                            <SoftSelect
                              value={issueSubProjectFilter}
                              onChange={(val) => setIssueSubProjectFilter(val)}
                              options={[
                                { value: 'ALL', label: 'All (Main + Sub-Projects)' },
                                { value: 'MAIN', label: 'Main Project Only' },
                                ...subProjectsList.map((sp) => ({
                                  value: sp.id,
                                  label: `${sp.name} (${sp.type})`,
                                })),
                              ]}
                            />
                          </div>
                          <div>
                            <span className="block text-[11px] font-semibold text-muted uppercase tracking-wider mb-1">Raised By</span>
                            <SoftSelect
                              value={issueRaisedByFilter}
                              onChange={(val) => setIssueRaisedByFilter(val)}
                              options={[
                                { value: 'ALL', label: 'Raised By: All' },
                                ...uniqueIssueRaisers.map((u) => ({ value: u.id, label: u.name })),
                              ]}
                            />
                          </div>
                          <div>
                            <span className="block text-[11px] font-semibold text-muted uppercase tracking-wider mb-1">Date</span>
                            <SoftSelect
                              value={issueDatePreset}
                              onChange={(val) => {
                                const next = val as 'ALL' | 'TODAY' | 'WEEK' | 'MONTH' | 'CUSTOM';
                                setIssueDatePreset(next);
                                if (next !== 'CUSTOM') setIssueCustomDate('');
                              }}
                              options={[
                                { value: 'ALL', label: 'All Dates' },
                                { value: 'TODAY', label: 'Today' },
                                { value: 'WEEK', label: 'Last 7d' },
                                { value: 'MONTH', label: 'Last 30d' },
                                { value: 'CUSTOM', label: 'Custom Date' },
                              ]}
                            />
                            {issueDatePreset === 'CUSTOM' && (
                              <input
                                type="date"
                                value={issueCustomDate}
                                onChange={(e) => setIssueCustomDate(e.target.value)}
                                aria-label="Filter issues by date"
                                className="mt-1.5 w-full px-2.5 py-1.5 rounded-lg border border-line bg-surface-subtle text-xs text-ink min-h-[36px]"
                              />
                            )}
                          </div>
                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-line">
                            <button
                              type="button"
                              onClick={() => setIssueAssignedToMe((prev) => !prev)}
                              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer border transition-colors ${issueAssignedToMe
                                  ? 'bg-brand text-[var(--theme-on-brand)] border-brand'
                                  : 'bg-surface-subtle hover:bg-surface-hover border-line text-ink'
                                }`}
                            >
                              <UserCheck className="w-3.5 h-3.5" />
                              <span>Assigned to Me</span>
                            </button>
                            <button
                              type="button"
                              onClick={resetIssueFilters}
                              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-accent bg-accent-soft cursor-pointer"
                            >
                              Reset Filters
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Desktop Issues Compact Dropdown Filter Bar (md+) */}
                    <div className="hidden md:block bg-surface border border-line rounded-2xl p-2.5 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {/* Search */}
                        <div className="relative flex-1 min-w-[180px]">
                          <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={issueSearch}
                            onChange={(e) => setIssueSearch(e.target.value)}
                            placeholder="Search issues..."
                            className="w-full h-10 pl-8 pr-7 rounded-xl border border-line bg-surface-subtle text-xs text-ink placeholder:text-muted focus:outline-hidden focus:border-accent"
                          />
                          {issueSearch && (
                            <button
                              type="button"
                              onClick={() => setIssueSearch('')}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-ink cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>

                        {/* Status Dropdown */}
                        <SoftSelect
                          value={issueStateFilter}
                          onChange={(val) => setIssueStateFilter(val as any)}
                          aria-label="Filter by issue status"
                          className="shrink-0 [&>button]:h-10 [&>button]:min-h-[40px] [&>button]:rounded-xl [&>button]:px-3 [&>button]:text-xs"
                          options={[
                            { value: 'ALL', label: 'All Status' },
                            { value: 'OPEN', label: 'Open' },
                            { value: 'PENDING_VERIFICATION', label: 'Pending Verification' },
                            { value: 'CLOSED', label: 'Closed' },
                          ]}
                        />

                        {/* Severity Dropdown */}
                        <SoftSelect
                          value={issueSeverityFilter}
                          onChange={(val) => setIssueSeverityFilter(val as any)}
                          aria-label="Filter by issue severity"
                          className="shrink-0 [&>button]:h-10 [&>button]:min-h-[40px] [&>button]:rounded-xl [&>button]:px-3 [&>button]:text-xs"
                          options={[
                            { value: 'ALL', label: 'All Severities' },
                            { value: 'Critical', label: 'Critical' },
                            { value: 'Major', label: 'Major' },
                            { value: 'Minor', label: 'Minor' },
                          ]}
                        />

                        {/* Scope Dropdown */}
                        <SoftSelect
                          value={issueSubProjectFilter}
                          onChange={(val) => setIssueSubProjectFilter(val)}
                          aria-label="Filter by project scope"
                          className="shrink-0 [&>button]:h-10 [&>button]:min-h-[40px] [&>button]:rounded-xl [&>button]:px-3 [&>button]:text-xs"
                          options={[
                            { value: 'ALL', label: 'All (Main + Sub-Projects)' },
                            { value: 'MAIN', label: 'Main Project Only' },
                            ...subProjectsList.map((sp) => ({
                              value: sp.id,
                              label: `${sp.name} (${sp.type})`,
                            })),
                          ]}
                        />

                        {/* Raised By Dropdown */}
                        <SoftSelect
                          value={issueRaisedByFilter}
                          onChange={(val) => setIssueRaisedByFilter(val)}
                          aria-label="Filter by reporter"
                          className="shrink-0 [&>button]:h-10 [&>button]:min-h-[40px] [&>button]:rounded-xl [&>button]:px-3 [&>button]:text-xs"
                          options={[
                            { value: 'ALL', label: 'Raised By: All' },
                            ...uniqueIssueRaisers.map((u) => ({ value: u.id, label: u.name })),
                          ]}
                        />

                        {/* Date Dropdown */}
                        <SoftSelect
                          value={issueDatePreset}
                          onChange={(val) => {
                            const next = val as 'ALL' | 'TODAY' | 'WEEK' | 'MONTH' | 'CUSTOM';
                            setIssueDatePreset(next);
                            if (next !== 'CUSTOM') setIssueCustomDate('');
                          }}
                          aria-label="Filter by date range"
                          className="shrink-0 [&>button]:h-10 [&>button]:min-h-[40px] [&>button]:rounded-xl [&>button]:px-3 [&>button]:text-xs"
                          options={[
                            { value: 'ALL', label: 'All Dates' },
                            { value: 'TODAY', label: 'Today' },
                            { value: 'WEEK', label: 'Last 7d' },
                            { value: 'MONTH', label: 'Last 30d' },
                            { value: 'CUSTOM', label: 'Custom Date' },
                          ]}
                        />

                        {issueDatePreset === 'CUSTOM' && (
                          <input
                            type="date"
                            value={issueCustomDate}
                            onChange={(e) => setIssueCustomDate(e.target.value)}
                            aria-label="Custom issue date"
                            className="h-10 px-3 rounded-xl border border-line bg-surface-subtle text-xs text-ink focus:outline-hidden focus:border-accent shrink-0"
                          />
                        )}

                        {/* Assigned to Me Toggle */}
                        <button
                          id="project-issues-assigned-to-me-btn"
                          type="button"
                          onClick={() => setIssueAssignedToMe((prev) => !prev)}
                          className={`h-10 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer border transition-colors shrink-0 ${issueAssignedToMe
                              ? 'bg-brand text-[var(--theme-on-brand)] border-brand'
                              : 'bg-surface-subtle hover:bg-surface-hover border-line text-ink'
                            }`}
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>Assigned to Me</span>
                        </button>

                        {(hasActiveIssueFilters || Boolean(issueSearch.trim())) && (
                          <button
                            type="button"
                            onClick={resetIssueFilters}
                            className="h-10 px-2.5 rounded-xl text-xs font-semibold text-accent hover:underline cursor-pointer shrink-0"
                          >
                            Reset
                          </button>
                        )}
                      </div>

                      {(hasActiveIssueFilters || Boolean(issueSearch.trim())) && (
                        <div className="text-[11px] text-muted px-0.5">
                          Showing <strong className="text-ink">{filteredIssues.length}</strong> of{' '}
                          <strong className="text-ink">{project.issues.length}</strong> issues
                        </div>
                      )}
                    </div>

                    {filteredIssues.length === 0 ? (
                      <div className="p-6 rounded-2xl bg-surface border border-line text-center space-y-2">
                        <p className="text-xs text-muted">
                          {project.issues.length === 0
                            ? 'No issues raised for this project yet.'
                            : issueAssignedToMe
                              ? 'No issues assigned to you match the current filters.'
                              : 'No issues match the selected filters.'}
                        </p>
                        {hasActiveIssueFilters && (
                          <button
                            type="button"
                            onClick={resetIssueFilters}
                            className="text-xs font-semibold text-accent hover:underline cursor-pointer"
                          >
                            Clear Filters
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between px-1">
                          <label className="inline-flex items-center gap-2 text-xs font-semibold text-ink cursor-pointer">
                            <input
                              type="checkbox"
                              checked={
                                filteredIssues.length > 0 &&
                                filteredIssues.every((i) => selectedIssueIds.includes(i.id))
                              }
                              onChange={() => {
                                const filteredIds = filteredIssues.map((i) => i.id);
                                const allSelected =
                                  filteredIds.length > 0 &&
                                  filteredIds.every((id) => selectedIssueIds.includes(id));
                                if (allSelected) {
                                  setSelectedIssueIds((prev) =>
                                    prev.filter((id) => !filteredIds.includes(id))
                                  );
                                } else {
                                  setSelectedIssueIds((prev) =>
                                    Array.from(new Set([...prev, ...filteredIds]))
                                  );
                                }
                              }}
                              className="h-4 w-4 rounded border-line-strong accent-[#A8245B] cursor-pointer"
                            />
                            <span>Select All ({filteredIssues.length})</span>
                          </label>
                          {selectedIssueIds.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setSelectedIssueIds([])}
                              className="text-xs font-semibold text-brand cursor-pointer"
                            >
                              Clear ({selectedIssueIds.length})
                            </button>
                          )}
                        </div>

                        <IssueTableList
                          issues={filteredIssues.slice(
                            (issuePage - 1) * issuePageSize,
                            issuePage * issuePageSize
                          )}
                          showProjectColumn={false}
                          selectable={true}
                          selectedIds={selectedIssueIds}
                          onToggleSelect={toggleSelectProjectIssue}
                          canManageIssue={(iss) =>
                            canManage ||
                            iss.raisedBy === currentUser?.id ||
                            iss.ownerId === currentUser?.id
                          }
                          canMarkResolved={(iss) =>
                            iss.assigneeId === currentUser?.id ||
                            canManage ||
                            iss.ownerId === currentUser?.id
                          }
                          canVerifyOrReopen={(iss) =>
                            iss.raisedBy === currentUser?.id ||
                            canManage ||
                            iss.ownerId === currentUser?.id
                          }
                          onEditIssue={(iss) => {
                            setEditingIssueItem(iss);
                            setShowNewIssueModal(true);
                          }}
                          onMarkResolved={(iss) => handleMarkIssueResolved(iss.id)}
                          onVerifyClose={(iss) => handleVerifyCloseIssue(iss.id)}
                          onCloseIssue={(iss) => handleCloseIssue(iss.id)}
                          onReopenIssue={(iss) => {
                            setReopenIssueId(iss.id);
                            setReopenAssigneeId(iss.assigneeId || '');
                            setReopenComment('');
                            setShowReopenModal(true);
                          }}
                          onDeleteIssue={(iss) => setDeleteConfirmIssue(iss)}
                          pagination={{
                            currentPage: issuePage,
                            pageSize: issuePageSize,
                            totalItems: filteredIssues.length,
                            onPageChange: setIssuePage,
                            onPageSizeChange: (size) => {
                              setIssuePageSize(size);
                              setIssuePage(1);
                            },
                          }}
                        />
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          )}

          {/* TAB 4: RISKS */}
          {activeTab === 'risks' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-bold text-ink">
                  Risk Register ({project.risks.length})
                </h3>
                <button
                  id="register-risk-btn"
                  onClick={() => setShowNewRiskModal(true)}
                  className="px-3.5 py-2 rounded-lg bg-brand hover:bg-brand-hover text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer min-h-[44px]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Register Risk
                </button>
              </div>

              <div className="text-xs text-muted">
                A risk is something that might happen. High risks trigger executive attention. Risks
                without review in over 30 days are flagged stale.
              </div>

              <div className="space-y-3">
                {project.risks.map((risk) => {
                  const isClosed = !!risk.closedAt;
                  return (
                    <div
                      key={risk.id}
                      id={`risk-card-${risk.id}`}
                      className="p-4 rounded-2xl bg-surface border border-line space-y-2 shadow-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <SeverityBadge severity={risk.severity} />
                            {risk.isStale && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#92400E]">
                                Stale (&gt;30d no review)
                              </span>
                            )}
                            {isClosed && (
                              <span className="text-[10px] bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">
                                Closed
                              </span>
                            )}
                          </div>
                          <h4 className="font-bold text-sm text-ink">{risk.description}</h4>
                          <p className="text-xs text-muted">
                            <strong>Mitigation:</strong> {risk.mitigation || 'No mitigation recorded yet.'}
                          </p>
                        </div>

                        {!isClosed && (canManage || risk.ownerId === currentUser?.id) && (
                          <button
                            onClick={() => handleCloseRisk(risk.id)}
                            className="px-3 py-1.5 rounded-full bg-[#EBF2EB] hover:bg-surface-hover text-xs font-semibold text-[#2D5A34] min-h-[38px] cursor-pointer"
                          >
                            Close Risk
                          </button>
                        )}
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-muted pt-1 border-t border-line">
                        <span>Owner: {risk.owner?.name || project.owner?.name}</span>
                        <span>
                          Last reviewed: {new Date(risk.lastReviewedAt).toLocaleDateString()}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 5: BUDGET */}
          {activeTab === 'budget' && canAccessBudget && (
            <ProjectBudgetTab projectId={project.id} projectName={project.name} />
          )}

          {/* TAB 6: DOCUMENTS VAULT */}
          {activeTab === 'documents' && (
            <ProjectDocumentsTab projectId={project.id} projectName={project.name} />
          )}

          {/* TAB 10: PROJECT CHAT */}
          {activeTab === 'chat' && (
            <ProjectChatTab projectId={project.id} projectName={project.name} />
          )}

          {/* TAB 11: CHANGE LOG AUDIT */}
          {activeTab === 'changelog' && (
            <ProjectChangeLogTab
              projectId={project.id}
              projectName={project.name}
              initialCategoryFilter={changeLogInitialCategory}
            />
          )}
        </div>
      </div>

      {/* MODAL: STATUS OVERRIDE */}
      {showOverrideModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
          onClick={() => setShowOverrideModal(false)}
        >
          <div
            className="w-full max-w-md bg-surface rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl border-t sm:border border-line space-y-4 max-h-[92vh] sm:max-h-[90vh] overflow-y-auto animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-1.5 bg-line-strong rounded-full mx-auto sm:hidden" />
            <div className="flex items-center justify-between">
              <h4 className="font-display text-lg font-bold text-ink">Override Project Status</h4>
              <button
                onClick={() => setShowOverrideModal(false)}
                className="p-2 text-gray-500 hover:text-black rounded-xl hover:bg-surface-subtle min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-muted">
              Project Owner or CEO may override the calculated status. A formal justification reason is
              strictly required and recorded in the audit log.
            </p>

            <form onSubmit={handleStatusOverride} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Target Status
                </label>
                <select
                  value={overrideStatus}
                  onChange={(e) => setOverrideStatus(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-line-strong text-sm min-h-[44px]"
                >
                  <option value="ON_TRACK">On Track</option>
                  <option value="AT_RISK">At Risk</option>
                  <option value="OFF_TRACK">Off Track</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Reason / Justification <span className="text-red-500">*</span>
                </label>
                <textarea
                  required
                  rows={3}
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  placeholder="Explain why this status is being manually overridden..."
                  className="w-full p-2.5 rounded-xl border border-line-strong text-sm"
                />
              </div>

              <div className="flex items-center justify-between pt-2">
                {project.statusOverride ? (
                  <button
                    type="button"
                    onClick={handleRemoveOverride}
                    className="text-xs text-[#B3261E] hover:underline font-semibold min-h-[44px] flex items-center cursor-pointer"
                  >
                    Clear Override (Auto)
                  </button>
                ) : (
                  <div />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowOverrideModal(false)}
                    className="px-4 py-2 rounded-full text-xs font-semibold bg-surface-subtle hover:bg-surface-hover min-h-[44px] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-lg text-xs font-semibold bg-brand text-white hover:bg-brand-hover min-h-[44px] shadow-xs cursor-pointer active:scale-95"
                  >
                    Save Override
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: NEW PHASE */}
      {showNewPhaseModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
          onClick={() => setShowNewPhaseModal(false)}
        >
          <div
            className="w-full max-w-md bg-surface rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl border-t sm:border border-line space-y-4 max-h-[92vh] sm:max-h-[90vh] overflow-y-auto animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-1.5 bg-line-strong rounded-full mx-auto sm:hidden" />
            <div className="flex items-center justify-between">
              <h4 className="font-display text-lg font-bold text-ink">Add New Phase</h4>
              <button
                onClick={() => setShowNewPhaseModal(false)}
                className="p-2 text-gray-500 hover:text-black rounded-xl hover:bg-surface-subtle min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreatePhase} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Phase Name <span className="text-red-500">*</span>
                </label>
                <input
                  required
                  type="text"
                  value={newPhaseName}
                  onChange={(e) => setNewPhaseName(e.target.value)}
                  placeholder="e.g. Phase 3: Final Acceptance"
                  className="w-full p-2.5 rounded-xl border border-line-strong text-sm min-h-[44px]"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Start Date</label>
                  <input
                    required
                    type="date"
                    value={newPhaseStart}
                    onChange={(e) => setNewPhaseStart(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-line-strong text-sm min-h-[44px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">End Date</label>
                  <input
                    required
                    type="date"
                    value={newPhaseEnd}
                    min={newPhaseStart || undefined}
                    onChange={(e) => setNewPhaseEnd(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-line-strong text-sm min-h-[44px]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewPhaseModal(false)}
                  className="px-4 py-2.5 rounded-full text-xs font-semibold bg-surface-subtle hover:bg-surface-hover min-h-[44px] cursor-pointer flex-1 sm:flex-none"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-lg text-xs font-semibold bg-brand text-white hover:bg-brand-hover min-h-[44px] shadow-xs cursor-pointer active:scale-95 flex items-center justify-center gap-2 flex-1 sm:flex-none disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{submitting ? 'Creating...' : 'Create Phase'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DRAWER: NEW TASK (SINGLE OR BATCH) */}
      {showNewTaskModal && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex justify-end"
          onClick={() => setShowNewTaskModal(false)}
        >
          <div
            className="fixed inset-y-0 right-0 w-full max-w-3xl crest-drawer flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 flex items-center justify-between px-6 py-4 bg-surface-subtle/90 border-b border-line">
              <div>
                <h4 className="text-base sm:text-lg font-bold text-ink">
                  {taskRows.length > 1 ? `Add Tasks (${taskRows.length})` : 'Add New Task'}
                </h4>
                <p className="text-xs text-muted mt-0.5">
                  Create a single task or add multiple rows in one batch (max 25).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewTaskModal(false)}
                className="p-2 text-muted hover:text-ink rounded-lg hover:bg-surface-hover cursor-pointer"
                aria-label="Close drawer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              id="create-task-drawer-form"
              onSubmit={handleCreateTask}
              className="flex-1 overflow-y-auto p-6 space-y-4"
            >
              <div className="space-y-3">
                {taskRows.map((row, idx) => {
                  const updateRow = (patch: Partial<TaskDraftRow>) => {
                    setTaskRows((prev) =>
                      prev.map((r) => (r.id === row.id ? { ...r, ...patch } : r))
                    );
                  };

                  return (
                    <div
                      key={row.id}
                      className="p-3.5 sm:p-4 rounded-xl border border-line bg-surface-subtle/60 space-y-3"
                    >
                      {taskRows.length > 1 && (
                        <div className="flex items-center justify-between pb-1.5 border-b border-line">
                          <span className="text-xs font-bold text-accent bg-accent-soft px-2 py-0.5 rounded-md">
                            #{idx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setTaskRows((prev) => prev.filter((r) => r.id !== row.id))
                            }
                            title="Remove task row"
                            className="p-1.5 rounded-lg text-muted hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}

                      {row.error && (
                        <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                          {row.error}
                        </div>
                      )}

                      <div>
                        <label className="block text-xs font-semibold text-ink mb-1">
                          Title (1-120 chars) <span className="text-red-500">*</span>
                        </label>
                        <input
                          required
                          maxLength={120}
                          type="text"
                          value={row.title}
                          onChange={(e) => updateRow({ title: e.target.value, error: null })}
                          placeholder="e.g. Calibrate safety sensors"
                          className="w-full p-2.5 rounded-xl border border-line-strong bg-surface text-sm text-ink min-h-[44px]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-ink mb-1">
                          Description <span className="text-muted font-normal">(optional)</span>
                        </label>
                        <textarea
                          rows={2}
                          maxLength={5000}
                          value={row.description}
                          onChange={(e) => updateRow({ description: e.target.value, error: null })}
                          placeholder="Add task details, steps, or acceptance criteria (optional)..."
                          className="w-full p-2.5 rounded-xl border border-line-strong bg-surface text-sm text-ink resize-y"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-xs font-semibold text-ink mb-1">
                            {canAssignOthers ? 'Assignees' : 'Assignee'}{' '}
                            <span className="text-red-500">*</span>
                          </label>
                          {row.isPrivate ? (
                            <div className="w-full px-3 py-2.5 rounded-xl border border-line-strong bg-surface text-sm text-ink min-h-[44px] flex items-center justify-between gap-2">
                              <span className="font-medium truncate">
                                {currentUser?.name || 'Current User'}
                              </span>
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent shrink-0">
                                <Lock className="w-3 h-3" />
                                Private
                              </span>
                            </div>
                          ) : canAssignOthers ? (
                            <MultiAssigneeSelect
                              users={assignableUsers}
                              selectedIds={row.assigneeIds}
                              onChange={(nextIds) => {
                                const isSelfOnly = nextIds.length === 1 && nextIds[0] === currentUser?.id;
                                updateRow({
                                  assigneeIds: nextIds,
                                  ...(isSelfOnly ? {} : { isPrivate: false }),
                                  error: null,
                                });
                              }}
                              currentUserId={currentUser?.id}
                              disabled={submitting}
                            />
                          ) : (
                            <div className="w-full px-3 py-2.5 rounded-xl border border-line-strong bg-surface text-sm text-ink min-h-[44px] flex items-center justify-between gap-2">
                              <span className="font-medium truncate">
                                {currentUser?.name || 'Current User'}
                              </span>
                              <span className="text-[11px] font-semibold text-muted shrink-0">
                                (Self-task)
                              </span>
                            </div>
                          )}
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-ink mb-1">Priority</label>
                          <SoftSelect
                            value={row.priority}
                            onChange={(val) =>
                              updateRow({ priority: val as 'Low' | 'Normal' | 'High' })
                            }
                            className="w-full [&>button]:min-h-[44px] [&>button]:text-sm"
                            options={[
                              { value: 'Normal', label: 'Normal' },
                              { value: 'High', label: 'High' },
                              { value: 'Low', label: 'Low' },
                            ]}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-xs font-semibold text-ink mb-1">Start Date</label>
                          <input
                            type="date"
                            value={row.startDate}
                            onChange={(e) => {
                              const nextStart = e.target.value;
                              const nextEnd =
                                row.endDate && nextStart && row.endDate < nextStart
                                  ? nextStart
                                  : row.endDate;
                              let nextHours = row.plannedHours;
                              if (row.frequency === 'DAILY') {
                                const d = parseFloat(row.dailyHours);
                                if (d > 0) {
                                  nextHours = Math.min(
                                    999,
                                    Math.round(
                                      computeInclusiveDays(nextStart, nextEnd || nextStart) * d
                                    )
                                  );
                                }
                              }
                              updateRow({
                                startDate: nextStart,
                                endDate: nextEnd,
                                plannedHours: nextHours,
                                error: null,
                              });
                            }}
                            className="w-full p-2.5 rounded-xl border border-line-strong bg-surface text-sm text-ink min-h-[44px]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-ink mb-1">End Date</label>
                          <input
                            type="date"
                            min={row.startDate || undefined}
                            value={row.endDate}
                            onChange={(e) => {
                              const nextEnd = e.target.value;
                              let nextError: string | null = null;
                              if (row.startDate && nextEnd && nextEnd < row.startDate) {
                                nextError = 'End date cannot be earlier than start date.';
                              }
                              let nextHours = row.plannedHours;
                              if (row.frequency === 'DAILY') {
                                const d = parseFloat(row.dailyHours);
                                if (d > 0) {
                                  nextHours = Math.min(
                                    999,
                                    Math.round(
                                      computeInclusiveDays(row.startDate, nextEnd || row.startDate) * d
                                    )
                                  );
                                }
                              }
                              updateRow({
                                endDate: nextEnd,
                                plannedHours: nextHours,
                                error: nextError,
                              });
                            }}
                            className="w-full p-2.5 rounded-xl border border-line-strong bg-surface text-sm text-ink min-h-[44px]"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-xs font-semibold text-ink mb-1">
                            Frequency
                          </label>
                          <SoftSelect
                            value={row.frequency}
                            onChange={(val) => {
                              const nextFreq = val as 'ONCE' | 'DAILY' | 'WEEKLY';
                              if (nextFreq === 'DAILY') {
                                const dailyStr = row.dailyHours || '4';
                                const d = parseFloat(dailyStr) || 4;
                                const days = computeInclusiveDays(
                                  row.startDate,
                                  row.endDate || row.startDate
                                );
                                updateRow({
                                  frequency: nextFreq,
                                  dailyHours: dailyStr,
                                  plannedHours: Math.min(999, Math.round(days * d)),
                                  error: null,
                                });
                              } else {
                                updateRow({ frequency: nextFreq, error: null });
                              }
                            }}
                            className="w-full [&>button]:min-h-[44px] [&>button]:text-sm"
                            options={[
                              { value: 'ONCE', label: 'One-time' },
                              { value: 'DAILY', label: 'Daily' },
                              { value: 'WEEKLY', label: 'Weekly' },
                            ]}
                          />
                        </div>

                        {row.frequency === 'DAILY' ? (
                          <div>
                            <label className="block text-xs font-semibold text-ink mb-1">
                              Hours / Day <span className="text-red-500">*</span>
                            </label>
                            <input
                              required
                              type="number"
                              min={0.5}
                              max={24}
                              step={0.5}
                              value={row.dailyHours}
                              onChange={(e) => {
                                const val = e.target.value;
                                const d = parseFloat(val);
                                const nextHours =
                                  !isNaN(d) && d > 0
                                    ? Math.min(
                                      999,
                                      Math.round(
                                        computeInclusiveDays(
                                          row.startDate,
                                          row.endDate || row.startDate
                                        ) * d
                                      )
                                    )
                                    : row.plannedHours;
                                updateRow({ dailyHours: val, plannedHours: nextHours, error: null });
                              }}
                              className="w-full p-2.5 rounded-xl border border-line-strong bg-surface text-sm text-ink min-h-[44px]"
                            />
                          </div>
                        ) : (
                          <div>
                            <label className="block text-xs font-semibold text-ink mb-1">
                              Planned Hours (0-999)
                            </label>
                            <input
                              required
                              type="number"
                              min={0}
                              max={999}
                              value={row.plannedHours}
                              onChange={(e) =>
                                updateRow({ plannedHours: Number(e.target.value), error: null })
                              }
                              className="w-full p-2.5 rounded-xl border border-line-strong bg-surface text-sm text-ink min-h-[44px]"
                            />
                          </div>
                        )}
                      </div>

                      {row.frequency === 'DAILY' && (
                        <div className="px-3 py-2 rounded-lg bg-surface border border-line text-xs text-muted">
                          {computeInclusiveDays(row.startDate, row.endDate || row.startDate)} day(s) &times;{' '}
                          {parseFloat(row.dailyHours || '0') || 0} hrs/day ={' '}
                          <strong className="text-ink">{row.plannedHours} hrs total</strong>
                        </div>
                      )}

                      {(!canAssignOthers ||
                        row.isPrivate ||
                        (row.assigneeIds.length === 1 && row.assigneeIds[0] === currentUser?.id)) && (
                          <label className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-surface border border-line cursor-pointer hover:border-line-strong transition-colors">
                            <span className="flex items-center gap-2 min-w-0">
                              <Lock className={`w-3.5 h-3.5 shrink-0 ${row.isPrivate ? 'text-accent' : 'text-muted'}`} />
                              <span className="text-xs font-medium text-ink truncate">
                                Private task <span className="text-muted font-normal">(only visible to me)</span>
                              </span>
                            </span>
                            <input
                              type="checkbox"
                              checked={row.isPrivate}
                              onChange={(e) => updateRow({ isPrivate: e.target.checked, error: null })}
                              className="h-4 w-4 rounded border-line-strong accent-[#A8245B] cursor-pointer shrink-0"
                            />
                          </label>
                        )}
                    </div>
                  );
                })}
              </div>

              {taskRows.length < 25 && (
                <button
                  type="button"
                  onClick={() => {
                    const prev = taskRows[taskRows.length - 1];
                    setTaskRows((rows) => [
                      ...rows,
                      createEmptyTaskRow({
                        assigneeIds: prev ? [...prev.assigneeIds] : [],
                        priority: prev?.priority || 'Normal',
                        frequency: prev?.frequency || 'ONCE',
                        startDate: prev?.startDate || getTodayDateString(),
                        endDate: prev?.endDate || '',
                        plannedHours: prev?.plannedHours ?? 8,
                        dailyHours: prev?.dailyHours || '4',
                        isPrivate: prev?.isPrivate ?? false,
                      }),
                    ]);
                  }}
                  className="w-full py-2.5 px-4 rounded-xl border border-dashed border-line-strong bg-surface-subtle hover:bg-surface-hover text-xs font-semibold text-ink flex items-center justify-center gap-1.5 cursor-pointer min-h-[42px]"
                >
                  <Plus className="w-4 h-4 text-accent" />
                  <span>Add Another Task ({taskRows.length}/25)</span>
                </button>
              )}
            </form>

            <div className="shrink-0 flex justify-end gap-2.5 px-6 py-4 bg-surface-subtle/90 border-t border-line">
              <button
                type="button"
                onClick={() => setShowNewTaskModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-surface hover:bg-surface-hover border border-line text-muted hover:text-ink cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="create-task-drawer-form"
                disabled={submitting}
                className="crest-btn-primary px-5 py-2 rounded-xl text-xs font-semibold cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {submitting
                    ? 'Creating...'
                    : taskRows.length > 1
                      ? `Create ${taskRows.length} Tasks`
                      : 'Create Task'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DRAWER: EDIT TASK */}
      {editingTask && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex justify-end"
          onClick={() => setEditingTask(null)}
        >
          <div
            className="fixed inset-y-0 right-0 w-full max-w-xl crest-drawer flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 flex items-center justify-between px-6 py-4 bg-surface-subtle/90 border-b border-line">
              <h4 className="text-base sm:text-lg font-bold text-ink">Edit Task</h4>
              <button
                type="button"
                onClick={() => setEditingTask(null)}
                className="p-2 text-muted hover:text-ink rounded-lg hover:bg-surface-hover cursor-pointer"
                aria-label="Close drawer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              id="edit-task-drawer-form"
              onSubmit={handleUpdateTask}
              className="flex-1 overflow-y-auto p-6 space-y-4"
            >
              {editTaskForm.error && (
                <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {editTaskForm.error}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Title (1-120 chars) <span className="text-red-500">*</span>
                </label>
                <input
                  required
                  maxLength={120}
                  type="text"
                  value={editTaskForm.title}
                  onChange={(e) =>
                    setEditTaskForm((prev) => ({ ...prev, title: e.target.value, error: null }))
                  }
                  className="w-full p-2.5 rounded-xl border border-line-strong bg-surface text-sm text-ink min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Description <span className="text-muted font-normal">(optional)</span>
                </label>
                <textarea
                  rows={3}
                  maxLength={5000}
                  value={editTaskForm.description}
                  onChange={(e) =>
                    setEditTaskForm((prev) => ({
                      ...prev,
                      description: e.target.value,
                      error: null,
                    }))
                  }
                  placeholder="Add task details, steps, or acceptance criteria (optional)..."
                  className="w-full p-2.5 rounded-xl border border-line-strong bg-surface text-sm text-ink resize-y"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    {canAssignOthers ? 'Assignees' : 'Assignee'}
                  </label>
                  {editTaskForm.isPrivate ? (
                    <div className="w-full px-3 py-2.5 rounded-xl border border-line-strong bg-surface-subtle text-sm text-ink min-h-[44px] flex items-center justify-between gap-2">
                      <span className="truncate">{currentUser?.name || editingTask.assignee?.name || 'Current User'}</span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent shrink-0">
                        <Lock className="w-3 h-3" />
                        Private
                      </span>
                    </div>
                  ) : canAssignOthers ? (
                    <MultiAssigneeSelect
                      users={assignableUsers}
                      selectedIds={editTaskForm.assigneeIds}
                      onChange={(nextIds) =>
                        setEditTaskForm((prev) => ({ ...prev, assigneeIds: nextIds, error: null }))
                      }
                      currentUserId={currentUser?.id}
                      disabled={submitting}
                    />
                  ) : (
                    <div className="w-full px-3 py-2.5 rounded-xl border border-line-strong bg-surface-subtle text-sm text-ink min-h-[44px] flex items-center">
                      <span className="truncate">{editingTask.assignee?.name || 'Unassigned'}</span>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Priority</label>
                  <SoftSelect
                    value={editTaskForm.priority}
                    onChange={(val) =>
                      setEditTaskForm((prev) => ({
                        ...prev,
                        priority: val as 'Low' | 'Normal' | 'High',
                      }))
                    }
                    className="w-full [&>button]:min-h-[44px] [&>button]:text-sm"
                    options={[
                      { value: 'Normal', label: 'Normal' },
                      { value: 'High', label: 'High' },
                      { value: 'Low', label: 'Low' },
                    ]}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Start Date</label>
                  <input
                    type="date"
                    value={editTaskForm.startDate}
                    onChange={(e) => {
                      const nextStart = e.target.value;
                      setEditTaskForm((prev) => {
                        const nextEnd =
                          prev.endDate && nextStart && prev.endDate < nextStart
                            ? nextStart
                            : prev.endDate;
                        let nextHours = prev.plannedHours;
                        if (prev.frequency === 'DAILY') {
                          const d = parseFloat(prev.dailyHours);
                          if (d > 0) {
                            nextHours = Math.min(
                              999,
                              Math.round(computeInclusiveDays(nextStart, nextEnd || nextStart) * d)
                            );
                          }
                        }
                        return {
                          ...prev,
                          startDate: nextStart,
                          endDate: nextEnd,
                          plannedHours: nextHours,
                          error: null,
                        };
                      });
                    }}
                    className="w-full p-2.5 rounded-xl border border-line-strong bg-surface text-sm text-ink min-h-[44px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">End Date</label>
                  <input
                    type="date"
                    min={editTaskForm.startDate || undefined}
                    value={editTaskForm.endDate}
                    onChange={(e) => {
                      const nextEnd = e.target.value;
                      setEditTaskForm((prev) => {
                        const err =
                          prev.startDate && nextEnd && nextEnd < prev.startDate
                            ? 'End date cannot be earlier than start date.'
                            : null;
                        let nextHours = prev.plannedHours;
                        if (prev.frequency === 'DAILY') {
                          const d = parseFloat(prev.dailyHours);
                          if (d > 0) {
                            nextHours = Math.min(
                              999,
                              Math.round(computeInclusiveDays(prev.startDate, nextEnd || prev.startDate) * d)
                            );
                          }
                        }
                        return { ...prev, endDate: nextEnd, plannedHours: nextHours, error: err };
                      });
                    }}
                    className="w-full p-2.5 rounded-xl border border-line-strong bg-surface text-sm text-ink min-h-[44px]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Frequency</label>
                  <SoftSelect
                    value={editTaskForm.frequency}
                    onChange={(val) => {
                      const nextFreq = val as 'ONCE' | 'DAILY' | 'WEEKLY';
                      setEditTaskForm((prev) => {
                        if (nextFreq === 'DAILY') {
                          const dailyStr = prev.dailyHours || '4';
                          const d = parseFloat(dailyStr) || 4;
                          const days = computeInclusiveDays(prev.startDate, prev.endDate || prev.startDate);
                          return {
                            ...prev,
                            frequency: nextFreq,
                            dailyHours: dailyStr,
                            plannedHours: Math.min(999, Math.round(days * d)),
                            error: null,
                          };
                        }
                        return { ...prev, frequency: nextFreq, error: null };
                      });
                    }}
                    className="w-full [&>button]:min-h-[44px] [&>button]:text-sm"
                    options={[
                      { value: 'ONCE', label: 'One-time' },
                      { value: 'DAILY', label: 'Daily' },
                      { value: 'WEEKLY', label: 'Weekly' },
                    ]}
                  />
                </div>

                {editTaskForm.frequency === 'DAILY' ? (
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">
                      Hours / Day <span className="text-red-500">*</span>
                    </label>
                    <input
                      required
                      type="number"
                      min={0.5}
                      max={24}
                      step={0.5}
                      value={editTaskForm.dailyHours}
                      onChange={(e) => {
                        const val = e.target.value;
                        const d = parseFloat(val);
                        setEditTaskForm((prev) => ({
                          ...prev,
                          dailyHours: val,
                          plannedHours:
                            !isNaN(d) && d > 0
                              ? Math.min(
                                999,
                                Math.round(
                                  computeInclusiveDays(prev.startDate, prev.endDate || prev.startDate) * d
                                )
                              )
                              : prev.plannedHours,
                          error: null,
                        }));
                      }}
                      className="w-full p-2.5 rounded-xl border border-line-strong bg-surface text-sm text-ink min-h-[44px]"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">
                      Planned Hours (0-999)
                    </label>
                    <input
                      required
                      type="number"
                      min={0}
                      max={999}
                      value={editTaskForm.plannedHours}
                      onChange={(e) =>
                        setEditTaskForm((prev) => ({
                          ...prev,
                          plannedHours: Number(e.target.value),
                          error: null,
                        }))
                      }
                      className="w-full p-2.5 rounded-xl border border-line-strong bg-surface text-sm text-ink min-h-[44px]"
                    />
                  </div>
                )}
              </div>

              {editingTask?.createdById === currentUser?.id &&
                (editTaskForm.isPrivate ||
                  (!canAssignOthers
                    ? editingTask?.assigneeId === currentUser?.id
                    : editTaskForm.assigneeIds.length === 1 &&
                    editTaskForm.assigneeIds[0] === currentUser?.id)) && (
                  <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-line cursor-pointer hover:border-line-strong transition-colors">
                    <span className="flex items-center gap-2 min-w-0">
                      <Lock className={`w-3.5 h-3.5 shrink-0 ${editTaskForm.isPrivate ? 'text-accent' : 'text-muted'}`} />
                      <span className="text-xs font-medium text-ink">
                        Private task <span className="text-muted font-normal">(only visible to me)</span>
                      </span>
                    </span>
                    <input
                      type="checkbox"
                      checked={editTaskForm.isPrivate}
                      onChange={(e) =>
                        setEditTaskForm((prev) => ({
                          ...prev,
                          isPrivate: e.target.checked,
                          error: null,
                        }))
                      }
                      className="h-4 w-4 rounded border-line-strong accent-[#A8245B] cursor-pointer shrink-0"
                    />
                  </label>
                )}

            </form>

            <div className="shrink-0 flex justify-end gap-2.5 px-6 py-4 bg-surface-subtle/90 border-t border-line">
              <button
                type="button"
                onClick={() => setEditingTask(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-surface hover:bg-surface-hover border border-line text-muted hover:text-ink cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="edit-task-drawer-form"
                disabled={submitting}
                className="crest-btn-primary px-5 py-2 rounded-xl text-xs font-semibold cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{submitting ? 'Saving...' : 'Save Changes'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: NEW ISSUE */}
      {showNewIssueModal && project && (
        <RaiseIssueModal
          isOpen={showNewIssueModal}
          onClose={() => {
            setShowNewIssueModal(false);
            setEditingIssueItem(null);
          }}
          onSuccess={(savedIssue) => {
            setProject((prev) => {
              if (!prev) return prev;
              const existing = (prev.issues || []).some((i) => i.id === savedIssue.id);
              return {
                ...prev,
                issues: existing
                  ? (prev.issues || []).map((i) => (i.id === savedIssue.id ? savedIssue : i))
                  : [savedIssue, ...(prev.issues || [])],
              };
            });
            showToast(
              'success',
              editingIssueItem
                ? `Issue "${savedIssue.title}" updated`
                : `Issue "${savedIssue.title}" logged`
            );
            setEditingIssueItem(null);
            fetchProject(false, { issues: true });
          }}
          projects={[{ id: project.id, name: project.name }]}
          fixedProjectId={project.id}
          editingIssue={editingIssueItem}
        />
      )}

      {/* MODAL: DELETE ISSUE CONFIRMATION */}
      {deleteConfirmIssue && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
          onClick={() => setDeleteConfirmIssue(null)}
        >
          <div
            className="w-full max-w-md bg-surface rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 shadow-2xl border-t sm:border border-line space-y-4 animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h4 className="font-display text-base font-bold text-ink">Delete Issue Permanently</h4>
              <button
                type="button"
                onClick={() => setDeleteConfirmIssue(null)}
                className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-surface-subtle cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-muted leading-relaxed">
              Are you sure you want to permanently delete{' '}
              <span className="font-semibold text-ink">"{deleteConfirmIssue.title}"</span>
              {(deleteConfirmIssue.attachments?.length || 0) > 0
                ? ` and its ${deleteConfirmIssue.attachments?.length} attachment(s)`
                : ''}
              ? This will permanently remove the issue and its cloud storage files.
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDeleteConfirmIssue(null)}
                disabled={deletingIssueId === deleteConfirmIssue.id}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-surface-subtle hover:bg-surface-hover text-ink border border-line cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteIssue}
                disabled={deletingIssueId === deleteConfirmIssue.id}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-50 cursor-pointer inline-flex items-center gap-1.5"
              >
                {deletingIssueId === deleteConfirmIssue.id && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                Delete Issue
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: REOPEN ISSUE */}
      {showReopenModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
          onClick={() => setShowReopenModal(false)}
        >
          <div
            className="w-full max-w-md bg-surface rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl border-t sm:border border-line space-y-4 max-h-[92vh] sm:max-h-[90vh] overflow-y-auto animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-1.5 bg-line-strong rounded-full mx-auto sm:hidden" />
            <div className="flex items-center justify-between">
              <h4 className="font-display text-lg font-bold text-ink">Not Resolved / Reassign Issue</h4>
              <button
                onClick={() => setShowReopenModal(false)}
                className="p-2 text-muted hover:text-ink rounded-xl hover:bg-surface-subtle min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-muted">
              Reopen this issue to Open and optionally reassign it or leave a note on what is still failing.
            </p>
            <form onSubmit={handleReopenIssueSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Assign To (Optional)
                </label>
                <SoftSelect
                  value={reopenAssigneeId}
                  onChange={(val) => setReopenAssigneeId(val)}
                  options={[
                    { value: '', label: 'Keep Current Assignee' },
                    ...(project?.memberships || [])
                      .filter((m) => Boolean(m.user?.id))
                      .map((m) => ({
                        value: m.user.id,
                        label: m.user?.name || 'Member',
                      })),
                  ]}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  What is still failing? (Optional)
                </label>
                <textarea
                  rows={3}
                  value={reopenComment}
                  onChange={(e) => setReopenComment(e.target.value)}
                  placeholder="State what is still failing or needs attention..."
                  className="w-full p-2.5 rounded-xl border border-line bg-surface-subtle text-sm text-ink placeholder:text-muted focus:outline-hidden focus:border-accent"
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowReopenModal(false)}
                  className="px-4 py-2.5 rounded-full text-xs font-semibold bg-surface-subtle hover:bg-surface-hover min-h-[44px] cursor-pointer flex-1 sm:flex-none"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-lg text-xs font-semibold bg-brand text-white hover:bg-brand-hover min-h-[44px] shadow-xs cursor-pointer active:scale-95 flex items-center justify-center gap-2 flex-1 sm:flex-none disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{submitting ? 'Reopening...' : 'Reopen Issue'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: NEW RISK */}
      {showNewRiskModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
          onClick={() => setShowNewRiskModal(false)}
        >
          <div
            className="w-full max-w-md bg-surface rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl border-t sm:border border-line space-y-4 max-h-[92vh] sm:max-h-[90vh] overflow-y-auto animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-1.5 bg-line-strong rounded-full mx-auto sm:hidden" />
            <div className="flex items-center justify-between">
              <h4 className="font-display text-lg font-bold text-ink">Record Risk in Register</h4>
              <button
                onClick={() => setShowNewRiskModal(false)}
                className="p-2 text-gray-500 hover:text-black rounded-xl hover:bg-surface-subtle min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateRisk} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Risk Description <span className="text-red-500">*</span>
                </label>
                <input
                  required
                  type="text"
                  value={newRiskDesc}
                  onChange={(e) => setNewRiskDesc(e.target.value)}
                  placeholder="e.g. Lead time for replacement motors may exceed 4 weeks"
                  className="w-full p-2.5 rounded-xl border border-line-strong text-sm min-h-[44px]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Severity</label>
                <select
                  value={newRiskSeverity}
                  onChange={(e) => setNewRiskSeverity(e.target.value as any)}
                  className="w-full p-2.5 rounded-xl border border-line-strong text-sm min-h-[44px]"
                >
                  <option value="Low">Low</option>
                  <option value="Medium">Medium</option>
                  <option value="High">High (Visible to CEO alerts)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Mitigation Plan
                </label>
                <textarea
                  rows={2}
                  value={newRiskMitigation}
                  onChange={(e) => setNewRiskMitigation(e.target.value)}
                  placeholder="Defaults to: No mitigation recorded yet."
                  className="w-full p-2.5 rounded-xl border border-line-strong text-sm"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewRiskModal(false)}
                  className="px-4 py-2.5 rounded-full text-xs font-semibold bg-surface-subtle hover:bg-surface-hover min-h-[44px] cursor-pointer flex-1 sm:flex-none"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-lg text-xs font-semibold bg-brand text-white hover:bg-brand-hover min-h-[44px] shadow-xs cursor-pointer active:scale-95 flex items-center justify-center gap-2 flex-1 sm:flex-none disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{submitting ? 'Saving...' : 'Save Risk'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD MEMBER MODAL */}
      {showAddMemberModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-in fade-in duration-200"
          onClick={() => setShowAddMemberModal(false)}
        >
          <div
            className="w-full max-w-md bg-surface rounded-3xl p-6 shadow-2xl border border-line space-y-4 animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-line">
              <h3 className="font-display text-lg font-bold text-ink">Add Member to Project</h3>
              <button
                onClick={() => setShowAddMemberModal(false)}
                className="p-1 text-muted hover:text-ink rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddMember} className="space-y-4">
              {addMemberError && (
                <div className="p-3 rounded-xl bg-[#FEE2E2] border border-[#FECACA] text-xs text-[#991B1B] flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{addMemberError}</span>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-ink">
                    Select Team Members <span className="text-red-500">*</span>
                  </label>
                  {selectedMemberIds.length > 0 && (
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-accent-soft text-accent">
                      {selectedMemberIds.length} selected
                    </span>
                  )}
                </div>

                {candidatesLoading ? (
                  <div className="p-2.5 rounded-xl border border-line-strong bg-surface-subtle text-xs text-muted flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
                    <span>Loading eligible users...</span>
                  </div>
                ) : memberCandidates.length === 0 ? (
                  <div className="p-3 rounded-xl border border-dashed border-line-strong bg-surface-subtle text-xs text-muted">
                    All active organization users are already in this project
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={memberSearch}
                          onChange={(e) => setMemberSearch(e.target.value)}
                          placeholder="Search by name, role, or email..."
                          className="w-full pl-8 pr-3 py-2 rounded-xl border border-line-strong text-xs bg-surface focus:outline-none focus:ring-2 focus:ring-accent/20"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const q = memberSearch.trim().toLowerCase();
                          const filteredIds = memberCandidates
                            .filter(
                              (u) =>
                                !q ||
                                u.name.toLowerCase().includes(q) ||
                                (u.role || '').toLowerCase().includes(q) ||
                                (u.email || '').toLowerCase().includes(q)
                            )
                            .map((u) => u.id);
                          const allFilteredSelected =
                            filteredIds.length > 0 && filteredIds.every((id) => selectedMemberIds.includes(id));
                          if (allFilteredSelected) {
                            setSelectedMemberIds((prev) => prev.filter((id) => !filteredIds.includes(id)));
                          } else {
                            setSelectedMemberIds((prev) => Array.from(new Set([...prev, ...filteredIds])));
                          }
                        }}
                        className="px-2.5 py-2 rounded-xl border border-line-strong bg-surface-subtle hover:bg-surface-hover text-[11px] font-semibold text-ink shrink-0 cursor-pointer"
                      >
                        {(() => {
                          const q = memberSearch.trim().toLowerCase();
                          const filteredIds = memberCandidates
                            .filter(
                              (u) =>
                                !q ||
                                u.name.toLowerCase().includes(q) ||
                                (u.role || '').toLowerCase().includes(q) ||
                                (u.email || '').toLowerCase().includes(q)
                            )
                            .map((u) => u.id);
                          return filteredIds.length > 0 && filteredIds.every((id) => selectedMemberIds.includes(id))
                            ? 'Clear'
                            : 'Select All';
                        })()}
                      </button>
                    </div>

                    <div className="max-h-56 overflow-y-auto rounded-xl border border-line-strong divide-y divide-line bg-surface">
                      {(() => {
                        const q = memberSearch.trim().toLowerCase();
                        const filtered = memberCandidates.filter(
                          (u) =>
                            !q ||
                            u.name.toLowerCase().includes(q) ||
                            (u.role || '').toLowerCase().includes(q) ||
                            (u.email || '').toLowerCase().includes(q)
                        );
                        if (filtered.length === 0) {
                          return (
                            <div className="p-3 text-center text-xs text-muted">
                              No matching users found
                            </div>
                          );
                        }
                        return filtered.map((u) => {
                          const checked = selectedMemberIds.includes(u.id);
                          return (
                            <label
                              key={u.id}
                              className={`flex items-center gap-2.5 px-3 py-2 cursor-pointer transition-colors ${checked ? 'bg-accent-soft/60' : 'hover:bg-surface-subtle'
                                }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => {
                                  setSelectedMemberIds((prev) =>
                                    prev.includes(u.id) ? prev.filter((id) => id !== u.id) : [...prev, u.id]
                                  );
                                }}
                                className="w-4 h-4 rounded border-line-strong accent-brand shrink-0 cursor-pointer"
                              />
                              <img
                                src={
                                  u.avatarUrl ||
                                  `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(u.name)}`
                                }
                                alt={u.name}
                                className="w-6 h-6 rounded-full border border-line shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-semibold text-ink truncate">{u.name}</div>
                                <div className="text-[11px] text-muted truncate">
                                  {u.role || 'Staff'}{u.email ? ` • ${u.email}` : ''}
                                </div>
                              </div>
                            </label>
                          );
                        });
                      })()}
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Project Role
                </label>
                <SoftSelect
                  value={newMemberRole}
                  onChange={(val) => setNewMemberRole(val)}
                  className="w-full [&>button]:py-2.5 [&>button]:text-xs [&>button]:sm:text-sm"
                  options={[
                    { value: 'Member', label: 'Member' },
                    { value: 'Lead', label: 'Lead' },
                    { value: 'Contributor', label: 'Contributor' },
                    { value: 'Reviewer', label: 'Reviewer' },
                  ]}
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddMemberModal(false)}
                  className="px-4 py-2 rounded-full text-xs font-semibold bg-surface-subtle hover:bg-surface-hover cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={memberSubmitting || selectedMemberIds.length === 0 || memberCandidates.length === 0}
                  className="px-5 py-2 rounded-lg text-xs font-semibold bg-brand text-white hover:bg-brand-hover disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shadow-xs active:scale-95 flex items-center justify-center gap-2"
                >
                  {memberSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {memberSubmitting
                      ? 'Adding...'
                      : selectedMemberIds.length > 1
                        ? `Add ${selectedMemberIds.length} Members`
                        : 'Add Member'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TRANSFER OWNERSHIP MODAL */}
      {showTransferOwnershipModal && project && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-in fade-in duration-200"
          onClick={() => !transferSubmitting && setShowTransferOwnershipModal(false)}
        >
          <div
            className="w-full max-w-md bg-surface rounded-3xl p-6 shadow-2xl border border-line space-y-4 animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-line">
              <div>
                <h3 className="font-display text-lg font-bold text-ink">Transfer Project Ownership</h3>
                <p className="text-xs text-muted mt-0.5">{project.name}</p>
              </div>
              <button
                type="button"
                disabled={transferSubmitting}
                onClick={() => setShowTransferOwnershipModal(false)}
                className="p-1 text-muted hover:text-ink rounded-lg cursor-pointer disabled:opacity-50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleTransferOwnership} className="space-y-4">
              {transferError && (
                <div className="p-3 rounded-xl bg-[#FEE2E2] border border-[#FECACA] text-xs text-[#991B1B] flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{transferError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  New Project Owner <span className="text-red-500">*</span>
                </label>
                {eligibleTransferMembers.length === 0 ? (
                  <div className="p-3 rounded-xl border border-dashed border-line-strong bg-surface-subtle text-xs text-muted">
                    Add at least one active project member before transferring ownership
                  </div>
                ) : (
                  <SoftSelect
                    value={transferNewOwnerId}
                    onChange={(val) => setTransferNewOwnerId(val)}
                    placeholder="-- Choose Project Member --"
                    className="w-full [&>button]:py-2.5 [&>button]:text-xs [&>button]:sm:text-sm"
                    options={[
                      { value: '', label: '-- Choose Project Member --' },
                      ...eligibleTransferMembers.map((m: any) => {
                        const mUserId = m.userId || m.user?.id;
                        const mName = m.user?.name || 'Member';
                        const mRole = m.user?.role || m.role || 'Member';
                        return {
                          value: mUserId,
                          label: `${mName} (${mRole})`,
                        };
                      }),
                    ]}
                  />
                )}
              </div>

              <p className="text-xs text-muted bg-surface-subtle p-3 rounded-xl border border-line leading-relaxed">
                Ownership will transfer immediately to the selected member. The current owner will remain a project member.
              </p>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={transferSubmitting}
                  onClick={() => setShowTransferOwnershipModal(false)}
                  className="px-4 py-2 rounded-full text-xs font-semibold bg-surface-subtle hover:bg-surface-hover cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={transferSubmitting || !transferNewOwnerId || eligibleTransferMembers.length === 0}
                  className="px-5 py-2 rounded-lg text-xs font-semibold bg-brand text-white hover:bg-brand-hover disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shadow-xs active:scale-95 flex items-center justify-center gap-2"
                >
                  {transferSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{transferSubmitting ? 'Transferring...' : 'Transfer Ownership'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Sub-Project Confirmation Modal */}
      {deleteSubProjectTarget && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-surface rounded-3xl border border-line-strong shadow-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-line">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-[#FEE2E2] text-[#991B1B] flex items-center justify-center">
                  <Trash2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-ink">Delete Sub-Project</h3>
                  <p className="text-xs text-muted mt-0.5">{deleteSubProjectTarget.name}</p>
                </div>
              </div>
              <button
                type="button"
                disabled={deleteSubProjectSubmitting}
                onClick={() => {
                  setDeleteSubProjectTarget(null);
                  setDeleteSubProjectError(null);
                }}
                className="text-muted hover:text-ink text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-muted leading-relaxed">
              Deleting this sub-project will not delete its issues. Existing issues will be preserved without a sub-project tag.
            </p>

            {deleteSubProjectError && (
              <div className="p-3 rounded-xl bg-[#FEE2E2] border border-[#FECACA] text-xs text-[#991B1B] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{deleteSubProjectError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-line">
              <button
                type="button"
                disabled={deleteSubProjectSubmitting}
                onClick={() => {
                  setDeleteSubProjectTarget(null);
                  setDeleteSubProjectError(null);
                }}
                className="px-3 py-2 rounded-xl border border-line-strong text-xs font-semibold text-[#70675F] hover:bg-surface-subtle cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteSubProjectSubmitting}
                onClick={handleConfirmDeleteSubProject}
                className="px-4 py-2 rounded-xl bg-[#991B1B] hover:bg-[#7F1D1D] text-white text-xs font-semibold cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
              >
                {deleteSubProjectSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {deleteSubProjectSubmitting ? 'Deleting...' : 'Delete Sub-Project'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EDIT PHASE NAME MODAL */}
      {editingPhaseTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
          onClick={() => !savingPhaseName && setEditingPhaseTarget(null)}
        >
          <form
            onSubmit={handleRenamePhase}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-surface border border-line shadow-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base text-ink flex items-center gap-2">
                <Edit2 className="w-4 h-4 text-accent" />
                Edit Phase Name
              </h3>
              <button
                type="button"
                disabled={savingPhaseName}
                onClick={() => setEditingPhaseTarget(null)}
                className="p-1.5 rounded-lg text-muted hover:bg-surface-hover cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1.5">
                Phase Name
              </label>
              <input
                type="text"
                required
                maxLength={100}
                autoFocus
                value={editingPhaseName}
                onChange={(e) => setEditingPhaseName(e.target.value)}
                placeholder="Enter phase name..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-line text-sm text-ink focus:outline-hidden focus:border-brand"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={savingPhaseName}
                onClick={() => setEditingPhaseTarget(null)}
                className="px-4 py-2 rounded-xl border border-line text-xs font-semibold text-muted hover:bg-surface-hover cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingPhaseName || !editingPhaseName.trim()}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-brand hover:bg-brand-hover text-[var(--theme-on-brand)] flex items-center gap-1.5 cursor-pointer disabled:opacity-55"
              >
                {savingPhaseName && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{savingPhaseName ? 'Saving...' : 'Save Name'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* PHASE ARCHIVE / DELETE CONFIRMATION MODAL */}
      {phaseActionConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-surface border border-line shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base text-ink">
                {phaseActionConfirm.type === 'delete'
                  ? `Delete "${phaseActionConfirm.phaseName}"?`
                  : `Archive "${phaseActionConfirm.phaseName}"?`}
              </h3>
              <button
                type="button"
                onClick={() => setPhaseActionConfirm(null)}
                className="p-1.5 rounded-lg text-muted hover:bg-surface-hover cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-muted leading-relaxed">
              {phaseActionConfirm.type === 'delete'
                ? `Delete "${phaseActionConfirm.phaseName}" and its ${phaseActionConfirm.taskCount} task${phaseActionConfirm.taskCount === 1 ? '' : 's'}? (Note: only empty phases can be deleted.)`
                : `Archive "${phaseActionConfirm.phaseName}" (${phaseActionConfirm.taskCount} task${phaseActionConfirm.taskCount === 1 ? '' : 's'})? You can restore it anytime from the phase menu.`}
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPhaseActionConfirm(null)}
                className="px-4 py-2 rounded-xl border border-line text-xs font-semibold text-muted hover:bg-surface-hover cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = phaseActionConfirm;
                  setPhaseActionConfirm(null);
                  if (target.type === 'delete') {
                    void handleDeletePhase(target.phaseId);
                  } else {
                    void handleArchivePhase(target.phaseId);
                  }
                }}
                className={`px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer ${phaseActionConfirm.type === 'delete'
                    ? 'bg-rose-600 hover:bg-rose-700 text-white'
                    : 'bg-brand hover:bg-brand-hover text-[var(--theme-on-brand)]'
                  }`}
              >
                {phaseActionConfirm.type === 'delete' ? 'Delete Phase' : 'Archive Phase'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EVIDENCE VIEWER MODAL */}
      {selectedEvidence && (
        <IssueEvidenceViewer
          issueId={selectedEvidence.issueId}
          attachment={selectedEvidence.attachment}
          onClose={() => setSelectedEvidence(null)}
          onDeleteAttachment={async (issueId, attachmentId) => {
            try {
              const res = await apiFetch(`/api/issues/${issueId}/attachments/${attachmentId}`, {
                method: 'DELETE',
              });
              if (!res.ok) {
                const data = await res.json().catch(() => ({}));
                throw new Error(data.error || 'Failed to delete attachment');
              }
              setSelectedEvidence(null);
              showToast('success', 'Attachment deleted permanently from cloud storage.');
              fetchProject(false, { issues: true });
            } catch (err: any) {
              showToast('error', err.message || 'Failed to delete attachment');
            }
          }}
        />
      )}

      {/* Edit Project Details Drawer (reuses Add Project form) */}
      <ProjectFormDrawer
        isOpen={showEditProjectDrawer}
        editingProject={project}
        onClose={() => setShowEditProjectDrawer(false)}
        onSuccess={() => {
          showToast('success', 'Project details updated.');
          fetchProject(false, { charter: true });
        }}
      />
    </div>
  );
};
