import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.tsx';
import { useTheme } from '../context/ThemeContext.tsx';
import { apiSend } from '../lib/api.ts';
import { evaluatePassword } from '../lib/passwordValidation.ts';
import {
  getDesktopPushState,
  enableDesktopPush,
  disableDesktopPush,
  sendTestDesktopPush,
  type DesktopPushState,
} from '../services/pushService.ts';
import {
  AlertCircle,
  ArrowLeft,
  Bell,
  Building2,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Mail,
  Moon,
  Palette,
  Shield,
  Sun,
} from 'lucide-react';

export const SettingsView: React.FC = () => {
  const navigate = useNavigate();
  const { currentUser, company, isSuperAdmin, refreshUser } = useAuth();
  const { theme, setTheme } = useTheme();
  const [emailAlerts, setEmailAlerts] = useState(true);
  const [pushAlerts, setPushAlerts] = useState(true);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  // Desktop Web Push State
  const [desktopPush, setDesktopPush] = useState<DesktopPushState | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [testingPush, setTestingPush] = useState(false);
  const [pushFeedback, setPushFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Sync notification preferences when currentUser loads or updates
  useEffect(() => {
    if (!currentUser?.id || typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(`pm_notif_prefs_${currentUser.id}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed.emailAlerts === 'boolean') setEmailAlerts(parsed.emailAlerts);
        if (typeof parsed.pushAlerts === 'boolean') setPushAlerts(parsed.pushAlerts);
      }
    } catch {
      // ignore malformed storage
    }
  }, [currentUser?.id]);

  useEffect(() => {
    if (isSuperAdmin || !currentUser?.id) return;
    let active = true;
    getDesktopPushState(currentUser.id).then((state) => {
      if (active) setDesktopPush(state);
    });
    return () => {
      active = false;
    };
  }, [isSuperAdmin, currentUser?.id, currentUser?.desktopPushEnabled]);

  const handleToggleDesktopPush = async () => {
    if (pushBusy || !desktopPush?.supported || !desktopPush.serverEnabled) return;
    setPushBusy(true);
    setPushFeedback(null);
    try {
      const next = desktopPush.subscribed
        ? await disableDesktopPush(currentUser?.id)
        : await enableDesktopPush(currentUser?.id);
      setDesktopPush(next);
      await refreshUser();
      setPushFeedback({
        type: 'success',
        text: next.subscribed
          ? 'Desktop notifications enabled for this browser.'
          : 'Desktop notifications disabled for this browser.',
      });
    } catch (err: any) {
      setPushFeedback({
        type: 'error',
        text: err?.message || 'Failed to update desktop notification settings.',
      });
      const refreshed = await getDesktopPushState(currentUser?.id);
      setDesktopPush(refreshed);
    } finally {
      setPushBusy(false);
    }
  };

  const handleTestDesktopPush = async () => {
    if (testingPush) return;
    setTestingPush(true);
    setPushFeedback(null);
    try {
      await sendTestDesktopPush();
      setPushFeedback({
        type: 'success',
        text: 'Test notification dispatched to your desktop.',
      });
    } catch (err: any) {
      setPushFeedback({
        type: 'error',
        text: err?.message || 'Failed to send test notification.',
      });
    } finally {
      setTestingPush(false);
    }
  };

  // Password Change with 6-Digit Email OTP State
  const [otpSent, setOtpSent] = useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [otpCode, setOtpCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [pwFeedback, setPwFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const passwordState = useMemo(() => evaluatePassword(newPassword), [newPassword]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  const handleSave = async () => {
    if (savingPrefs) return;
    setSavingPrefs(true);
    try {
      if (currentUser?.id && typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(
            `pm_notif_prefs_${currentUser.id}`,
            JSON.stringify({ emailAlerts, pushAlerts })
          );
        } catch {
          // ignore storage errors
        }
        if (!isSuperAdmin) {
          const refreshed = await getDesktopPushState(currentUser.id);
          setDesktopPush(refreshed);
        }
        await refreshUser();
      }
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 3000);
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleSendOtp = async () => {
    if (sendingOtp || resendCooldown > 0) return;
    setSendingOtp(true);
    setPwFeedback(null);
    try {
      const res = await apiSend<{ success: boolean; message: string }>(
        '/api/auth/change-password/send-otp',
        'POST'
      );
      setOtpSent(true);
      setResendCooldown(60);
      setPwFeedback({
        type: 'success',
        text: res.message || 'A 6-digit verification code has been sent to your email.',
      });
    } catch (err: any) {
      if (err?.data?.remainingSeconds) {
        setResendCooldown(Number(err.data.remainingSeconds) || 60);
      }
      setPwFeedback({
        type: 'error',
        text: err?.message || 'Failed to send verification code.',
      });
    } finally {
      setSendingOtp(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (updatingPassword) return;
    setPwFeedback(null);

    const cleanCode = otpCode.trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      setPwFeedback({
        type: 'error',
        text: 'Please enter the 6-digit verification code sent to your email.',
      });
      return;
    }

    if (!passwordState.allSatisfied) {
      setPwFeedback({
        type: 'error',
        text: 'New password does not meet all security requirements.',
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      setPwFeedback({
        type: 'error',
        text: 'Passwords do not match. Please ensure both fields are identical.',
      });
      return;
    }

    setUpdatingPassword(true);
    try {
      const res = await apiSend<{ success: boolean; message: string }>(
        '/api/auth/change-password',
        'POST',
        {
          code: cleanCode,
          newPassword,
          confirmPassword,
        }
      );
      setOtpCode('');
      setNewPassword('');
      setConfirmPassword('');
      setOtpSent(false);
      setResendCooldown(0);
      setPwFeedback({
        type: 'success',
        text: res.message || 'Your password has been updated successfully.',
      });
    } catch (err: any) {
      setPwFeedback({
        type: 'error',
        text: err?.message || 'Failed to update password.',
      });
    } finally {
      setUpdatingPassword(false);
    }
  };

  const backTarget = isSuperAdmin ? '/super-admin/companies' : '/dashboard';

  const initials = (currentUser?.name || currentUser?.email || 'U')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || 'U';

  return (
    <div className="max-w-5xl mx-auto pb-16 space-y-6">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate(backTarget)}
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-surface border border-line text-xs font-medium text-muted hover:text-ink hover:bg-surface-hover transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to {isSuperAdmin ? 'Companies' : 'Dashboard'}
        </button>
      </div>

      {/* Profile Header Strip */}
      <div className="crest-surface rounded-xl overflow-hidden">
        <div
          className="h-1.5 w-full"
          style={{
            background: 'linear-gradient(90deg, #4B0E3A 0%, #A8245B 48%, #D84326 82%, #D49446 100%)',
          }}
        />
        <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-14 h-14 rounded-2xl p-[1.5px] bg-gradient-to-br from-[#A8245B] via-[#D84326] to-[#D49446] shrink-0 shadow-lg">
              <div className="w-full h-full rounded-[14px] bg-surface-subtle flex items-center justify-center text-base font-bold text-ink tracking-tight">
                {initials}
              </div>
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-xl font-bold text-ink tracking-tight truncate">
                  {currentUser?.name || 'Account Settings'}
                </h1>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-accent-soft text-brand border border-brand/35">
                  <Shield className="w-3 h-3" />
                  {isSuperAdmin ? 'Platform SuperAdmin' : currentUser?.role || 'Member'}
                </span>
              </div>
              <p className="text-xs text-muted mt-1 truncate">{currentUser?.email || ''}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-subtle border border-line text-xs text-ink font-medium">
              <Building2 className="w-3.5 h-3.5 text-accent" />
              {isSuperAdmin ? 'Platform Control Plane' : company?.name || 'Workspace'}
            </span>
          </div>
        </div>
      </div>

      {/* Two-Column Setting Rows */}
      <div className="divide-y divide-line">
        {/* Row 0: Appearance / Theme (All Users & SuperAdmin) */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 py-6">
          <div className="lg:col-span-4 space-y-1.5">
            <h2 className="text-sm font-semibold text-ink tracking-tight flex items-center gap-2">
              <Palette className="w-4 h-4 text-accent" />
              Appearance
            </h2>
            <p className="text-xs text-muted leading-relaxed">
              Choose between the Obsidian Plum dark theme and the Burgundy Ivory light theme. Syncs instantly with the header toggle.
            </p>
          </div>

          <div className="lg:col-span-8">
            <div className="crest-surface rounded-xl p-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <button
                  type="button"
                  onClick={() => setTheme('dark')}
                  className={`text-left p-4 rounded-xl border transition-all cursor-pointer ${
                    theme === 'dark'
                      ? 'bg-surface-subtle border-brand ring-2 ring-brand/25'
                      : 'bg-surface-subtle/50 border-line hover:bg-surface-hover'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2">
                      <Moon className="w-4 h-4 text-accent" />
                      <span className="text-xs font-semibold text-ink">Obsidian Plum (Dark)</span>
                    </div>
                    {theme === 'dark' && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-accent-soft text-accent border border-accent-border">
                        Active
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-7 h-7 rounded-lg border border-line" style={{ backgroundColor: '#120E15' }} />
                    <span className="w-7 h-7 rounded-lg border border-line" style={{ backgroundColor: '#A8245B' }} />
                    <span className="w-7 h-7 rounded-lg border border-line" style={{ backgroundColor: '#D49446' }} />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setTheme('light')}
                  className={`text-left p-4 rounded-xl border transition-all cursor-pointer ${
                    theme === 'light'
                      ? 'bg-surface-subtle border-brand ring-2 ring-brand/25'
                      : 'bg-surface-subtle/50 border-line hover:bg-surface-hover'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2">
                      <Sun className="w-4 h-4 text-accent" />
                      <span className="text-xs font-semibold text-ink">Burgundy Ivory (Light)</span>
                    </div>
                    {theme === 'light' && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-accent-soft text-brand border border-brand/30">
                        Active
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-7 h-7 rounded-lg border border-line" style={{ backgroundColor: '#FFFCF9' }} />
                    <span className="w-7 h-7 rounded-lg border border-line" style={{ backgroundColor: '#FFF4E6' }} />
                    <span className="w-7 h-7 rounded-lg border border-line" style={{ backgroundColor: '#6A0D2A' }} />
                  </div>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Row 1: Notification Preferences (Tenant Users Only) */}
        {!isSuperAdmin && (
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 py-6">
            <div className="lg:col-span-4 space-y-1.5">
              <h2 className="text-sm font-semibold text-ink tracking-tight flex items-center gap-2">
                <Bell className="w-4 h-4 text-accent" />
                Notification Preferences
              </h2>
              <p className="text-xs text-muted leading-relaxed">
                Control how you receive project activity alerts, mentions, and real-time workspace updates.
              </p>
            </div>

            <div className="lg:col-span-8">
              <div className="crest-surface rounded-xl p-6 space-y-5">
                {/* Email Alerts Toggle */}
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-ink">Email Notifications</p>
                    <p className="text-xs text-muted mt-0.5">
                      Receive summaries for assigned tasks, issue escalations, and approvals.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={emailAlerts}
                    onClick={() => setEmailAlerts((v) => !v)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border transition-colors ${
                      emailAlerts
                        ? 'bg-brand border-[#C22B69]'
                        : 'bg-surface-subtle border-line'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                        emailAlerts ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <div className="border-t border-line/70" />

                {/* Push Alerts Toggle */}
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-ink">In-App Live Alerts</p>
                    <p className="text-xs text-muted mt-0.5">
                      Show instant toast notifications and unread badge updates in your workspace.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={pushAlerts}
                    onClick={() => setPushAlerts((v) => !v)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border transition-colors ${
                      pushAlerts
                        ? 'bg-brand border-[#C22B69]'
                        : 'bg-surface-subtle border-line'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                        pushAlerts ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <div className="border-t border-line/70" />

                {/* Background Desktop Web Push Toggle */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-medium text-ink">Desktop Push Notifications</p>
                        {desktopPush?.subscribed ? (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                              theme === 'light'
                                ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            }`}
                          >
                            Active
                          </span>
                        ) : (desktopPush?.accountEnabled || currentUser?.desktopPushEnabled) &&
                          desktopPush?.permission !== 'denied' ? (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                              theme === 'light'
                                ? 'bg-amber-100 text-amber-900 border-amber-300'
                                : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                            }`}
                          >
                            Enabled in account — click to activate on this browser
                          </span>
                        ) : null}
                      </div>
                      <p className="text-xs text-muted mt-0.5">
                        {!desktopPush?.supported
                          ? 'Your current browser does not support Web Push notifications.'
                          : !desktopPush.serverEnabled
                            ? 'Desktop Web Push is not configured on this server.'
                            : desktopPush.permission === 'denied'
                              ? 'Notifications are blocked in Chrome site settings. Enable them in your browser site permissions to receive alerts on this device.'
                              : 'Receive OS desktop alerts even on another tab or when the portal is closed.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={Boolean(
                        desktopPush?.subscribed ?? currentUser?.desktopPushEnabled
                      )}
                      disabled={
                        pushBusy ||
                        !desktopPush?.supported ||
                        !desktopPush?.serverEnabled ||
                        desktopPush?.permission === 'denied'
                      }
                      onClick={handleToggleDesktopPush}
                      className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
                        (desktopPush?.subscribed ?? currentUser?.desktopPushEnabled)
                          ? 'bg-brand border-[#C22B69]'
                          : 'bg-surface-subtle border-line'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                          (desktopPush?.subscribed ?? currentUser?.desktopPushEnabled)
                            ? 'translate-x-5'
                            : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {desktopPush?.subscribed && (
                    <div className="flex items-center justify-between gap-3 pt-1">
                      <span className="text-[11px] text-muted">
                        Verify background OS delivery on this device:
                      </span>
                      <button
                        type="button"
                        onClick={handleTestDesktopPush}
                        disabled={testingPush}
                        className="px-3 py-1.5 rounded-lg bg-surface-subtle hover:bg-surface-hover border border-line text-xs font-semibold text-ink inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                      >
                        {testingPush ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
                        ) : (
                          <Bell className="w-3.5 h-3.5 text-accent" />
                        )}
                        <span>{testingPush ? 'Sending...' : 'Send Test'}</span>
                      </button>
                    </div>
                  )}

                  {pushFeedback && (
                    <div
                      className={`px-3.5 py-2.5 rounded-xl border text-xs font-medium flex items-center gap-2 ${
                        pushFeedback.type === 'success'
                          ? theme === 'light'
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                            : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                          : theme === 'light'
                            ? 'bg-red-50 border-red-300 text-red-800'
                            : 'bg-red-500/10 border-red-500/30 text-red-300'
                      }`}
                    >
                      {pushFeedback.type === 'success' ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                      ) : (
                        <AlertCircle className="w-4 h-4 shrink-0" />
                      )}
                      <span>{pushFeedback.text}</span>
                    </div>
                  )}
                </div>

                <div className="pt-2 flex flex-wrap items-center justify-end gap-3">
                  {savedNotice && (
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold ${
                        theme === 'light'
                          ? 'bg-emerald-100 border-emerald-300 text-emerald-800'
                          : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      Preferences saved
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={savingPrefs}
                    className="crest-btn-primary px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    {savingPrefs ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Saving...
                      </>
                    ) : (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        Save Preferences
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Row 2: Authentication & Access Controls */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 py-6">
          <div className="lg:col-span-4 space-y-1.5">
            <h2 className="text-sm font-semibold text-ink tracking-tight flex items-center gap-2">
              <Shield className="w-4 h-4 text-accent" />
              Authentication & Access
            </h2>
            <p className="text-xs text-muted leading-relaxed">
              Server-enforced RBAC policy and verified email identity governing your current session.
            </p>
          </div>

          <div className="lg:col-span-8">
            <div className="crest-surface rounded-xl p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-3.5 rounded-xl bg-surface-subtle/70 border border-line">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Access Enforcement
                  </span>
                  <p
                    className={`mt-1 text-xs font-semibold ${
                      theme === 'light' ? 'text-emerald-700' : 'text-emerald-300'
                    }`}
                  >
                    Server-Verified HTTP-Only JWT
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-surface-subtle/70 border border-line">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Verified Email
                  </span>
                  <p className="mt-1 text-xs font-semibold text-ink truncate">
                    {currentUser?.email || 'Not configured'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Row 3: Security & 6-Digit Email OTP Password Change */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 py-6">
          <div className="lg:col-span-4 space-y-1.5">
            <h2 className="text-sm font-semibold text-ink tracking-tight flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-accent" />
              Security & OTP Password Change
            </h2>
            <p className="text-xs text-muted leading-relaxed">
              Update your account password. For security, you must first verify your email with a 6-digit one-time code.
            </p>
          </div>

          <div className="lg:col-span-8">
            <div className="crest-surface rounded-xl p-6 space-y-5">
              {pwFeedback && (
                <div
                  className={`flex items-start gap-2.5 px-4 py-3 rounded-xl border text-xs font-medium ${
                    pwFeedback.type === 'success'
                      ? theme === 'light'
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                        : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                      : theme === 'light'
                        ? 'bg-rose-50 border-rose-300 text-rose-800'
                        : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                  }`}
                >
                  {pwFeedback.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <span>{pwFeedback.text}</span>
                </div>
              )}

              {/* Step 1: Send 6-Digit Email OTP */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-surface-subtle/80 border border-line">
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-lg bg-accent-soft border border-[#A8245B]/40 flex items-center justify-center shrink-0">
                    <Mail className="w-4 h-4 text-brand" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-ink">
                      Step 1: Verify Email Ownership
                    </p>
                    <p className="text-[11px] text-muted mt-0.5">
                      Send a 6-digit OTP to <span className="text-ink font-medium">{currentUser?.email}</span>
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleSendOtp}
                  disabled={sendingOtp || resendCooldown > 0}
                  className="px-4 py-2 rounded-xl bg-surface hover:bg-surface-hover border border-line text-xs font-semibold text-ink transition-colors cursor-pointer disabled:opacity-50 shrink-0 flex items-center justify-center gap-1.5"
                >
                  {sendingOtp ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Sending...
                    </>
                  ) : resendCooldown > 0 ? (
                    `Resend in ${resendCooldown}s`
                  ) : otpSent ? (
                    'Resend Code'
                  ) : (
                    'Send 6-Digit Code'
                  )}
                </button>
              </div>

              {/* Step 2: Enter OTP & New Password */}
              <form onSubmit={handleChangePassword} autoComplete="off" className="space-y-4">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted mb-1.5">
                    6-Digit Verification Code
                  </label>
                  <input
                    type="text"
                    name="otp_code"
                    autoComplete="one-time-code"
                    inputMode="numeric"
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    className="w-full px-4 py-2.5 rounded-xl bg-surface-subtle border border-line text-sm text-ink placeholder:text-muted/50 font-mono tracking-[0.25em] tabular-nums focus:outline-none focus:border-brand transition-colors"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted mb-1.5">
                      New Password
                    </label>
                    <div className="relative">
                      <input
                        type={showNewPassword ? 'text' : 'password'}
                        name="new_password"
                        autoComplete="new-password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Create strong password"
                        className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-surface-subtle border border-line text-sm text-ink placeholder:text-muted/50 focus:outline-none focus:border-brand transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPassword((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink cursor-pointer"
                        aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                      >
                        {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted mb-1.5">
                      Confirm New Password
                    </label>
                    <input
                      type={showNewPassword ? 'text' : 'password'}
                      name="confirm_new_password"
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repeat new password"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-line text-sm text-ink placeholder:text-muted/50 focus:outline-none focus:border-brand transition-colors"
                    />
                  </div>
                </div>

                {/* Password Rules Checklist */}
                {newPassword.length > 0 && (
                  <div className="p-3.5 rounded-xl bg-surface-subtle/60 border border-line space-y-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold uppercase tracking-wider text-muted">
                        Password Strength
                      </span>
                      <span
                        className={`font-semibold ${
                          passwordState.allSatisfied
                            ? theme === 'light'
                              ? 'text-emerald-700'
                              : 'text-emerald-300'
                            : theme === 'light'
                              ? 'text-brand'
                              : 'text-accent'
                        }`}
                      >
                        {passwordState.strengthLabel}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {passwordState.rules.map((r) => (
                        <div
                          key={r.id}
                          className={`flex items-center gap-1.5 text-[11px] ${
                            r.satisfied
                              ? theme === 'light'
                                ? 'text-emerald-700'
                                : 'text-emerald-300'
                              : 'text-muted'
                          }`}
                        >
                          <CheckCircle2
                            className={`w-3.5 h-3.5 shrink-0 ${
                              r.satisfied
                                ? theme === 'light'
                                  ? 'text-emerald-600'
                                  : 'text-emerald-400'
                                : 'text-muted/40'
                            }`}
                          />
                          <span>{r.label}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="border-t border-line/70" />

                {/* Background Desktop Web Push Toggle */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-medium text-ink">Desktop Push Notifications</p>
                        {desktopPush?.subscribed ? (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                              theme === 'light'
                                ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            }`}
                          >
                            Active
                          </span>
                        ) : (desktopPush?.accountEnabled || currentUser?.desktopPushEnabled) &&
                          desktopPush?.permission !== 'denied' ? (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                              theme === 'light'
                                ? 'bg-amber-100 text-amber-900 border-amber-300'
                                : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                            }`}
                          >
                            Enabled in account — click to activate on this browser
                          </span>
                        ) : null}
                      </div>
                      <p className="text-xs text-muted mt-0.5">
                        {!desktopPush?.supported
                          ? 'Your current browser does not support Web Push notifications.'
                          : !desktopPush.serverEnabled
                            ? 'Desktop Web Push is not configured on this server.'
                            : desktopPush.permission === 'denied'
                              ? 'Notifications are blocked in Chrome site settings. Enable them in your browser site permissions to receive alerts on this device.'
                              : 'Receive OS desktop alerts even on another tab or when the portal is closed.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={Boolean(
                        desktopPush?.subscribed ?? currentUser?.desktopPushEnabled
                      )}
                      disabled={
                        pushBusy ||
                        !desktopPush?.supported ||
                        !desktopPush?.serverEnabled ||
                        desktopPush?.permission === 'denied'
                      }
                      onClick={handleToggleDesktopPush}
                      className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
                        (desktopPush?.subscribed ?? currentUser?.desktopPushEnabled)
                          ? 'bg-brand border-[#C22B69]'
                          : 'bg-surface-subtle border-line'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                          (desktopPush?.subscribed ?? currentUser?.desktopPushEnabled)
                            ? 'translate-x-5'
                            : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {desktopPush?.subscribed && (
                    <div className="flex items-center justify-between gap-3 pt-1">
                      <span className="text-[11px] text-muted">
                        Verify background OS delivery on this device:
                      </span>
                      <button
                        type="button"
                        onClick={handleTestDesktopPush}
                        disabled={testingPush}
                        className="px-3 py-1.5 rounded-lg bg-surface-subtle hover:bg-surface-hover border border-line text-xs font-semibold text-ink inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                      >
                        {testingPush ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
                        ) : (
                          <Bell className="w-3.5 h-3.5 text-accent" />
                        )}
                        <span>{testingPush ? 'Sending...' : 'Send Test'}</span>
                      </button>
                    </div>
                  )}

                  {pushFeedback && (
                    <div
                      className={`px-3.5 py-2.5 rounded-xl border text-xs font-medium flex items-center gap-2 ${
                        pushFeedback.type === 'success'
                          ? theme === 'light'
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                            : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                          : theme === 'light'
                            ? 'bg-red-50 border-red-300 text-red-800'
                            : 'bg-red-500/10 border-red-500/30 text-red-300'
                      }`}
                    >
                      {pushFeedback.type === 'success' ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                      ) : (
                        <AlertCircle className="w-4 h-4 shrink-0" />
                      )}
                      <span>{pushFeedback.text}</span>
                    </div>
                  )}
                </div>

                <div className="pt-2 flex justify-end">
                  <button
                    type="submit"
                    disabled={updatingPassword}
                    className="crest-btn-primary px-5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {updatingPassword ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Updating Password...
                      </>
                    ) : (
                      <>
                        <KeyRound className="w-3.5 h-3.5" />
                        Verify & Update Password
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
