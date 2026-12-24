import Dexie, { type Table } from 'dexie';
import type {
  AppSettings,
  DeletionTombstone,
  Habit,
  PlanItem,
  PlanningDraft,
  TaskCategory,
  TombstoneTable,
  Track,
  TrackItem,
  UserProfile,
} from '@/types/models';
import {
  deriveRoutineTimes,
  getLast7Days,
  getLocalTimezone,
  getPreviousDateStr,
  getTodayStr,
  getTomorrowStr,
  getYesterdayStr,
  nowIso,
} from '@/lib/dates';
import { setSoundMuted } from '@/lib/sound';

export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export class AscendDB extends Dexie {
  users!: Table<UserProfile, string>;
  items!: Table<PlanItem, string>;
  habits!: Table<Habit, string>;
  tracks!: Table<Track, string>;
  track_items!: Table<TrackItem, string>;
  settings!: Table<AppSettings, string>;
  tombstones!: Table<DeletionTombstone, string>;
  drafts!: Table<PlanningDraft, string>;

  constructor() {
    super('ascend_local_db');
    this.version(1).stores({
      users: 'id',
      items: 'id, user_id, planned_date, status, type, goal_id, habit_id, track_id, order_index, updated_at',
      habits: 'id, user_id, status, updated_at',
      tracks: 'id, user_id, status, created_at, updated_at',
      track_items: 'id, track_id, order_index, is_completed, updated_at',
      settings: 'id, user_id, updated_at',
      tombstones: 'id, table, record_id, deleted_at',
      drafts: 'target_date, updated_at',
    });
  }
}

export const db = new AscendDB();

const DEFAULT_USER_ID = 'local-user';

export const CORE_HABITS: Array<{
  id: string;
  title: string;
  category: TaskCategory;
  scheduled_time: string;
}> = [
  {
    id: 'core-habit-drink-water',
    title: 'Drink Water',
    category: 'General',
    scheduled_time: '08:00',
  },
  {
    id: 'core-habit-movement',
    title: '20-Min Movement',
    category: 'Workout',
    scheduled_time: '17:30',
  },
  {
    id: 'core-habit-read',
    title: 'Read 10 Pages',
    category: 'Study',
    scheduled_time: '20:30',
  },
];

async function recordTombstone(table: TombstoneTable, recordId: string) {
  await db.tombstones.put({
    id: generateId(),
    table,
    record_id: recordId,
    deleted_at: nowIso(),
  });
}

export async function ensureDefaults(): Promise<AppSettings> {
  const tz = getLocalTimezone();
  const ts = nowIso();

  let user = await db.users.get(DEFAULT_USER_ID);
  if (!user) {
    user = {
      id: DEFAULT_USER_ID,
      timezone: tz,
      created_at: ts,
      updated_at: ts,
    };
    await db.users.put(user);
  } else if (user.timezone !== tz) {
    await db.users.update(DEFAULT_USER_ID, { timezone: tz, updated_at: ts });
  }

  let settings = await db.settings.get('default');
  if (!settings) {
    const derived = deriveRoutineTimes('23:00');
    settings = {
      id: 'default',
      user_id: DEFAULT_USER_ID,
      timezone: tz,
      wake_time: '07:00',
      sleep_time: '23:00',
      planning_time: derived.planning_time,
      bedtime_summary_time: derived.bedtime_summary_time,
      gemini_api_key: '',
      sound_muted: false,
      notifications_enabled: false,
      last_scheduler_date: null,
      last_scheduler_tz: null,
      updated_at: ts,
    };
    await db.settings.put(settings);
  } else if (settings.timezone !== tz) {
    await db.settings.update('default', { timezone: tz, updated_at: ts });
    settings = { ...settings, timezone: tz };
  }

  // Ensure hard-coded core daily habits always exist and remain active
  for (const core of CORE_HABITS) {
    const existing = await db.habits.get(core.id);
    if (!existing) {
      await db.habits.put({
        id: core.id,
        user_id: DEFAULT_USER_ID,
        title: core.title,
        category: core.category,
        scheduled_time: core.scheduled_time,
        status: 'active',
        current_streak: 0,
        longest_streak: 0,
        last_completed_date: null,
        is_core: true,
        created_at: ts,
        updated_at: ts,
      });
    } else if (!existing.is_core || existing.status !== 'active') {
      await db.habits.update(core.id, {
        is_core: true,
        status: 'active',
        title: core.title,
        category: core.category,
        scheduled_time: core.scheduled_time,
        updated_at: ts,
      });
    }
  }

  setSoundMuted(Boolean(settings.sound_muted));
  return settings;
}

