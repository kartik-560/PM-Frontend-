import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, Search, UserPlus, X } from 'lucide-react';
import { apiFetch, callApiUrl } from '../lib/api.ts';
import { getAvatarColorClass } from '../utils/avatarColors.ts';

export interface CallDirectoryMember {
  id: string;
  name: string;
  email?: string | null;
  role: string;
  department: string | null;
  avatarUrl: string | null;
  presence: 'online' | 'in_call' | 'offline';
}

interface AddCallMemberModalProps {
  isOpen: boolean;
  excludeUserIds: string[];
  onClose: () => void;
  onAddMember: (member: CallDirectoryMember) => Promise<void>;
}

function getInitials(name?: string): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const AddCallMemberModal: React.FC<AddCallMemberModalProps> = ({
  isOpen,
  excludeUserIds,
  onClose,
  onAddMember,
}) => {
  const [members, setMembers] = useState<CallDirectoryMember[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [addingId, setAddingId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSearch('');
    setError(null);
    let cancelled = false;
    setLoading(true);
    apiFetch(callApiUrl('/api/calls/directory'))
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Failed to load company members');
        if (!cancelled) {
          setMembers(Array.isArray(data.members) ? data.members : []);
        }
      })
      .catch((err: any) => {
        if (!cancelled) {
          setError(err?.message || 'Failed to load directory');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const excludeSet = new Set(excludeUserIds);
  const q = search.trim().toLowerCase();
  const availableMembers = members.filter((m) => {
    if (excludeSet.has(m.id)) return false;
    if (!q) return true;
    return (
      m.name.toLowerCase().includes(q) ||
      (m.email && m.email.toLowerCase().includes(q)) ||
      m.role.toLowerCase().includes(q) ||
      (m.department && m.department.toLowerCase().includes(q))
    );
  });

  const modal = (
    <div
      className="fixed inset-0 z-[9999] bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="Add member to call"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md bg-surface border border-line rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
      >
        <div className="px-4 py-3.5 border-b border-line flex items-center justify-between gap-3">
          <div>
            <h3 className="font-display font-bold text-sm text-ink">Add Member to Call</h3>
            <p className="text-[11px] text-muted">Invite teammates from your organization (max 8)</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-surface-subtle cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 border-b border-line">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, role, or department..."
              className="w-full pl-8 pr-8 py-2 rounded-xl border border-line bg-surface-subtle text-xs text-ink placeholder:text-muted focus:outline-hidden focus:border-brand"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-ink cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-line">
          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-muted">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading company members...</span>
            </div>
          ) : error ? (
            <div className="p-4 text-xs text-rose-600 dark:text-rose-400 text-center">{error}</div>
          ) : availableMembers.length === 0 ? (
            <div className="py-10 px-4 text-xs text-muted text-center">
              {q ? `No teammates matching "${search}".` : 'No other teammates available to invite.'}
            </div>
          ) : (
            availableMembers.map((member, idx) => {
              const isBusy = member.presence === 'in_call';
              const isAdding = addingId === member.id;
              return (
                <div
                  key={member.id}
                  className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-surface-hover/50 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="relative shrink-0">
                      <div
                        className={`w-9 h-9 rounded-full border flex items-center justify-center text-xs font-bold ${getAvatarColorClass(member.id || member.name, idx)}`}
                      >
                        {getInitials(member.name)}
                      </div>
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-surface ${
                          member.presence === 'online'
                            ? 'bg-emerald-500'
                            : member.presence === 'in_call'
                              ? 'bg-amber-500'
                              : 'bg-slate-400'
                        }`}
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-ink truncate">{member.name}</p>
                      {member.email && (
                        <p className="text-[11px] text-muted truncate">{member.email}</p>
                      )}
                      <p className="text-[11px] text-muted truncate">
                        {member.role}
                        {member.department ? ` · ${member.department}` : ''}
                        {' · '}
                        <span
                          className={
                            member.presence === 'online'
                              ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                              : member.presence === 'in_call'
                                ? 'text-amber-600 dark:text-amber-400 font-medium'
                                : ''
                          }
                        >
                          {member.presence === 'online'
                            ? 'Online'
                            : member.presence === 'in_call'
                              ? 'In a call'
                              : 'Offline'}
                        </span>
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isBusy || isAdding}
                    onClick={async () => {
                      setAddingId(member.id);
                      try {
                        await onAddMember(member);
                      } finally {
                        setAddingId(null);
                      }
                    }}
                    title={
                      isBusy
                        ? 'User is currently on another call'
                        : member.presence === 'offline'
                          ? 'Offline — will send push alert'
                          : 'Add to call'
                    }
                    className="shrink-0 px-3 py-1.5 rounded-lg bg-brand hover:bg-brand-hover text-[var(--theme-on-brand)] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    {isAdding ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <UserPlus className="w-3.5 h-3.5" />
                    )}
                    <span>Add</span>
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return modal;
  return createPortal(modal, document.body);
};
