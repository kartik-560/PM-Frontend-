import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePwaInstall } from '../utils/pwaInstall.ts';

const DISMISS_KEY = 'pugarch_pwa_install_dismissed_at';
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function isDismissedRecently(): boolean {
  try {
    const raw = localStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    return Number.isFinite(ts) && Date.now() - ts < SEVEN_DAYS_MS;
  } catch {
    return false;
  }
}

export const InstallPwaBanner: React.FC = () => {
  const { standalone, iosSafari, canPromptInstall, triggerInstall } = usePwaInstall();
  const [dismissed, setDismissed] = useState(() => isDismissedRecently());

  const handleDismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // Ignore storage errors
    }
  };

  if (standalone || dismissed || (!canPromptInstall && !iosSafari)) {
    return null;
  }

  return (
    <div className="fixed bottom-20 lg:bottom-5 left-3 right-3 sm:left-auto sm:right-5 sm:max-w-sm z-40 bg-surface border border-line rounded-xl shadow-lg p-3.5 flex items-start gap-3">
      <div className="w-9 h-9 rounded-lg bg-brand/10 text-brand flex items-center justify-center shrink-0">
        {iosSafari ? <Share className="w-4 h-4" /> : <Download className="w-4 h-4" />}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-ink">Install PugArch App</p>
        {iosSafari ? (
          <p className="text-xs text-muted mt-0.5 leading-relaxed">
            Tap <span className="font-medium text-ink">Share</span> then{' '}
            <span className="font-medium text-ink">Add to Home Screen</span> for instant access and call alerts.
          </p>
        ) : (
          <p className="text-xs text-muted mt-0.5 leading-relaxed">
            Install on your device for faster launch and reliable incoming call notifications.
          </p>
        )}
        {!iosSafari && (
          <div className="mt-2.5 flex items-center gap-2">
            <button
              type="button"
              onClick={() => void triggerInstall()}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-brand text-[var(--theme-on-brand)] hover:opacity-90 transition-opacity cursor-pointer"
            >
              Install App
            </button>
            <button
              type="button"
              onClick={handleDismiss}
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-muted hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
            >
              Not now
            </button>
          </div>
        )}
      </div>
      <button
        type="button"
        onClick={handleDismiss}
        aria-label="Dismiss install banner"
        className="p-1 rounded-lg text-muted hover:text-ink hover:bg-surface-subtle transition-colors shrink-0 cursor-pointer"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};
