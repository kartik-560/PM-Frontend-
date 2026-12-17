import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Phone, PhoneOff, Users, VolumeX } from 'lucide-react';
import type { IncomingCallSession } from '../context/CallContext.tsx';
import { stopAllCallSounds } from '../utils/callSounds.ts';

interface IncomingCallModalProps {
  incomingCall: IncomingCallSession;
  needsAudioTap?: boolean;
  onAccept: () => void;
  onDecline: () => void;
}

function getInitials(name?: string): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const IncomingCallModal: React.FC<IncomingCallModalProps> = ({
  incomingCall,
  needsAudioTap = false,
  onAccept,
  onDecline,
}) => {
  const isGroup = incomingCall.type === 'group';
  const [isSilenced, setIsSilenced] = useState(false);

  useEffect(() => {
    setIsSilenced(false);
  }, [incomingCall.callId]);

  const handleSilence = () => {
    stopAllCallSounds(true);
    setIsSilenced(true);
  };

  const modalContent = (
    <div
      role="dialog"
      aria-label="Incoming voice call"
      className="fixed top-4 right-4 left-4 sm:left-auto sm:w-88 z-[9999] bg-surface border border-line rounded-2xl shadow-2xl p-4 space-y-4 animate-in fade-in slide-in-from-top-3 duration-200"
    >
      <div className="flex items-start gap-3">
        <div className="relative shrink-0">
          <span className="absolute inset-0 rounded-full bg-emerald-500/30 animate-ping" />
          <div className="relative w-12 h-12 rounded-full bg-brand/15 text-brand border border-brand/30 flex items-center justify-center text-sm font-bold">
            {isGroup ? <Users className="w-5 h-5" /> : getInitials(incomingCall.caller.name)}
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-500">
            {isGroup ? 'Incoming group voice call' : 'Incoming voice call'}
          </p>
          <h4 className="text-sm font-bold text-ink truncate mt-0.5">
            {isGroup
              ? incomingCall.groupName || 'Group Discussion'
              : incomingCall.caller.name}
          </h4>
          {isGroup && (
            <p className="text-xs text-muted truncate">
              {incomingCall.addedBy
                ? `Invited by ${incomingCall.addedBy}`
                : `Started by ${incomingCall.caller.name}`}
            </p>
          )}
          {needsAudioTap && (
            <p className="text-[11px] font-medium text-amber-600 dark:text-amber-400 mt-1">
              Browser requires one tap to connect microphone &amp; audio.
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={handleSilence}
          disabled={isSilenced}
          title={isSilenced ? 'Ringtone silenced' : 'Silence ringtone'}
          aria-label="Silence ringtone"
          className={`p-1.5 rounded-lg border shrink-0 transition-colors ${
            isSilenced
              ? 'bg-surface-subtle border-line text-muted opacity-60 cursor-default'
              : 'bg-surface-subtle hover:bg-surface-hover border-line text-muted hover:text-ink cursor-pointer'
          }`}
        >
          <VolumeX className="w-4 h-4" />
        </button>
      </div>

      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={onDecline}
          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer transition-colors"
        >
          <PhoneOff className="w-4 h-4" />
          <span>Decline</span>
        </button>
        <button
          type="button"
          onClick={onAccept}
          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer transition-colors"
        >
          <Phone className="w-4 h-4" />
          <span>{needsAudioTap ? 'Tap to Connect Audio' : 'Accept'}</span>
        </button>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return modalContent;
  return createPortal(modalContent, document.body);
};
