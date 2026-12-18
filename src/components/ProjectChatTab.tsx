import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Send,
  Users,
  MessageSquare,
  UserPlus,
  Hash,
  User as UserIcon,
  ChevronLeft,
  Search,
  X,
  MessageCircle,
  Check,
  CheckCheck,
  Trash2,
  Loader2,
  Phone,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useCall } from '../context/CallContext.tsx';
import { getSocket, joinProjectRoom, leaveProjectRoom } from '../lib/socket.ts';
import { apiFetch } from '../lib/api.ts';
import {
  ChatMessage,
  User,
  ChatConversationMeta,
  ProjectChatOverview,
  ChatReceiptStatus,
} from '../types.ts';

interface ProjectChatTabProps {
  projectId: string;
  projectName: string;
  initialConversationId?: string;
}

interface TypingUserEntry {
  userName: string;
  expiresAt: number;
}

export function formatTypingLabel(users: { userName: string }[], isGroup: boolean): string {
  if (users.length === 0) return '';
  if (!isGroup) return 'typing...';
  const names = users.map((u) => u.userName.split(' ')[0] || u.userName);
  if (names.length === 1) return `${names[0]} is typing...`;
  if (names.length === 2) return `${names[0]} and ${names[1]} are typing...`;
  return `${names[0]}, ${names[1]} and ${names.length - 2} ${names.length - 2 === 1 ? 'other' : 'others'} are typing...`;
}

const MessageTicks: React.FC<{
  status?: ChatReceiptStatus;
  isGroup?: boolean;
  deliveredCount?: number;
  readCount?: number;
  totalRecipients?: number;
}> = ({ status = 'sent', isGroup = false, deliveredCount = 0, readCount = 0, totalRecipients = 0 }) => {
  const tooltip =
    isGroup && totalRecipients > 0
      ? `Delivered to ${deliveredCount}/${totalRecipients} • Read by ${readCount}/${totalRecipients}`
      : status === 'read'
        ? 'Read'
        : status === 'delivered'
          ? 'Delivered'
          : 'Sent';

  if (status === 'read') {
    return (
      <span title={tooltip} className="inline-flex items-center shrink-0">
        <CheckCheck className="w-3.5 h-3.5 text-[#0284C7] [[data-theme=dark]_&]:text-[#38BDF8]" />
      </span>
    );
  }
  if (status === 'delivered') {
    return (
      <span title={tooltip} className="inline-flex items-center shrink-0">
        <CheckCheck className="w-3.5 h-3.5 text-muted" />
      </span>
    );
  }
  return (
    <span title={tooltip} className="inline-flex items-center shrink-0">
      <Check className="w-3.5 h-3.5 text-muted" />
    </span>
  );
};

