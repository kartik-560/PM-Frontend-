// Self-contained Web Audio API call sound manager (zero external audio assets).

const TAB_ID =
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `tab_${Math.random().toString(36).slice(2)}_${Date.now()}`;

const RING_CHANNEL_NAME = 'portal-call-ringtone';

type RingtoneMode = 'none' | 'incoming' | 'outgoing';

interface RingChannelMessage {
  type: 'CLAIM' | 'STOP';
  callId: string;
  tabId: string;
  visible?: boolean;
}

let audioCtx: AudioContext | null = null;
let activeMode: RingtoneMode = 'none';
let activeIncomingCallId: string | null = null;
let repeatIntervalId: number | null = null;
let pendingTimeouts = new Set<number>();
let activeNodes = new Set<{ osc: OscillatorNode; gain: GainNode }>();

const claimedByTab = new Map<string, { tabId: string; visible: boolean }>();
const suppressedCallIds = new Set<string>();
let ringChannel: BroadcastChannel | null = null;

function isTabVisible(): boolean {
  if (typeof document === 'undefined') return true;
  return document.visibilityState === 'visible';
}

function getOrCreateAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    if (!audioCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch {
    return null;
  }
}

function clearTimersAndNodes(): void {
  if (repeatIntervalId !== null) {
    window.clearInterval(repeatIntervalId);
    repeatIntervalId = null;
  }
  for (const tid of pendingTimeouts) {
    window.clearTimeout(tid);
  }
  pendingTimeouts.clear();

  for (const node of activeNodes) {
    try {
      node.osc.stop();
    } catch {
      // Oscillator may already be stopped
    }
    try {
      node.osc.disconnect();
      node.gain.disconnect();
    } catch {
      // Ignore disconnect errors
    }
  }
  activeNodes.clear();
}

function ensureRingChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
    return null;
  }
  if (!ringChannel) {
    try {
      ringChannel = new BroadcastChannel(RING_CHANNEL_NAME);
      ringChannel.onmessage = (event: MessageEvent<RingChannelMessage>) => {
        const msg = event.data;
        if (!msg || !msg.callId || msg.tabId === TAB_ID) return;

        if (msg.type === 'STOP') {
          suppressedCallIds.add(msg.callId);
          claimedByTab.delete(msg.callId);
          if (activeIncomingCallId === msg.callId) {
            stopAllCallSounds(false);
          }
          return;
        }

        if (msg.type === 'CLAIM') {
          const existing = claimedByTab.get(msg.callId);
          const incomingVisible = Boolean(msg.visible);
          const localVisible = isTabVisible();

          claimedByTab.set(msg.callId, { tabId: msg.tabId, visible: incomingVisible });

          if (activeIncomingCallId === msg.callId) {
            const shouldYield =
              (!localVisible && incomingVisible) ||
              (localVisible === incomingVisible && msg.tabId < TAB_ID) ||
              (existing && existing.tabId === msg.tabId && !localVisible);
            if (shouldYield) {
              stopAllCallSounds(false);
            }
          }
        }
      };
    } catch {
      ringChannel = null;
    }
  }
  return ringChannel;
}

function scheduleTone(
  ctx: AudioContext,
  freq: number,
  startOffsetSec: number,
  durationSec: number,
  peakGain: number,
  waveType: OscillatorType = 'sine'
): void {
  try {
    const now = ctx.currentTime;
    const startAt = now + startOffsetSec;
    const endAt = startAt + durationSec;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = waveType;
    osc.frequency.setValueAtTime(freq, startAt);

    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.linearRampToValueAtTime(peakGain, startAt + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, endAt);

    osc.connect(gain);
    gain.connect(ctx.destination);

    const entry = { osc, gain };
    activeNodes.add(entry);

    osc.onended = () => {
      activeNodes.delete(entry);
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {
        // Ignore cleanup errors
      }
    };

    osc.start(startAt);
    osc.stop(endAt + 0.02);
  } catch {
    // Never throw on blocked/suspended audio
  }
}

