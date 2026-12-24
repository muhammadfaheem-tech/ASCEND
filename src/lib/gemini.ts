import type { PlanItem } from '@/types/models';

export interface SyllabusResult {
  lessons: string[];
}

export interface DailyReviewResult {
  source: 'gemini' | 'local';
  summary: string;
  reason?: string;
}

export async function checkServerGeminiAvailable(): Promise<boolean> {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) return false;
    const data = (await res.json()) as { serverKeyConfigured?: boolean };
    return Boolean(data.serverKeyConfigured);
  } catch {
    return false;
  }
}

export async function generateTrackSyllabus(
  apiKey: string,
  title: string,
  description: string
): Promise<SyllabusResult> {
  if (!navigator.onLine) {
    throw new Error('You appear to be offline. Connect to the internet to generate a syllabus.');
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const trimmedKey = apiKey.trim();
  if (trimmedKey) {
    headers['x-user-gemini-key'] = trimmedKey;
  }

  let res: Response;
  try {
    res = await fetch('/api/syllabus', {
      method: 'POST',
      headers,
      body: JSON.stringify({ title: title.trim(), description: description.trim() }),
    });
  } catch {
    throw new Error('Could not reach the syllabus server. Please check your connection and try again.');
  }

  const data = (await res.json().catch(() => ({}))) as { lessons?: unknown; error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Syllabus generation failed (${res.status}).`);
  }

  if (!Array.isArray(data.lessons)) {
    throw new Error('Syllabus response was missing the lessons array.');
  }

  const lessons = data.lessons
    .map((entry) => (typeof entry === 'string' ? entry.trim() : ''))
    .filter((entry) => entry.length > 0)
    .slice(0, 15);

  if (lessons.length < 3) {
    throw new Error('Not enough valid lessons were generated. Please refine your track title and retry.');
  }

  return { lessons };
}

export function buildLocalDailyReview(
  completed: PlanItem[],
  pending: PlanItem[],
  reason?: string
): DailyReviewResult {
  const total = completed.length + pending.length;
  const doneTasks = completed.filter((i) => i.type !== 'routine').length;
  const doneRoutines = completed.filter((i) => i.type === 'routine').length;

  let summary = '';

  if (total === 0) {
    summary = [
      'Today is a quiet slate — no tasks or habits were scheduled on your plan.',
      'Even unscheduled days have value when they give you space to rest or reset your focus.',
      'Next step: Open Plan Tomorrow and pick one small task or a single learning lesson so tomorrow starts with calm momentum.',
    ].join('\n\n');
  } else if (pending.length === 0) {
    const sample = completed
      .slice(0, 3)
      .map((i) => i.title)
      .join(', ');
    summary = [
      `You completed every single item on your plan today (${completed.length}/${total}) — ${doneTasks} task${doneTasks === 1 ? '' : 's'} and ${doneRoutines} habit${doneRoutines === 1 ? '' : 's'}.`,
      sample
        ? `Highlights included ${sample}. That kind of consistency builds real confidence.`
        : 'Showing up like this compounds quietly over time.',
      'Next step: Close your evening with Plan Tomorrow while the energy feels easy, then let yourself switch off completely tonight.',
    ].join('\n\n');
  } else {
    const pct = Math.round((completed.length / total) * 100);
    const firstPending = pending[0]?.title;
    const completedHighlight = completed[0]?.title;
    const opening =
      completed.length === 0
        ? `Today had ${total} item${total === 1 ? '' : 's'} planned and none were checked off yet — that happens to everyone.`
        : `You finished ${completed.length} of ${total} items today (${pct}%), including ${doneTasks} task${doneTasks === 1 ? '' : 's'} and ${doneRoutines} habit${doneRoutines === 1 ? '' : 's'}.`;

    const middle = completedHighlight
      ? `Getting "${completedHighlight}" done kept your day moving forward, and ${pending.length} item${pending.length === 1 ? '' : 's'} remain open without pressure.`
      : `${pending.length} item${pending.length === 1 ? '' : 's'} remain open, so treat tonight as a fresh checkpoint rather than a setback.`;

    const nextStep = firstPending
      ? `Next step: Consider carrying "${firstPending}" into Plan Tomorrow as your first clear win of the morning.`
      : 'Next step: Choose just one priority for tomorrow morning before you turn in.';

    summary = [opening, middle, nextStep].join('\n\n');
  }

  return {
    source: 'local',
    summary,
    reason,
  };
}

export async function generateDailyReview(
  apiKey: string,
  completed: PlanItem[],
  pending: PlanItem[]
): Promise<DailyReviewResult> {
  if (!navigator.onLine) {
    return buildLocalDailyReview(
      completed,
      pending,
      'You are currently offline; AI summaries require an internet connection.'
    );
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const trimmedKey = apiKey.trim();
  if (trimmedKey) {
    headers['x-user-gemini-key'] = trimmedKey;
  }

  try {
    const res = await fetch('/api/review', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        completed: completed.map((i) => ({ type: i.type, title: i.title, category: i.category })),
        pending: pending.map((i) => ({ type: i.type, title: i.title, category: i.category })),
      }),
    });

    if (!res.ok) {
      return buildLocalDailyReview(
        completed,
        pending,
        'Could not generate an AI review right now; showing a local summary instead.'
      );
    }

    const data = (await res.json()) as {
      fallback?: boolean;
      summary?: string;
      reason?: string;
    };

    if (data.fallback || !data.summary) {
      return buildLocalDailyReview(completed, pending, data.reason);
    }

    return {
      source: 'gemini',
      summary: data.summary,
    };
  } catch {
    return buildLocalDailyReview(
      completed,
      pending,
      'Could not reach the server; showing an offline local summary.'
    );
  }
}