export const ProjectChatTab: React.FC<ProjectChatTabProps> = ({
  projectId,
  projectName,
  initialConversationId,
}) => {
  const { currentUser } = useAuth();
  const { callStatus, startCall } = useCall();

  // Navigation mode: 'group' discussion or 'direct' private messages
  const [activeTab, setActiveTab] = useState<'group' | 'direct'>('group');
  const [selectedDirectConvId, setSelectedDirectConvId] = useState<string | null>(null);

  // Overview data (conversations list, members, unread counts)
  const [overview, setOverview] = useState<ProjectChatOverview | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);

  // Active messages list & conversation details
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);

  // Message composer
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);

  // Message delete modal state
  const [deleteTarget, setDeleteTarget] = useState<ChatMessage | null>(null);
  const [deletingMessage, setDeletingMessage] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Direct message modal state
  const [showNewDirectModal, setShowNewDirectModal] = useState(false);
  const [memberSearchQuery, setMemberSearchQuery] = useState('');
  const [initiatingDirect, setInitiatingDirect] = useState(false);

  // Group members modal state
  const [showGroupMembersModal, setShowGroupMembersModal] = useState(false);
  const [groupMemberSearch, setGroupMemberSearch] = useState('');

  // Typing state: conversationId -> userId -> { userName, expiresAt }
  const [typingByConv, setTypingByConv] = useState<
    Record<string, Record<string, TypingUserEntry>>
  >({});
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTypingEmitAtRef = useRef<number>(0);
  const activeTypingConvIdRef = useRef<string | null>(null);

  // Mention autocomplete
  const [showMentionSuggestions, setShowMentionSuggestions] = useState(false);
  const [mentionQuery, setMentionQuery] = useState('');
  const [mentionCursorIndex, setMentionCursorIndex] = useState<number>(0);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const scrollToBottom = (smooth = true) => {
    messagesEndRef.current?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' });
  };

  // Determine active conversation based on active tab and selected direct ID
  const activeConversation: ChatConversationMeta | null = useMemo(() => {
    if (!overview) return null;
    if (activeTab === 'group') {
      return overview.groupConversation;
    }
    if (selectedDirectConvId) {
      return (
        overview.directConversations.find((c) => c.id === selectedDirectConvId) || null
      );
    }
    // Default to first direct conversation if available
    return overview.directConversations[0] || null;
  }, [overview, activeTab, selectedDirectConvId]);

  // Load conversations overview for this project
  const fetchOverview = async (silent = false) => {
    try {
      if (!silent) setLoadingOverview(true);
      const res = await apiFetch(`/api/projects/${projectId}/chat/conversations`);
      if (res.ok) {
        const data: ProjectChatOverview = await res.json();
        setOverview(data);

        // If an initialConversationId was provided or active tab is direct without selection
        if (initialConversationId) {
          if (data.groupConversation.id === initialConversationId) {
            setActiveTab('group');
          } else {
            const matched = data.directConversations.find(
              (c) => c.id === initialConversationId
            );
            if (matched) {
              setActiveTab('direct');
              setSelectedDirectConvId(matched.id);
            }
          }
        }
      }
    } catch (err) {
      console.error('Failed to load chat overview:', err);
    } finally {
      if (!silent) setLoadingOverview(false);
    }
  };

  // Load messages for a given conversation
  const fetchMessages = async (convId: string, silent = false) => {
    try {
      if (!silent) setLoadingMessages(true);
      setMessagesError(null);
      const res = await apiFetch(
        `/api/projects/${projectId}/chat/conversations/${convId}/messages`
      );
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to load conversation messages');
      }
      const data = await res.json();
      setMessages(data.messages || []);
      if (!silent) {
        setTimeout(() => scrollToBottom(false), 50);
      }
    } catch (err: any) {
      setMessagesError(err.message || 'Error loading conversation messages');
    } finally {
      if (!silent) setLoadingMessages(false);
    }
  };

  // Initial load when projectId changes
  useEffect(() => {
    fetchOverview();
  }, [projectId]);

  // Mark conversation read ONLY when browser tab is visible
  const markConversationRead = (convId?: string | null) => {
    if (!convId || !currentUser) return;
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
    const socket = getSocket(currentUser.id);
    socket.emit('chat:messages:read', { conversationId: convId });
    apiFetch(`/api/projects/${projectId}/chat/conversations/${convId}/read`, {
      method: 'POST',
    }).catch(() => {});
  };

  // Whenever activeConversation changes, fetch its messages & stop typing on previous conv
  useEffect(() => {
    const prevTypingConvId = activeTypingConvIdRef.current;
    if (prevTypingConvId && prevTypingConvId !== activeConversation?.id && currentUser) {
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      getSocket(currentUser.id).emit('chat:typing:stop', { conversationId: prevTypingConvId });
      activeTypingConvIdRef.current = null;
      lastTypingEmitAtRef.current = 0;
    }

    if (activeConversation?.id) {
      fetchMessages(activeConversation.id);
      markConversationRead(activeConversation.id);
    } else {
      setMessages([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeConversation?.id]);

  // Mark read when user returns to tab/window while conversation is open
  useEffect(() => {
    if (!activeConversation?.id) return;
    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible' && activeConversation?.id) {
        markConversationRead(activeConversation.id);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeConversation?.id, projectId, currentUser?.id]);

  // Auto-expire stale typing indicators after 4000ms
  useEffect(() => {
    if (Object.keys(typingByConv).length === 0) return;
    const timer = setInterval(() => {
      const now = Date.now();
      setTypingByConv((prev) => {
        let changed = false;
        const next: Record<string, Record<string, TypingUserEntry>> = {};
        for (const [convId, usersMap] of Object.entries(prev)) {
          const kept: Record<string, TypingUserEntry> = {};
          for (const [uid, entry] of Object.entries(usersMap)) {
            if (entry.expiresAt > now) {
              kept[uid] = entry;
            } else {
              changed = true;
            }
          }
          if (Object.keys(kept).length > 0) {
            next[convId] = kept;
          } else {
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, 500);
    return () => clearInterval(timer);
  }, [typingByConv]);

  // Emit typing:stop on unmount
  useEffect(() => {
    return () => {
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      if (activeTypingConvIdRef.current && currentUser) {
        getSocket(currentUser.id).emit('chat:typing:stop', {
          conversationId: activeTypingConvIdRef.current,
        });
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Background polling (every 3 seconds) to ensure sync in all serverless/polling environments
  useEffect(() => {
    const pollInterval = setInterval(() => {
      fetchOverview(true);
      if (activeConversation?.id) {
        fetchMessages(activeConversation.id, true);
      }
    }, 3000);

    return () => clearInterval(pollInterval);
  }, [projectId, activeConversation?.id]);

  // Socket.IO real-time event subscriptions
  useEffect(() => {
    if (!currentUser) return;
    const socket = getSocket(currentUser.id);

    // Join project room for group notifications & group chat messages
    joinProjectRoom(projectId, currentUser.id);

    const handleMessage = (msg: ChatMessage) => {
      if (msg.projectId !== projectId) return;

      // Immediately clear typing indicator for this sender
      if (msg.conversationId && msg.authorId) {
        setTypingByConv((prev) => {
          const convTyping = prev[msg.conversationId!];
          if (!convTyping || !convTyping[msg.authorId]) return prev;
          const nextConv = { ...convTyping };
          delete nextConv[msg.authorId];
          const next = { ...prev };
          if (Object.keys(nextConv).length === 0) delete next[msg.conversationId!];
          else next[msg.conversationId!] = nextConv;
          return next;
        });
      }

      // Acknowledge delivery if incoming from someone else
      if (msg.authorId !== currentUser.id && msg.conversationId) {
        socket.emit('chat:message:delivered', { conversationId: msg.conversationId });
      }

      // Check if message belongs to currently displayed conversation
      if (activeConversation && msg.conversationId === activeConversation.id) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === msg.id)) return prev;
          return [...prev, msg];
        });
        setTimeout(() => scrollToBottom(true), 60);

        // Mark as read ONLY if tab is visible
        if (msg.authorId !== currentUser.id) {
          markConversationRead(activeConversation.id);
        }
      }

      // Update overview conversation snippet and unread counts
      setOverview((prev) => {
        if (!prev) return prev;
        if (msg.conversationType === 'GROUP' || msg.conversationId === prev.groupConversation.id) {
          const isCurrentActive =
            activeTab === 'group' &&
            typeof document !== 'undefined' &&
            document.visibilityState === 'visible';
          return {
            ...prev,
            groupConversation: {
              ...prev.groupConversation,
              lastMessage: {
                id: msg.id,
                body: msg.body,
                sentAt: msg.sentAt,
                authorId: msg.authorId,
                receiptStatus: msg.receiptStatus,
                deliveredCount: msg.deliveredCount,
                readCount: msg.readCount,
                totalRecipients: msg.totalRecipients,
                author: { id: msg.author.id, name: msg.author.name },
              },
              unreadCount: isCurrentActive
                ? 0
                : (prev.groupConversation.unreadCount || 0) + (msg.authorId !== currentUser.id ? 1 : 0),
              updatedAt: msg.sentAt,
            },
          };
        } else {
          // Direct conversation
          let found = false;
          const updatedDirect = prev.directConversations.map((c) => {
            if (c.id === msg.conversationId) {
              found = true;
              const isCurrentActive =
                activeTab === 'direct' &&
                selectedDirectConvId === c.id &&
                typeof document !== 'undefined' &&
                document.visibilityState === 'visible';
              return {
                ...c,
                lastMessage: {
                  id: msg.id,
                  body: msg.body,
                  sentAt: msg.sentAt,
                  authorId: msg.authorId,
                  receiptStatus: msg.receiptStatus,
                  deliveredCount: msg.deliveredCount,
                  readCount: msg.readCount,
                  totalRecipients: msg.totalRecipients,
                  author: { id: msg.author.id, name: msg.author.name },
                },
                unreadCount: isCurrentActive
                  ? 0
                  : (c.unreadCount || 0) + (msg.authorId !== currentUser.id ? 1 : 0),
                updatedAt: msg.sentAt,
              };
            }
            return c;
          });

          // If it was a new direct conversation created by another user, trigger overview refresh
          if (!found) {
            fetchOverview(true);
            return prev;
          }

          return { ...prev, directConversations: updatedDirect };
        }
      });
    };

    const handleTypingUpdate = ({
      projectId: pid,
      conversationId: cid,
      userId: typingUserId,
      userName,
      isTyping,
    }: {
      projectId: string;
      conversationId: string;
      userId: string;
      userName: string;
      isTyping: boolean;
    }) => {
      if (pid !== projectId || !cid || typingUserId === currentUser.id) return;
      setTypingByConv((prev) => {
        const next = { ...prev };
        const convMap = { ...(next[cid] || {}) };
        if (isTyping) {
          convMap[typingUserId] = { userName, expiresAt: Date.now() + 4000 };
          next[cid] = convMap;
        } else {
          delete convMap[typingUserId];
          if (Object.keys(convMap).length === 0) delete next[cid];
          else next[cid] = convMap;
        }
        return next;
      });
    };

    const handleReceiptUpdate = ({
      projectId: pid,
      conversationId: cid,
      userId: actorId,
      deliveredAt,
      readAt,
    }: {
      projectId: string;
      conversationId: string;
      userId: string;
      deliveredAt?: string;
      readAt?: string;
    }) => {
      if (pid !== projectId || !cid || actorId === currentUser.id) return;

      const isGroupConv = overview?.groupConversation?.id === cid;
      if (isGroupConv) {
        if (activeConversation?.id === cid) {
          void fetchMessages(cid, true);
        }
        void fetchOverview(true);
        return;
      }

      const nextStatus: ChatReceiptStatus = readAt ? 'read' : deliveredAt ? 'delivered' : 'sent';
      const thresholdMs = new Date(readAt || deliveredAt || Date.now()).getTime();

      if (activeConversation?.id === cid) {
        setMessages((prev) =>
          prev.map((m) => {
            if (m.authorId !== currentUser.id) return m;
            if (new Date(m.sentAt).getTime() > thresholdMs) return m;
            if (m.receiptStatus === 'read') return m;
            if (m.receiptStatus === 'delivered' && nextStatus === 'delivered') return m;
            return { ...m, receiptStatus: nextStatus };
          })
        );
      }

      setOverview((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          directConversations: prev.directConversations.map((c) => {
            if (c.id !== cid || !c.lastMessage) return c;
            const authorMatch = (c.lastMessage.authorId || c.lastMessage.author?.id) === currentUser.id;
            if (!authorMatch) return c;
            if (new Date(c.lastMessage.sentAt).getTime() > thresholdMs) return c;
            if (c.lastMessage.receiptStatus === 'read') return c;
            return {
              ...c,
              lastMessage: {
                ...c.lastMessage,
                receiptStatus: nextStatus,
              },
            };
          }),
        };
      });
    };

    const handleMessageDeleted = ({
      projectId: pid,
      conversationId: cid,
      messageId,
      newLastMessage,
    }: {
      projectId: string;
      conversationId: string;
      messageId: string;
      scope: 'me' | 'permanent';
      newLastMessage?: ChatConversationMeta['lastMessage'];
    }) => {
      if (pid !== projectId) return;

      if (activeConversation?.id === cid) {
        setMessages((prev) => prev.filter((m) => m.id !== messageId));
      }

      setOverview((prev) => {
        if (!prev) return prev;
        if (prev.groupConversation.id === cid) {
          return {
            ...prev,
            groupConversation: {
              ...prev.groupConversation,
              lastMessage: newLastMessage ?? null,
            },
          };
        }
        return {
          ...prev,
          directConversations: prev.directConversations.map((c) =>
            c.id === cid ? { ...c, lastMessage: newLastMessage ?? null } : c
          ),
        };
      });
    };

    socket.on('chat:message', handleMessage);
    socket.on('chat:typing:update', handleTypingUpdate);
    socket.on('chat:receipt:update', handleReceiptUpdate);
    socket.on('chat:message:deleted', handleMessageDeleted);

    return () => {
      leaveProjectRoom(projectId);
      socket.off('chat:message', handleMessage);
      socket.off('chat:typing:update', handleTypingUpdate);
      socket.off('chat:receipt:update', handleReceiptUpdate);
      socket.off('chat:message:deleted', handleMessageDeleted);
    };
  }, [projectId, activeConversation?.id, activeTab, selectedDirectConvId, currentUser, overview?.groupConversation?.id]);

  // Typing indicator trigger (throttled start every 2000ms, stop after 2500ms or when cleared)
  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setInputText(val);

    if (currentUser && activeConversation) {
      const socket = getSocket(currentUser.id);
      const convId = activeConversation.id;

      if (!val.trim()) {
        if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
        if (activeTypingConvIdRef.current === convId) {
          socket.emit('chat:typing:stop', { conversationId: convId });
          activeTypingConvIdRef.current = null;
          lastTypingEmitAtRef.current = 0;
        }
      } else {
        const now = Date.now();
        if (
          activeTypingConvIdRef.current !== convId ||
          now - lastTypingEmitAtRef.current >= 2000
        ) {
          socket.emit('chat:typing:start', { conversationId: convId });
          activeTypingConvIdRef.current = convId;
          lastTypingEmitAtRef.current = now;
        }

        if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = setTimeout(() => {
          socket.emit('chat:typing:stop', { conversationId: convId });
          if (activeTypingConvIdRef.current === convId) {
            activeTypingConvIdRef.current = null;
            lastTypingEmitAtRef.current = 0;
          }
        }, 2500);
      }
    }

    // Mention trigger check (only relevant in group discussion or if user mentions)
    const cursorPos = e.target.selectionStart;
    const textBeforeCursor = val.slice(0, cursorPos);
    const lastAtPos = textBeforeCursor.lastIndexOf('@');

    if (lastAtPos !== -1 && (lastAtPos === 0 || /\s/.test(textBeforeCursor[lastAtPos - 1]))) {
      const query = textBeforeCursor.slice(lastAtPos + 1);
      if (!query.includes(' ') || query.length < 15) {
        setShowMentionSuggestions(true);
        setMentionQuery(query.toLowerCase());
        setMentionCursorIndex(lastAtPos);
        return;
      }
    }
    setShowMentionSuggestions(false);
  };

  const handleSelectMention = (member: User) => {
    const textBeforeAt = inputText.slice(0, mentionCursorIndex);
    const textAfterMention = inputText.slice(
      textareaRef.current?.selectionStart || mentionCursorIndex
    );
    const newText = `${textBeforeAt}@${member.name} ${textAfterMention}`;
    setInputText(newText);
    setShowMentionSuggestions(false);
    setTimeout(() => {
      textareaRef.current?.focus();
    }, 50);
  };

  // Send message to active conversation
  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!inputText.trim() || sending || sendingRef.current || !activeConversation) return;
    sendingRef.current = true;

    try {
      setSending(true);
      if (currentUser) {
        if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
        const socket = getSocket(currentUser.id);
        socket.emit('chat:typing:stop', {
          conversationId: activeConversation.id,
        });
        activeTypingConvIdRef.current = null;
        lastTypingEmitAtRef.current = 0;
      }

      const res = await apiFetch(
        `/api/projects/${projectId}/chat/conversations/${activeConversation.id}/messages`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ body: inputText.trim() }),
        }
      );

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to send message');
      }

      const newMessage: ChatMessage = await res.json();
      setMessages((prev) => {
        if (prev.some((m) => m.id === newMessage.id)) return prev;
        return [...prev, newMessage];
      });
      setTimeout(() => scrollToBottom(true), 60);

      setInputText('');
      setShowMentionSuggestions(false);

      // Refresh overview in background to update last messages
      fetchOverview(true);
    } catch (err: any) {
      alert(err.message || 'Failed to send message');
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  // Start or open a direct private message with a project member
  const handleStartDirectMessage = async (recipientId: string) => {
    try {
      setInitiatingDirect(true);
      const res = await apiFetch(`/api/projects/${projectId}/chat/direct`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recipientId }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to initiate direct message');
      }

      const data = await res.json();
      setShowNewDirectModal(false);
      setActiveTab('direct');
      setSelectedDirectConvId(data.conversation.id);

      // Refresh overview
      await fetchOverview(true);
    } catch (err: any) {
      alert(err.message || 'Failed to start direct conversation');
    } finally {
      setInitiatingDirect(false);
    }
  };

  const handleConfirmDeleteMessage = async (scope: 'me' | 'permanent') => {
    if (!deleteTarget || deletingMessage) return;
    setDeletingMessage(true);
    setDeleteError(null);
    try {
      const res = await apiFetch(`/api/chat/messages/${deleteTarget.id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scope }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to delete message');
      }

      const deletedId = deleteTarget.id;
      const cid = data.conversationId || deleteTarget.conversationId;
      setMessages((prev) => prev.filter((m) => m.id !== deletedId));

      if (cid) {
        setOverview((prev) => {
          if (!prev) return prev;
          if (prev.groupConversation.id === cid) {
            return {
              ...prev,
              groupConversation: {
                ...prev.groupConversation,
                lastMessage: data.newLastMessage ?? null,
              },
            };
          }
          return {
            ...prev,
            directConversations: prev.directConversations.map((c) =>
              c.id === cid ? { ...c, lastMessage: data.newLastMessage ?? null } : c
            ),
          };
        });
      }

      setDeleteTarget(null);
    } catch (err: any) {
      setDeleteError(err?.message || 'Failed to delete message');
    } finally {
      setDeletingMessage(false);
    }
  };

  // Filter members for @mention dropdown
  const membersList = overview?.members || [];
  const filteredMentionMembers = membersList.filter((m) =>
    m.name.toLowerCase().includes(mentionQuery)
  );

  // Available members to start a new 1-on-1 private conversation with (exclude current user)
  const availableDirectMembers = useMemo(() => {
    return membersList
      .filter((m) => m.id !== currentUser?.id)
      .filter((m) =>
        memberSearchQuery
          ? m.name.toLowerCase().includes(memberSearchQuery.toLowerCase()) ||
            (m.role && m.role.toLowerCase().includes(memberSearchQuery.toLowerCase())) ||
            (m.department && m.department.toLowerCase().includes(memberSearchQuery.toLowerCase()))
          : true
      );
  }, [membersList, currentUser?.id, memberSearchQuery]);

  // Aggregate unread count for direct conversations
  const directTotalUnread = useMemo(() => {
    if (!overview?.directConversations) return 0;
    return overview.directConversations.reduce((acc, c) => acc + (c.unreadCount || 0), 0);
  }, [overview?.directConversations]);

  const groupUnread = overview?.groupConversation?.unreadCount || 0;

  const activeTypingUsers = useMemo(() => {
    if (!activeConversation?.id) return [];
    return Object.values(typingByConv[activeConversation.id] || {});
  }, [typingByConv, activeConversation?.id]);

  const activeTypingLabel = useMemo(() => {
    if (!activeConversation) return '';
    return formatTypingLabel(activeTypingUsers, activeConversation.type === 'GROUP');
  }, [activeTypingUsers, activeConversation]);

  const groupTypingLabel = useMemo(() => {
    const groupId = overview?.groupConversation?.id;
    if (!groupId) return '';
    return formatTypingLabel(Object.values(typingByConv[groupId] || {}), true);
  }, [typingByConv, overview?.groupConversation?.id]);

  return (
    <div
      className="crest-surface rounded-xl overflow-hidden flex flex-col h-[65vh] min-h-[440px]"
    >
      {/* Top Channel Navigation Bar: Group Discussion vs Direct Messages */}
      <div className="px-3 sm:px-4 py-2.5 bg-surface-subtle border-b border-line flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar">
          {/* Group Chat Tab */}
          <button
            onClick={() => setActiveTab('group')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'group'
                ? 'bg-accent-soft text-ink border border-[#A8245B]/50'
                : 'text-muted hover:text-ink hover:bg-surface-hover border border-transparent'
            }`}
          >
            <Hash className="w-3.5 h-3.5 text-accent" />
            <span>Group Chat</span>
            {groupTypingLabel && activeTab !== 'group' && (
              <span className="text-[10px] italic text-brand font-medium truncate max-w-[110px]">
                {groupTypingLabel}
              </span>
            )}
            {groupUnread > 0 && (
              <span className="px-1.5 py-0.2 text-[10px] font-bold bg-brand text-white rounded-full">
                {groupUnread}
              </span>
            )}
          </button>

          {/* Direct Messages Tab */}
          <button
            onClick={() => setActiveTab('direct')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'direct'
                ? 'bg-accent-soft text-ink border border-[#A8245B]/50'
                : 'text-muted hover:text-ink hover:bg-surface-hover border border-transparent'
            }`}
          >
            <UserIcon className="w-3.5 h-3.5 text-accent" />
            <span>Direct Messages</span>
            {directTotalUnread > 0 && (
              <span className="px-1.5 py-0.2 text-[10px] font-bold bg-brand text-white rounded-full">
                {directTotalUnread}
              </span>
            )}
          </button>
        </div>

        {/* Start Direct Message Button */}
        <button
          onClick={() => {
            setMemberSearchQuery('');
            setShowNewDirectModal(true);
          }}
          className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-surface hover:bg-surface-hover text-ink text-[11px] sm:text-xs font-semibold transition-all border border-line cursor-pointer shrink-0"
          title="Start private direct message with a project member"
        >
          <UserPlus className="w-3.5 h-3.5 text-accent" />
          <span className="hidden sm:inline">New Direct Message</span>
          <span className="sm:hidden">Message</span>
        </button>
      </div>

      {/* Main Body: Split view when in Direct Messages or full canvas for Group Discussion */}
      <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
        {/* Direct Conversations Sidebar (Visible when Direct Messages tab is active) */}
        {activeTab === 'direct' && (
          <div
            className={`w-full md:w-64 lg:w-72 bg-canvas border-r border-line flex flex-col shrink-0 ${
              selectedDirectConvId ? 'hidden md:flex' : 'flex'
            }`}
          >
            <div className="p-2.5 sm:p-3 border-b border-line flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted">
                Conversations ({overview?.directConversations?.length || 0})
              </span>
              <button
                onClick={() => {
                  setMemberSearchQuery('');
                  setShowNewDirectModal(true);
                }}
                className="text-[11px] text-accent hover:text-brand-hover font-semibold cursor-pointer"
              >
                + Member
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-1.5 sm:p-2 space-y-1">
              {loadingOverview ? (
                <div className="py-8 text-center text-xs text-muted">Loading conversations...</div>
              ) : overview?.directConversations.length === 0 ? (
                <div className="py-8 px-3 text-center space-y-2">
                  <MessageCircle className="w-8 h-8 text-line-strong mx-auto" />
                  <p className="text-xs font-semibold text-ink">No private chats yet</p>
                  <p className="text-[11px] text-muted">
                    Click "+ Member" above to start a 1-to-1 conversation with a teammate.
                  </p>
                </div>
              ) : (
                overview?.directConversations.map((conv) => {
                  const isSelected = selectedDirectConvId === conv.id;
                  const partner = conv.otherUser;
                  const convTyping = Object.values(typingByConv[conv.id] || {});
                  const convTypingLabel = formatTypingLabel(convTyping, false);
                  const isLastFromMe =
                    Boolean(conv.lastMessage) &&
                    (conv.lastMessage!.authorId || conv.lastMessage!.author?.id) === currentUser?.id;
                  return (
                    <button
                      key={conv.id}
                      onClick={() => setSelectedDirectConvId(conv.id)}
                      className={`w-full text-left p-2 sm:p-2.5 rounded-xl border transition-all flex items-center gap-2.5 cursor-pointer ${
                        isSelected
                          ? 'bg-surface border-accent/40 shadow-2xs ring-1 ring-accent/20'
                          : 'border-transparent hover:bg-surface hover:border-line'
                      }`}
                    >
                      <img
                        src={
                          partner?.avatarUrl ||
                          `https://api.dicebear.com/7.x/initials/svg?seed=${partner?.name || 'User'}`
                        }
                        alt={partner?.name}
                        className="w-8 h-8 rounded-full object-cover border border-line shrink-0"
                        referrerPolicy="no-referrer"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-bold text-ink truncate">
                            {partner?.name || 'Team Member'}
                          </span>
                          {conv.unreadCount > 0 && (
                            <span className="px-1.5 py-0.2 text-[9px] font-bold bg-accent text-white rounded-full shrink-0">
                              {conv.unreadCount}
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-muted truncate flex items-center gap-1">
                          {convTypingLabel ? (
                            <span className="truncate italic font-medium text-brand">
                              {convTypingLabel}
                            </span>
                          ) : (
                            <>
                              {isLastFromMe && conv.lastMessage && (
                                <MessageTicks
                                  status={conv.lastMessage.receiptStatus}
                                  isGroup={false}
                                />
                              )}
                              <span className="truncate">
                                {conv.lastMessage?.body || partner?.role || 'Direct conversation'}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Conversation Canvas */}
        <div
          className={`flex-1 flex flex-col min-h-0 bg-surface ${
            activeTab === 'direct' && !selectedDirectConvId ? 'hidden md:flex' : 'flex'
          }`}
        >
          {/* Active Conversation Header */}
          <div className="px-3.5 sm:px-4 py-2.5 bg-surface-subtle/60 border-b border-line flex items-center justify-between gap-2 shrink-0">
            <div className="min-w-0 flex items-center gap-2">
              {/* Back button on mobile when viewing a direct chat */}
              {activeTab === 'direct' && (
                <button
                  onClick={() => setSelectedDirectConvId(null)}
                  className="md:hidden p-1.5 -ml-1 text-muted hover:text-ink rounded-lg cursor-pointer"
                  title="Back to conversations list"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              )}

              {activeTab === 'group' ? (
                <>
                  <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-[#FEF6F3] border border-accent-border flex items-center justify-center shrink-0">
                    <Hash className="w-4 h-4 text-accent" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display font-bold text-xs sm:text-sm text-ink truncate">
                      #{projectName} Group Discussion
                    </h3>
                    <p
                      className={`text-[10px] sm:text-[11px] truncate ${
                        activeTypingLabel ? 'text-brand italic font-medium' : 'text-muted'
                      }`}
                    >
                      {activeTypingLabel || 'Shared channel for authorized project members'}
                    </p>
                  </div>
                </>
              ) : activeConversation?.otherUser ? (
                <>
                  <img
                    src={
                      activeConversation.otherUser.avatarUrl ||
                      `https://api.dicebear.com/7.x/initials/svg?seed=${activeConversation.otherUser.name}`
                    }
                    alt={activeConversation.otherUser.name}
                    className="w-7 h-7 sm:w-8 sm:h-8 rounded-full border border-line object-cover shrink-0"
                    referrerPolicy="no-referrer"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 truncate">
                      <h3 className="font-display font-bold text-xs sm:text-sm text-ink truncate">
                        {activeConversation.otherUser.name}
                      </h3>
                      <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-surface-hover text-[#554E45] font-semibold">
                        {activeConversation.otherUser.role}
                      </span>
                    </div>
                    <p
                      className={`text-[10px] sm:text-[11px] truncate ${
                        activeTypingLabel ? 'text-brand italic font-medium' : 'text-muted'
                      }`}
                    >
                      {activeTypingLabel || 'Private one-to-one conversation • Only visible to you both'}
                    </p>
                  </div>
                </>
              ) : (
                <div className="min-w-0">
                  <h3 className="font-display font-bold text-xs sm:text-sm text-ink">
                    Direct Messages
                  </h3>
                  <p className="text-[10px] sm:text-[11px] text-muted">
                    Select or start a private conversation
                  </p>
                </div>
              )}
            </div>

            {/* Right header actions: Member count (group) + Voice Call button */}
            <div className="flex items-center gap-2 shrink-0">
              {activeTab === 'group' && (
                <button
                  type="button"
                  onClick={() => {
                    setGroupMemberSearch('');
                    setShowGroupMembersModal(true);
                  }}
                  title="View group members"
                  className="flex items-center gap-1.5 shrink-0 px-2 py-1 rounded-xl hover:bg-surface-hover border border-transparent hover:border-line transition-colors cursor-pointer"
                >
                  <div className="flex -space-x-1.5 overflow-hidden">
                    {membersList.slice(0, 4).map((m) => (
                      <img
                        key={m.id}
                        src={
                          m.avatarUrl ||
                          `https://api.dicebear.com/7.x/initials/svg?seed=${m.name}`
                        }
                        alt={m.name}
                        title={m.name}
                        className="w-5 h-5 sm:w-6 sm:h-6 rounded-full border-2 border-surface object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ))}
                  </div>
                  <span className="text-[10px] sm:text-[11px] font-semibold text-muted hover:text-ink ml-0.5">
                    {membersList.length} {membersList.length === 1 ? 'member' : 'members'}
                  </span>
                </button>
              )}

              {activeConversation && (
                <button
                  type="button"
                  disabled={callStatus !== 'idle'}
                  onClick={() => {
                    const isGroup = activeConversation.type === 'GROUP';
                    void startCall({
                      conversationId: activeConversation.id,
                      type: isGroup ? 'group' : 'direct',
                      targetName: isGroup
                        ? `#${projectName} Group Discussion`
                        : activeConversation.otherUser?.name || 'Team Member',
                      groupName: isGroup ? `#${projectName}` : undefined,
                    });
                  }}
                  title={callStatus !== 'idle' ? 'Already in a call' : 'Start voice call'}
                  aria-label="Start voice call"
                  className="p-2 rounded-xl bg-surface hover:bg-surface-hover border border-line text-ink hover:text-brand disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  <Phone className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Messages Stream */}
          <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-3 sm:space-y-4 bg-canvas/40">
            {loadingMessages ? (
              <div className="py-20 text-center text-xs text-muted">
                Loading conversation messages...
              </div>
            ) : messagesError ? (
              <div className="py-12 text-center text-xs text-[#991B1B] bg-[#FDF2F2] rounded-xl p-4 border border-[#F8D7D7]">
                {messagesError}
              </div>
            ) : !activeConversation ? (
              <div className="py-20 text-center space-y-2">
                <MessageSquare className="w-10 h-10 text-line-strong mx-auto" />
                <p className="font-display text-sm font-bold text-ink">No conversation selected</p>
                <p className="text-xs text-muted max-w-sm mx-auto">
                  Select a private conversation on the left or click "New Direct Message" to chat with a teammate.
                </p>
              </div>
            ) : messages.length === 0 ? (
              <div className="py-20 text-center space-y-2">
                <p className="font-display text-sm font-bold text-ink">No messages yet</p>
                <p className="text-xs text-muted max-w-sm mx-auto">
                  {activeTab === 'group'
                    ? 'Start the project discussion! Use @Name to mention team members.'
                    : `Start your private conversation with ${activeConversation.otherUser?.name || 'this team member'}!`}
                </p>
              </div>
            ) : (
              messages.map((msg) => {
                const isMe = msg.authorId === currentUser?.id;
                let mentionedUserIds: string[] = [];
                try {
                  mentionedUserIds = JSON.parse(msg.mentions || '[]');
                } catch {
                  mentionedUserIds = [];
                }
                const isMentioned = currentUser && mentionedUserIds.includes(currentUser.id);

                return (
                  <div
                    key={msg.id}
                    className={`group flex items-start gap-2 sm:gap-3 ${isMe ? 'flex-row-reverse' : ''}`}
                  >
                    <img
                      src={
                        msg.author?.avatarUrl ||
                        `https://api.dicebear.com/7.x/initials/svg?seed=${msg.author?.name || 'User'}`
                      }
                      alt={msg.author?.name}
                      className="w-7 h-7 sm:w-8 sm:h-8 rounded-full border border-line object-cover shrink-0 mt-0.5 shadow-2xs"
                      referrerPolicy="no-referrer"
                    />

                    <div
                      className={`max-w-[85%] sm:max-w-[70%] ${
                        isMe ? 'items-end' : 'items-start'
                      } flex flex-col`}
                    >
                      <div
                        className={`flex items-center gap-1.5 text-[10px] sm:text-[11px] mb-1 ${
                          isMe ? 'flex-row-reverse' : ''
                        }`}
                      >
                        <span className="font-bold text-ink">
                          {msg.author?.name || 'Unknown'}
                        </span>
                        <span className="text-[9px] sm:text-[10px] px-1.5 py-0.2 rounded-full bg-surface-hover text-[#554E45]">
                          {msg.author?.role || 'Member'}
                        </span>
                        <span className="text-muted text-[9px] sm:text-[10px] inline-flex items-center gap-1">
                          {new Date(msg.sentAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                          {isMe && (
                            <MessageTicks
                              status={msg.receiptStatus}
                              isGroup={activeConversation?.type === 'GROUP'}
                              deliveredCount={msg.deliveredCount}
                              readCount={msg.readCount}
                              totalRecipients={msg.totalRecipients}
                            />
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteError(null);
                            setDeleteTarget(msg);
                          }}
                          title="Delete message"
                          aria-label="Delete message"
                          className="p-1 rounded-md text-muted hover:text-danger hover:bg-surface-subtle transition-all cursor-pointer sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>

                      <div
                        className={`p-3 sm:p-3.5 rounded-2xl text-xs sm:text-sm leading-relaxed break-words shadow-2xs ${
                          isMe
                            ? 'bg-accent-soft text-ink border border-[#A8245B]/45 rounded-tr-xs'
                            : isMentioned
                            ? 'bg-amber-500/10 text-ink border border-amber-500/35 rounded-tl-xs'
                            : 'bg-surface-subtle text-ink border border-line rounded-tl-xs'
                        }`}
                      >
                        {msg.body}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Typing Indicator Pill above Input */}
          {activeTypingLabel && (
            <div className="px-3 sm:px-4 py-1.5 bg-canvas/40 shrink-0">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-surface-subtle border border-line text-[11px] text-muted shadow-2xs">
                <span className="inline-flex items-center gap-0.5" aria-hidden="true">
                  <span className="w-1.5 h-1.5 rounded-full bg-brand animate-bounce [animation-delay:0ms]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-brand animate-bounce [animation-delay:150ms]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-brand animate-bounce [animation-delay:300ms]" />
                </span>
                <span className="italic font-medium text-brand">{activeTypingLabel}</span>
              </div>
            </div>
          )}

          {/* Mention Auto-Suggest Dropdown */}
          {showMentionSuggestions && filteredMentionMembers.length > 0 && (
            <div className="bg-surface border-t border-line max-h-40 overflow-y-auto p-2 shadow-md shrink-0">
              <div className="text-[10px] font-bold text-muted uppercase px-2 py-1">
                Mention Member
              </div>
              {filteredMentionMembers.map((m) => (
                <button
                  key={m.id}
                  onClick={() => handleSelectMention(m)}
                  className="w-full text-left flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-surface-subtle text-xs text-ink transition-colors cursor-pointer min-h-[40px]"
                >
                  <img
                    src={
                      m.avatarUrl ||
                      `https://api.dicebear.com/7.x/initials/svg?seed=${m.name}`
                    }
                    alt={m.name}
                    className="w-5 h-5 rounded-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                  <span className="font-semibold">{m.name}</span>
                  <span className="text-[10px] text-muted ml-auto">{m.role}</span>
                </button>
              ))}
            </div>
          )}

          {/* Input Composer */}
          {activeConversation ? (
            <form
              onSubmit={handleSendMessage}
              className="p-2.5 sm:p-3 bg-surface-subtle/80 border-t border-line flex gap-2 items-end shrink-0"
            >
              <textarea
                ref={textareaRef}
                id="chat-message-input"
                value={inputText}
                onChange={handleInputChange}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendMessage();
                  }
                }}
                placeholder={
                  activeTab === 'group'
                    ? 'Type a message or @Name to mention...'
                    : `Message ${activeConversation.otherUser?.name || 'privately'}...`
                }
                rows={2}
                className="flex-1 bg-canvas border border-line rounded-xl px-3 py-2 text-xs sm:text-sm text-ink placeholder:text-muted/60 focus:outline-hidden focus:border-brand resize-none min-h-[44px]"
              />

              <button
                type="submit"
                id="chat-send-button"
                disabled={!inputText.trim() || sending}
                className="crest-btn-primary p-3 rounded-xl disabled:opacity-40 transition-all shrink-0 cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center"
                title="Send message"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          ) : (
            <div className="p-3 bg-canvas border-t border-line text-center text-xs text-muted shrink-0">
              Select or start a conversation to compose a message
            </div>
          )}
        </div>
      </div>

      {/* MODAL: Delete Message Confirmation (2 Options) */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-surface rounded-2xl border border-line shadow-2xl w-full max-w-sm overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-4 bg-surface-subtle border-b border-line flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Trash2 className="w-4 h-4 text-danger" />
                <h3 className="font-display font-bold text-sm text-ink">Delete Message</h3>
              </div>
              <button
                type="button"
                disabled={deletingMessage}
                onClick={() => setDeleteTarget(null)}
                className="p-1 rounded-lg text-muted hover:text-ink hover:bg-surface cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3">
              <p className="text-xs text-muted line-clamp-2 bg-surface-subtle px-3 py-2 rounded-xl border border-line">
                “{deleteTarget.body}”
              </p>

              {deleteError && (
                <p className="text-xs text-danger bg-danger-soft border border-danger/30 rounded-xl px-3 py-2">
                  {deleteError}
                </p>
              )}

              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  disabled={deletingMessage}
                  onClick={() => handleConfirmDeleteMessage('me')}
                  className="w-full text-left px-3.5 py-2.5 rounded-xl bg-surface-subtle hover:bg-surface-hover border border-line transition-colors cursor-pointer disabled:opacity-50"
                >
                  <div className="text-xs font-semibold text-ink">Delete from my side</div>
                  <div className="text-[11px] text-muted mt-0.5">
                    Removes this message only from your view.
                  </div>
                </button>

                {deleteTarget.authorId === currentUser?.id && (
                  <button
                    type="button"
                    disabled={deletingMessage}
                    onClick={() => handleConfirmDeleteMessage('permanent')}
                    className="w-full text-left px-3.5 py-2.5 rounded-xl bg-danger-soft hover:bg-danger/20 border border-danger/40 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <div className="text-xs font-semibold text-danger flex items-center gap-1.5">
                      {deletingMessage && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      Delete permanently
                    </div>
                    <div className="text-[11px] text-muted mt-0.5">
                      Permanently erases this message from the database for everyone.
                    </div>
                  </button>
                )}
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  disabled={deletingMessage}
                  onClick={() => setDeleteTarget(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-surface-subtle hover:bg-surface-hover border border-line text-ink cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Start New Direct Message (Member Picker) */}
      {showNewDirectModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-surface rounded-2xl border border-line shadow-xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="px-5 py-4 bg-canvas border-b border-line flex items-center justify-between">
              <div>
                <h3 className="font-display font-bold text-sm text-ink">
                  New Direct Message
                </h3>
                <p className="text-[11px] text-muted mt-0.5">
                  Select a project member from #{projectName} to chat privately
                </p>
              </div>
              <button
                onClick={() => setShowNewDirectModal(false)}
                className="p-1 rounded-lg text-muted hover:text-ink hover:bg-surface transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Member Search Input */}
            <div className="p-3 border-b border-line bg-surface">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={memberSearchQuery}
                  onChange={(e) => setMemberSearchQuery(e.target.value)}
                  placeholder="Search team member by name or role..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl bg-canvas border border-line-strong text-xs text-ink focus:outline-hidden focus:ring-1 focus:ring-accent"
                  autoFocus
                />
              </div>
            </div>

            {/* Members List */}
            <div className="max-h-64 overflow-y-auto p-2 space-y-1">
              {availableDirectMembers.length === 0 ? (
                <div className="py-8 text-center text-xs text-muted">
                  {memberSearchQuery
                    ? 'No matching project members found'
                    : 'No other members found in this project'}
                </div>
              ) : (
                availableDirectMembers.map((member) => (
                  <button
                    key={member.id}
                    disabled={initiatingDirect}
                    onClick={() => handleStartDirectMessage(member.id)}
                    className="w-full text-left p-2.5 rounded-xl hover:bg-canvas border border-transparent hover:border-line transition-all flex items-center justify-between gap-3 cursor-pointer group"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={
                          member.avatarUrl ||
                          `https://api.dicebear.com/7.x/initials/svg?seed=${member.name}`
                        }
                        alt={member.name}
                        className="w-8 h-8 rounded-full object-cover border border-line"
                        referrerPolicy="no-referrer"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-ink group-hover:text-accent truncate">
                          {member.name}
                        </div>
                        <div className="text-[10px] text-muted truncate">
                          {member.role} {member.department ? `• ${member.department}` : ''}
                        </div>
                      </div>
                    </div>

                    <span className="text-[10px] font-semibold text-accent bg-[#FEF6F3] px-2 py-1 rounded-lg border border-accent-border opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                      Chat
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Group Members List */}
      {showGroupMembersModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowGroupMembersModal(false)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setShowGroupMembersModal(false);
          }}
        >
          <div
            className="bg-surface rounded-2xl border border-line shadow-xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-5 py-4 bg-canvas border-b border-line flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="font-display font-bold text-sm text-ink flex items-center gap-2 truncate">
                  <Users className="w-4 h-4 text-accent shrink-0" />
                  <span className="truncate">#{projectName} Members</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-surface-subtle border border-line text-muted shrink-0">
                    {membersList.length}
                  </span>
                </h3>
                <p className="text-[11px] text-muted mt-0.5">
                  Authorized members in this project group channel
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGroupMembersModal(false)}
                className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-surface transition-colors cursor-pointer shrink-0"
                aria-label="Close group members modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Search Input */}
            <div className="p-3 border-b border-line bg-surface">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={groupMemberSearch}
                  onChange={(e) => setGroupMemberSearch(e.target.value)}
                  placeholder="Search members by name, role, or department..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl bg-canvas border border-line-strong text-xs text-ink focus:outline-hidden focus:ring-1 focus:ring-accent"
                  autoFocus
                />
              </div>
            </div>

            {/* Members List */}
            <div className="max-h-80 overflow-y-auto p-2 space-y-1">
              {(() => {
                const q = groupMemberSearch.trim().toLowerCase();
                const filtered = membersList.filter(
                  (m) =>
                    !q ||
                    m.name.toLowerCase().includes(q) ||
                    (m.role && m.role.toLowerCase().includes(q)) ||
                    (m.department && m.department.toLowerCase().includes(q))
                );
                if (filtered.length === 0) {
                  return (
                    <div className="py-8 text-center text-xs text-muted">
                      No matching members found in this group
                    </div>
                  );
                }
                return filtered.map((member) => {
                  const isSelf = member.id === currentUser?.id;
                  return (
                    <div
                      key={member.id}
                      className="p-2.5 rounded-xl hover:bg-surface-subtle border border-transparent hover:border-line transition-all flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={
                            member.avatarUrl ||
                            `https://api.dicebear.com/7.x/initials/svg?seed=${member.name}`
                          }
                          alt={member.name}
                          className="w-8 h-8 rounded-full object-cover border border-line shrink-0"
                          referrerPolicy="no-referrer"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-ink truncate flex items-center gap-1.5">
                            <span className="truncate">{member.name}</span>
                            {isSelf && (
                              <span className="px-1.5 py-0.2 rounded-full text-[9px] font-semibold bg-surface-subtle border border-line text-muted shrink-0">
                                You
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-muted truncate">
                            {member.role}
                            {member.department ? ` • ${member.department}` : ''}
                          </div>
                        </div>
                      </div>

                      {!isSelf && (
                        <button
                          type="button"
                          disabled={initiatingDirect}
                          onClick={() => {
                            setShowGroupMembersModal(false);
                            void handleStartDirectMessage(member.id);
                          }}
                          className="inline-flex items-center gap-1 text-[10px] font-semibold text-ink bg-surface-subtle hover:bg-surface-hover px-2.5 py-1.5 rounded-lg border border-line transition-colors shrink-0 cursor-pointer disabled:opacity-50"
                          title={`Message ${member.name}`}
                        >
                          <MessageCircle className="w-3 h-3 text-accent" />
                          Chat
                        </button>
                      )}
                    </div>
                  );
                });
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