export async function updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const current = await ensureDefaults();
  const nextSleep = patch.sleep_time ?? current.sleep_time;
  const derived = deriveRoutineTimes(nextSleep);
  const next: AppSettings = {
    ...current,
    ...patch,
    id: 'default',
    planning_time: derived.planning_time,
    bedtime_summary_time: derived.bedtime_summary_time,
    updated_at: nowIso(),
  };
  await db.settings.put(next);
  setSoundMuted(Boolean(next.sound_muted));
  return next;
}

/**
 * Automatically creates one routine instance per active habit for today and tomorrow.
 * Prevents duplicates, skips paused habits, and handles midnight / timezone rollovers.
 */
export async function runHabitScheduler(): Promise<number> {
  const settings = await ensureDefaults();
  const today = getTodayStr();
  const tomorrow = getTomorrowStr();
  const tz = getLocalTimezone();
  let created = 0;

  await db.transaction('rw', [db.habits, db.items, db.settings], async () => {
    const activeHabits = await db.habits.where('status').equals('active').toArray();
    const targetDates = [today, tomorrow];
    const ts = nowIso();

    for (const date of targetDates) {
      const existingForDate = await db.items.where('planned_date').equals(date).toArray();
      let maxOrder = existingForDate.reduce((m, i) => Math.max(m, i.order_index ?? 0), -1);

      for (const habit of activeHabits) {
        const exists = existingForDate.some(
          (item) =>
            item.type === 'routine' &&
            (item.habit_id === habit.id || item.goal_id === habit.id)
        );
        if (!exists) {
          maxOrder += 1;
          const item: PlanItem = {
            id: generateId(),
            user_id: habit.user_id || DEFAULT_USER_ID,
            title: habit.title,
            category: habit.category || 'General',
            type: 'routine',
            status: 'pending',
            scheduled_time: habit.scheduled_time || '08:00',
            duration_min: 15,
            planned_date: date,
            completed_date: null,
            goal_id: habit.id,
            habit_id: habit.id,
            track_id: null,
            is_core: Boolean(habit.is_core),
            order_index: maxOrder,
            created_at: ts,
            updated_at: ts,
          };
          await db.items.put(item);
          existingForDate.push(item);
          created += 1;
        }
      }
    }

    if (settings.last_scheduler_date !== today || settings.last_scheduler_tz !== tz) {
      await db.settings.update('default', {
        last_scheduler_date: today,
        last_scheduler_tz: tz,
        timezone: tz,
        updated_at: ts,
      });
    }
  });

  return created;
}

export async function addPlanItem(input: {
  title: string;
  category: TaskCategory | string;
  scheduled_time: string;
  duration_min?: number;
  planned_date?: string;
  type?: PlanItem['type'];
  goal_id?: string | null;
  track_id?: string | null;
  habit_id?: string | null;
}): Promise<PlanItem> {
  const settings = await ensureDefaults();
  const date = input.planned_date || getTodayStr();
  const existing = await db.items.where('planned_date').equals(date).toArray();
  const maxOrder = existing.reduce((m, i) => Math.max(m, i.order_index ?? 0), -1);
  const ts = nowIso();

  const item: PlanItem = {
    id: generateId(),
    user_id: settings.user_id,
    title: input.title.trim(),
    category: input.category,
    type: input.type || 'task',
    status: 'pending',
    scheduled_time: input.scheduled_time,
    duration_min: input.duration_min ?? 30,
    planned_date: date,
    completed_date: null,
    goal_id: input.goal_id ?? null,
    track_id: input.track_id ?? null,
    habit_id: input.habit_id ?? null,
    order_index: maxOrder + 1,
    created_at: ts,
    updated_at: ts,
  };
  await db.items.put(item);
  return item;
}

export async function updatePlanItem(id: string, patch: Partial<PlanItem>): Promise<void> {
  await db.items.update(id, { ...patch, updated_at: nowIso() });
}

