import {
  addPlanItem,
  createHabit,
  createTrack,
  db,
  deletePlanItem,
  ensureDefaults,
  sendLessonToToday,
  toggleItemCompletion,
} from '@/db';
import { formatTime12h, getTodayStr, getTomorrowStr, isValidTimeStr } from '@/lib/dates';
import { parseQuickAdd } from '@/lib/parser';
import type { Habit, PlanItem, TaskCategory, Track, TrackItem } from '@/types/models';

export type AgentAction =
  | {
      type: 'create_task';
      title?: string;
      category?: string;
      date?: string;
      time?: string;
    }
  | {
      type: 'toggle_item';
      query?: string;
      done?: boolean;
    }
  | {
      type: 'delete_item';
      query?: string;
    }
  | {
      type: 'create_habit';
      title?: string;
      time?: string;
    }
  | {
      type: 'create_track';
      title?: string;
      description?: string;
    }
  | {
      type: 'send_next_lesson';
      trackQuery?: string;
    }
  | {
      type: 'navigate';
      route?: string;
    }
  | {
      type: 'open_modal';
      modal?: string;
    }
  | {
      type: 'none';
    };

export interface AgentRunResult {
  source: 'gemini' | 'local';
  reply: string;
  executedLabels: string[];
}

export interface AgentCallbacks {
  navigate: (route: string) => void;
  openModal: (modal: 'plan' | 'review') => void;
  activeRoute: string;
}

const VALID_ROUTES = new Set(['/today', '/habits', '/tracks', '/analytics', '/settings']);
const VALID_CATEGORIES = new Set<TaskCategory>([
  'Study',
  'Workout',
  'Personal Branding',
  'General',
  'Custom',
]);

