import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useSearchParams } from 'react-router-dom';
import {
  Check,
  Clock,
  GripVertical,
  MoreVertical,
  Plus,
  Sparkles,
  Star,
  Trash2,
  CalendarPlus,
  AlertCircle,
  Moon,
  Flame,
  Lock,
  ArrowUp,
  ArrowDown,
  CalendarCheck2,
  Timer,
} from 'lucide-react';
import {
  addPlanItem,
  db,
  deletePlanItem,
  loadDemoData,
  reorderPendingItems,
  sendLessonToToday,
  toggleItemCompletion,
} from '@/db';
import {
  formatDisplayDate,
  formatTime12h,
  getGreeting,
  getTodayStr,
  getTomorrowStr,
} from '@/lib/dates';
import { parseQuickAdd, type ParsedTaskInput } from '@/lib/parser';
import { playSound } from '@/lib/sound';
import type { PlanItem, Track, TrackItem } from '@/types/models';
import { Button, Dialog, EmptyState, StatusLabel } from '@/components/ui/Primitives';
import { useToast } from '@/components/ui/ToastProvider';

interface TodayPageProps {
  onOpenPlan: () => void;
  onOpenReview: () => void;
  onStartFocus?: (item: PlanItem) => void;
  activeFocusTaskId?: string | null;
}