export async function deletePlanItem(id: string): Promise<void> {
  await db.transaction('rw', [db.items, db.tombstones], async () => {
    const existing = await db.items.get(id);
    if (existing?.is_core) return;
    await db.items.delete(id);
    await recordTombstone('items', id);
  });
}

export async function reorderPendingItems(orderedIds: string[]): Promise<void> {
  const ts = nowIso();
  await db.transaction('rw', db.items, async () => {
    for (let i = 0; i < orderedIds.length; i++) {
      await db.items.update(orderedIds[i], { order_index: i, updated_at: ts });
    }
  });
}

export interface ToggleCompletionResult {
  completed: boolean;
  nextLesson?: TrackItem | null;
  track?: Track | null;
}

/**
 * Completes or undoes a PlanItem.
 * - For routines: updates habit streak using yesterday's date & personal best; undoes consistently.
 * - For linked track lessons: marks track_item complete, checks if whole track is complete,
 *   and returns the next unfinished lesson for follow-up dialog.
 */
export async function toggleItemCompletion(itemId: string): Promise<ToggleCompletionResult> {
  const today = getTodayStr();
  const ts = nowIso();
  let result: ToggleCompletionResult = { completed: false };

  await db.transaction('rw', [db.items, db.habits, db.tracks, db.track_items], async () => {
    const item = await db.items.get(itemId);
    if (!item) return;

    const markingDone = item.status !== 'done';
    const completionDate = today;

    await db.items.update(item.id, {
      status: markingDone ? 'done' : 'pending',
      completed_date: markingDone ? completionDate : null,
      updated_at: ts,
    });

    // 1. Handle routine -> habit streak sync
    if (item.type === 'routine') {
      const habitId = item.habit_id || item.goal_id;
      if (habitId) {
        const habit = await db.habits.get(habitId);
        if (habit) {
          if (markingDone) {
            if (habit.last_completed_date !== completionDate) {
              const yesterday = getPreviousDateStr(completionDate);
              const nextStreak =
                habit.last_completed_date === yesterday ? habit.current_streak + 1 : 1;
              const nextLongest = Math.max(habit.longest_streak, nextStreak);
              await db.habits.update(habit.id, {
                previous_last_completed_date: habit.last_completed_date ?? null,
                previous_current_streak: habit.current_streak,
                previous_longest_streak: habit.longest_streak,
                current_streak: nextStreak,
                longest_streak: nextLongest,
                last_completed_date: completionDate,
                updated_at: ts,
              });
            }
          } else {
            // Undo completion consistently
            if (habit.last_completed_date === (item.completed_date || today)) {
              const prevStreak = habit.previous_current_streak ?? Math.max(0, habit.current_streak - 1);
              const prevLongest = habit.previous_longest_streak ?? habit.longest_streak;
              const prevDate = habit.previous_last_completed_date ?? null;
              await db.habits.update(habit.id, {
                current_streak: prevStreak,
                longest_streak: prevLongest,
                last_completed_date: prevDate,
                previous_current_streak: null,
                previous_longest_streak: null,
                previous_last_completed_date: null,
                updated_at: ts,
              });
            }
          }
        }
      }
    }

    // 2. Handle linked learning track lesson
    if (item.goal_id && item.type !== 'routine') {
      const lesson = await db.track_items.get(item.goal_id);
      if (lesson) {
        await db.track_items.update(lesson.id, {
          is_completed: markingDone,
          completed_date: markingDone ? completionDate : null,
          updated_at: ts,
        });

        const track = await db.tracks.get(lesson.track_id);
        if (track) {
          const allLessons = await db.track_items
            .where('track_id')
            .equals(track.id)
            .sortBy('order_index');

          const refreshed = allLessons.map((l) =>
            l.id === lesson.id ? { ...l, is_completed: markingDone } : l
          );
          const allDone = refreshed.length > 0 && refreshed.every((l) => l.is_completed);

          if (allDone && track.status !== 'completed') {
            await db.tracks.update(track.id, { status: 'completed', updated_at: ts });
          } else if (!allDone && track.status === 'completed') {
            await db.tracks.update(track.id, { status: 'active', updated_at: ts });
          }

          if (markingDone) {
            const nextLesson = refreshed.find((l) => !l.is_completed) || null;
            result = { completed: true, nextLesson, track };
            return;
          }
        }
      }
    }

    result = { completed: markingDone };
  });

  return result;
}

