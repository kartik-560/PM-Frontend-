import React, { useState, useEffect, useMemo } from 'react';
import { MessageSquare, FolderKanban, Hash, Search, ChevronLeft } from 'lucide-react';
import { ProjectChatTab } from '../components/ProjectChatTab.tsx';
import { Project } from '../types.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useProjectsQuery } from '../lib/queries.ts';
import { apiFetch } from '../lib/api.ts';
import { getSocket } from '../lib/socket.ts';
import { formatTypingLabel } from '../components/ProjectChatTab.tsx';

export const ChatView: React.FC = () => {
  const { currentUser } = useAuth();
  const { data: projects = [], isLoading: loading } = useProjectsQuery(currentUser?.id);
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [mobileShowPane, setMobileShowPane] = useState(false);
  const [channelSearch, setChannelSearch] = useState('');
  const [unreadMap, setUnreadMap] = useState<Record<string, number>>({});
  const [typingByProject, setTypingByProject] = useState<
    Record<string, Record<string, { userName: string; expiresAt: number }>>
  >({});

  useEffect(() => {
    if (!currentUser?.id) return;
    const socket = getSocket(currentUser.id);
    const handleTypingUpdate = ({
      projectId,
      userId,
      userName,
      isTyping,
    }: {
      projectId: string;
      userId: string;
      userName: string;
      isTyping: boolean;
    }) => {
      if (!projectId || userId === currentUser.id) return;
      setTypingByProject((prev) => {
        const next = { ...prev };
        const map = { ...(next[projectId] || {}) };
        if (isTyping) {
          map[userId] = { userName, expiresAt: Date.now() + 4000 };
          next[projectId] = map;
        } else {
          delete map[userId];
          if (Object.keys(map).length === 0) delete next[projectId];
          else next[projectId] = map;
        }
        return next;
      });
    };
    socket.on('chat:typing:update', handleTypingUpdate);
    return () => {
      socket.off('chat:typing:update', handleTypingUpdate);
    };
  }, [currentUser?.id]);

  useEffect(() => {
    if (Object.keys(typingByProject).length === 0) return;
    const timer = setInterval(() => {
      const now = Date.now();
      setTypingByProject((prev) => {
        let changed = false;
        const next: Record<string, Record<string, { userName: string; expiresAt: number }>> = {};
        for (const [pid, map] of Object.entries(prev)) {
          const kept: Record<string, { userName: string; expiresAt: number }> = {};
          for (const [uid, entry] of Object.entries(map)) {
            if (entry.expiresAt > now) kept[uid] = entry;
            else changed = true;
          }
          if (Object.keys(kept).length > 0) next[pid] = kept;
          else changed = true;
        }
        return changed ? next : prev;
      });
    }, 500);
    return () => clearInterval(timer);
  }, [typingByProject]);

  useEffect(() => {
    if (projects.length > 0 && !selectedProject) {
      setSelectedProject(projects[0]);
    }
  }, [projects, selectedProject]);

  const fetchUnreadCounts = async () => {
    try {
      const res = await apiFetch('/api/chat/unread-counts');
      if (res.ok) {
        const data = await res.json();
        setUnreadMap(data.unreadCounts || {});
      }
    } catch {
      // silent background sync
    }
  };

  useEffect(() => {
    fetchUnreadCounts();
    const interval = setInterval(fetchUnreadCounts, 4000);
    return () => clearInterval(interval);
  }, []);

  const filteredProjects = useMemo(() => {
    const q = channelSearch.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.owner?.name || '').toLowerCase().includes(q)
    );
  }, [projects, channelSearch]);

  if (loading) {
    return (
      <div className="h-[calc(100vh-5.5rem)] crest-surface rounded-xl flex items-center justify-center text-xs text-muted">
        Loading chat channels...
      </div>
    );
  }

  if (projects.length === 0) {
    return (
      <div className="h-[calc(100vh-5.5rem)] crest-surface rounded-xl flex flex-col items-center justify-center text-center p-6 space-y-2">
        <MessageSquare className="w-10 h-10 text-muted" />
        <p className="text-sm font-bold text-ink">No active projects found</p>
        <p className="text-xs text-muted">Create a project to start collaborating with the team.</p>
      </div>
    );
  }

  return (
    <div className="h-[calc(100vh-5.5rem)] flex overflow-hidden crest-surface rounded-xl">
      {/* Left Pane: Sticky Search Header + Scrolling Channel List */}
      <aside
        className={`w-full md:w-80 border-r border-line flex flex-col shrink-0 bg-surface ${
          mobileShowPane ? 'hidden md:flex' : 'flex'
        }`}
      >
        <div className="p-3.5 border-b border-line bg-surface-subtle/70 space-y-2.5 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FolderKanban className="w-4 h-4 text-accent" />
              <h2 className="text-sm font-bold text-ink tracking-tight">Project Channels</h2>
            </div>
            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-accent-soft text-brand border border-brand/35">
              Live
            </span>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={channelSearch}
              onChange={(e) => setChannelSearch(e.target.value)}
              placeholder="Search channels..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-canvas border border-line text-xs text-ink placeholder:text-muted focus:outline-hidden focus:border-brand"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-line/60">
          {filteredProjects.length === 0 ? (
            <div className="p-6 text-center text-xs text-muted">
              No channels match "{channelSearch}"
            </div>
          ) : (
            filteredProjects.map((proj) => {
              const isSelected = selectedProject?.id === proj.id;
              const unread = unreadMap[proj.id] || 0;
              const projTypingUsers = Object.values(typingByProject[proj.id] || {});
              const projTypingLabel = formatTypingLabel(projTypingUsers, true);
              return (
                <button
                  key={proj.id}
                  type="button"
                  onClick={() => {
                    setSelectedProject(proj);
                    setMobileShowPane(true);
                  }}
                  className={`w-full text-left px-4 py-3 transition-colors flex items-center justify-between gap-2.5 cursor-pointer border-l-2 ${
                    isSelected
                      ? 'bg-accent-soft border-l-[#A8245B]'
                      : 'border-l-transparent hover:bg-surface-hover/50'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <Hash
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isSelected ? 'text-accent' : 'text-muted'
                        }`}
                      />
                      <span
                        className={`text-xs font-semibold truncate ${
                          isSelected ? 'text-ink' : 'text-ink/90'
                        }`}
                      >
                        {proj.name}
                      </span>
                    </div>
                    {projTypingLabel ? (
                      <div className="text-[11px] text-brand italic font-medium truncate mt-0.5">
                        {projTypingLabel}
                      </div>
                    ) : (
                      <div className="text-[11px] text-muted truncate mt-0.5 tabular-nums">
                        {proj.phases?.length || 0} phases &bull; {proj.owner?.name || 'Owner'}
                      </div>
                    )}
                  </div>

                  {unread > 0 && (
                    <span className="px-2 py-0.5 text-[10px] font-bold bg-gradient-to-r from-[#A8245B] to-[#D49446] text-white rounded-full tabular-nums shrink-0">
                      {unread}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Right Pane: Active Conversation */}
      <section
        className={`flex-1 flex flex-col min-w-0 bg-canvas/60 ${
          mobileShowPane ? 'flex' : 'hidden md:flex'
        }`}
      >
        {selectedProject ? (
          <div className="flex-1 min-h-0 flex flex-col">
            <div className="md:hidden px-3 py-2 border-b border-line bg-surface-subtle flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setMobileShowPane(false)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-ink cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                Channels
              </button>
              <span className="text-xs font-bold text-ink truncate">#{selectedProject.name}</span>
            </div>
            <div className="flex-1 min-h-0 [&>div]:!h-full [&>div]:!rounded-none [&>div]:!border-0">
              <ProjectChatTab
                key={selectedProject.id}
                projectId={selectedProject.id}
                projectName={selectedProject.name}
              />
            </div>
          </div>
        ) : (
          <div className="flex-1 flex items-center justify-center text-xs text-muted">
            Select a channel on the left to join the discussion.
          </div>
        )}
      </section>
    </div>
  );
};
