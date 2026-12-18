import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  useCallback,
} from 'react';
import AgoraRTC, {
  AREAS,
  IAgoraRTCClient,
  IMicrophoneAudioTrack,
  IAgoraRTCRemoteUser,
} from 'agora-rtc-sdk-ng';
import { useAuth } from './AuthContext.tsx';
import { apiFetch, callApiUrl } from '../lib/api.ts';
import { getSocket } from '../lib/socket.ts';
import { IncomingCallModal } from '../components/IncomingCallModal.tsx';
import { ActiveCallBar } from '../components/ActiveCallBar.tsx';
import { AddCallMemberModal } from '../components/AddCallMemberModal.tsx';
import {
  initCallAudioUnlock,
  startIncomingRingtone,
  startOutgoingRingback,
  playCallEndTone,
  stopAllCallSounds,
} from '../utils/callSounds.ts';
import {
  consumePendingIncomingCall,
  type PendingCallAction,
} from '../utils/pendingIncomingCall.ts';

export type CallStatus = 'idle' | 'calling' | 'ringing' | 'connecting' | 'connected';

export interface CallParticipant {
  id: string;
  name: string;
  uid: number;
}

export interface RingingInvitee {
  id: string;
  name: string;
}

export interface RecentCallEntry {
  id: string;
  targetUserIds: string[];
  label: string;
  type: 'direct' | 'group';
  direction: 'outgoing' | 'incoming';
  timestamp: number;
}

export interface ActiveCallSession {
  callId: string;
  conversationId: string;
  projectId: string;
  type: 'direct' | 'group';
  targetName: string;
  groupName?: string;
  participants: CallParticipant[];
  ringing?: RingingInvitee[];
}

export interface IncomingCallSession {
  callId: string;
  conversationId: string;
  projectId: string;
  type: 'direct' | 'group';
  caller: { id: string; name: string };
  groupName?: string;
  addedBy?: string;
}

interface StartCallInput {
  conversationId: string;
  type: 'direct' | 'group';
  targetName: string;
  groupName?: string;
}

interface CallContextValue {
  callStatus: CallStatus;
  historyVersion: number;
  activeCall: ActiveCallSession | null;
  incomingCall: IncomingCallSession | null;
  isMuted: boolean;
  isSpeaking: boolean;
  callDurationSeconds: number;
  recentCalls: RecentCallEntry[];
  startCall: (input: StartCallInput) => Promise<void>;
  startCompanyCall: (targetUserIds: string[], targetName: string, groupName?: string) => Promise<void>;
  addMemberToCall: (targetUserId: string) => Promise<void>;
  acceptIncomingCall: () => Promise<void>;
  declineIncomingCall: () => void;
  endCall: () => Promise<void>;
  toggleMute: () => Promise<void>;
}

const CallContext = createContext<CallContextValue | undefined>(undefined);

AgoraRTC.setLogLevel(3); // Warning/Error only in console