/**
 * Shared habit completion toggle used from the Habits screen.
 */
export async function toggleHabitDoneToday(habitId: string): Promise<boolean> {
  const today = getTodayStr();
  await runHabitScheduler();
  const todayItems = await db.items.where('planned_date').equals(today).toArray();
  const routineItem = todayItems.find(
    (item) => item.type === 'routine' && (item.habit_id === habitId || item.goal_id === habitId)
  );
  if (!routineItem) return false;
  const res = await toggleItemCompletion(routineItem.id);
  return res.completed;
}

export async function createHabit(input: {
  title: string;
  category?: TaskCategory | string;
  scheduled_time?: string | null;
}): Promise<Habit> {
  const settings = await ensureDefaults();
  const ts = nowIso();
  const habit: Habit = {
    id: generateId(),
    user_id: settings.user_id,
    title: input.title.trim(),
    category: input.category || 'General',
    scheduled_time: input.scheduled_time || null,
    status: 'active',
    current_streak: 0,
    longest_streak: 0,
    last_completed_date: null,
    created_at: ts,
    updated_at: ts,
  };
  await db.habits.put(habit);
  await runHabitScheduler();
  return habit;
}

export async function setHabitStatus(habitId: string, status: 'active' | 'paused'): Promise<void> {
  const existing = await db.habits.get(habitId);
  if (existing?.is_core) return;
  const tomorrow = getTomorrowStr();
  const ts = nowIso();
  await db.transaction('rw', [db.habits, db.items, db.tombstones], async () => {
    await db.habits.update(habitId, { status, updated_at: ts });
    if (status === 'paused') {
      // Remove future generated pending routine instances
      const futureItems = await db.items
        .filter(
          (i) =>
            i.type === 'routine' &&
            (i.habit_id === habitId || i.goal_id === habitId) &&
            i.status === 'pending' &&
            i.planned_date >= tomorrow
        )
        .toArray();
      for (const f of futureItems) {
        await db.items.delete(f.id);
        await recordTombstone('items', f.id);
      }
    }
  });
  if (status === 'active') {
    await runHabitScheduler();
  }
}

export async function deleteHabit(habitId: string): Promise<void> {
  const existing = await db.habits.get(habitId);
  if (existing?.is_core) return;
  const today = getTodayStr();
  await db.transaction('rw', [db.habits, db.items, db.tombstones], async () => {
    await db.habits.delete(habitId);
    await recordTombstone('habits', habitId);

    // Remove pending today/future routine instances
    const toRemove = await db.items
      .filter(
        (i) =>
          i.type === 'routine' &&
          (i.habit_id === habitId || i.goal_id === habitId) &&
          i.status === 'pending' &&
          i.planned_date >= today
      )
      .toArray();
    for (const item of toRemove) {
      await db.items.delete(item.id);
      await recordTombstone('items', item.id);
    }
  });
}

export async function createTrack(input: {
  title: string;
  description?: string;
  lessons: string[];
}): Promise<Track> {
  const settings = await ensureDefaults();
  const ts = nowIso();
  const track: Track = {
    id: generateId(),
    user_id: settings.user_id,
    title: input.title.trim(),
    description: (input.description || '').trim(),
    status: 'active',
    created_at: ts,
    updated_at: ts,
  };

  await db.transaction('rw', [db.tracks, db.track_items], async () => {
    await db.tracks.put(track);
    const cleaned = input.lessons.map((l) => l.trim()).filter(Boolean);
    for (let i = 0; i < cleaned.length; i++) {
      const lesson: TrackItem = {
        id: generateId(),
        track_id: track.id,
        title: cleaned[i],
        order_index: i,
        is_completed: false,
        completed_date: null,
        created_at: ts,
        updated_at: ts,
      };
      await db.track_items.put(lesson);
    }
  });

  return track;
}