export const TodayPage: React.FC<TodayPageProps> = ({
  onOpenPlan,
  onOpenReview,
  onStartFocus,
  activeFocusTaskId,
}) => {
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const today = getTodayStr();
  const tomorrow = getTomorrowStr();

  const [quickInput, setQuickInput] = useState('');
  const [preview, setPreview] = useState<ParsedTaskInput | null>(null);
  const [timeDialogOpen, setTimeDialogOpen] = useState(false);
  const [timeDraft, setTimeDraft] = useState('09:00');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  const [nextLessonPrompt, setNextLessonPrompt] = useState<{
    lesson: TrackItem;
    track: Track;
  } | null>(null);
  const [loadingDemo, setLoadingDemo] = useState(false);

  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const dialog = searchParams.get('dialog');
    if (dialog === 'plan') {
      onOpenPlan();
      searchParams.delete('dialog');
      setSearchParams(searchParams, { replace: true });
    } else if (dialog === 'review') {
      onOpenReview();
      searchParams.delete('dialog');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams, onOpenPlan, onOpenReview]);

  useEffect(() => {
    if (!openMenuId) return;
    const onDocClick = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setOpenMenuId(null);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [openMenuId]);

  const allItems = useLiveQuery(() => db.items.toArray(), []);

  const { todayPending, todayDone, overdueItems, tomorrowItems } = useMemo(() => {
    const list = allItems || [];
    const overdue = list
      .filter((i) => i.planned_date < today && i.status === 'pending')
      .sort((a, b) => a.planned_date.localeCompare(b.planned_date) || a.order_index - b.order_index);

    const todayAll = list.filter((i) => i.planned_date === today);
    const pending = todayAll
      .filter((i) => i.status === 'pending')
      .sort((a, b) => a.order_index - b.order_index);
    const done = todayAll
      .filter((i) => i.status === 'done')
      .sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));

    const tmrw = list
      .filter((i) => i.planned_date === tomorrow)
      .sort((a, b) => a.order_index - b.order_index);

    return {
      overdueItems: overdue,
      todayPending: pending,
      todayDone: done,
      tomorrowItems: tmrw,
    };
  }, [allItems, today, tomorrow]);

  const combinedPending = useMemo(
    () => [...overdueItems, ...todayPending],
    [overdueItems, todayPending]
  );

  const handleInputChange = (val: string) => {
    setQuickInput(val);
    if (preview) {
      setPreview(null);
    }
  };

  const handlePreview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickInput.trim()) return;
    const parsed = parseQuickAdd(quickInput, combinedPending);
    if (parsed) {
      setPreview(parsed);
      playSound('click');
    }
  };

  const handleConfirmAdd = async () => {
    if (!preview) return;
    await addPlanItem({
      title: preview.title,
      category: preview.category,
      scheduled_time: preview.scheduled_time,
      duration_min: preview.duration_min,
      planned_date: today,
      type: 'task',
    });
    setQuickInput('');
    setPreview(null);
    playSound('success');
    showToast('Task added to today', 'success', 2500);
  };

  const openTimeEditor = () => {
    if (!preview) return;
    setTimeDraft(preview.scheduled_time);
    setTimeDialogOpen(true);
  };

  const handleSaveTime = () => {
    if (!preview) return;
    setPreview({
      ...preview,
      scheduled_time: timeDraft,
      timeSource: 'input',
    });
    setTimeDialogOpen(false);
    playSound('success');
    showToast('Time updated', 'success', 2000);
  };

  const handleToggleDone = async (item: PlanItem) => {
    const res = await toggleItemCompletion(item.id);
    if (res.completed) {
      playSound('success');
      if (res.nextLesson && res.track) {
        setNextLessonPrompt({ lesson: res.nextLesson, track: res.track });
      } else if (res.track && !res.nextLesson) {
        showToast(`Track completed: ${res.track.title}!`, 'success', 3500);
      }
    } else {
      playSound('click');
      showToast('Marked as pending', 'info', 2000);
    }
  };

  const handleDelete = async (item: PlanItem) => {
    setOpenMenuId(null);
    await deletePlanItem(item.id);
    playSound('click');
    showToast('Item removed', 'info', 2200);
  };

  const handleMovePending = async (itemId: string, direction: -1 | 1) => {
    setOpenMenuId(null);
    const idx = todayPending.findIndex((i) => i.id === itemId);
    const targetIdx = idx + direction;
    if (idx < 0 || targetIdx < 0 || targetIdx >= todayPending.length) return;
    const reordered = [...todayPending];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(targetIdx, 0, moved);
    await reorderPendingItems(reordered.map((i) => i.id));
    playSound('click');
  };

  const handleDropOnItem = async (targetId: string) => {
    if (!draggingId || draggingId === targetId) {
      setDraggingId(null);
      setDragOverId(null);
      return;
    }
    const fromIdx = todayPending.findIndex((i) => i.id === draggingId);
    const toIdx = todayPending.findIndex((i) => i.id === targetId);
    if (fromIdx < 0 || toIdx < 0) {
      setDraggingId(null);
      setDragOverId(null);
      return;
    }
    const reordered = [...todayPending];
    const [moved] = reordered.splice(fromIdx, 1);
    reordered.splice(toIdx, 0, moved);
    await reorderPendingItems(reordered.map((i) => i.id));
    setDraggingId(null);
    setDragOverId(null);
    playSound('click');
  };

  const handleSendNextLesson = async () => {
    if (!nextLessonPrompt) return;
    const res = await sendLessonToToday(nextLessonPrompt.lesson, nextLessonPrompt.track.title);
    setNextLessonPrompt(null);
    if (res.status === 'duplicate') {
      showToast('That lesson is already on your plan', 'info');
    } else {
      playSound('success');
      showToast('Next lesson sent to Today', 'success');
    }
  };

  const totalToday = combinedPending.length + todayDone.length;
  const hasOnlyCoreOrEmpty = useMemo(() => {
    if (!allItems) return false;
    return allItems.every((i) => i.is_core);
  }, [allItems]);

  const handleQuickDemoLoad = async () => {
    setLoadingDemo(true);
    try {
      await loadDemoData();
      playSound('success');
      showToast('Sample day loaded — explore Analytics, Tracks & Agent!', 'success', 3500);
    } finally {
      setLoadingDemo(false);
    }
  };

  const renderItemCard = (
    item: PlanItem,
    options: {
      isOverdue?: boolean;
      isPriority?: boolean;
      isDraggable?: boolean;
      isTomorrow?: boolean;
      pendingIndex?: number;
    } = {}
  ) => {
    const isDone = item.status === 'done';
    const isDragTarget = dragOverId === item.id && draggingId !== item.id;
    const menuOpen = openMenuId === item.id;
    const isLesson = Boolean(item.goal_id && item.type !== 'routine');

    return (
      <div
        key={item.id}
        draggable={Boolean(options.isDraggable && !isDone)}
        onDragStart={(e) => {
          if (!options.isDraggable || isDone) return;
          setDraggingId(item.id);
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', item.id);
        }}
        onDragOver={(e) => {
          if (!options.isDraggable || isDone) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          setDragOverId(item.id);
        }}
        onDragLeave={() => {
          if (dragOverId === item.id) setDragOverId(null);
        }}
        onDrop={(e) => {
          if (!options.isDraggable || isDone) return;
          e.preventDefault();
          void handleDropOnItem(item.id);
        }}
        onDragEnd={() => {
          setDraggingId(null);
          setDragOverId(null);
        }}
        className={`relative flex items-center gap-3.5 rounded-2xl border px-4 sm:px-5 py-4 transition-all ${
          isDragTarget
            ? 'border-[#8ea2ff] bg-[#242f59]'
            : options.isPriority && !isDone
            ? 'ascend-priority-card'
            : isDone
            ? 'border-[#222b42] bg-[#13192a]/60'
            : options.isTomorrow
            ? 'border-[#232c44] bg-[#141a2b]/65'
            : 'border-[#252f49] bg-[#151c2f]/90 hover:border-[#313e60]'
        } ${draggingId === item.id ? 'opacity-50' : 'opacity-100'}`}
      >
        {/* Completion Circle */}
        <button
          type="button"
          disabled={options.isTomorrow}
          onClick={() => handleToggleDone(item)}
          aria-label={
            options.isTomorrow
              ? `${item.title} is scheduled for tomorrow`
              : isDone
              ? `Mark ${item.title} as not completed`
              : `Complete ${item.title}`
          }
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
            options.isTomorrow
              ? 'border-[#475569]/60 cursor-not-allowed opacity-50'
              : isDone
              ? 'border-emerald-500 bg-emerald-500 text-slate-950 cursor-pointer'
              : options.isPriority
              ? 'border-[#7c8cff] hover:bg-[#6366f1]/20 cursor-pointer'
              : 'border-[#4f5d7a] hover:border-[#7c8cff] cursor-pointer'
          }`}
        >
          {isDone && <Check className="h-4 w-4 stroke-[3]" />}
        </button>

        {/* Details */}
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-center gap-2 min-w-0">
            {options.isPriority && !isDone && (
              <Star
                className="h-4 w-4 text-[#8ea2ff] fill-[#8ea2ff] shrink-0"
                aria-label="Top priority"
              />
            )}
            <p
              className={`text-[15px] font-semibold leading-snug break-words ${
                isDone
                  ? 'text-[#64748b] line-through'
                  : options.isTomorrow
                  ? 'text-[#cbd5e1]'
                  : 'text-[#f1f5f9]'
              }`}
            >
              {item.title}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-md bg-[#232c44] px-2.5 py-0.5 text-xs font-medium text-[#9fb0ce]">
              {item.type === 'routine' && (
                <Flame className="h-3 w-3 text-orange-400 shrink-0" />
              )}
              <span>{isLesson ? 'Study/Lesson' : item.category}</span>
            </span>

            <span className="inline-flex items-center gap-1 text-xs font-mono tabular-nums text-[#7b8aa5]">
              <Clock className="h-3 w-3 shrink-0" />
              {formatTime12h(item.scheduled_time)}
            </span>

            {options.isOverdue && !isDone && (
              <StatusLabel tone="amber" icon={<AlertCircle className="h-3 w-3" />}>
                Overdue
              </StatusLabel>
            )}

            {item.is_core && (
              <StatusLabel tone="indigo" icon={<Lock className="h-3 w-3" />}>
                Core
              </StatusLabel>
            )}

            {options.isTomorrow && (
              <span className="text-xs text-[#64748b]">Tomorrow</span>
            )}
          </div>
        </div>

        {/* Focus Timer button on pending Today items */}
        {!isDone && !options.isTomorrow && onStartFocus && (
          <button
            type="button"
            onClick={() => onStartFocus(item)}
            aria-label={`Start focus timer for ${item.title}`}
            title="Start focus timer"
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
              activeFocusTaskId === item.id
                ? 'border-[#8ea2ff]/60 bg-[#6366f1]/25 text-[#c7d2fe]'
                : 'border-transparent text-[#6f7fa0] hover:border-[#2e3b5c] hover:bg-[#1e2842] hover:text-[#a5b4fc]'
            }`}
          >
            <Timer className="h-4 w-4" />
          </button>
        )}

        {/* Drag indicator (desktop subtle) */}
        {options.isDraggable && !isDone && (
          <div
            className="hidden sm:flex text-[#3b4764] hover:text-[#7b8aa5] cursor-grab active:cursor-grabbing shrink-0"
            title="Drag to reorder"
            aria-hidden="true"
          >
            <GripVertical className="h-4 w-4" />
          </div>
        )}

        {/* Action Menu */}
        <div className="relative shrink-0" ref={menuOpen ? menuContainerRef : undefined}>
          <button
            type="button"
            onClick={() => setOpenMenuId(menuOpen ? null : item.id)}
            aria-label={`Options for ${item.title}`}
            aria-expanded={menuOpen}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7b8aa5] hover:bg-[#232d45] hover:text-[#f1f5f9] transition-colors cursor-pointer"
          >
            <MoreVertical className="h-4 w-4" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 top-9 z-30 w-44 rounded-xl border border-[#2d3955] bg-[#1a2236] p-1 shadow-xl shadow-black/50 animate-scale-in">
              {options.isDraggable && !isDone && typeof options.pendingIndex === 'number' && (
                <>
                  <button
                    type="button"
                    disabled={options.pendingIndex === 0}
                    onClick={() => handleMovePending(item.id, -1)}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-[#e2e8f0] hover:bg-[#25304a] disabled:opacity-40 cursor-pointer"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                    Move up
                  </button>
                  <button
                    type="button"
                    disabled={options.pendingIndex === todayPending.length - 1}
                    onClick={() => handleMovePending(item.id, 1)}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-[#e2e8f0] hover:bg-[#25304a] disabled:opacity-40 cursor-pointer"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                    Move down
                  </button>
                </>
              )}
              {item.is_core ? (
                <div className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-[#8d9cb8]">
                  <Lock className="h-3.5 w-3.5 text-[#8ea2ff]" />
                  <span>Daily core habit</span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => handleDelete(item)}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-7">
      {/* Header matching reference */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl font-bold tracking-tight text-white">
            {getGreeting()}
          </h1>
          <p className="mt-1.5 text-base font-medium text-[#8d9cb8]">
            {formatDisplayDate()}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Button size="sm" glow onClick={onOpenReview}>
            <Sparkles className="h-3.5 w-3.5" />
            <span>AI Review</span>
          </Button>
          <Button size="sm" variant="secondary" onClick={onOpenPlan}>
            <Moon className="h-3.5 w-3.5" />
            <span>Plan</span>
          </Button>
        </div>
      </header>

      {/* Unified Quick Add Bar (matching screenshot) */}
      <div className="space-y-2.5">
        <form
          onSubmit={handlePreview}
          className="flex items-center gap-2 rounded-2xl border border-[#28324b] bg-[#141b2d]/95 p-2 shadow-lg shadow-black/20 focus-within:border-[#5865f2]/70 transition-colors"
        >
          <Plus className="ml-2.5 h-5 w-5 text-[#556480] shrink-0" aria-hidden="true" />
          <label htmlFor="quick-add-input" className="sr-only">
            Quick add a task
          </label>
          <input
            id="quick-add-input"
            type="text"
            value={quickInput}
            onChange={(e) => handleInputChange(e.target.value)}
            placeholder="e.g., Workout 7am or Read chapter 2 at 9am (Study)..."
            className="flex-1 min-w-0 bg-transparent px-1.5 py-2 text-sm sm:text-[15px] text-[#f1f5f9] placeholder:text-[#66758f] focus:outline-none min-h-[40px]"
          />
          {!preview ? (
            <Button
              type="submit"
              disabled={!quickInput.trim()}
              glow={Boolean(quickInput.trim())}
              className="min-h-[40px] px-5"
            >
              <span>Add</span>
            </Button>
          ) : (
            <Button
              type="button"
              onClick={handleConfirmAdd}
              className="min-h-[40px] px-4 bg-emerald-600 hover:bg-emerald-500"
            >
              <Plus className="h-4 w-4" />
              <span>Add task</span>
            </Button>
          )}
        </form>

        {preview && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#6366f1]/40 bg-[#1a223e]/90 px-4 py-3 animate-fade-up">
            <div className="min-w-0 space-y-0.5">
              <p className="text-sm font-semibold text-white break-words">{preview.title}</p>
              <p className="text-xs text-[#a5b4cf]">
                {preview.category}
                <span aria-hidden="true"> · </span>
                <span className="text-[#7b8aa5]">{preview.duration_min} min</span>
              </p>
            </div>
            <button
              type="button"
              onClick={openTimeEditor}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#32405e] bg-[#0e1424] px-3 py-1.5 text-xs font-medium text-[#e2e8f0] hover:border-[#8ea2ff] transition-colors cursor-pointer"
              title="Click to adjust time"
            >
              <Clock className="h-3.5 w-3.5 text-[#8ea2ff]" />
              <span className="font-mono tabular-nums">{formatTime12h(preview.scheduled_time)}</span>
              <span className="text-[#8d9cb8]">
                ({preview.timeSource === 'input' ? 'from input' : 'suggested'})
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Today's Plan */}
      <section aria-labelledby="todays-plan-heading" className="space-y-3.5">
        <div className="flex items-center justify-between">
          <h2 id="todays-plan-heading" className="text-lg font-bold text-white">
            Today&apos;s Plan
          </h2>
          {totalToday > 0 && (
            <span className="text-xs font-mono tabular-nums text-[#8d9cb8]">
              {todayDone.length} / {totalToday} done
            </span>
          )}
        </div>

        {totalToday === 0 ? (
          <EmptyState
            icon={<CalendarCheck2 className="h-5 w-5" />}
            title="Your day is wide open"
            description="Add a task above with quick add, build daily habits, or plan your next steps for tomorrow."
            action={
              <Button variant="secondary" onClick={onOpenPlan}>
                <CalendarPlus className="h-4 w-4" />
                <span>Plan Tomorrow</span>
              </Button>
            }
          />
        ) : (
          <div className="space-y-3">
            {combinedPending.map((item, idx) => {
              const isOverdue = item.planned_date < today;
              const todayIdx = isOverdue ? undefined : todayPending.findIndex((t) => t.id === item.id);
              return renderItemCard(item, {
                isOverdue,
                isPriority: idx < 3,
                isDraggable: !isOverdue,
                pendingIndex: todayIdx,
              });
            })}

            {todayDone.length > 0 && (
              <div className="pt-2 space-y-2.5">
                {combinedPending.length > 0 && (
                  <p className="text-xs font-medium text-[#64748b] px-1">
                    Completed ({todayDone.length})
                  </p>
                )}
                {todayDone.map((item) => renderItemCard(item))}
              </div>
            )}
          </div>
        )}

        {hasOnlyCoreOrEmpty && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-[#2b3756] bg-[#11172a]/70 px-4 py-3.5">
            <p className="text-xs text-[#94a3b8]">
              First time here? Load realistic sample tasks, streaks &amp; a learning track in one click.
            </p>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void handleQuickDemoLoad()}
              disabled={loadingDemo}
            >
              <Sparkles className="h-3.5 w-3.5 text-[#8ea2ff]" />
              <span>{loadingDemo ? 'Loading...' : 'Load sample day'}</span>
            </Button>
          </div>
        )}
      </section>

      {/* Tomorrow's Plan */}
      {tomorrowItems.length > 0 && (
        <section aria-labelledby="tomorrows-plan-heading" className="space-y-3 pt-2">
          <div className="flex items-center justify-between">
            <h2 id="tomorrows-plan-heading" className="text-base font-semibold text-[#cbd5e1]">
              Tomorrow&apos;s Plan
            </h2>
            <span className="text-xs font-mono tabular-nums text-[#64748b]">
              {tomorrowItems.length} scheduled
            </span>
          </div>
          <div className="space-y-2.5">
            {tomorrowItems.map((item) => renderItemCard(item, { isTomorrow: true }))}
          </div>
        </section>
      )}

      {/* Adjust Preview Time Dialog */}
      <Dialog
        open={timeDialogOpen}
        onClose={() => setTimeDialogOpen(false)}
        title="Adjust scheduled time"
        maxWidth="sm"
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="preview-time-input" className="block text-sm font-medium text-[#e2e8f0]">
              Start time
            </label>
            <input
              id="preview-time-input"
              type="time"
              value={timeDraft}
              onChange={(e) => setTimeDraft(e.target.value)}
              className="w-full rounded-xl border border-[#2d3955] bg-[#0e1424] px-3.5 py-2.5 text-base font-mono tabular-nums text-white focus:border-[#8ea2ff] focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2.5">
            <Button variant="secondary" onClick={() => setTimeDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleSaveTime}>Save time</Button>
          </div>
        </div>
      </Dialog>

      {/* Next Unfinished Lesson Dialog */}
      <Dialog
        open={Boolean(nextLessonPrompt)}
        onClose={() => setNextLessonPrompt(null)}
        title="Nice work — keep momentum?"
        description={
          nextLessonPrompt
            ? `You finished a lesson in ${nextLessonPrompt.track.title}. Here's the next step:`
            : undefined
        }
        maxWidth="sm"
      >
        {nextLessonPrompt && (
          <div className="space-y-5">
            <div className="rounded-xl border border-[#2d3955] bg-[#0e1424] px-4 py-3">
              <p className="text-sm font-semibold text-white">{nextLessonPrompt.lesson.title}</p>
              <p className="mt-0.5 text-xs text-[#94a3b8]">{nextLessonPrompt.track.title}</p>
            </div>
            <div className="flex justify-end gap-2.5">
              <Button variant="secondary" onClick={() => setNextLessonPrompt(null)}>
                Not Yet
              </Button>
              <Button onClick={handleSendNextLesson}>Send to Today</Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
};
