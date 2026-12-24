import React, { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Bell,
  Check,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  GitMerge,
  KeyRound,
  RotateCcw,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  clearDemoData,
  db,
  ensureDefaults,
  isDemoDataPresent,
  loadDemoData,
  updateSettings,
  wipeAllLocalData,
} from '@/db';
import { formatTime12h } from '@/lib/dates';
import {
  exportBackup,
  mergeBackup,
  parseAndValidateBackup,
  restoreBackup,
  triggerJsonDownload,
  type NormalizedBackup,
} from '@/lib/backup';
import {
  getNotificationPermissionStatus,
  isNativeAndroid,
  requestNotificationPermission,
  syncNativeAndroidNotifications,
  type PermissionStateLabel,
} from '@/lib/notifications';
import { usePWAInstall } from '@/hooks/usePWAInstall';
import { playSound } from '@/lib/sound';
import { Button, Card, ConfirmDialog, StatusLabel } from '@/components/ui/Primitives';
import { useToast } from '@/components/ui/ToastProvider';

export const SettingsPage: React.FC = () => {
  const { showToast } = useToast();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const settings = useLiveQuery(() => db.settings.get('default'), []);
  const allItems = useLiveQuery(() => db.items.toArray(), []);
  const demoLoaded = useLiveQuery(() => isDemoDataPresent(), [], false);

  const [wakeTime, setWakeTime] = useState('07:00');
  const [sleepTime, setSleepTime] = useState('23:00');
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [includeApiKeyExport, setIncludeApiKeyExport] = useState(false);

  const [notifPerm, setNotifPerm] = useState<PermissionStateLabel>('default');
  const nativeAndroid = isNativeAndroid();

  const [pendingRestore, setPendingRestore] = useState<NormalizedBackup | null>(null);
  const [pendingMerge, setPendingMerge] = useState<NormalizedBackup | null>(null);
  const [backupMessage, setBackupMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [wipeOpen, setWipeOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);

  const restoreFileRef = useRef<HTMLInputElement>(null);
  const mergeFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!settings) return;
    setWakeTime(settings.wake_time || '07:00');
    setSleepTime(settings.sleep_time || '23:00');
    setApiKeyDraft(settings.gemini_api_key || '');
  }, [settings?.updated_at]);

  useEffect(() => {
    void getNotificationPermissionStatus().then(setNotifPerm);
  }, []);

  const handleSaveSchedule = async () => {
    await updateSettings({ wake_time: wakeTime, sleep_time: sleepTime });
    playSound('success');
    showToast('Daily routine schedule saved', 'success');
  };

  const handleSaveApiKey = async () => {
    await updateSettings({ gemini_api_key: apiKeyDraft.trim() });
    playSound('success');
    showToast(
      apiKeyDraft.trim() ? 'Gemini API key saved locally' : 'Gemini API key removed',
      'success'
    );
  };

  const handleToggleNotifications = async () => {
    const perm = await requestNotificationPermission();
    setNotifPerm(perm);
    if (perm === 'granted') {
      const updated = await updateSettings({ notifications_enabled: true });
      if (nativeAndroid) {
        const res = await syncNativeAndroidNotifications(allItems || [], updated);
        showToast(`Android reminders synced (${res.scheduled} scheduled)`, 'success');
      } else {
        showToast('Reminders enabled for this browser', 'success');
      }
      playSound('success');
    } else if (perm === 'denied') {
      await updateSettings({ notifications_enabled: false });
      showToast('Notification permission denied in browser settings', 'error');
    } else {
      showToast('Notifications are not supported in this environment', 'info');
    }
  };

  const handleDisableNotifications = async () => {
    const updated = await updateSettings({ notifications_enabled: false });
    if (nativeAndroid) {
      await syncNativeAndroidNotifications(allItems || [], updated);
    }
    showToast('Reminders paused', 'info');
  };

  const handleExport = async () => {
    try {
      const payload = await exportBackup(includeApiKeyExport);
      triggerJsonDownload(payload);
      playSound('success');
      showToast('Backup exported as JSON', 'success');
    } catch {
      showToast('Failed to export backup', 'error');
    }
  };

  const handleFileSelect = async (
    e: React.ChangeEvent<HTMLInputElement>,
    mode: 'restore' | 'merge'
  ) => {
    setBackupMessage(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const validated = parseAndValidateBackup(text);
      if (mode === 'restore') {
        setPendingRestore(validated);
      } else {
        setPendingMerge(validated);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Backup validation failed.';
      setBackupMessage({ tone: 'error', text: msg });
      showToast('Invalid backup file', 'error');
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore) return;
    setBusy(true);
    try {
      await restoreBackup(pendingRestore);
      setBackupMessage({
        tone: 'success',
        text: `Restored ${pendingRestore.items.length} items, ${pendingRestore.habits.length} habits, and ${pendingRestore.tracks.length} tracks.${
          pendingRestore.isLegacy ? ' Older backup format was migrated automatically.' : ''
        }`,
      });
      playSound('success');
      showToast('Backup restored successfully', 'success');
    } catch (err) {
      setBackupMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Restore failed; existing data was kept intact.',
      });
    } finally {
      setBusy(false);
      setPendingRestore(null);
    }
  };

  const handleConfirmMerge = async () => {
    if (!pendingMerge) return;
    setBusy(true);
    try {
      const stats = await mergeBackup(pendingMerge);
      setBackupMessage({
        tone: 'success',
        text: `Merged ${stats.itemsMerged} items, ${stats.habitsMerged} habits, ${stats.tracksMerged} tracks, ${stats.lessonsMerged} lessons (${stats.tombstonesApplied} deletions applied).${
          pendingMerge.isLegacy
            ? ' Note: older backups cannot establish historical deletions or edits.'
            : ''
        }`,
      });
      playSound('success');
      showToast('Backup merged successfully', 'success');
    } catch (err) {
      setBackupMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Merge failed; existing data was kept intact.',
      });
    } finally {
      setBusy(false);
      setPendingMerge(null);
    }
  };

  const handleWipeConfirmed = async () => {
    setBusy(true);
    try {
      await wipeAllLocalData();
      await ensureDefaults();
      setWipeOpen(false);
      setApiKeyDraft('');
      setBackupMessage({ tone: 'success', text: 'All local Ascend data has been erased.' });
      showToast('Local data wiped', 'info');
    } finally {
      setBusy(false);
    }
  };

  const hasSavedKey = Boolean(settings?.gemini_api_key?.trim());

  const handleLoadDemo = async () => {
    setDemoBusy(true);
    try {
      await loadDemoData();
      playSound('success');
      showToast('Sample day, streaks & track loaded', 'success');
    } catch {
      showToast('Could not load demo data', 'error');
    } finally {
      setDemoBusy(false);
    }
  };

  const handleClearDemo = async () => {
    setDemoBusy(true);
    try {
      await clearDemoData();
      playSound('click');
      showToast('Demo data cleared — your items stayed safe', 'info');
    } catch {
      showToast('Could not clear demo data', 'error');
    } finally {
      setDemoBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-4xl font-bold tracking-tight text-white">Settings</h1>
        <p className="mt-1.5 text-base font-medium text-[#8d9cb8]">
          Local-first preferences, backups, and optional Gemini AI.
        </p>
      </header>

      {/* Demo Mode */}
      <Card className="p-5 sm:p-6 space-y-3 border-[#6366f1]/30 bg-[#151d36]/80">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#8ea2ff]" />
              <span>Demo Mode</span>
            </h2>
            <p className="mt-1 text-xs text-[#94a3b8] leading-relaxed">
              Load realistic tasks, a 6-day habit streak, a learning track, and 7-day analytics to preview Ascend at full power. Clearing removes only sample data.
            </p>
          </div>
          {demoLoaded && <StatusLabel tone="indigo">Active</StatusLabel>}
        </div>
        <div className="flex flex-wrap gap-2.5 pt-1">
          {!demoLoaded ? (
            <Button size="sm" glow onClick={() => void handleLoadDemo()} disabled={demoBusy}>
              <Sparkles className="h-4 w-4" />
              <span>{demoBusy ? 'Loading...' : 'Load Demo Data'}</span>
            </Button>
          ) : (
            <>
              <Button size="sm" variant="secondary" onClick={() => void handleLoadDemo()} disabled={demoBusy}>
                <RotateCcw className="h-4 w-4" />
                <span>Refresh Demo</span>
              </Button>
              <Button size="sm" variant="danger" onClick={() => void handleClearDemo()} disabled={demoBusy}>
                <Trash2 className="h-4 w-4" />
                <span>Clear Demo Data</span>
              </Button>
            </>
          )}
        </div>
      </Card>

      {/* Daily Routine Schedule */}
      <Card className="p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-[#e2e8f0]">Daily Routine Schedule</h2>
          <p className="mt-1 text-xs text-[#94a3b8]">
            Planning is scheduled 2 hours before sleep and Bedtime Review 1 hour before sleep.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="wake-time" className="block text-sm font-medium text-[#e2e8f0]">
              Wake time
            </label>
            <input
              id="wake-time"
              type="time"
              value={wakeTime}
              onChange={(e) => setWakeTime(e.target.value)}
              className="w-full rounded-xl border border-[#28324b] bg-[#0e1424] px-3.5 py-2.5 text-sm font-mono tabular-nums text-[#f1f5f9] focus:border-[#8ea2ff] focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="sleep-time" className="block text-sm font-medium text-[#e2e8f0]">
              Sleep time
            </label>
            <input
              id="sleep-time"
              type="time"
              value={sleepTime}
              onChange={(e) => setSleepTime(e.target.value)}
              className="w-full rounded-xl border border-[#28324b] bg-[#0e1424] px-3.5 py-2.5 text-sm font-mono tabular-nums text-[#f1f5f9] focus:border-[#8ea2ff] focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#26314c] bg-[#0e1424]/70 px-4 py-3 text-xs text-[#cbd5e1]">
          <div className="space-y-1 tabular-nums">
            <p>
              Plan Tomorrow:{' '}
              <span className="font-mono text-[#a5b4fc]">
                {formatTime12h(settings?.planning_time || '21:00')}
              </span>
            </p>
            <p>
              Bedtime Review:{' '}
              <span className="font-mono text-[#a5b4fc]">
                {formatTime12h(settings?.bedtime_summary_time || '22:00')}
              </span>
            </p>
          </div>
          <Button size="sm" onClick={handleSaveSchedule}>
            Save schedule
          </Button>
        </div>
      </Card>

      {/* Reminders & Android */}
      <Card className="p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#e2e8f0] flex items-center gap-2">
              <Bell className="h-4 w-4 text-[#818cf8]" />
              <span>Notifications &amp; Reminders</span>
            </h2>
            <p className="mt-1 text-xs text-[#94a3b8] leading-relaxed">
              Alerts 15 and 5 minutes before scheduled tasks, plus daily Plan and Review prompts.
            </p>
          </div>
          <StatusLabel tone={notifPerm === 'granted' && settings?.notifications_enabled ? 'emerald' : 'slate'}>
            {notifPerm === 'granted'
              ? settings?.notifications_enabled
                ? 'Active'
                : 'Off'
              : notifPerm === 'denied'
              ? 'Blocked'
              : notifPerm === 'unsupported'
              ? 'Unavailable'
              : 'Not set'}
          </StatusLabel>
        </div>

        <div className="flex flex-wrap gap-2.5">
          {!settings?.notifications_enabled || notifPerm !== 'granted' ? (
            <Button size="sm" onClick={handleToggleNotifications}>
              {nativeAndroid ? 'Enable Android reminders' : 'Enable browser reminders'}
            </Button>
          ) : (
            <Button size="sm" variant="secondary" onClick={handleDisableNotifications}>
              Pause reminders
            </Button>
          )}
        </div>

        <p className="text-xs text-[#94a3b8] leading-relaxed">
          {nativeAndroid
            ? 'Running on Android: local notifications use exact alarms when allowed and fall back to inexact alarms otherwise.'
            : 'In browsers, background timers may be throttled and delivery while the browser is closed is not guaranteed. While Ascend is open, Plan and Review dialogs open automatically once per day at your configured times.'}
        </p>

        {!nativeAndroid && (
          <div className="rounded-xl border border-[#334155]/70 bg-[#0f172a]/60 px-4 py-3 text-xs text-[#94a3b8] space-y-1">
            <p className="font-medium text-[#cbd5e1] flex items-center gap-1.5">
              <Smartphone className="h-3.5 w-3.5 text-[#818cf8]" />
              Optional Android build (Capacitor)
            </p>
            <p>
              Native alarm scheduling requires an installed Android build. Configure Android Studio and SDK, then run{' '}
              <code className="font-mono text-[#e2e8f0]">npm run android:sync</code> and{' '}
              <code className="font-mono text-[#e2e8f0]">npm run android:open</code>.
            </p>
          </div>
        )}
      </Card>

      {/* Install PWA */}
      {!isInstalled && (isInstallable || isIOS) && (
        <Card className="p-5 sm:p-6 space-y-3">
          <h2 className="text-base font-semibold text-[#e2e8f0]">Install Ascend</h2>
          {isInstallable ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[#94a3b8]">
                Add Ascend to your home screen for standalone offline access.
              </p>
              <Button size="sm" onClick={() => void install()}>
                <Download className="h-4 w-4" />
                <span>Install App</span>
              </Button>
            </div>
          ) : (
            <p className="text-xs text-[#94a3b8] leading-relaxed">
              On iPhone or iPad, tap <strong className="text-[#e2e8f0]">Share</strong> in Safari,
              then choose <strong className="text-[#e2e8f0]">Add to Home Screen</strong>.
            </p>
          )}
        </Card>
      )}

      {/* Optional Gemini API Configuration */}
      <Card className="p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#e2e8f0] flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[#818cf8]" />
              <span>Gemini AI (Optional)</span>
            </h2>
            <p className="mt-1 text-xs text-[#94a3b8] leading-relaxed">
              Powers syllabus generation and personalized bedtime reviews using your own key.
            </p>
          </div>
          {hasSavedKey && (
            <StatusLabel tone="emerald" icon={<Check className="h-3.5 w-3.5" />}>
              Saved
            </StatusLabel>
          )}
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <label htmlFor="gemini-key-input" className="sr-only">
              Gemini API Key
            </label>
            <input
              id="gemini-key-input"
              type={showKey ? 'text' : 'password'}
              value={apiKeyDraft}
              onChange={(e) => setApiKeyDraft(e.target.value)}
              placeholder="Paste your Gemini API key"
              autoComplete="off"
              className="w-full rounded-xl border border-[#28324b] bg-[#0e1424] pl-3.5 pr-11 py-2.5 text-sm font-mono text-[#f1f5f9] placeholder:text-[#66758f] placeholder:font-sans focus:border-[#8ea2ff] focus:outline-none min-h-[42px]"
            />
            <button
              type="button"
              onClick={() => setShowKey(!showKey)}
              aria-label={showKey ? 'Hide API key' : 'Show API key'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#94a3b8] hover:text-[#e2e8f0] cursor-pointer"
            >
              {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          <Button variant="secondary" onClick={handleSaveApiKey}>
            Save key
          </Button>
        </div>

        <div className="space-y-2 text-xs text-[#94a3b8] leading-relaxed">
          <a
            href="https://aistudio.google.com/apikey"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-[#818cf8] hover:underline"
          >
            <span>Get a key from Google AI Studio</span>
            <ExternalLink className="h-3 w-3" />
          </a>
          <p>
            Privacy note: IndexedDB is local browser storage and is not encrypted by Ascend. When you request a syllabus or AI review, relevant prompt data is sent directly from your browser to Google&apos;s Gemini API.
          </p>
        </div>
      </Card>

      {/* Backups & Data Portability */}
      <Card className="p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-[#e2e8f0]">Data Portability &amp; Backups</h2>
          <p className="mt-1 text-xs text-[#94a3b8]">
            Export a versioned JSON archive containing your items, habits, tracks, lessons, preferences, and deletion history.
          </p>
        </div>

        <label className="flex items-start gap-2.5 text-xs text-[#cbd5e1] cursor-pointer">
          <input
            type="checkbox"
            checked={includeApiKeyExport}
            onChange={(e) => setIncludeApiKeyExport(e.target.checked)}
            className="mt-0.5 rounded border-[#475569] bg-[#0f172a] accent-[#6366f1]"
          />
          <span>
            Include Gemini API key in exported file
            {includeApiKeyExport && (
              <span className="block mt-1 text-amber-400">
                Warning: anyone with access to the exported JSON file will be able to read your API key.
              </span>
            )}
          </span>
        </label>

        <div className="flex flex-wrap gap-2.5">
          <Button size="sm" onClick={handleExport}>
            <Download className="h-4 w-4" />
            <span>Export JSON Backup</span>
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => restoreFileRef.current?.click()}
          >
            <Upload className="h-4 w-4" />
            <span>Restore JSON Backup</span>
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => mergeFileRef.current?.click()}
          >
            <GitMerge className="h-4 w-4" />
            <span>Merge JSON Backup</span>
          </Button>
        </div>

        <input
          ref={restoreFileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => void handleFileSelect(e, 'restore')}
        />
        <input
          ref={mergeFileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => void handleFileSelect(e, 'merge')}
        />

        {backupMessage && (
          <p
            className={`rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed ${
              backupMessage.tone === 'success'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
            }`}
          >
            {backupMessage.text}
          </p>
        )}

        <p className="text-[11px] text-[#64748b] leading-relaxed">
          Merge resolves conflicts using timestamps and deletion tombstones, preserving your local API key if omitted. Older v1 backups remain importable but cannot establish historical deletions or edits.
        </p>
      </Card>

      {/* Danger Zone */}
      <Card className="p-5 sm:p-6 border-rose-500/30 bg-rose-500/[0.04] space-y-3">
        <div className="flex items-start gap-2.5">
          <ShieldAlert className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-base font-semibold text-rose-200">Danger Zone</h2>
            <p className="mt-1 text-xs text-[#cbd5e1]/80 leading-relaxed">
              Permanently erase all tasks, habits, learning tracks, lessons, drafts, and preferences stored in this browser.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2.5 pt-1">
          <Button size="sm" variant="secondary" onClick={handleExport}>
            <Download className="h-4 w-4" />
            <span>Back up first</span>
          </Button>
          <Button size="sm" variant="danger" onClick={() => setWipeOpen(true)}>
            <Trash2 className="h-4 w-4" />
            <span>Erase all local data</span>
          </Button>
        </div>
      </Card>

      {/* Confirm dialogs */}
      <ConfirmDialog
        open={Boolean(pendingRestore)}
        onClose={() => setPendingRestore(null)}
        onConfirm={handleConfirmRestore}
        title="Replace all local data?"
        description={
          pendingRestore
            ? `This will replace your current database with ${pendingRestore.items.length} items, ${pendingRestore.habits.length} habits, and ${pendingRestore.tracks.length} tracks in one transaction. Your saved API key is kept if the backup omits it.`
            : ''
        }
        confirmLabel="Restore & replace"
        destructive
        busy={busy}
      />

      <ConfirmDialog
        open={Boolean(pendingMerge)}
        onClose={() => setPendingMerge(null)}
        onConfirm={handleConfirmMerge}
        title="Merge backup into local data?"
        description={
          pendingMerge
            ? `This merges ${pendingMerge.items.length} items, ${pendingMerge.habits.length} habits, and ${pendingMerge.tracks.length} tracks using timestamps and deletion tombstones.`
            : ''
        }
        confirmLabel="Merge backup"
        busy={busy}
      />

      <ConfirmDialog
        open={wipeOpen}
        onClose={() => setWipeOpen(false)}
        onConfirm={handleWipeConfirmed}
        title="Erase all Ascend data?"
        description="Every task, habit, streak, learning track, lesson, draft, tombstone, and saved API key in this browser will be deleted permanently. Make sure you exported a backup first."
        confirmLabel="Yes, erase everything"
        destructive
        busy={busy}
      />
    </div>
  );
};