export async function updateTrackWithLessons(input: {
  id: string;
  title: string;
  description: string;
  lessons: Array<{ id?: string; title: string; is_completed: boolean; completed_date?: string | null }>;
}): Promise<void> {
  const ts = nowIso();
  await db.transaction('rw', [db.tracks, db.track_items, db.tombstones], async () => {
    const existingLessons = await db.track_items.where('track_id').equals(input.id).toArray();
    const keepIds = new Set(input.lessons.map((l) => l.id).filter(Boolean) as string[]);

    for (const old of existingLessons) {
      if (!keepIds.has(old.id)) {
        await db.track_items.delete(old.id);
        await recordTombstone('track_items', old.id);
      }
    }

    const cleaned = input.lessons.filter((l) => l.title.trim().length > 0);
    for (let i = 0; i < cleaned.length; i++) {
      const l = cleaned[i];
      if (l.id) {
        const prev = existingLessons.find((e) => e.id === l.id);
        await db.track_items.put({
          id: l.id,
          track_id: input.id,
          title: l.title.trim(),
          order_index: i,
          is_completed: l.is_completed,
          completed_date: l.is_completed ? l.completed_date || prev?.completed_date || getTodayStr() : null,
          created_at: prev?.created_at || ts,
          updated_at: ts,
        });
      } else {
        await db.track_items.put({
          id: generateId(),
          track_id: input.id,
          title: l.title.trim(),
          order_index: i,
          is_completed: l.is_completed,
          completed_date: l.is_completed ? getTodayStr() : null,
          created_at: ts,
          updated_at: ts,
        });
      }
    }

    const allDone = cleaned.length > 0 && cleaned.every((l) => l.is_completed);
    const track = await db.tracks.get(input.id);
    if (track) {
      const nextStatus = allDone ? 'completed' : track.status === 'completed' ? 'active' : track.status;
      await db.tracks.update(input.id, {
        title: input.title.trim(),
        description: input.description.trim(),
        status: nextStatus,
        updated_at: ts,
      });
    }
  });
}

export async function setTrackStatus(trackId: string, status: Track['status']): Promise<void> {
  await db.tracks.update(trackId, { status, updated_at: nowIso() });
}

export async function deleteTrack(trackId: string): Promise<void> {
  await db.transaction('rw', [db.tracks, db.track_items, db.tombstones], async () => {
    const lessons = await db.track_items.where('track_id').equals(trackId).toArray();
    for (const l of lessons) {
      await db.track_items.delete(l.id);
      await recordTombstone('track_items', l.id);
    }
    await db.tracks.delete(trackId);
    await recordTombstone('tracks', trackId);
  });
}

export async function sendLessonToToday(
  lesson: TrackItem,
  trackTitle?: string
): Promise<{ status: 'added' | 'duplicate'; item?: PlanItem }> {
  const today = getTodayStr();
  const existingToday = await db.items
    .filter((i) => i.goal_id === lesson.id && i.status === 'pending' && i.planned_date >= today)
    .toArray();

  if (existingToday.length > 0) {
    return { status: 'duplicate', item: existingToday[0] };
  }

  const label = trackTitle ? `${lesson.title} — ${trackTitle}` : lesson.title;
  const item = await addPlanItem({
    title: label,
    category: 'Study',
    scheduled_time: '09:00',
    duration_min: 45,
    planned_date: today,
    type: 'goal',
    goal_id: lesson.id,
    track_id: lesson.track_id,
  });

  return { status: 'added', item };
}

export async function saveDraft(targetDate: string, entries: PlanningDraft['entries']): Promise<void> {
  await db.drafts.put({
    target_date: targetDate,
    entries,
    updated_at: nowIso(),
  });
}

export async function clearDraft(targetDate: string): Promise<void> {
  await db.drafts.delete(targetDate);
}

export async function commitTomorrowDraft(
  targetDate: string,
  entries: PlanningDraft['entries']
): Promise<number> {
  const settings = await ensureDefaults();
  const ts = nowIso();
  await db.transaction('rw', [db.items, db.drafts], async () => {
    const existing = await db.items.where('planned_date').equals(targetDate).toArray();
    let maxOrder = existing.reduce((m, i) => Math.max(m, i.order_index ?? 0), -1);

    for (const entry of entries) {
      if (entry.goal_id) {
        const dup = existing.some((i) => i.goal_id === entry.goal_id && i.status === 'pending');
        if (dup) continue;
      }
      maxOrder += 1;
      const item: PlanItem = {
        id: generateId(),
        user_id: settings.user_id,
        title: entry.title.trim(),
        category: entry.category,
        type: entry.goal_id ? 'goal' : 'task',
        status: 'pending',
        scheduled_time: entry.scheduled_time,
        duration_min: entry.duration_min || 30,
        planned_date: targetDate,
        completed_date: null,
        goal_id: entry.goal_id ?? null,
        track_id: entry.track_id ?? null,
        habit_id: null,
        order_index: maxOrder,
        created_at: ts,
        updated_at: ts,
      };
      await db.items.put(item);
      existing.push(item);
    }

    await db.drafts.delete(targetDate);
  });

  return entries.length;
}

