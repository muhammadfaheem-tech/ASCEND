import React, { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, ensureDefaults, runHabitScheduler, toggleItemCompletion } from '@/db';
import type { PlanItem } from '@/types/models';
import {
  attachNativeNotificationListener,
  evaluateForegroundReminders,
  syncNativeAndroidNotifications,
} from '@/lib/notifications';
import { setSoundMuted } from '@/lib/sound';
import { ToastProvider, useToast } from '@/components/ui/ToastProvider';
import { AppShell } from '@/components/layout/AppShell';
import { PlanTomorrowModal } from '@/components/modals/PlanTomorrowModal';
import { DailyReviewModal } from '@/components/modals/DailyReviewModal';
import { AscendAgent } from '@/components/agent/AscendAgent';
import { FocusTimerDock } from '@/components/focus/FocusTimerDock';
import { IntroExperience } from '@/components/intro/IntroExperience';
import { TodayPage } from '@/pages/TodayPage';
import { HabitsPage } from '@/pages/HabitsPage';
import { TracksPage } from '@/pages/TracksPage';
import { AnalyticsPage } from '@/pages/AnalyticsPage';
import { SettingsPage } from '@/pages/SettingsPage';

const AscendRouterContent: React.FC = () => {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [planOpen, setPlanOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [showIntro, setShowIntro] = useState(true);
  const [focusTask, setFocusTask] = useState<PlanItem | null>(null);

  const settings = useLiveQuery(() => db.settings.get('default'), []);
  const allItems = useLiveQuery(() => db.items.toArray(), []);

  useEffect(() => {
    if (settings) {
      setSoundMuted(Boolean(settings.sound_muted));
    }
  }, [settings]);

  // Startup defaults + periodic habit scheduler (handles midnight / timezone changes)
  useEffect(() => {
    let active = true;
    const init = async () => {
      await ensureDefaults();
      if (!active) return;
      await runHabitScheduler();
    };
    void init();

    const intervalId = window.setInterval(() => {
      void runHabitScheduler();
    }, 60_000);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void runHabitScheduler();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      active = false;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const handleOpenDialog = useCallback((dialog: 'plan' | 'review') => {
    if (dialog === 'plan') setPlanOpen(true);
    else setReviewOpen(true);
  }, []);

  const handleCompleteFocusTask = useCallback(
    async (item: PlanItem) => {
      const latest = await db.items.get(item.id);
      if (!latest || latest.status === 'done') return;
      const res = await toggleItemCompletion(item.id);
      if (res.completed) {
        if (res.track && !res.nextLesson) {
          showToast(`Track completed: ${res.track.title}!`, 'success', 3500);
        } else {
          showToast(`Focus complete — "${item.title}" marked done`, 'success', 3500);
        }
      }
    },
    [showToast]
  );

  // Foreground reminders & daily Plan/Review checks (deduplicated per day)
  useEffect(() => {
    if (!settings || !allItems) return;

    const tick = () => {
      evaluateForegroundReminders(allItems, settings, handleOpenDialog);
    };
    const intervalId = window.setInterval(tick, 30_000);
    return () => window.clearInterval(intervalId);
  }, [settings, allItems, handleOpenDialog]);

  // Sync native Android local notifications when records change (safe no-op on web)
  useEffect(() => {
    if (!settings || !allItems) return;
    void syncNativeAndroidNotifications(allItems, settings);
  }, [settings, allItems]);

  // Handle native Android notification taps
  useEffect(() => {
    return attachNativeNotificationListener((route) => {
      navigate(route);
    });
  }, [navigate]);

  return (
    <>
      <AppShell
        soundMuted={Boolean(settings?.sound_muted)}
        onReplayIntro={() => setShowIntro(true)}
      >
        <Routes>
          <Route
            path="/today"
            element={
              <TodayPage
                onOpenPlan={() => setPlanOpen(true)}
                onOpenReview={() => setReviewOpen(true)}
                onStartFocus={(item) => setFocusTask(item)}
                activeFocusTaskId={focusTask?.id ?? null}
              />
            }
          />
          <Route path="/habits" element={<HabitsPage />} />
          <Route path="/tracks" element={<TracksPage />} />
          <Route path="/analytics" element={<AnalyticsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/" element={<Navigate to="/today" replace />} />
          <Route path="*" element={<Navigate to="/today" replace />} />
        </Routes>
      </AppShell>

      <PlanTomorrowModal open={planOpen} onClose={() => setPlanOpen(false)} />
      <DailyReviewModal open={reviewOpen} onClose={() => setReviewOpen(false)} />
      {!showIntro && (
        <FocusTimerDock
          task={focusTask}
          onClose={() => setFocusTask(null)}
          onCompleteTask={handleCompleteFocusTask}
        />
      )}
      {!showIntro && <AscendAgent onOpenModal={handleOpenDialog} />}
      {showIntro && <IntroExperience onEnterApp={() => setShowIntro(false)} />}
    </>
  );
};

export default function App() {
  return (
    <ToastProvider>
      <BrowserRouter>
        <AscendRouterContent />
      </BrowserRouter>
    </ToastProvider>
  );
}