function normalizeText(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function findBestItem(items: PlanItem[], query: string, filterStatus?: 'pending' | 'done'): PlanItem | null {
  const q = normalizeText(query);
  if (!q) return null;
  const pool = filterStatus ? items.filter((i) => i.status === filterStatus) : items;

  const exact = pool.find((i) => normalizeText(i.title) === q);
  if (exact) return exact;

  const includes = pool.find((i) => normalizeText(i.title).includes(q));
  if (includes) return includes;

  const words = q.split(' ').filter((w) => w.length > 1);
  if (words.length === 0) return null;

  let best: { item: PlanItem; score: number } | null = null;
  for (const item of pool) {
    const t = normalizeText(item.title);
    const score = words.filter((w) => t.includes(w)).length;
    if (score > 0 && (!best || score > best.score)) {
      best = { item, score };
    }
  }
  return best?.item || null;
}

function parseSingleLocalClause(
  clause: string,
  todayItems: PlanItem[],
  habits: Habit[],
  tracks: Track[],
  lessons: TrackItem[]
): { actions: AgentAction[]; reply: string } {
  const text = clause.trim();
  const lower = text.toLowerCase();

  // 1. Open modals
  if (
    /\b(plan tomorrow|tomorrow('s)? plan|open plan|evening plan|plan modal)\b/.test(lower)
  ) {
    return {
      actions: [{ type: 'open_modal', modal: 'plan' }],
      reply: 'Opening Plan Tomorrow for you.',
    };
  }
  if (/\b(daily review|ai review|bedtime review|open review|goodnight|reflect)\b/.test(lower)) {
    return {
      actions: [{ type: 'open_modal', modal: 'review' }],
      reply: 'Opening your Daily Review.',
    };
  }

  // 2. Navigation commands
  if (/\b(analytics|stats|statistics|progress|chart|report)\b/.test(lower) && /\b(show|open|go|view|see|take me|check)\b/.test(lower)) {
    return {
      actions: [{ type: 'navigate', route: '/analytics' }],
      reply: 'Here is your Analytics view.',
    };
  }
  if (/\b(habits|routines)\b/.test(lower) && /\b(show|open|go|view|see|take me|check)\b/.test(lower)) {
    return {
      actions: [{ type: 'navigate', route: '/habits' }],
      reply: 'Switched to Daily Habits.',
    };
  }
  if (/\b(tracks|courses|learning tracks|syllabus)\b/.test(lower) && /\b(show|open|go|view|see|take me|check)\b/.test(lower) && !/\b(create|new|add)\b/.test(lower)) {
    return {
      actions: [{ type: 'navigate', route: '/tracks' }],
      reply: 'Here are your Learning Tracks.',
    };
  }
  if (/\b(settings|preferences|backup|backups|notifications|api key)\b/.test(lower) && /\b(show|open|go|view|see|take me|check)\b/.test(lower)) {
    return {
      actions: [{ type: 'navigate', route: '/settings' }],
      reply: 'Opening Settings.',
    };
  }
  if (/\b(today|home|dashboard|main screen|my plan)\b/.test(lower) && /\b(show|open|go|view|back|take me)\b/.test(lower)) {
    return {
      actions: [{ type: 'navigate', route: '/today' }],
      reply: 'Back on Today.',
    };
  }

  // 3. Status / Q&A (read-only)
  if (
    /\b(what('s| is) left|pending|remaining|what do i have|summary|how am i doing|my day|status)\b/.test(
      lower
    )
  ) {
    const done = todayItems.filter((i) => i.status === 'done');
    const pending = todayItems.filter((i) => i.status === 'pending');
    if (todayItems.length === 0) {
      return {
        actions: [],
        reply: 'Your day is wide open right now — ask me to add a task or open Plan Tomorrow.',
      };
    }
    const listPreview = pending
      .slice(0, 4)
      .map((i) => i.title)
      .join(', ');
    return {
      actions: [],
      reply:
        pending.length === 0
          ? `You're 100% done today (${done.length}/${todayItems.length})! Awesome consistency.`
          : `You've completed ${done.length}/${todayItems.length} items today. Still pending: ${listPreview}${
              pending.length > 4 ? ` (+${pending.length - 4} more)` : ''
            }.`,
    };
  }

  if (/\b(streak|streaks)\b/.test(lower)) {
    if (habits.length === 0) {
      return { actions: [], reply: 'You have no habits yet. Say "add habit stretch" to start one.' };
    }
    const summary = habits
      .slice(0, 5)
      .map((h) => `${h.title}: ${h.current_streak}d (best ${h.longest_streak}d)`)
      .join(' · ');
    return { actions: [], reply: `Your current streaks — ${summary}.` };
  }

  // 4. Send next lesson
  if (/\b(send|add|queue)\b.*\bnext lesson\b/.test(lower)) {
    const active = tracks.filter((t) => t.status === 'active');
    if (active.length === 0) {
      return {
        actions: [{ type: 'navigate', route: '/tracks' }],
        reply: 'You have no active learning tracks yet. Taking you to Tracks to create one.',
      };
    }
    return {
      actions: [{ type: 'send_next_lesson', trackQuery: active[0].title }],
      reply: `Sending the next lesson from "${active[0].title}" to Today.`,
    };
  }

  // 5. Undo / unmark item
  const undoMatch = /^(?:undo|unmark|uncheck|reopen|mark\s+(?:not\s+done|pending))\s+(?:task\s+|habit\s+)?(.+?)(?:\s+as\s+pending|\s+not\s+done)?$/i.exec(
    text
  );
  if (undoMatch && undoMatch[1]) {
    const q = undoMatch[1].replace(/\b(done|completed|complete)\b/gi, '').trim();
    return {
      actions: [{ type: 'toggle_item', query: q, done: false }],
      reply: `Marking "${q}" back to pending.`,
    };
  }

  // 6. Complete / mark item done
  const markDoneMatch =
    /^(?:mark|complete|finish|check\s*off|tick|did|done\s+with)\s+(?:task\s+|habit\s+)?(.+?)(?:\s+as\s+(?:done|complete|completed|finished)|\s+(?:done|completed|complete))?$/i.exec(
      text
    );
  if (markDoneMatch && markDoneMatch[1]) {
    const q = markDoneMatch[1].replace(/\b(as\s+done|done|completed|complete|finished)\b$/i, '').trim();
    if (q) {
      return {
        actions: [{ type: 'toggle_item', query: q, done: true }],
        reply: `Marking "${q}" done.`,
      };
    }
  }

  // 7. Delete / remove task
  const deleteMatch = /^(?:delete|remove|cancel|drop)\s+(?:task\s+|item\s+)?(.+)$/i.exec(text);
  if (deleteMatch && deleteMatch[1]) {
    const q = deleteMatch[1].trim();
    return {
      actions: [{ type: 'delete_item', query: q }],
      reply: `Looking to delete "${q}".`,
    };
  }

  // 8. Create habit
  const habitMatch = /^(?:create|add|new|start)\s+(?:a\s+)?(?:daily\s+)?habit(?:\s+to|\s*:)?\s+(.+)$/i.exec(text);
  if (habitMatch && habitMatch[1]) {
    const parsed = parseQuickAdd(habitMatch[1].trim());
    return {
      actions: [
        {
          type: 'create_habit',
          title: parsed?.title || habitMatch[1].trim(),
          time: parsed?.timeSource === 'input' ? parsed.scheduled_time : '',
        },
      ],
      reply: `Creating daily habit "${parsed?.title || habitMatch[1].trim()}".`,
    };
  }

  // 9. Create track
  const trackMatch = /^(?:create|add|new|start)\s+(?:a\s+)?(?:learning\s+)?track(?:\s+for|\s+on|\s*:)?\s+(.+)$/i.exec(
    text
  );
  if (trackMatch && trackMatch[1]) {
    const title = trackMatch[1].trim();
    return {
      actions: [{ type: 'create_track', title }],
      reply: `Creating learning track "${title}".`,
    };
  }

  // 10. Create task (explicit or implicit)
  const taskMatch =
    /^(?:create|add|new|schedule|remind me to|put|plan)\s+(?:a\s+)?(?:task\s+|item\s+)?(?::\s*)?(.+)$/i.exec(
      text
    );
  if (taskMatch && taskMatch[1]) {
    let raw = taskMatch[1].trim();
    const isTomorrow = /\btomorrow\b/i.test(raw);
    raw = raw.replace(/\bfor\s+tomorrow\b/i, '').replace(/\btomorrow\b/i, '').replace(/\btoday\b/i, '').trim();
    const parsed = parseQuickAdd(raw);
    if (parsed) {
      return {
        actions: [
          {
            type: 'create_task',
            title: parsed.title,
            category: parsed.category,
            date: isTomorrow ? 'tomorrow' : 'today',
            time: parsed.scheduled_time,
          },
        ],
        reply: `Added "${parsed.title}" for ${isTomorrow ? 'tomorrow' : 'today'} at ${formatTime12h(
          parsed.scheduled_time
        )}.`,
      };
    }
  }

  // Bare quick-add fallback if input has a verb or time or looks short/actionable
  if (text.length >= 2 && text.length <= 60 && !/\?$/.test(text)) {
    const maybeBare = parseQuickAdd(text);
    if (maybeBare && (/\b\d{1,2}(:\d{2})?\s*(am|pm)?\b/i.test(text) || text.split(' ').length >= 2)) {
      const isTomorrow = /\btomorrow\b/i.test(text);
      const cleanTitle = maybeBare.title.replace(/\btomorrow\b/gi, '').replace(/\s+/g, ' ').trim();
      return {
        actions: [
          {
            type: 'create_task',
            title: cleanTitle || maybeBare.title,
            category: maybeBare.category,
            date: isTomorrow ? 'tomorrow' : 'today',
            time: maybeBare.scheduled_time,
          },
        ],
        reply: `I added "${cleanTitle || maybeBare.title}" (${maybeBare.category}) for ${
          isTomorrow ? 'tomorrow' : 'today'
        } at ${formatTime12h(maybeBare.scheduled_time)}.`,
      };
    }
  }

  // Unrecognized: helpful guidance
  const activeTracksCount = tracks.filter((t) => t.status === 'active').length;
  const masteredCount = lessons.filter((l) => l.is_completed).length;
  return {
    actions: [],
    reply: `Try commands like "add task study math 4pm", "mark drink water done", "open tomorrow plan", or "show analytics". (Right now you have ${activeTracksCount} active track${
      activeTracksCount === 1 ? '' : 's'
    } and ${masteredCount} mastered lessons.)`,
  };
}

async function executeActions(
  actions: AgentAction[],
  callbacks: AgentCallbacks
): Promise<{ executedLabels: string[]; notes: string[] }> {
  const executedLabels: string[] = [];
  const notes: string[] = [];
  const today = getTodayStr();
  const tomorrow = getTomorrowStr();

  for (const action of actions) {
    if (!action || !action.type || action.type === 'none') continue;

    if (action.type === 'create_task') {
      const rawTitle = (action.title || '').trim();
      if (!rawTitle) continue;
      const isTomorrow = action.date === 'tomorrow';
      const targetDate = isTomorrow ? tomorrow : today;
      const existing = await db.items.where('planned_date').equals(targetDate).toArray();
      const parsed = parseQuickAdd(rawTitle, existing);
      const cat: TaskCategory =
        action.category && VALID_CATEGORIES.has(action.category as TaskCategory)
          ? (action.category as TaskCategory)
          : parsed?.category || 'General';
      const time =
        action.time && isValidTimeStr(action.time)
          ? action.time
          : parsed?.scheduled_time || '09:00';
      await addPlanItem({
        title: parsed?.title || rawTitle,
        category: cat,
        scheduled_time: time,
        duration_min: parsed?.duration_min || 30,
        planned_date: targetDate,
        type: 'task',
      });
      executedLabels.push(`Added "${parsed?.title || rawTitle}" (${isTomorrow ? 'tomorrow' : 'today'})`);
      continue;
    }

    if (action.type === 'toggle_item') {
      const q = (action.query || '').trim();
      const wantDone = action.done !== false;
      const todayItems = await db.items.where('planned_date').equals(today).toArray();
      const target = findBestItem(todayItems, q, wantDone ? 'pending' : 'done') || findBestItem(todayItems, q);
      if (!target) {
        notes.push(`I couldn't find an item matching "${q}" on Today.`);
        continue;
      }
      if ((target.status === 'done') !== wantDone) {
        await toggleItemCompletion(target.id);
      }
      executedLabels.push(`${wantDone ? 'Completed' : 'Reopened'} "${target.title}"`);
      continue;
    }

    if (action.type === 'delete_item') {
      const q = (action.query || '').trim();
      const allPending = await db.items.where('planned_date').anyOf([today, tomorrow]).toArray();
      const target = findBestItem(allPending, q);
      if (!target) {
        notes.push(`I couldn't find an item matching "${q}" to delete.`);
        continue;
      }
      if (target.is_core) {
        notes.push(`"${target.title}" is a locked daily core habit and can't be deleted.`);
        continue;
      }
      await deletePlanItem(target.id);
      executedLabels.push(`Deleted "${target.title}"`);
      continue;
    }

    if (action.type === 'create_habit') {
      const title = (action.title || '').trim();
      if (!title) continue;
      await createHabit({
        title,
        scheduled_time: action.time && isValidTimeStr(action.time) ? action.time : null,
      });
      executedLabels.push(`Created habit "${title}"`);
      continue;
    }

    if (action.type === 'create_track') {
      const title = (action.title || '').trim();
      if (!title) continue;
      await createTrack({
        title,
        description: action.description || 'Created with Ascend Agent',
        lessons: [`Explore the fundamentals of ${title}`, `Practice a small project in ${title}`],
      });
      executedLabels.push(`Created track "${title}"`);
      callbacks.navigate('/tracks');
      continue;
    }

    if (action.type === 'send_next_lesson') {
      const tracks = await db.tracks.where('status').equals('active').toArray();
      const chosen =
        (action.trackQuery
          ? tracks.find((t) => normalizeText(t.title).includes(normalizeText(action.trackQuery!)))
          : tracks[0]) || tracks[0];
      if (!chosen) {
        notes.push('No active learning tracks found.');
        continue;
      }
      const lessons = await db.track_items
        .where('track_id')
        .equals(chosen.id)
        .sortBy('order_index');
      const next = lessons.find((l) => !l.is_completed);
      if (!next) {
        notes.push(`All lessons in "${chosen.title}" are already complete!`);
        continue;
      }
      const res = await sendLessonToToday(next, chosen.title);
      if (res.status === 'duplicate') {
        notes.push(`"${next.title}" is already on Today.`);
      } else {
        executedLabels.push(`Sent "${next.title}" to Today`);
      }
      continue;
    }

    if (action.type === 'navigate') {
      const route = action.route || '';
      if (VALID_ROUTES.has(route)) {
        callbacks.navigate(route);
        executedLabels.push(`Opened ${route.replace('/', '')}`);
      }
      continue;
    }

    if (action.type === 'open_modal') {
      if (action.modal === 'plan' || action.modal === 'review') {
        callbacks.openModal(action.modal);
        executedLabels.push(action.modal === 'plan' ? 'Opened Plan Tomorrow' : 'Opened Daily Review');
      }
    }
  }

  return { executedLabels, notes };
}

export async function runAscendAgent(
  message: string,
  callbacks: AgentCallbacks
): Promise<AgentRunResult> {
  const today = getTodayStr();
  const [settings, allItems, habits, tracks, lessons] = await Promise.all([
    ensureDefaults(),
    db.items.toArray(),
    db.habits.toArray(),
    db.tracks.toArray(),
    db.track_items.toArray(),
  ]);

  const todayItems = allItems.filter(
    (i) => i.planned_date === today || (i.planned_date < today && i.status === 'pending')
  );

  const trackSummaries = tracks.map((t) => {
    const tLessons = lessons.filter((l) => l.track_id === t.id);
    return {
      title: t.title,
      status: t.status,
      done: tLessons.filter((l) => l.is_completed).length,
      total: tLessons.length,
    };
  });

  // 1. Try server-side Gemini endpoint first (uses server GEMINI_API_KEY automatically, or optional user key header)
  if (navigator.onLine) {
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (settings.gemini_api_key?.trim()) {
        headers['x-user-gemini-key'] = settings.gemini_api_key.trim();
      }
      const res = await fetch('/api/agent', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          message,
          context: {
            activeRoute: callbacks.activeRoute,
            todayItems: todayItems.slice(0, 35).map((i) => ({
              id: i.id,
              title: i.title,
              status: i.status,
              type: i.type,
              category: i.category,
              scheduled_time: i.scheduled_time,
              is_core: Boolean(i.is_core),
            })),
            habits: habits.slice(0, 25).map((h) => ({
              title: h.title,
              current_streak: h.current_streak,
              status: h.status,
            })),
            tracks: trackSummaries.slice(0, 15),
          },
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          fallback?: boolean;
          data?: { reply?: string; actions?: AgentAction[] };
        };
        if (!json.fallback && json.data && Array.isArray(json.data.actions)) {
          const { executedLabels, notes } = await executeActions(json.data.actions, callbacks);
          const reply = [json.data.reply || 'Done.', ...notes].filter(Boolean).join(' ');
          return {
            source: 'gemini',
            reply,
            executedLabels,
          };
        }
      }
    } catch {
      // Silently fall back to free local command engine
    }
  }

  // 2. Zero-cost instant local fallback (supports chained commands via " and " / " then ")
  const clauses = message
    .split(/\s+(?:and then|then|and)\s+/i)
    .map((c) => c.trim())
    .filter(Boolean);

  const allActions: AgentAction[] = [];
  const replies: string[] = [];
  for (const clause of clauses.length ? clauses : [message]) {
    const parsed = parseSingleLocalClause(clause, todayItems, habits, tracks, lessons);
    allActions.push(...parsed.actions);
    if (parsed.reply) replies.push(parsed.reply);
  }

  const { executedLabels, notes } = await executeActions(allActions, callbacks);
  const finalReply = [...notes, ...(notes.length && executedLabels.length === 0 ? [] : replies)]
    .filter(Boolean)
    .join(' ');

  return {
    source: 'local',
    reply: finalReply || 'Done!',
    executedLabels,
  };
}
