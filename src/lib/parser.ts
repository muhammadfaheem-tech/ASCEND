import type { PlanItem, TaskCategory } from '@/types/models';
import { minutesToTime, timeToMinutes } from './dates';

export interface ParsedTaskInput {
  title: string;
  category: TaskCategory;
  scheduled_time: string; // HH:mm
  duration_min: number;
  timeSource: 'input' | 'suggested';
  categorySource: 'explicit' | 'inferred' | 'default';
}

export const CATEGORY_DEFAULTS: Record<TaskCategory, { time: string; duration: number }> = {
  Study: { time: '09:00', duration: 45 },
  Workout: { time: '07:00', duration: 45 },
  'Personal Branding': { time: '18:00', duration: 30 },
  Custom: { time: '12:00', duration: 30 },
  General: { time: '10:00', duration: 30 },
};

const KEYWORD_MAP: Array<{ category: TaskCategory; words: string[] }> = [
  {
    category: 'Workout',
    words: [
      'workout', 'gym', 'run', 'running', 'jog', 'walk', 'yoga', 'stretch',
      'cardio', 'lift', 'lifting', 'pushup', 'pullup', 'squat', 'swim',
      'cycle', 'bike', 'hiit', 'exercise', 'training', 'pilates', 'meditate',
    ],
  },
  {
    category: 'Study',
    words: [
      'study', 'read', 'reading', 'chapter', 'book', 'lecture', 'course',
      'lesson', 'quiz', 'exam', 'review', 'notes', 'essay', 'research',
      'practice', 'code', 'coding', 'math', 'algorithm', 'flashcard', 'learn',
      'homework', 'assignment', 'tutorial', 'module', 'paper',
    ],
  },
  {
    category: 'Personal Branding',
    words: [
      'brand', 'branding', 'post', 'linkedin', 'twitter', 'thread', 'newsletter',
      'blog', 'article', 'portfolio', 'video', 'youtube', 'podcast', 'content',
      'publish', 'network', 'outreach', 'pitch', 'resume', 'profile', 'write',
    ],
  },
];

function normalizeCategoryLabel(raw: string): TaskCategory | null {
  const lower = raw.trim().toLowerCase();
  if (lower === 'study' || lower === 'learning') return 'Study';
  if (lower === 'workout' || lower === 'fitness' || lower === 'health' || lower === 'exercise')
    return 'Workout';
  if (lower === 'personal branding' || lower === 'branding' || lower === 'brand' || lower === 'content')
    return 'Personal Branding';
  if (lower === 'custom') return 'Custom';
  if (lower === 'general') return 'General';
  return null;
}

export function inferCategory(text: string): TaskCategory {
  const lower = text.toLowerCase();
  for (const entry of KEYWORD_MAP) {
    for (const word of entry.words) {
      const re = new RegExp(`\\b${word}\\b`, 'i');
      if (re.test(lower)) return entry.category;
    }
  }
  return 'General';
}

export function findNextFreeGeneralTime(existingItems: Array<Pick<PlanItem, 'scheduled_time' | 'duration_min' | 'status'>>): string {
  const active = existingItems.filter((item) => item.status !== 'skipped' && item.scheduled_time);
  if (active.length === 0) return '10:00';

  let latestEnd = -1;
  for (const item of active) {
    const start = timeToMinutes(item.scheduled_time);
    const dur = Math.max(15, item.duration_min || 30);
    const end = start + dur;
    if (end > latestEnd) latestEnd = end;
  }

  if (latestEnd < 0) return '10:00';
  // 15-minute buffer, rounded up to nearest 5 minutes for neatness
  const buffered = latestEnd + 15;
  const rounded = Math.ceil(buffered / 5) * 5;
  return minutesToTime(Math.min(rounded, 23 * 60 + 30));
}

export function parseQuickAdd(
  rawInput: string,
  existingItems: Array<Pick<PlanItem, 'scheduled_time' | 'duration_min' | 'status'>> = [],
  forcedCategory?: TaskCategory
): ParsedTaskInput | null {
  let working = rawInput.trim();
  if (!working) return null;

  // 1. Extract trailing parenthesized category e.g. "(Study)"
  let explicitCategory: TaskCategory | null = null;
  const parenMatch = /\s*\(([^)]+)\)\s*$/.exec(working);
  if (parenMatch) {
    const normalized = normalizeCategoryLabel(parenMatch[1]);
    if (normalized) {
      explicitCategory = normalized;
      working = working.slice(0, parenMatch.index).trim();
    }
  }

  // 2. Extract 12-hour or 24-hour time expression
  let extractedTime: string | null = null;

  // Try 12-hour time first (e.g. "at 9:30am", "9 am", "7pm", "12:00 PM")
  const re12 = /(?:^|\s)(?:at\s+)?(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(am|pm)\b/i;
  const match12 = re12.exec(working);
  if (match12) {
    let hour = Number(match12[1]);
    const min = match12[2] ? Number(match12[2]) : 0;
    const period = match12[3].toLowerCase();
    if (period === 'am') {
      if (hour === 12) hour = 0;
    } else {
      if (hour !== 12) hour += 12;
    }
    extractedTime = `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
    working = (working.slice(0, match12.index) + ' ' + working.slice(match12.index + match12[0].length)).trim();
  } else {
    // Try 24-hour time (e.g. "at 14:30", "07:00", "19:15")
    const re24 = /(?:^|\s)(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)\b/i;
    const match24 = re24.exec(working);
    if (match24) {
      const hour = Number(match24[1]);
      const min = Number(match24[2]);
      extractedTime = `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
      working = (working.slice(0, match24.index) + ' ' + working.slice(match24.index + match24[0].length)).trim();
    }
  }

  // Clean up dangling prepositions or multiple spaces
  working = working
    .replace(/\s+/g, ' ')
    .replace(/\s+(?:at|@|by|for)\s*$/i, '')
    .replace(/^(?:at|@)\s+/i, '')
    .replace(/^[-–—:,]+\s*/, '')
    .replace(/\s*[-–—:,]+$/, '')
    .trim();

  if (!working) {
    working = rawInput.trim();
  }

  // Capitalize first letter gently
  const title = working.charAt(0).toUpperCase() + working.slice(1);

  let category: TaskCategory = 'General';
  let categorySource: 'explicit' | 'inferred' | 'default' = 'default';

  if (forcedCategory) {
    category = forcedCategory;
    categorySource = 'explicit';
  } else if (explicitCategory) {
    category = explicitCategory;
    categorySource = 'explicit';
  } else {
    const inferred = inferCategory(title);
    category = inferred;
    categorySource = inferred === 'General' ? 'default' : 'inferred';
  }

  const defaults = CATEGORY_DEFAULTS[category] || CATEGORY_DEFAULTS.General;
  const duration_min = defaults.duration;

  let scheduled_time: string;
  let timeSource: 'input' | 'suggested';
  if (extractedTime) {
    scheduled_time = extractedTime;
    timeSource = 'input';
  } else {
    timeSource = 'suggested';
    if (category === 'General') {
      scheduled_time = findNextFreeGeneralTime(existingItems);
    } else {
      scheduled_time = defaults.time;
    }
  }

  return {
    title,
    category,
    scheduled_time,
    duration_min,
    timeSource,
    categorySource,
  };
}
