import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { AppSettings, PlanItem } from '@/types/models';
import { getCurrentHHMM, getTodayStr, timeToMinutes } from './dates';
import { playSound } from './sound';

const TRIGGER_STORAGE_KEY = 'ascend_notification_triggers_v1';

function getTriggeredSet(): Record<string, string> {
  try {
    const raw = localStorage.getItem(TRIGGER_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, string>;
  } catch {
    return {};
  }
}

function markTriggered(key: string, date: string) {
  try {
    const current = getTriggeredSet();
    // Prune older dates
    const next: Record<string, string> = {};
    for (const [k, d] of Object.entries(current)) {
      if (d === date) next[k] = d;
    }
    next[key] = date;
    localStorage.setItem(TRIGGER_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
}

export function isNativeAndroid(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export type PermissionStateLabel = 'granted' | 'denied' | 'default' | 'unsupported';

export async function getNotificationPermissionStatus(): Promise<PermissionStateLabel> {
  if (isNativeAndroid()) {
    try {
      const res = await LocalNotifications.checkPermissions();
      if (res.display === 'granted') return 'granted';
      if (res.display === 'denied') return 'denied';
      return 'default';
    } catch {
      return 'unsupported';
    }
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission as PermissionStateLabel;
}

export async function requestNotificationPermission(): Promise<PermissionStateLabel> {
  if (isNativeAndroid()) {
    try {
      const res = await LocalNotifications.requestPermissions();
      if (res.display === 'granted') return 'granted';
      if (res.display === 'denied') return 'denied';
      return 'default';
    } catch {
      return 'unsupported';
    }
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    const result = await Notification.requestPermission();
    return result as PermissionStateLabel;
  } catch {
    return 'denied';
  }
}

function showBrowserNotification(title: string, body: string, dialogTarget?: 'plan' | 'review') {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    const notif = new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
      tag: dialogTarget ? `ascend-${dialogTarget}` : undefined,
    });
    notif.onclick = () => {
      window.focus();
      if (dialogTarget) {
        window.location.assign(`/today?dialog=${dialogTarget}`);
      } else {
        window.location.assign('/today');
      }
      notif.close();
    };
  } catch {
    // ignore environments where direct Notification constructor is blocked
  }
}

/**
 * Checks due task reminders (15 and 5 minutes prior) and daily Plan/Review prompts.
 * Deduplicates triggers across refreshes for the current local date.
 */
export function evaluateForegroundReminders(
  items: PlanItem[],
  settings: AppSettings,
  onOpenDialog: (dialog: 'plan' | 'review') => void
) {
  const today = getTodayStr();
  const nowHHMM = getCurrentHHMM();
  const nowMins = timeToMinutes(nowHHMM);
  const triggered = getTriggeredSet();

  // 1. Task reminders (15 and 5 min before start)
  if (settings.notifications_enabled) {
    const todayPending = items.filter(
      (i) => i.planned_date === today && i.status === 'pending' && i.scheduled_time
    );
    for (const item of todayPending) {
      const startMins = timeToMinutes(item.scheduled_time);
      const diff = startMins - nowMins;
      for (const offset of [15, 5]) {
        const key = `task:${item.id}:${offset}:${item.scheduled_time}`;
        if (diff <= offset && diff > offset - 2 && triggered[key] !== today) {
          markTriggered(key, today);
          playSound('reminder');
          showBrowserNotification(
            `Starting in ${offset} min`,
            `${item.title} (${item.category})`
          );
        }
      }
    }
  }

  // 2. Daily Plan Tomorrow & Bedtime Review dialogs (once per day when app is visible)
  if (document.visibilityState === 'visible') {
    const planMins = timeToMinutes(settings.planning_time);
    const reviewMins = timeToMinutes(settings.bedtime_summary_time);

    const planKey = `daily:plan:${today}`;
    if (nowMins >= planMins && nowMins < planMins + 10 && triggered[planKey] !== today) {
      markTriggered(planKey, today);
      playSound('reminder');
      if (settings.notifications_enabled) {
        showBrowserNotification('Time to plan tomorrow', 'Set up your top priorities for tomorrow.', 'plan');
      }
      onOpenDialog('plan');
    }

    const reviewKey = `daily:review:${today}`;
    if (nowMins >= reviewMins && nowMins < reviewMins + 10 && triggered[reviewKey] !== today) {
      markTriggered(reviewKey, today);
      playSound('reminder');
      if (settings.notifications_enabled) {
        showBrowserNotification('Time for your daily review', 'Reflect on today before winding down.', 'review');
      }
      onOpenDialog('review');
    }
  }
}

/**
 * Syncs native Android local notifications from current records.
 * Safely no-ops on web. Falls back to inexact alarms if exact alarms are unavailable.
 */
export async function syncNativeAndroidNotifications(
  items: PlanItem[],
  settings: AppSettings
): Promise<{ scheduled: number; mode: 'native' | 'web' | 'error'; message?: string }> {
  if (!isNativeAndroid()) {
    return { scheduled: 0, mode: 'web' };
  }

  try {
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') {
      return { scheduled: 0, mode: 'error', message: 'Notification permission not granted.' };
    }

    // Cancel obsolete scheduled notifications first
    const pending = await LocalNotifications.getPending();
    if (pending.notifications.length > 0) {
      await LocalNotifications.cancel({
        notifications: pending.notifications.map((n) => ({ id: n.id })),
      });
    }

    if (!settings.notifications_enabled) {
      return { scheduled: 0, mode: 'native' };
    }

    const now = Date.now();
    const notifications: Array<{
      id: number;
      title: string;
      body: string;
      schedule: { at: Date; allowWhileIdle?: boolean };
      extra?: Record<string, string>;
    }> = [];

    let nextId = 1000;
    const today = getTodayStr();
    const pendingItems = items.filter((i) => i.status === 'pending' && i.planned_date >= today);

    for (const item of pendingItems.slice(0, 25)) {
      const [y, m, d] = item.planned_date.split('-').map(Number);
      const [hh, mm] = item.scheduled_time.split(':').map(Number);
      const startDate = new Date(y, m - 1, d, hh, mm, 0, 0);

      for (const offsetMin of [15, 5]) {
        const at = new Date(startDate.getTime() - offsetMin * 60_000);
        if (at.getTime() > now + 5_000) {
          notifications.push({
            id: nextId++,
            title: `In ${offsetMin} min: ${item.title}`,
            body: `${item.category} · scheduled for ${item.scheduled_time}`,
            schedule: { at, allowWhileIdle: true },
            extra: { route: '/today' },
          });
        }
      }
    }

    // Daily Plan and Review notifications for today (if upcoming)
    const scheduleDaily = (timeStr: string, id: number, title: string, body: string, dialog: 'plan' | 'review') => {
      const [hh, mm] = timeStr.split(':').map(Number);
      const target = new Date();
      target.setHours(hh, mm, 0, 0);
      if (target.getTime() <= now + 5_000) {
        target.setDate(target.getDate() + 1);
      }
      notifications.push({
        id,
        title,
        body,
        schedule: { at: target, allowWhileIdle: true },
        extra: { route: `/today?dialog=${dialog}` },
      });
    };

    scheduleDaily(
      settings.planning_time,
      9001,
      'Plan Tomorrow',
      'Take 2 minutes to set up tomorrow\'s priorities.',
      'plan'
    );
    scheduleDaily(
      settings.bedtime_summary_time,
      9002,
      'Bedtime Daily Review',
      'Reflect on your progress and wind down cleanly.',
      'review'
    );

    if (notifications.length > 0) {
      try {
        await LocalNotifications.schedule({ notifications });
      } catch {
        // Fallback without allowWhileIdle (inexact alarms)
        await LocalNotifications.schedule({
          notifications: notifications.map((n) => ({
            ...n,
            schedule: { at: n.schedule.at },
          })),
        });
      }
    }

    return { scheduled: notifications.length, mode: 'native' };
  } catch (err) {
    return {
      scheduled: 0,
      mode: 'error',
      message: err instanceof Error ? err.message : 'Failed to schedule native notifications.',
    };
  }
}

export function attachNativeNotificationListener(onRoute: (route: string) => void): () => void {
  if (!isNativeAndroid()) return () => {};
  let handle: { remove: () => Promise<void> } | null = null;
  void LocalNotifications.addListener('localNotificationActionPerformed', (action) => {
    const route = (action.notification.extra as { route?: string } | undefined)?.route;
    if (route) onRoute(route);
  }).then((h) => {
    handle = h;
  });
  return () => {
    if (handle) void handle.remove();
  };
}