export async function wipeAllLocalData(): Promise<void> {
  await db.transaction(
    'rw',
    [db.users, db.items, db.habits, db.tracks, db.track_items, db.settings, db.tombstones, db.drafts],
    async () => {
      await Promise.all([
        db.users.clear(),
        db.items.clear(),
        db.habits.clear(),
        db.tracks.clear(),
        db.track_items.clear(),
        db.settings.clear(),
        db.tombstones.clear(),
        db.drafts.clear(),
      ]);
    }
  );
  await ensureDefaults();
}

export function isDemoId(id: string): boolean {
  return id.startsWith('demo-');
}

export async function isDemoDataPresent(): Promise<boolean> {
  const [demoItem, demoHabit, demoTrack] = await Promise.all([
    db.items.filter((i) => isDemoId(i.id)).first(),
    db.habits.filter((h) => isDemoId(h.id)).first(),
    db.tracks.filter((t) => isDemoId(t.id)).first(),
  ]);
  return Boolean(demoItem || demoHabit || demoTrack);
}

/**
 * Loads realistic sample tasks, streaks, a learning track, tomorrow's plan,
 * and 7 days of completion history for demos and competitions.
 */
export async function loadDemoData(): Promise<void> {
  const settings = await ensureDefaults();
  const today = getTodayStr();
  const tomorrow = getTomorrowStr();
  const yesterday = getYesterdayStr();
  const last7 = getLast7Days();
  const ts = nowIso();

  await db.transaction(
    'rw',
    [db.items, db.habits, db.tracks, db.track_items],
    async () => {
      // Remove any prior demo records first so loading is idempotent
      const [oldItems, oldHabits, oldTracks, oldLessons] = await Promise.all([
        db.items.filter((i) => isDemoId(i.id)).primaryKeys(),
        db.habits.filter((h) => isDemoId(h.id)).primaryKeys(),
        db.tracks.filter((t) => isDemoId(t.id)).primaryKeys(),
        db.track_items.filter((l) => isDemoId(l.id)).primaryKeys(),
      ]);
      await Promise.all([
        oldItems.length ? db.items.bulkDelete(oldItems) : Promise.resolve(),
        oldHabits.length ? db.habits.bulkDelete(oldHabits) : Promise.resolve(),
        oldTracks.length ? db.tracks.bulkDelete(oldTracks) : Promise.resolve(),
        oldLessons.length ? db.track_items.bulkDelete(oldLessons) : Promise.resolve(),
      ]);

      // 1. Add one realistic custom habit alongside the 3 locked core habits
      const demoHabit: Habit = {
        id: 'demo-habit-journal',
        user_id: settings.user_id,
        title: 'Evening Journal',
        category: 'General',
        scheduled_time: '21:30',
        status: 'active',
        current_streak: 6,
        longest_streak: 9,
        last_completed_date: yesterday,
        created_at: ts,
        updated_at: ts,
      };
      await db.habits.put(demoHabit);

      // Give core habits realistic streaks if they haven't been started yet
      const coreStreaks: Record<string, { current: number; longest: number }> = {
        'core-habit-drink-water': { current: 6, longest: 12 },
        'core-habit-movement': { current: 5, longest: 8 },
        'core-habit-read': { current: 4, longest: 7 },
      };
      for (const [id, streak] of Object.entries(coreStreaks)) {
        const h = await db.habits.get(id);
        if (h && h.current_streak === 0 && !h.last_completed_date) {
          await db.habits.update(id, {
            current_streak: streak.current,
            longest_streak: Math.max(h.longest_streak, streak.longest),
            last_completed_date: yesterday,
            updated_at: ts,
          });
        }
      }

      // 2. Sample Learning Track with 5 lessons (2 completed, 3 remaining)
      const trackId = 'demo-track-webdev';
      const demoTrack: Track = {
        id: trackId,
        user_id: settings.user_id,
        title: 'Full-Stack Web Foundations',
        description: 'A focused 5-step sprint from fundamentals to shipping a live web app.',
        status: 'active',
        created_at: ts,
        updated_at: ts,
      };
      await db.tracks.put(demoTrack);

      const lessonTitles = [
        'HTML & Semantic Layout Basics',
        'Modern CSS & Responsive Grids',
        'Build Interactive State & Components',
        'Local Storage & Offline Sync',
        'Deploy, Test & Pitch Live',
      ];
      const lessons: TrackItem[] = lessonTitles.map((title, idx) => ({
        id: `demo-lesson-${idx + 1}`,
        track_id: trackId,
        title,
        order_index: idx,
        is_completed: idx < 2,
        completed_date: idx < 2 ? last7[Math.max(0, 3 + idx)] : null,
        created_at: ts,
        updated_at: ts,
      }));
      await db.track_items.bulkPut(lessons);

      // 3. Today's tasks (3 high-priority pending + 2 completed)
      const todayExisting = await db.items.where('planned_date').equals(today).toArray();
      const baseOrder = todayExisting.reduce((m, i) => Math.max(m, i.order_index ?? 0), -1) + 1;

      const todayItems: PlanItem[] = [
        {
          id: 'demo-item-today-1',
          user_id: settings.user_id,
          title: 'Build Interactive State & Components — Full-Stack Web Foundations',
          category: 'Study',
          type: 'goal',
          status: 'pending',
          scheduled_time: '10:00',
          duration_min: 45,
          planned_date: today,
          completed_date: null,
          goal_id: 'demo-lesson-3',
          track_id: trackId,
          habit_id: null,
          order_index: baseOrder,
          created_at: ts,
          updated_at: ts,
        },
        {
          id: 'demo-item-today-2',
          user_id: settings.user_id,
          title: 'Polish 3-minute pitch script',
          category: 'Personal Branding',
          type: 'task',
          status: 'pending',
          scheduled_time: '13:30',
          duration_min: 25,
          planned_date: today,
          completed_date: null,
          goal_id: null,
          track_id: null,
          habit_id: null,
          order_index: baseOrder + 1,
          created_at: ts,
          updated_at: ts,
        },
        {
          id: 'demo-item-today-3',
          user_id: settings.user_id,
          title: 'Practice live demo walkthrough',
          category: 'General',
          type: 'task',
          status: 'pending',
          scheduled_time: '16:00',
          duration_min: 15,
          planned_date: today,
          completed_date: null,
          goal_id: null,
          track_id: null,
          habit_id: null,
          order_index: baseOrder + 2,
          created_at: ts,
          updated_at: ts,
        },
        {
          id: 'demo-item-today-done-1',
          user_id: settings.user_id,
          title: 'Outline core problem statement',
          category: 'Personal Branding',
          type: 'task',
          status: 'done',
          scheduled_time: '09:00',
          duration_min: 25,
          planned_date: today,
          completed_date: today,
          goal_id: null,
          track_id: null,
          habit_id: null,
          order_index: baseOrder + 3,
          created_at: ts,
          updated_at: ts,
        },
        {
          id: 'demo-item-today-done-2',
          user_id: settings.user_id,
          title: 'Morning mobility stretch',
          category: 'Workout',
          type: 'task',
          status: 'done',
          scheduled_time: '07:30',
          duration_min: 15,
          planned_date: today,
          completed_date: today,
          goal_id: null,
          track_id: null,
          habit_id: null,
          order_index: baseOrder + 4,
          created_at: ts,
          updated_at: ts,
        },
      ];
      await db.items.bulkPut(todayItems);

      // 4. Tomorrow's plan preview
      const tmrwItems: PlanItem[] = [
        {
          id: 'demo-item-tmrw-1',
          user_id: settings.user_id,
          title: 'Record short backup demo video',
          category: 'Personal Branding',
          type: 'task',
          status: 'pending',
          scheduled_time: '10:00',
          duration_min: 30,
          planned_date: tomorrow,
          completed_date: null,
          goal_id: null,
          track_id: null,
          habit_id: null,
          order_index: 50,
          created_at: ts,
          updated_at: ts,
        },
        {
          id: 'demo-item-tmrw-2',
          user_id: settings.user_id,
          title: 'Final QA & offline mode test',
          category: 'Study',
          type: 'task',
          status: 'pending',
          scheduled_time: '14:00',
          duration_min: 45,
          planned_date: tomorrow,
          completed_date: null,
          goal_id: null,
          track_id: null,
          habit_id: null,
          order_index: 51,
          created_at: ts,
          updated_at: ts,
        },
      ];
      await db.items.bulkPut(tmrwItems);

      // 5. Past 6 days completion history for the Analytics 7-day chart
      const histPlan: Array<{ total: number; done: number }> = [
        { total: 4, done: 3 },
        { total: 5, done: 3 },
        { total: 4, done: 4 },
        { total: 5, done: 4 },
        { total: 5, done: 5 },
        { total: 6, done: 5 },
      ];
      const histItems: PlanItem[] = [];
      const pastDays = last7.slice(0, 6);
      const sampleCategories: TaskCategory[] = ['Study', 'Personal Branding', 'Workout', 'General'];
      const sampleTitles = [
        'Drink Water',
        '20-Min Movement',
        'Read 10 Pages',
        'Deep study block',
        'Review project notes',
        'Evening Journal',
      ];
      pastDays.forEach((date, dayIdx) => {
        const cfg = histPlan[dayIdx] || { total: 4, done: 3 };
        for (let i = 0; i < cfg.total; i++) {
          const isDone = i < cfg.done;
          const isRoutine = i < 3 || i === 5;
          histItems.push({
            id: `demo-hist-${dayIdx}-${i}`,
            user_id: settings.user_id,
            title: sampleTitles[i % sampleTitles.length],
            category: sampleCategories[i % sampleCategories.length],
            type: isRoutine ? 'routine' : 'task',
            status: isDone ? 'done' : 'pending',
            scheduled_time: `${String(8 + i * 2).padStart(2, '0')}:00`,
            duration_min: 30,
            planned_date: date,
            completed_date: isDone ? date : null,
            goal_id: null,
            track_id: null,
            habit_id: isRoutine && i < 3 ? CORE_HABITS[i].id : null,
            order_index: i,
            created_at: ts,
            updated_at: ts,
          });
        }
      });
      await db.items.bulkPut(histItems);
    }
  );

  await runHabitScheduler();
}

