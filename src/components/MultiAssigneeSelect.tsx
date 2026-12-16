import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Check, Search, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';

export interface AssignableUserOption {
  id: string;
  name: string;
  email?: string;
  role: string;
  roleDefinition?: { name?: string; rank?: number } | null;
  isOnLeave?: boolean;
}

interface MultiAssigneeSelectProps {
  users: AssignableUserOption[];
  selectedIds: string[];
  onChange: (nextIds: string[]) => void;
  currentUserId?: string;
  disabled?: boolean;
}

export const MultiAssigneeSelect: React.FC<MultiAssigneeSelectProps> = ({
  users,
  selectedIds,
  onChange,
  currentUserId: propCurrentUserId,
  disabled = false,
}) => {
  const { currentUser } = useAuth();
  const effectiveCurrentUserId = propCurrentUserId ?? currentUser?.id;

  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setSearchQuery('');
      return;
    }
    const focusTimer = requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelAnimationFrame(focusTimer);
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const toggleUser = (userId: string) => {
    if (selectedIds.includes(userId)) {
      onChange(selectedIds.filter((id) => id !== userId));
    } else {
      onChange([...selectedIds, userId]);
    }
  };

  const selfOption = useMemo(
    () => (effectiveCurrentUserId ? users.find((u) => u.id === effectiveCurrentUserId) : undefined),
    [users, effectiveCurrentUserId]
  );
  const isSelfSelected = Boolean(selfOption && selectedIds.includes(selfOption.id));

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) => {
      const roleLabel = (u.roleDefinition?.name || u.role || '').toLowerCase();
      return (
        u.name.toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        roleLabel.includes(q)
      );
    });
  }, [users, searchQuery]);

  const selectedUsers = users.filter((u) => selectedIds.includes(u.id));
  const triggerLabel =
    selectedIds.length === 0
      ? 'Unassigned (Select assignees...)'
      : selectedUsers.length === 1
        ? selectedUsers[0].name
        : `${selectedIds.length} members selected`;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="w-full px-3 py-2.5 rounded-xl border border-line-strong bg-surface text-sm text-left flex items-center justify-between gap-2 min-h-[44px] cursor-pointer hover:border-accent focus:outline-hidden focus:border-accent disabled:opacity-60 disabled:cursor-not-allowed"
      >
        <span className={`truncate ${selectedIds.length === 0 ? 'text-muted' : 'text-ink font-medium'}`}>
          {triggerLabel}
        </span>
        <ChevronDown className={`w-4 h-4 text-muted shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          role="listbox"
          aria-multiselectable="true"
          className="absolute z-50 mt-1.5 w-full min-w-[260px] bg-surface border border-line rounded-xl shadow-lg overflow-hidden animate-in fade-in duration-150"
        >
          {/* Sticky Search + Self Quick-Select Header */}
          <div className="sticky top-0 z-10 p-2 bg-surface-subtle border-b border-line space-y-2">
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by name or email..."
                  className="w-full pl-8 pr-7 py-1.5 rounded-lg border border-line bg-surface text-xs text-ink placeholder:text-muted focus:outline-hidden focus:border-accent"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted hover:text-ink cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {selfOption && (
                <button
                  type="button"
                  disabled={Boolean(selfOption.isOnLeave)}
                  onClick={() => !selfOption.isOnLeave && toggleUser(selfOption.id)}
                  title={selfOption.isOnLeave ? 'You are currently on approved leave' : 'Toggle self assignment'}
                  className={`text-xs font-medium px-2.5 py-1.5 rounded-md border transition-colors shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    isSelfSelected
                      ? 'bg-accent-soft text-accent border-accent/30'
                      : 'bg-surface hover:bg-surface-hover text-ink border-line'
                  }`}
                >
                  Self
                </button>
              )}
            </div>

            {selectedIds.length > 0 && (
              <div className="flex items-center justify-between text-xs px-0.5">
                <span className="font-semibold text-muted">{selectedIds.length} selected</span>
                <button
                  type="button"
                  onClick={() => onChange([])}
                  className="text-accent hover:text-brand-hover font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                  Clear all
                </button>
              </div>
            )}
          </div>

          <div className="max-h-56 overflow-y-auto divide-y divide-line">
            {filteredUsers.length === 0 ? (
              <div className="px-3 py-4 text-xs text-muted text-center italic">
                {users.length === 0 ? 'No assignable users available.' : 'No matching users found.'}
              </div>
            ) : (
              filteredUsers.map((u) => {
                const isSelected = selectedIds.includes(u.id);
                const onLeave = Boolean(u.isOnLeave);
                const roleLabel = u.roleDefinition?.name || u.role || 'Staff';
                return (
                  <label
                    key={u.id}
                    className={`flex items-center justify-between gap-2 px-3 py-2 text-xs transition-colors ${
                      onLeave
                        ? 'opacity-50 cursor-not-allowed bg-surface-subtle'
                        : 'hover:bg-surface-hover cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        disabled={onLeave}
                        onChange={() => !onLeave && toggleUser(u.id)}
                        className="sr-only"
                      />
                      <span
                        className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                          isSelected
                            ? 'bg-brand border-brand text-white'
                            : 'bg-surface border-line-strong'
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="font-medium text-ink truncate">{u.name}</div>
                        {u.email && (
                          <div className="text-xs text-muted truncate">{u.email}</div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {onLeave && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200">
                          On Leave
                        </span>
                      )}
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-surface-subtle text-muted border border-line">
                        {roleLabel}
                      </span>
                    </div>
                  </label>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
