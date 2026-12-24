import React, { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Trash2, Clock, BookOpen, CalendarPlus } from 'lucide-react';
import {
  clearDraft,
  commitTomorrowDraft,
  db,
  generateId,
  saveDraft,
} from '@/db';
import { formatDisplayDate, getTomorrowStr } from '@/lib/dates';
import { CATEGORY_DEFAULTS, parseQuickAdd } from '@/lib/parser';
import type { PlanningDraftEntry, TaskCategory } from '@/types/models';
import { Button, ConfirmDialog, Dialog, Input } from '@/components/ui/Primitives';
import { useToast } from '@/components/ui/ToastProvider';
import { playSound } from '@/lib/sound';

const CHIPS: TaskCategory[] = ['Study', 'Workout', 'Personal Branding', 'Custom'];

interface PlanTomorrowModalProps {
  open: boolean;
  onClose: () => void;
}

export const PlanTomorrowModal: React.FC<PlanTomorrowModalProps> = ({ open, onClose }) => {
  const { showToast } = useToast();
  const targetDate = getTomorrowStr();

  const [selectedCategory, setSelectedCategory] = useState<TaskCategory>('Study');
  const [inputText, setInputText] = useState('');
  const [entries, setEntries] = useState<PlanningDraftEntry[]>([]);
  const [hydratedDate, setHydratedDate] = useState<string | null>(null);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [saving, setSaving] = useState(false);

  const activeTracks = useLiveQuery(
    () => db.tracks.where('status').equals('active').toArray(),
    []
  );
  const allLessons = useLiveQuery(() => db.track_items.toArray(), []);
  const tomorrowItems = useLiveQuery(
    () => db.items.where('planned_date').equals(targetDate).toArray(),
    [targetDate]
  );

  // Hydrate persisted draft whenever modal opens
  useEffect(() => {
    if (!open) return;
    let active = true;
    void db.drafts.get(targetDate).then((saved) => {
      if (!active) return;
      setEntries(saved?.entries || []);
      setHydratedDate(targetDate);
    });
    return () => {
      active = false;
    };
  }, [open, targetDate]);

  const persistEntries = async (next: PlanningDraftEntry[]) => {
    setEntries(next);
    await saveDraft(targetDate, next);
  };

  // Next unfinished lesson per active track, excluding drafts and already scheduled items
  const lessonSuggestions = useMemo(() => {
    if (!activeTracks || !allLessons) return [];
    const draftGoalIds = new Set(entries.map((e) => e.goal_id).filter(Boolean));
    const scheduledGoalIds = new Set(
      (tomorrowItems || [])
        .filter((i) => i.status === 'pending' && i.goal_id)
        .map((i) => i.goal_id as string)
    );

    const list: Array<{ trackId: string; trackTitle: string; lessonId: string; lessonTitle: string }> = [];
    for (const track of activeTracks) {
      const sorted = allLessons
        .filter((l) => l.track_id === track.id)
        .sort((a, b) => a.order_index - b.order_index);
      const next = sorted.find((l) => !l.is_completed);
      if (next && !draftGoalIds.has(next.id) && !scheduledGoalIds.has(next.id)) {
        list.push({
          trackId: track.id,
          trackTitle: track.title,
          lessonId: next.id,
          lessonTitle: next.title,
        });
      }
    }
    return list;
  }, [activeTracks, allLessons, entries, tomorrowItems]);

  const handleAddDraft = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!inputText.trim()) return;
    const combinedExisting = [
      ...(tomorrowItems || []),
      ...entries.map((en) => ({
        scheduled_time: en.scheduled_time,
        duration_min: en.duration_min,
        status: 'pending' as const,
      })),
    ];
    const parsed = parseQuickAdd(inputText, combinedExisting, selectedCategory);
    if (!parsed) return;

    const nextEntry: PlanningDraftEntry = {
      id: generateId(),
      title: parsed.title,
      category: parsed.category,
      scheduled_time: parsed.scheduled_time,
      duration_min: parsed.duration_min,
    };

    await persistEntries([...entries, nextEntry]);
    setInputText('');
    playSound('click');
  };

  const handleAddSuggestion = async (s: {
    trackId: string;
    trackTitle: string;
    lessonId: string;
    lessonTitle: string;
  }) => {
    const existsInDraft = entries.some((e) => e.goal_id === s.lessonId);
    if (existsInDraft) return;
    const nextEntry: PlanningDraftEntry = {
      id: generateId(),
      title: `${s.lessonTitle} — ${s.trackTitle}`,
      category: 'Study',
      scheduled_time: CATEGORY_DEFAULTS.Study.time,
      duration_min: CATEGORY_DEFAULTS.Study.duration,
      goal_id: s.lessonId,
      track_id: s.trackId,
    };
    await persistEntries([...entries, nextEntry]);
    playSound('click');
  };

  const handleTimeChange = async (id: string, time: string) => {
    const next = entries.map((e) => (e.id === id ? { ...e, scheduled_time: time } : e));
    await persistEntries(next);
  };

  const handleRemove = async (id: string) => {
    const next = entries.filter((e) => e.id !== id);
    await persistEntries(next);
  };

  const handleClearConfirmed = async () => {
    await clearDraft(targetDate);
    setEntries([]);
    setShowClearConfirm(false);
    showToast('Tomorrow draft cleared', 'info');
  };

  const handleCommit = async () => {
    if (entries.length === 0) {
      onClose();
      return;
    }
    setSaving(true);
    try {
      const count = await commitTomorrowDraft(targetDate, entries);
      setEntries([]);
      playSound('success');
      showToast(`Scheduled ${count} task${count === 1 ? '' : 's'} for tomorrow`, 'success');
      onClose();
    } catch {
      showToast('Could not save tomorrow\'s plan. Please retry.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Dialog
        open={open}
        onClose={onClose}
        title="Plan Tomorrow"
        subtitle={`DRAFTING · ${formatDisplayDate(targetDate).toUpperCase()}`}
        icon={<CalendarPlus className="h-5 w-5" />}
        maxWidth="lg"
        footer={
          <>
            <Button variant="secondary" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button glow onClick={handleCommit} disabled={saving || entries.length === 0}>
              {saving ? 'Saving...' : 'Looks Good'}
            </Button>
          </>
        }
      >
        <div className="space-y-5">
          {/* Category chips */}
          <div>
            <p className="mb-2 text-xs font-medium text-[#94a3b8]">Category</p>
            <div className="flex flex-wrap gap-2">
              {CHIPS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => {
                    setSelectedCategory(chip);
                    playSound('click');
                  }}
                  className={`rounded-xl px-3.5 py-2 text-xs font-medium transition-colors border cursor-pointer min-h-[36px] ${
                    selectedCategory === chip
                      ? 'bg-[#6366f1] border-[#6366f1] text-white'
                      : 'bg-[#0f172a] border-[#334155] text-[#cbd5e1] hover:border-[#475569]'
                  }`}
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>

          {/* Quick input */}
          <form onSubmit={handleAddDraft} className="flex flex-col sm:flex-row gap-2.5">
            <div className="flex-1">
              <Input
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder={`Add a ${selectedCategory} task (e.g., Outline essay 9am)`}
                aria-label="Draft task for tomorrow"
              />
            </div>
            <Button type="submit" variant="secondary" disabled={!inputText.trim()}>
              <Plus className="h-4 w-4" />
              <span>Add</span>
            </Button>
          </form>

          {/* Learning track suggestions */}
          {lessonSuggestions.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-[#94a3b8] flex items-center gap-1.5">
                <BookOpen className="h-3.5 w-3.5 text-[#818cf8]" />
                <span>Next lesson from active tracks</span>
              </p>
              <div className="space-y-2">
                {lessonSuggestions.map((s) => (
                  <div
                    key={s.lessonId}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#334155] bg-[#0f172a]/70 px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#e2e8f0] truncate">{s.lessonTitle}</p>
                      <p className="text-xs text-[#94a3b8] truncate">{s.trackTitle}</p>
                    </div>
                    <Button size="sm" variant="secondary" onClick={() => handleAddSuggestion(s)}>
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add</span>
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Draft list */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-[#94a3b8]">
                Draft plan ({entries.length})
              </p>
              {entries.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowClearConfirm(true)}
                  className="text-xs font-medium text-rose-400 hover:text-rose-300 transition-colors cursor-pointer"
                >
                  Clear draft
                </button>
              )}
            </div>

            {hydratedDate !== targetDate ? (
              <div className="rounded-xl border border-[#334155] bg-[#0f172a]/40 p-4 text-center text-sm text-[#94a3b8]">
                Loading draft...
              </div>
            ) : entries.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#334155] bg-[#0f172a]/40 px-4 py-7 text-center">
                <CalendarPlus className="mx-auto mb-2 h-5 w-5 text-[#64748b]" />
                <p className="text-sm text-[#94a3b8]">
                  No draft tasks yet. Add your top priorities above or tap a track lesson.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {entries.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 rounded-xl border border-[#26314c] bg-[#0e1424] px-3.5 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-[#f1f5f9] break-words">{entry.title}</p>
                      <p className="text-xs text-[#8d9cb8] mt-0.5">
                        {entry.category}
                        {entry.goal_id ? ' · Track lesson' : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <label className="sr-only" htmlFor={`draft-time-${entry.id}`}>
                        Scheduled time for {entry.title}
                      </label>
                      <div className="relative flex items-center">
                        <Clock className="pointer-events-none h-3.5 w-3.5 text-[#8d9cb8] absolute left-2.5" />
                        <input
                          id={`draft-time-${entry.id}`}
                          type="time"
                          value={entry.scheduled_time}
                          onChange={(e) => handleTimeChange(entry.id, e.target.value)}
                          className="rounded-lg border border-[#2d3a56] bg-[#171f33] pl-8 pr-2 py-1.5 text-xs font-mono tabular-nums text-[#f1f5f9] focus:border-[#8ea2ff] focus:outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemove(entry.id)}
                        aria-label={`Remove ${entry.title}`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-[#8d9cb8] hover:bg-rose-500/15 hover:text-rose-300 transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </Dialog>

      <ConfirmDialog
        open={showClearConfirm}
        onClose={() => setShowClearConfirm(false)}
        onConfirm={handleClearConfirmed}
        title="Clear tomorrow's draft?"
        description="This removes all unsaved draft tasks for tomorrow. Tasks already scheduled on your plan won't be affected."
        confirmLabel="Clear draft"
        destructive
      />
    </>
  );
};