/**
 * Removes only demo- prefixed records while keeping user-created data, core habits, and API keys intact.
 */
export async function clearDemoData(): Promise<void> {
  const ts = nowIso();
  await db.transaction(
    'rw',
    [db.items, db.habits, db.tracks, db.track_items],
    async () => {
      const [demoItems, demoHabits, demoTracks, demoLessons] = await Promise.all([
        db.items.filter((i) => isDemoId(i.id)).primaryKeys(),
        db.habits.filter((h) => isDemoId(h.id)).primaryKeys(),
        db.tracks.filter((t) => isDemoId(t.id)).primaryKeys(),
        db.track_items.filter((l) => isDemoId(l.id)).primaryKeys(),
      ]);

      await Promise.all([
        demoItems.length ? db.items.bulkDelete(demoItems) : Promise.resolve(),
        demoHabits.length ? db.habits.bulkDelete(demoHabits) : Promise.resolve(),
        demoTracks.length ? db.tracks.bulkDelete(demoTracks) : Promise.resolve(),
        demoLessons.length ? db.track_items.bulkDelete(demoLessons) : Promise.resolve(),
      ]);

      // Reset core habit streaks if no non-demo completed routine items remain for them
      for (const core of CORE_HABITS) {
        const remainingDone = await db.items
          .filter(
            (i) =>
              i.type === 'routine' &&
              (i.habit_id === core.id || i.goal_id === core.id) &&
              i.status === 'done'
          )
          .count();
        if (remainingDone === 0) {
          await db.habits.update(core.id, {
            current_streak: 0,
            longest_streak: 0,
            last_completed_date: null,
            previous_current_streak: null,
            previous_longest_streak: null,
            previous_last_completed_date: null,
            updated_at: ts,
          });
        }
      }
    }
  );
  await runHabitScheduler();
}