function playIncomingChimeOnce(): void {
  const ctx = getOrCreateAudioContext();
  if (!ctx || ctx.state !== 'running') return;

  // Clear, audible two-note harmonic chime repeated twice in a ring burst
  scheduleTone(ctx, 587.33, 0, 0.22, 0.42, 'sine');
  scheduleTone(ctx, 1174.66, 0, 0.18, 0.14, 'triangle');
  scheduleTone(ctx, 783.99, 0.2, 0.34, 0.45, 'sine');
  scheduleTone(ctx, 1567.98, 0.2, 0.28, 0.14, 'triangle');

  scheduleTone(ctx, 587.33, 0.65, 0.22, 0.38, 'sine');
  scheduleTone(ctx, 783.99, 0.85, 0.36, 0.42, 'sine');
}

function playOutgoingPulseOnce(): void {
  const ctx = getOrCreateAudioContext();
  if (!ctx || ctx.state !== 'running') return;

  // Standard subtle dual-sine ringback: 440Hz + 480Hz for 1.0s
  scheduleTone(ctx, 440, 0, 1.0, 0.09, 'sine');
  scheduleTone(ctx, 480, 0, 1.0, 0.09, 'sine');
}

/**
 * Registers one-time pointerdown + keydown listeners to unlock/resume AudioContext.
 * Returns a cleanup function for unmount.
 */
export function initCallAudioUnlock(): () => void {
  if (typeof window === 'undefined') return () => {};
  ensureRingChannel();

  const unlock = () => {
    const ctx = getOrCreateAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };

  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock, { passive: true });

  return () => {
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
}

/**
 * Plays a repeating two-note incoming ringtone chime every 2.6 seconds.
 * Uses BroadcastChannel to ensure only one open tab plays audio at a time.
 */
export function startIncomingRingtone(callId: string): void {
  if (!callId || suppressedCallIds.has(callId)) return;

  const channel = ensureRingChannel();
  const localVisible = isTabVisible();
  const currentOwner = claimedByTab.get(callId);

  if (currentOwner && currentOwner.tabId !== TAB_ID) {
    if (currentOwner.visible && !localVisible) return;
    if (currentOwner.visible === localVisible && currentOwner.tabId < TAB_ID) return;
  }

  stopAllCallSounds(false);

  activeMode = 'incoming';
  activeIncomingCallId = callId;
  claimedByTab.set(callId, { tabId: TAB_ID, visible: localVisible });

  try {
    channel?.postMessage({
      type: 'CLAIM',
      callId,
      tabId: TAB_ID,
      visible: localVisible,
    } satisfies RingChannelMessage);
  } catch {
    // Ignore BroadcastChannel errors
  }

  playIncomingChimeOnce();
  repeatIntervalId = window.setInterval(() => {
    if (activeMode !== 'incoming' || activeIncomingCallId !== callId) return;
    playIncomingChimeOnce();
  }, 2600);
}

/**
 * Plays a subtle outgoing ringback (dial) pulse (1.0s ON / 3.0s OFF).
 */
export function startOutgoingRingback(): void {
  stopAllCallSounds(false);
  activeMode = 'outgoing';

  playOutgoingPulseOnce();
  repeatIntervalId = window.setInterval(() => {
    if (activeMode !== 'outgoing') return;
    playOutgoingPulseOnce();
  }, 4000);
}

/**
 * Plays a soft 180ms descending tone (480Hz -> 360Hz) when a live call disconnects.
 */
export function playCallEndTone(): void {
  const ctx = getOrCreateAudioContext();
  if (!ctx || ctx.state !== 'running') return;

  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(480, now);
    osc.frequency.exponentialRampToValueAtTime(360, now + 0.18);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.onended = () => {
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {
        // Ignore cleanup errors
      }
    };

    osc.start(now);
    osc.stop(now + 0.2);
  } catch {
    // Never throw on blocked/suspended audio
  }
}

/**
 * Immediately stops all active call ringtones/ringbacks and optionally broadcasts stop to other tabs.
 */
export function stopAllCallSounds(broadcastStop = false): void {
  const stoppedCallId = activeIncomingCallId;
  activeMode = 'none';
  activeIncomingCallId = null;
  clearTimersAndNodes();

  if (broadcastStop && stoppedCallId) {
    suppressedCallIds.add(stoppedCallId);
    claimedByTab.delete(stoppedCallId);
    try {
      ensureRingChannel()?.postMessage({
        type: 'STOP',
        callId: stoppedCallId,
        tabId: TAB_ID,
      } satisfies RingChannelMessage);
    } catch {
      // Ignore BroadcastChannel errors
    }
  }
}