export const CallProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser } = useAuth();

  const [callStatus, setCallStatus] = useState<CallStatus>('idle');
  const [historyVersion, setHistoryVersion] = useState(0);
  const [activeCall, setActiveCall] = useState<ActiveCallSession | null>(null);
  const [incomingCall, setIncomingCall] = useState<IncomingCallSession | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [callDurationSeconds, setCallDurationSeconds] = useState(0);
  const [callToast, setCallToast] = useState<string | null>(null);
  const [needsAudioTap, setNeedsAudioTap] = useState(false);
  const [showAddMemberModal, setShowAddMemberModal] = useState(false);
  const [recentCalls, setRecentCalls] = useState<RecentCallEntry[]>([]);

  const agoraClientRef = useRef<IAgoraRTCClient | null>(null);
  const localAudioTrackRef = useRef<IMicrophoneAudioTrack | null>(null);
  const activeCallRef = useRef<ActiveCallSession | null>(null);
  const incomingCallRef = useRef<IncomingCallSession | null>(null);
  const callStatusRef = useRef<CallStatus>('idle');
  const directAutoEndTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const incomingNotificationRef = useRef<Notification | null>(null);

  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  useEffect(() => {
    incomingCallRef.current = incomingCall;
  }, [incomingCall]);

  useEffect(() => {
    callStatusRef.current = callStatus;
  }, [callStatus]);

  useEffect(() => {
    return initCallAudioUnlock();
  }, []);

  const showCallToast = useCallback((msg: string) => {
    setCallToast(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setCallToast(null);
    }, 4500);
  }, []);

  const cleanupAgoraResources = useCallback(async () => {
    if (directAutoEndTimerRef.current) {
      window.clearTimeout(directAutoEndTimerRef.current);
      directAutoEndTimerRef.current = null;
    }

    const track = localAudioTrackRef.current;
    localAudioTrackRef.current = null;
    if (track) {
      try {
        track.stop();
        track.close();
      } catch {
        // Ignore cleanup errors
      }
    }

    const client = agoraClientRef.current;
    agoraClientRef.current = null;
    if (client) {
      try {
        client.removeAllListeners();
        await client.leave();
      } catch {
        // Ignore leave errors
      }
    }

    setIsMuted(false);
    setIsSpeaking(false);
    setCallDurationSeconds(0);
  }, []);

  const resetCallState = useCallback(async () => {
    stopAllCallSounds(true);
    await cleanupAgoraResources();
    setShowAddMemberModal(false);
    setActiveCall(null);
    setIncomingCall(null);
    setCallStatus('idle');
    setHistoryVersion((v) => v + 1);
  }, [cleanupAgoraResources]);

  const mintAndJoinAgora = useCallback(
    async (conversationId: string, type: 'direct' | 'group', callId: string) => {
      const tokenBody = {
        callId,
        ...(conversationId ? { conversationId } : {}),
        type,
      };
      const tokenRes = await apiFetch(callApiUrl('/api/calls/token'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(tokenBody),
      });
      const tokenData = await tokenRes.json().catch(() => ({}));
      if (!tokenRes.ok) {
        throw new Error(tokenData.error || 'Failed to get voice call token');
      }

      const { appId, channelName, token, uid } = tokenData as {
        appId: string;
        channelName: string;
        token: string;
        uid: number;
      };

      let micTrack: IMicrophoneAudioTrack;
      try {
        micTrack = await AgoraRTC.createMicrophoneAudioTrack({
          AEC: true,
          ANS: true,
          AGC: true,
        });
      } catch (micErr: any) {
        const errName = micErr?.name || micErr?.code || '';
        if (
          errName === 'NotAllowedError' ||
          errName === 'PERMISSION_DENIED' ||
          String(micErr?.message || '').toLowerCase().includes('permission')
        ) {
          throw new Error(
            'Microphone permission denied. Please allow mic access in your browser settings.'
          );
        }
        throw new Error('Could not access microphone for voice call.');
      }

      AgoraRTC.setArea([AREAS.INDIA]);
      const client = AgoraRTC.createClient({ mode: 'rtc', codec: 'vp8' });
      agoraClientRef.current = client;
      localAudioTrackRef.current = micTrack;

      client.on('user-published', async (user: IAgoraRTCRemoteUser, mediaType: 'audio' | 'video') => {
        if (mediaType !== 'audio') return;
        try {
          await client.subscribe(user, 'audio');
          user.audioTrack?.play();
          if (directAutoEndTimerRef.current) {
            window.clearTimeout(directAutoEndTimerRef.current);
            directAutoEndTimerRef.current = null;
          }
          setCallStatus('connected');
        } catch (err) {
          console.error('[Agora] Failed to subscribe to remote audio:', err);
        }
      });

      client.on('user-unpublished', (_user: IAgoraRTCRemoteUser, mediaType: 'audio' | 'video') => {
        if (mediaType === 'audio') {
          // Track stops automatically on unpublish
        }
      });

      client.on('user-left', () => {
        const live = activeCallRef.current;
        if (live?.type === 'direct') {
          // Auto-end 1-on-1 call 3 seconds after the other user leaves
          if (directAutoEndTimerRef.current) {
            window.clearTimeout(directAutoEndTimerRef.current);
          }
          directAutoEndTimerRef.current = window.setTimeout(() => {
            if (currentUser?.id) {
              getSocket(currentUser.id).emit('call:end', { callId });
            }
            void resetCallState();
          }, 3000);
        }
      });

      client.on('token-privilege-will-expire', async () => {
        try {
          const refreshRes = await apiFetch(callApiUrl('/api/calls/token'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              callId,
              ...(conversationId ? { conversationId } : {}),
              type,
            }),
          });
          if (refreshRes.ok) {
            const refreshed = await refreshRes.json();
            if (refreshed?.token && agoraClientRef.current) {
              await agoraClientRef.current.renewToken(refreshed.token);
            }
          }
        } catch (err) {
          console.error('[Agora] Failed to renew token:', err);
        }
      });

      client.enableAudioVolumeIndicator();
      client.on('volume-indicator', (volumes) => {
        const speaking = volumes.some((v) => v.level > 8);
        setIsSpeaking(speaking);
      });

      await client.join(appId, channelName, token, uid);
      await client.publish([micTrack]);
    },
    [currentUser?.id, resetCallState]
  );

  // Live MM:SS timer while connected
  useEffect(() => {
    if (callStatus !== 'connected') {
      setCallDurationSeconds(0);
      return;
    }
    const interval = window.setInterval(() => {
      setCallDurationSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [callStatus]);

  // Flash browser tab title + show OS notification when incoming call arrives on a background tab
  useEffect(() => {
    if (callStatus !== 'ringing' || !incomingCall) {
      if (incomingNotificationRef.current) {
        try {
          incomingNotificationRef.current.close();
        } catch {
          // ignore
        }
        incomingNotificationRef.current = null;
      }
      return;
    }

    const originalTitle = document.title;
    const callerLabel =
      incomingCall.type === 'group'
        ? `${incomingCall.caller.name} (${incomingCall.groupName || 'Group'})`
        : incomingCall.caller.name;
    const alertTitle = `📞 Incoming call from ${callerLabel}`;

    let showAlert = true;
    document.title = alertTitle;
    const titleInterval = window.setInterval(() => {
      showAlert = !showAlert;
      document.title = showAlert ? alertTitle : originalTitle;
    }, 1000);

    const notifTag = `incoming-call-${incomingCall.callId}`;
    const notifTitle =
      incomingCall.type === 'group' ? 'Incoming Group Voice Call' : 'Incoming Voice Call';
    const notifBody = `From ${callerLabel}`;

    const closeCallNotifications = async () => {
      if (incomingNotificationRef.current) {
        try {
          incomingNotificationRef.current.close();
        } catch {
          // ignore
        }
        incomingNotificationRef.current = null;
      }
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        try {
          const reg =
            (await navigator.serviceWorker.getRegistration('/')) ||
            (await navigator.serviceWorker.getRegistrations())[0];
          if (reg) {
            const list = await reg.getNotifications({ tag: notifTag });
            list.forEach((n) => n.close());
          }
        } catch {
          // ignore
        }
      }
    };

    if (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'granted' &&
      (document.visibilityState !== 'visible' || !document.hasFocus())
    ) {
      void (async () => {
        try {
          if ('serviceWorker' in navigator) {
            const reg =
              (await navigator.serviceWorker.getRegistration('/')) ||
              (await navigator.serviceWorker.register('/sw.js', { scope: '/' }));
            if (reg && 'showNotification' in reg) {
              await reg.showNotification(notifTitle, {
                body: notifBody,
                tag: notifTag,
                requireInteraction: true,
                data: { url: window.location.pathname || '/chat' },
              });
              return;
            }
          }
        } catch {
          // Fall through to window.Notification
        }

        try {
          const notif = new Notification(notifTitle, {
            body: notifBody,
            tag: notifTag,
            requireInteraction: true,
          });
          notif.onclick = () => {
            try {
              window.focus();
            } catch {
              // ignore
            }
            notif.close();
          };
          incomingNotificationRef.current = notif;
        } catch {
          // Ignore if constructor is blocked
        }
      })();
    }

    return () => {
      window.clearInterval(titleInterval);
      document.title = originalTitle;
      void closeCallNotifications();
    };
  }, [callStatus, incomingCall]);

  // Failsafe 52s auto-expire & visibility/reconnect check so stale calls never stay ringing across devices
  useEffect(() => {
    if (callStatus !== 'ringing' || !incomingCall?.callId) return;

    const targetCallId = incomingCall.callId;
    const expireTimer = window.setTimeout(() => {
      if (incomingCallRef.current?.callId === targetCallId && callStatusRef.current === 'ringing') {
        stopAllCallSounds(false);
        setIncomingCall(null);
        setCallStatus('idle');
    setHistoryVersion((v) => v + 1);
      }
    }, 52_000);

    const reconcileWithServer = () => {
      if (
        document.visibilityState !== 'visible' ||
        !currentUser?.id ||
        callStatusRef.current !== 'ringing' ||
        incomingCallRef.current?.callId !== targetCallId
      ) {
        return;
      }
      const sock = getSocket(currentUser.id);
      if (!sock.connected) return;
      sock.emit('call:check', { callId: targetCallId }, (res: any) => {
        if (!res?.active && incomingCallRef.current?.callId === targetCallId) {
          stopAllCallSounds(false);
          setIncomingCall(null);
          setCallStatus('idle');
    setHistoryVersion((v) => v + 1);
        }
      });
    };

    document.addEventListener('visibilitychange', reconcileWithServer);
    return () => {
      window.clearTimeout(expireTimer);
      document.removeEventListener('visibilitychange', reconcileWithServer);
    };
  }, [callStatus, currentUser?.id, incomingCall?.callId]);

  // Socket.IO Call Signaling Listeners
  useEffect(() => {
    if (!currentUser?.id) return;
    const socket = getSocket(currentUser.id);

    const onIncoming = (payload: IncomingCallSession) => {
      if (callStatusRef.current !== 'idle' || activeCallRef.current) {
        return;
      }
      setIncomingCall(payload);
      setCallStatus('ringing');
      startIncomingRingtone(payload.callId);
      setRecentCalls((prev) =>
        [
          {
            id: payload.callId,
            targetUserIds: payload.caller?.id ? [payload.caller.id] : [],
            label: payload.type === 'group' ? payload.groupName || 'Group Call' : payload.caller.name,
            type: payload.type,
            direction: 'incoming' as const,
            timestamp: Date.now(),
          },
          ...prev.filter((item) => item.id !== payload.callId),
        ].slice(0, 15)
      );
    };

    const onHandled = (payload: { callId: string }) => {
      stopAllCallSounds(true);
      setIncomingCall((prev) => {
        if (prev && prev.callId === payload.callId) {
          if (callStatusRef.current === 'ringing') {
            setCallStatus('idle');
    setHistoryVersion((v) => v + 1);
          }
          return null;
        }
        return prev;
      });
    };

    const onAccepted = (payload: {
      callId: string;
      participants?: CallParticipant[];
      ringing?: RingingInvitee[];
    }) => {
      stopAllCallSounds(true);
      setActiveCall((prev) =>
        prev && prev.callId === payload.callId
          ? {
              ...prev,
              participants: payload.participants || prev.participants,
              ringing: payload.ringing ?? prev.ringing,
            }
          : prev
      );
      setCallStatus('connected');
    };

    const onRejected = (payload: { callId: string; rejectedBy?: { name?: string } }) => {
      if (activeCallRef.current?.callId === payload.callId) {
        showCallToast(`${payload.rejectedBy?.name || 'User'} declined the call.`);
        void resetCallState();
      }
    };

    const onMissed = (payload: { callId: string }) => {
      if (activeCallRef.current?.callId === payload.callId) {
        showCallToast('No answer — call timed out.');
        void resetCallState();
      } else {
        setIncomingCall((prev) => {
          if (prev && prev.callId === payload.callId) {
            setCallStatus('idle');
    setHistoryVersion((v) => v + 1);
            return null;
          }
          return prev;
        });
      }
    };

    const onBusy = () => {
      showCallToast('User is busy on another call.');
      void resetCallState();
    };

    const onUnavailable = (payload: { message?: string }) => {
      showCallToast(payload?.message || 'User is currently offline.');
      void resetCallState();
    };

    const onEnded = (payload: { callId: string; reason?: string }) => {
      const wasConnected =
        callStatusRef.current === 'connected' && activeCallRef.current?.callId === payload.callId;
      stopAllCallSounds(true);
      if (activeCallRef.current?.callId === payload.callId) {
        if (wasConnected) {
          playCallEndTone();
        }
        if (payload.reason === 'disconnected') {
          showCallToast('Call ended (participant disconnected).');
        }
        void resetCallState();
      } else {
        setIncomingCall((prev) => {
          if (prev && prev.callId === payload.callId) {
            setCallStatus('idle');
    setHistoryVersion((v) => v + 1);
            return null;
          }
          return prev;
        });
      }
    };

    const onSocketDisconnect = () => {
      stopAllCallSounds(false);
    };

    const onSocketConnect = () => {
      const pendingRing = incomingCallRef.current;
      if (pendingRing && callStatusRef.current === 'ringing') {
        socket.emit('call:check', { callId: pendingRing.callId }, (res: any) => {
          if (!res?.active && incomingCallRef.current?.callId === pendingRing.callId) {
            stopAllCallSounds(false);
            setIncomingCall(null);
            setCallStatus('idle');
    setHistoryVersion((v) => v + 1);
          }
        });
      }
    };

    const onSocketConnectError = (err: Error) => {
      if (callStatusRef.current === 'calling' || callStatusRef.current === 'connecting') {
        showCallToast(`Real-time call server unreachable (${err.message || 'connection failed'}).`);
        void resetCallState();
      }
    };

    const onParticipantLeft = (payload: {
      callId: string;
      participants?: CallParticipant[];
    }) => {
      setActiveCall((prev) =>
        prev && prev.callId === payload.callId && payload.participants
          ? { ...prev, participants: payload.participants }
          : prev
      );
    };

    const onParticipantsUpdated = (payload: {
      callId: string;
      type?: 'direct' | 'group';
      participants?: CallParticipant[];
      ringing?: RingingInvitee[];
    }) => {
      setActiveCall((prev) =>
        prev && prev.callId === payload.callId
          ? {
              ...prev,
              type: payload.type || prev.type,
              participants: payload.participants || prev.participants,
              ringing: payload.ringing || [],
            }
          : prev
      );
    };

    const onAddMemberFailed = (payload: { callId: string; message?: string }) => {
      if (activeCallRef.current?.callId === payload.callId) {
        showCallToast(payload.message || 'Could not add teammate to call.');
      }
    };

    socket.on('call:incoming', onIncoming);
    socket.on('call:handled', onHandled);
    socket.on('call:accepted', onAccepted);
    socket.on('call:rejected', onRejected);
    socket.on('call:missed', onMissed);
    socket.on('call:busy', onBusy);
    socket.on('call:unavailable', onUnavailable);
    socket.on('call:ended', onEnded);
    socket.on('call:participant:left', onParticipantLeft);
    socket.on('call:participants-updated', onParticipantsUpdated);
    socket.on('call:add-member-failed', onAddMemberFailed);
    socket.on('connect', onSocketConnect);
    socket.on('disconnect', onSocketDisconnect);
    socket.on('connect_error', onSocketConnectError);

    return () => {
      socket.off('call:incoming', onIncoming);
      socket.off('call:handled', onHandled);
      socket.off('call:accepted', onAccepted);
      socket.off('call:rejected', onRejected);
      socket.off('call:missed', onMissed);
      socket.off('call:busy', onBusy);
      socket.off('call:unavailable', onUnavailable);
      socket.off('call:ended', onEnded);
      socket.off('call:participant:left', onParticipantLeft);
      socket.off('call:participants-updated', onParticipantsUpdated);
      socket.off('call:add-member-failed', onAddMemberFailed);
      socket.off('connect', onSocketConnect);
      socket.off('disconnect', onSocketDisconnect);
      socket.off('connect_error', onSocketConnectError);
    };
  }, [currentUser?.id, resetCallState, showCallToast]);

  // Cleanup on browser tab close / unmount to prevent zombie Agora minutes
  useEffect(() => {
    const handleBeforeUnload = () => {
      const live = activeCallRef.current;
      if (live && currentUser?.id) {
        const socket = getSocket(currentUser.id);
        if (callStatusRef.current === 'calling') {
          socket.emit('call:cancel', { callId: live.callId });
        } else {
          socket.emit('call:end', { callId: live.callId });
        }
      }
      if (localAudioTrackRef.current) {
        try {
          localAudioTrackRef.current.stop();
          localAudioTrackRef.current.close();
        } catch {
          // ignore
        }
      }
      if (agoraClientRef.current) {
        try {
          void agoraClientRef.current.leave();
        } catch {
          // ignore
        }
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      stopAllCallSounds(false);
      void cleanupAgoraResources();
    };
  }, [cleanupAgoraResources, currentUser?.id]);

  const startCall = useCallback(
    async (input: StartCallInput) => {
      if (!currentUser?.id) return;
      if (callStatusRef.current !== 'idle') {
        showCallToast('You are already in a call.');
        return;
      }

      const socket = getSocket(currentUser.id);
      if (!socket.connected) {
        showCallToast('Real-time connection unavailable. Please wait a moment and retry.');
        return;
      }

      setCallStatus('calling');

      try {
        const initiateRes = await new Promise<any>((resolve, reject) => {
          const timeoutId = window.setTimeout(() => {
            reject(new Error('Call server did not respond. Please check your real-time connection.'));
          }, 8000);
          socket.emit(
            'call:initiate',
            { conversationId: input.conversationId, type: input.type },
            (res: any) => {
              window.clearTimeout(timeoutId);
              resolve(res);
            }
          );
        });

        if (!initiateRes?.ok || !initiateRes?.callId) {
          throw new Error(initiateRes?.error || 'Could not start call.');
        }

        const session: ActiveCallSession = {
          callId: initiateRes.callId,
          conversationId: input.conversationId,
          projectId: initiateRes.projectId || '',
          type: input.type,
          targetName: input.targetName,
          groupName: input.groupName || initiateRes.groupName,
          participants: initiateRes.participants || [],
        };
        setActiveCall(session);
        startOutgoingRingback();

        await mintAndJoinAgora(input.conversationId, input.type, initiateRes.callId);
      } catch (err: any) {
        const live = activeCallRef.current;
        if (live?.callId) {
          socket.emit('call:cancel', { callId: live.callId });
        }
        showCallToast(err?.message || 'Failed to start voice call.');
        await resetCallState();
      }
    },
    [currentUser?.id, mintAndJoinAgora, resetCallState, showCallToast]
  );

  const waitForSocketConnection = useCallback((socket: ReturnType<typeof getSocket>, timeoutMs = 4500) => {
    if (socket.connected) return Promise.resolve(true);
    return new Promise<boolean>((resolve) => {
      let settled = false;
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          socket.off('connect', onConnect);
          resolve(false);
        }
      }, timeoutMs);
      const onConnect = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          socket.off('connect', onConnect);
          resolve(true);
        }
      };
      socket.on('connect', onConnect);
    });
  }, []);

  const acceptCallSession = useCallback(
    async (targetCall: IncomingCallSession, fromColdLaunch = false) => {
      if (!currentUser?.id) return;
      stopAllCallSounds(true);
      setNeedsAudioTap(false);
      const socket = getSocket(currentUser.id);
      const connected = await waitForSocketConnection(socket);
      if (!connected) {
        showCallToast('Real-time connection unavailable. Please retry.');
        stopAllCallSounds(true);
        setIncomingCall(null);
        setCallStatus('idle');
    setHistoryVersion((v) => v + 1);
        return;
      }

      setIncomingCall(null);
      setCallStatus('connecting');

      try {
        const acceptRes = await new Promise<any>((resolve, reject) => {
          const timeoutId = window.setTimeout(() => {
            reject(new Error('Call server did not respond in time.'));
          }, 8000);
          socket.emit('call:accept', { callId: targetCall.callId }, (res: any) => {
            window.clearTimeout(timeoutId);
            resolve(res);
          });
        });

        if (!acceptRes?.ok) {
          throw new Error(acceptRes?.error || 'Call is no longer available.');
        }

        const resolvedConversationId = acceptRes.conversationId || targetCall.conversationId;
        const resolvedType: 'direct' | 'group' =
          acceptRes.type === 'group' ? 'group' : acceptRes.type === 'direct' ? 'direct' : targetCall.type;
        const resolvedProjectId = acceptRes.projectId || targetCall.projectId;
        const resolvedGroupName = acceptRes.groupName || targetCall.groupName;

        const session: ActiveCallSession = {
          callId: targetCall.callId,
          conversationId: resolvedConversationId,
          projectId: resolvedProjectId,
          type: resolvedType,
          targetName:
            resolvedType === 'group'
              ? resolvedGroupName || 'Group Discussion'
              : targetCall.caller.name,
          groupName: resolvedGroupName,
          participants: acceptRes.participants || [],
        };
        setActiveCall(session);

        await mintAndJoinAgora(resolvedConversationId, resolvedType, targetCall.callId);
        setCallStatus('connected');
      } catch (err: any) {
        const msg = String(err?.message || '');
        const isAutoplayOrGestureBlock =
          fromColdLaunch &&
          (err?.name === 'NotAllowedError' ||
            /NotAllowedError|PLAY_NOT_ALLOWED|gesture|autoplay|permission/i.test(msg));

        if (isAutoplayOrGestureBlock) {
          await cleanupAgoraResources();
          setActiveCall(null);
          setNeedsAudioTap(true);
          setIncomingCall(targetCall);
          setCallStatus('ringing');
          return;
        }

        socket.emit('call:end', { callId: targetCall.callId });
        showCallToast(msg || 'Failed to join voice call.');
        await resetCallState();
      }
    },
    [
      cleanupAgoraResources,
      currentUser?.id,
      mintAndJoinAgora,
      resetCallState,
      showCallToast,
      waitForSocketConnection,
    ]
  );

  const acceptIncomingCall = useCallback(async () => {
    if (!incomingCall) return;
    await acceptCallSession(incomingCall, false);
  }, [acceptCallSession, incomingCall]);

  const declineIncomingCall = useCallback(() => {
    if (!currentUser?.id || !incomingCall) return;
    stopAllCallSounds(true);
    setNeedsAudioTap(false);
    getSocket(currentUser.id).emit('call:reject', { callId: incomingCall.callId });
    setIncomingCall(null);
    setCallStatus('idle');
    setHistoryVersion((v) => v + 1);
  }, [currentUser?.id, incomingCall]);

  // Handle Service Worker PUSH_CALL_ACTION messages & cold-launch pending incoming calls
  useEffect(() => {
    if (!currentUser?.id) return;

    const handlePushAction = (
      payload: {
        callId: string;
        action: PendingCallAction;
        conversationId?: string;
        projectId?: string;
        callType?: 'direct' | 'group';
        callerName?: string;
        groupName?: string;
      },
      fromColdLaunch: boolean
    ) => {
      if (!payload.callId) return;

      if (payload.action === 'decline') {
        stopAllCallSounds(true);
        setNeedsAudioTap(false);
        setIncomingCall((prev) => (prev?.callId === payload.callId ? null : prev));
        setCallStatus((prev) => (prev === 'ringing' ? 'idle' : prev));
        const socket = getSocket(currentUser.id);
        void waitForSocketConnection(socket).then((connected) => {
          if (connected) {
            socket.emit('call:reject', { callId: payload.callId });
          }
        });
        return;
      }

      const targetCall: IncomingCallSession = {
        callId: payload.callId,
        conversationId: payload.conversationId || '',
        projectId: payload.projectId || '',
        type: payload.callType === 'group' ? 'group' : 'direct',
        caller: { id: '', name: payload.callerName || 'Caller' },
        groupName: payload.groupName,
      };

      if (payload.action === 'open') {
        setNeedsAudioTap(false);
        setIncomingCall(targetCall);
        setCallStatus('ringing');
        startIncomingRingtone(targetCall.callId);

        const socket = getSocket(currentUser.id);
        void waitForSocketConnection(socket).then((connected) => {
          if (!connected) return;
          socket.emit('call:check', { callId: targetCall.callId }, (res: any) => {
            if (res?.active && res?.call) {
              setIncomingCall({
                callId: res.call.callId,
                conversationId: res.call.conversationId || targetCall.conversationId,
                projectId: res.call.projectId || targetCall.projectId,
                type: res.call.type === 'group' ? 'group' : 'direct',
                caller: res.call.caller || targetCall.caller,
                groupName: res.call.groupName || targetCall.groupName,
              });
              setCallStatus('ringing');
            } else {
              stopAllCallSounds(false);
              setIncomingCall((prev) => (prev?.callId === targetCall.callId ? null : prev));
              setCallStatus((prev) => (prev === 'ringing' ? 'idle' : prev));
              showCallToast('This call has ended or was missed.');
            }
          });
        });
        return;
      }

      if (payload.action === 'answer') {
        void acceptCallSession(targetCall, fromColdLaunch);
      }
    };

    const pending = consumePendingIncomingCall();
    if (pending) {
      handlePushAction(pending, true);
    }

    const onSwMessage = (event: MessageEvent) => {
      const msg = event.data;
      if (!msg || msg.type !== 'PUSH_CALL_ACTION') return;
      if (msg.action !== 'open' && msg.action !== 'answer' && msg.action !== 'decline') return;
      handlePushAction(
        {
          callId: String(msg.callId || ''),
          action: msg.action,
          conversationId: msg.conversationId ? String(msg.conversationId) : '',
          projectId: msg.projectId ? String(msg.projectId) : '',
          callType: msg.callType === 'group' ? 'group' : 'direct',
          callerName: msg.callerName ? String(msg.callerName) : 'Caller',
          groupName: msg.groupName ? String(msg.groupName) : undefined,
        },
        false
      );
    };

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', onSwMessage);
    }
    return () => {
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', onSwMessage);
      }
    };
  }, [acceptCallSession, currentUser?.id, showCallToast, waitForSocketConnection]);

  const endCall = useCallback(async () => {
    const wasConnected = callStatusRef.current === 'connected';
    stopAllCallSounds(true);
    if (wasConnected) {
      playCallEndTone();
    }
    const live = activeCallRef.current;
    if (live && currentUser?.id) {
      const socket = getSocket(currentUser.id);
      if (callStatusRef.current === 'calling') {
        socket.emit('call:cancel', { callId: live.callId });
      } else {
        socket.emit('call:end', { callId: live.callId });
      }
    }
    await resetCallState();
  }, [currentUser?.id, resetCallState]);

  const toggleMute = useCallback(async () => {
    const track = localAudioTrackRef.current;
    if (!track) return;
    const nextMuted = !isMuted;
    await track.setMuted(nextMuted);
    setIsMuted(nextMuted);
  }, [isMuted]);

  const startCompanyCall = useCallback(
    async (targetUserIds: string[], targetName: string, groupName?: string) => {
      if (!currentUser?.id) return;
      if (callStatusRef.current !== 'idle') {
        showCallToast('You are already in a call.');
        return;
      }

      const socket = getSocket(currentUser.id);
      if (!socket.connected) {
        showCallToast('Real-time connection unavailable. Please wait a moment and retry.');
        return;
      }

      setCallStatus('calling');

      try {
        const initiateRes = await new Promise<any>((resolve, reject) => {
          const timeoutId = window.setTimeout(() => {
            reject(new Error('Call server did not respond. Please check your real-time connection.'));
          }, 8000);
          socket.emit(
            'call:initiate',
            { targetUserIds, ...(groupName ? { groupName } : {}) },
            (res: any) => {
              window.clearTimeout(timeoutId);
              resolve(res);
            }
          );
        });

        if (!initiateRes?.ok || !initiateRes?.callId) {
          throw new Error(initiateRes?.error || 'Could not start call.');
        }

        const resolvedType: 'direct' | 'group' =
          initiateRes.type === 'group' ? 'group' : 'direct';

        const session: ActiveCallSession = {
          callId: initiateRes.callId,
          conversationId: '',
          projectId: '',
          type: resolvedType,
          targetName: initiateRes.groupName || targetName,
          groupName: initiateRes.groupName,
          participants: initiateRes.participants || [],
          ringing: initiateRes.ringing || [],
        };
        setActiveCall(session);
        setRecentCalls((prev) =>
          [
            {
              id: initiateRes.callId,
              targetUserIds,
              label: initiateRes.groupName || targetName,
              type: resolvedType,
              direction: 'outgoing' as const,
              timestamp: Date.now(),
            },
            ...prev.filter((item) => item.id !== initiateRes.callId),
          ].slice(0, 15)
        );
        startOutgoingRingback();

        if (Array.isArray(initiateRes.skippedBusyNames) && initiateRes.skippedBusyNames.length > 0) {
          showCallToast(`Skipped busy: ${initiateRes.skippedBusyNames.join(', ')}`);
        }

        await mintAndJoinAgora('', resolvedType, initiateRes.callId);
      } catch (err: any) {
        const live = activeCallRef.current;
        if (live?.callId) {
          socket.emit('call:cancel', { callId: live.callId });
        }
        showCallToast(err?.message || 'Failed to start voice call.');
        await resetCallState();
      }
    },
    [currentUser?.id, mintAndJoinAgora, resetCallState, showCallToast]
  );

  const addMemberToCall = useCallback(
    async (targetUserId: string) => {
      const live = activeCallRef.current;
      if (!currentUser?.id || !live?.callId) return;
      const socket = getSocket(currentUser.id);
      if (!socket.connected) {
        showCallToast('Real-time connection unavailable.');
        return;
      }

      const res = await new Promise<any>((resolve) => {
        const timer = window.setTimeout(() => resolve({ error: 'Request timed out' }), 8000);
        socket.emit(
          'call:add-member',
          { callId: live.callId, targetUserId },
          (ack: any) => {
            window.clearTimeout(timer);
            resolve(ack);
          }
        );
      });

      if (!res?.ok) {
        showCallToast(res?.error || 'Could not add teammate.');
        return;
      }

      if (res.participants || res.ringing) {
        setActiveCall((prev) =>
          prev && prev.callId === live.callId
            ? {
                ...prev,
                type: 'group',
                participants: res.participants || prev.participants,
                ringing: res.ringing || prev.ringing,
              }
            : prev
        );
      }
    },
    [currentUser?.id, showCallToast]
  );

  return (
    <CallContext.Provider
      value={{
        callStatus,
        historyVersion,
        activeCall,
        incomingCall,
        isMuted,
        isSpeaking,
        callDurationSeconds,
        recentCalls,
        startCall,
        startCompanyCall,
        addMemberToCall,
        acceptIncomingCall,
        declineIncomingCall,
        endCall,
        toggleMute,
      }}
    >
      {children}

      {callToast && (
        <div className="fixed top-5 right-5 z-[70] px-4 py-2.5 rounded-xl bg-surface border border-line shadow-xl text-xs font-semibold text-ink animate-in fade-in slide-in-from-top-2 duration-200">
          {callToast}
        </div>
      )}

      {incomingCall && (
        <IncomingCallModal
          incomingCall={incomingCall}
          needsAudioTap={needsAudioTap}
          onAccept={acceptIncomingCall}
          onDecline={declineIncomingCall}
        />
      )}

      {activeCall && callStatus !== 'idle' && (
        <ActiveCallBar
          activeCall={activeCall}
          callStatus={callStatus}
          isMuted={isMuted}
          isSpeaking={isSpeaking}
          durationSeconds={callDurationSeconds}
          onToggleMute={toggleMute}
          onEndCall={endCall}
          onOpenAddMember={() => setShowAddMemberModal(true)}
        />
      )}

      {activeCall && callStatus !== 'idle' && (
        <AddCallMemberModal
          isOpen={showAddMemberModal}
          excludeUserIds={[
            ...activeCall.participants.map((p) => p.id),
            ...(activeCall.ringing || []).map((r) => r.id),
            ...(currentUser?.id ? [currentUser.id] : []),
          ]}
          onClose={() => setShowAddMemberModal(false)}
          onAddMember={async (member) => {
            await addMemberToCall(member.id);
            setShowAddMemberModal(false);
          }}
        />
      )}
    </CallContext.Provider>
  );
};

export function useCall(): CallContextValue {
  const ctx = useContext(CallContext);
  if (!ctx) {
    throw new Error('useCall must be used within a CallProvider');
  }
  return ctx;
}
