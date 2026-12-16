import React from 'react';
import { Mic, MicOff, PhoneOff, Volume2, Users } from 'lucide-react';
import type { ActiveCallSession, CallStatus } from '../context/CallContext.tsx';

interface ActiveCallBarProps {
  activeCall: ActiveCallSession;
  callStatus: CallStatus;
  isMuted: boolean;
  isSpeaking: boolean;
  durationSeconds: number;
  onToggleMute: () => void;
  onEndCall: () => void;
}

function formatCallDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const ActiveCallBar: React.FC<ActiveCallBarProps> = ({
  activeCall,
  callStatus,
  isMuted,
  isSpeaking,
  durationSeconds,
  onToggleMute,
  onEndCall,
}) => {
  const statusText =
    callStatus === 'calling'
      ? 'Calling...'
      : callStatus === 'connecting'
        ? 'Connecting...'
        : formatCallDuration(durationSeconds);

  const participantNames = activeCall.participants.map((p) => p.name).join(', ');

  return (
    <div
      role="region"
      aria-label="Active voice call"
      className="fixed bottom-4 right-4 left-4 sm:left-auto sm:w-80 z-[70] bg-surface border border-line rounded-2xl shadow-2xl p-3.5 space-y-3 animate-in fade-in slide-in-from-bottom-3 duration-200"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border transition-colors ${
              isSpeaking && !isMuted
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-500'
                : 'bg-surface-subtle border-line text-brand'
            }`}
          >
            {activeCall.type === 'group' ? (
              <Users className="w-4 h-4" />
            ) : (
              <Volume2 className="w-4 h-4" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h4 className="text-xs font-bold text-ink truncate">
              {activeCall.targetName}
            </h4>
            <div className="flex items-center gap-2 text-[11px] text-muted">
              <span className="inline-flex items-center gap-1 font-semibold tabular-nums text-emerald-500">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                {statusText}
              </span>
              {activeCall.participants.length > 0 && (
                <span
                  className="truncate"
                  title={participantNames}
                >
                  &bull; {activeCall.participants.length} in call
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onToggleMute}
          className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border cursor-pointer transition-colors ${
            isMuted
              ? 'bg-amber-500/15 border-amber-500/35 text-amber-500'
              : 'bg-surface-subtle hover:bg-surface-hover border-line text-ink'
          }`}
        >
          {isMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
          <span>{isMuted ? 'Unmute' : 'Mute'}</span>
        </button>

        <button
          type="button"
          onClick={onEndCall}
          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer transition-colors"
        >
          <PhoneOff className="w-3.5 h-3.5" />
          <span>End Call</span>
        </button>
      </div>
    </div>
  );
};
