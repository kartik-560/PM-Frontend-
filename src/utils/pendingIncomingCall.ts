export type PendingCallAction = 'open' | 'answer' | 'decline';

export interface PendingIncomingCallPayload {
  callId: string;
  action: PendingCallAction;
  conversationId?: string;
  projectId?: string;
  callType?: 'direct' | 'group';
  callerName?: string;
  groupName?: string;
  capturedAt: number;
}

const STORAGE_KEY = 'pugarch_pending_incoming_call';
const MAX_AGE_MS = 120_000;

export function parseIncomingCallParams(search: string): PendingIncomingCallPayload | null {
  const params = new URLSearchParams(search);
  const callId = params.get('incomingCallId')?.trim();
  if (!callId) return null;

  const rawAction = params.get('callAction');
  const action: PendingCallAction =
    rawAction === 'answer' || rawAction === 'decline' ? rawAction : 'open';

  return {
    callId,
    action,
    conversationId: params.get('conversationId') || undefined,
    projectId: params.get('projectId') || undefined,
    callType: params.get('callType') === 'group' ? 'group' : 'direct',
    callerName: params.get('callerName') || undefined,
    groupName: params.get('groupName') || undefined,
    capturedAt: Date.now(),
  };
}

export function capturePendingIncomingCallFromUrl(): void {
  if (typeof window === 'undefined') return;
  const parsed = parseIncomingCallParams(window.location.search);
  if (!parsed) return;

  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // Ignore sessionStorage failures
  }

  const params = new URLSearchParams(window.location.search);
  [
    'incomingCallId',
    'callAction',
    'conversationId',
    'projectId',
    'callType',
    'callerName',
    'groupName',
  ].forEach((key) => params.delete(key));

  const remaining = params.toString();
  const cleanUrl = `${window.location.pathname}${remaining ? `?${remaining}` : ''}${window.location.hash}`;
  window.history.replaceState({}, '', cleanUrl);
}

export function consumePendingIncomingCall(): PendingIncomingCallPayload | null {
  if (typeof window === 'undefined') return null;

  // Fallback: check URL in case a route navigation brought params without a full reload
  const fromUrl = parseIncomingCallParams(window.location.search);
  if (fromUrl) {
    capturePendingIncomingCallFromUrl();
  }

  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(STORAGE_KEY);
    const parsed = JSON.parse(raw) as PendingIncomingCallPayload;
    if (!parsed?.callId) return null;
    if (Date.now() - (parsed.capturedAt || 0) > MAX_AGE_MS) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
