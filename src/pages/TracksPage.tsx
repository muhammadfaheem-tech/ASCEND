import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Compass,
  GripVertical,
  Loader2,
  Pause,
  Pencil,
  Play,
  Plus,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  createTrack,
  db,
  deleteTrack,
  sendLessonToToday,
  setTrackStatus,
  updateTrackWithLessons,
} from '@/db';
import { checkServerGeminiAvailable, generateTrackSyllabus } from '@/lib/gemini';
import { playSound } from '@/lib/sound';
import type { Track, TrackItem } from '@/types/models';
import {
  Button,
  Card,
  ConfirmDialog,
  Dialog,
  EmptyState,
  Input,
  StatusLabel,
  Textarea,
} from '@/components/ui/Primitives';
import { useToast } from '@/components/ui/ToastProvider';

interface EditableLesson {
  id?: string;
  key: string;
  title: string;
  is_completed: boolean;
  completed_date?: string | null;
}

let tempKeyCounter = 0;
const nextTempKey = () => `tmp-${++tempKeyCounter}`;

export const TracksPage: React.FC = () => {
  const { showToast } = useToast();

  const tracks = useLiveQuery(() => db.tracks.toArray(), []);
  const allLessons = useLiveQuery(() => db.track_items.toArray(), []);
  const settings = useLiveQuery(() => db.settings.get('default'), []);
  const [serverAiReady, setServerAiReady] = React.useState(false);

  React.useEffect(() => {
    void checkServerGeminiAvailable().then(setServerAiReady);
  }, []);

  const hasGeminiKey = serverAiReady || Boolean(settings?.gemini_api_key?.trim());

  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Create Track dialog state
  const [newOpen, setNewOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newSteps, setNewSteps] = useState<string[]>(['', '', '']);
  const [genLoading, setGenLoading] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);

  // Edit Track dialog state
  const [editTrack, setEditTrack] = useState<Track | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editLessons, setEditLessons] = useState<EditableLesson[]>([]);
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<Track | null>(null);

  const lessonsByTrack = useMemo(() => {
    const map = new Map<string, TrackItem[]>();
    for (const l of allLessons || []) {
      const list = map.get(l.track_id) || [];
      list.push(l);
      map.set(l.track_id, list);
    }
    for (const [k, list] of map.entries()) {
      map.set(
        k,
        list.sort((a, b) => a.order_index - b.order_index)
      );
    }
    return map;
  }, [allLessons]);

  const sortedTracks = useMemo(() => {
    const order = { active: 0, paused: 1, completed: 2 };
    return [...(tracks || [])].sort(
      (a, b) => order[a.status] - order[b.status] || b.created_at.localeCompare(a.created_at)
    );
  }, [tracks]);

  const resetNewModal = () => {
    setNewTitle('');
    setNewDesc('');
    setNewSteps(['', '', '']);
    setGenError(null);
    setGenLoading(false);
  };

  const handleGenerateSyllabus = async () => {
    if (!newTitle.trim()) {
      setGenError('Enter a track title first so Gemini knows what to build.');
      return;
    }
    setGenLoading(true);
    setGenError(null);
    try {
      const result = await generateTrackSyllabus(
        settings?.gemini_api_key || '',
        newTitle,
        newDesc
      );
      setNewSteps(result.lessons);
      playSound('success');
      showToast(`Generated ${result.lessons.length} lessons — edit freely before saving`, 'success');
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'Failed to generate syllabus.');
    } finally {
      setGenLoading(false);
    }
  };

  const handleCreateTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const validLessons = newSteps.map((s) => s.trim()).filter(Boolean);
    if (validLessons.length === 0) {
      setGenError('Add at least one lesson step.');
      return;
    }
    const created = await createTrack({
      title: newTitle.trim(),
      description: newDesc.trim(),
      lessons: validLessons,
    });
    setNewOpen(false);
    resetNewModal();
    setExpandedId(created.id);
    playSound('success');
    showToast('Learning track created', 'success');
  };

  const openEdit = (track: Track) => {
    const lessons = lessonsByTrack.get(track.id) || [];
    setEditTrack(track);
    setEditTitle(track.title);
    setEditDesc(track.description);
    setEditLessons(
      lessons.map((l) => ({
        id: l.id,
        key: l.id,
        title: l.title,
        is_completed: l.is_completed,
        completed_date: l.completed_date,
      }))
    );
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTrack || !editTitle.trim()) return;
    await updateTrackWithLessons({
      id: editTrack.id,
      title: editTitle.trim(),
      description: editDesc.trim(),
      lessons: editLessons,
    });
    setEditTrack(null);
    playSound('success');
    showToast('Track updated', 'success');
  };

  const moveEditLesson = (from: number, to: number) => {
    if (to < 0 || to >= editLessons.length || from === to) return;
    const next = [...editLessons];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    setEditLessons(next);
  };

  const handleSendLesson = async (lesson: TrackItem, trackTitle: string) => {
    const res = await sendLessonToToday(lesson, trackTitle);
    if (res.status === 'duplicate') {
      showToast('That lesson is already queued on your plan', 'info');
    } else {
      playSound('success');
      showToast('Sent lesson to Today', 'success');
    }
  };

  const handleTogglePause = async (track: Track) => {
    if (track.status === 'completed') return;
    const next = track.status === 'active' ? 'paused' : 'active';
    await setTrackStatus(track.id, next);
    playSound('click');
    showToast(next === 'paused' ? 'Track paused' : 'Track resumed', 'info');
  };

  const handleDeleteTrack = async () => {
    if (!deleteTarget) return;
    await deleteTrack(deleteTarget.id);
    if (expandedId === deleteTarget.id) setExpandedId(null);
    showToast(`Deleted "${deleteTarget.title}"`, 'info');
    setDeleteTarget(null);
  };

  return (
    <div className="space-y-8">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl font-bold tracking-tight text-white">Learning Tracks</h1>
          <p className="mt-1.5 text-base font-medium text-[#8d9cb8]">
            One sequential lesson on Today at a time.
          </p>
        </div>
        <Button
          glow
          onClick={() => {
            resetNewModal();
            setNewOpen(true);
          }}
        >
          <Plus className="h-4 w-4" />
          <span>New Track</span>
        </Button>
      </header>

      {/* Tracks List */}
      <section className="space-y-3" aria-label="Your learning tracks">
        {sortedTracks.length === 0 ? (
          <EmptyState
            icon={<Compass className="h-5 w-5" />}
            title="No learning tracks yet"
            description="Create a structured path for any skill or course. Send lessons to Today one step at a time."
            action={
              <Button
                onClick={() => {
                  resetNewModal();
                  setNewOpen(true);
                }}
              >
                <Plus className="h-4 w-4" />
                <span>Create First Track</span>
              </Button>
            }
          />
        ) : (
          sortedTracks.map((track) => {
            const lessons = lessonsByTrack.get(track.id) || [];
            const doneCount = lessons.filter((l) => l.is_completed).length;
            const totalCount = lessons.length;
            const pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;
            const isExpanded = expandedId === track.id;

            return (
              <Card key={track.id} className="overflow-hidden">
                <div className="p-4 sm:p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : track.id)}
                      aria-expanded={isExpanded}
                      className="text-left flex-1 min-w-0 cursor-pointer group"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base sm:text-lg font-semibold text-[#e2e8f0] group-hover:text-white transition-colors break-words">
                          {track.title}
                        </h2>
                        <StatusLabel
                          tone={
                            track.status === 'completed'
                              ? 'emerald'
                              : track.status === 'paused'
                              ? 'amber'
                              : 'indigo'
                          }
                        >
                          {track.status === 'completed'
                            ? 'Completed'
                            : track.status === 'paused'
                            ? 'Paused'
                            : 'Active'}
                        </StatusLabel>
                      </div>
                      {track.description && (
                        <p className="mt-1 text-sm text-[#94a3b8] leading-relaxed">
                          {track.description}
                        </p>
                      )}
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => openEdit(track)}
                        aria-label={`Edit ${track.title}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>Edit</span>
                      </Button>
                      {track.status !== 'completed' && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleTogglePause(track)}
                          aria-label={
                            track.status === 'active'
                              ? `Pause ${track.title}`
                              : `Resume ${track.title}`
                          }
                        >
                          {track.status === 'active' ? (
                            <Pause className="h-3.5 w-3.5" />
                          ) : (
                            <Play className="h-3.5 w-3.5" />
                          )}
                          <span>{track.status === 'active' ? 'Pause' : 'Resume'}</span>
                        </Button>
                      )}
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : track.id)}
                        aria-label={isExpanded ? 'Collapse lessons' : 'Expand lessons'}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-[#94a3b8] hover:bg-[#334155]/60 hover:text-[#e2e8f0] cursor-pointer"
                      >
                        {isExpanded ? (
                          <ChevronUp className="h-4 w-4" />
                        ) : (
                          <ChevronDown className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Progress bar */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-[#94a3b8] tabular-nums">
                      <span>
                        {doneCount} of {totalCount} lesson{totalCount === 1 ? '' : 's'} complete
                      </span>
                      <span className="font-mono">{pct}%</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[#0e1424] overflow-hidden border border-[#222c44]">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          track.status === 'completed' ? 'bg-[#10d484]' : 'bg-[#6366f1]'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Expanded lesson list */}
                {isExpanded && (
                  <div className="border-t border-[#26314c] bg-[#0e1424]/60 divide-y divide-[#222c44]">
                    {lessons.map((lesson, idx) => (
                      <div
                        key={lesson.id}
                        className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-4 sm:px-5 py-3"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          {lesson.is_completed ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                          ) : (
                            <Circle className="h-4 w-4 text-[#64748b] shrink-0" />
                          )}
                          <span className="text-xs font-mono tabular-nums text-[#64748b] w-5 shrink-0">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <p
                            className={`text-sm break-words ${
                              lesson.is_completed
                                ? 'text-[#64748b] line-through'
                                : 'text-[#e2e8f0]'
                            }`}
                          >
                            {lesson.title}
                          </p>
                        </div>

                        {!lesson.is_completed && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => handleSendLesson(lesson, track.title)}
                          >
                            <Send className="h-3.5 w-3.5" />
                            <span>Send to Today</span>
                          </Button>
                        )}
                      </div>
                    ))}
                    <div className="flex justify-end px-4 sm:px-5 py-2.5">
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(track)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-400 hover:text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete track
                      </button>
                    </div>
                  </div>
                )}
              </Card>
            );
          })
        )}
      </section>

      {/* New Track Dialog */}
      <Dialog
        open={newOpen}
        onClose={() => setNewOpen(false)}
        title="New Learning Track"
        description="Define a focused curriculum of sequential, actionable lessons."
        maxWidth="lg"
      >
        <form onSubmit={handleCreateTrack} className="space-y-4">
          <Input
            label="Track title"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="e.g. TypeScript Fundamentals"
            required
          />
          <Textarea
            label="Description (optional)"
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="What outcome are you aiming for?"
            rows={2}
          />

          <div className="space-y-2.5 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-sm font-medium text-[#e2e8f0]">Curriculum lessons</label>
              {hasGeminiKey && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={handleGenerateSyllabus}
                  disabled={genLoading || !newTitle.trim()}
                >
                  {genLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5 text-[#818cf8]" />
                  )}
                  <span>{genLoading ? 'Generating...' : 'Generate Syllabus'}</span>
                </Button>
              )}
            </div>

            {genError && (
              <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {genError}
              </p>
            )}

            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {newSteps.map((step, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <span className="w-6 text-right text-xs font-mono tabular-nums text-[#64748b] shrink-0">
                    {idx + 1}.
                  </span>
                  <input
                    type="text"
                    value={step}
                    onChange={(e) => {
                      const next = [...newSteps];
                      next[idx] = e.target.value;
                      setNewSteps(next);
                    }}
                    placeholder={`Lesson ${idx + 1}`}
                    className="flex-1 rounded-xl border border-[#334155] bg-[#0f172a] px-3 py-2 text-sm text-[#e2e8f0] placeholder:text-[#64748b] focus:border-[#818cf8] focus:outline-none min-h-[40px]"
                  />
                  {newSteps.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setNewSteps(newSteps.filter((_, i) => i !== idx))}
                      aria-label={`Remove lesson ${idx + 1}`}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-[#94a3b8] hover:bg-rose-500/15 hover:text-rose-300 cursor-pointer shrink-0"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <Button
              size="sm"
              variant="ghost"
              onClick={() => setNewSteps([...newSteps, ''])}
            >
              <Plus className="h-4 w-4" />
              <span>Add another step</span>
            </Button>
          </div>

          <div className="flex justify-end gap-2.5 border-t border-[#334155]/70 pt-4">
            <Button variant="secondary" onClick={() => setNewOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!newTitle.trim() || genLoading}>
              Create Track
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Edit Track Dialog */}
      <Dialog
        open={Boolean(editTrack)}
        onClose={() => setEditTrack(null)}
        title="Edit Track"
        description="Rename, add, remove, or reorder lessons. Changes save together."
        maxWidth="lg"
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <Input
            label="Track title"
            value={editTitle}
            onChange={(e) => setEditTitle(e.target.value)}
            required
          />
          <Textarea
            label="Description"
            value={editDesc}
            onChange={(e) => setEditDesc(e.target.value)}
            rows={2}
          />

          <div className="space-y-2">
            <p className="text-sm font-medium text-[#e2e8f0]">Lessons (drag or use arrows)</p>
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {editLessons.map((lesson, idx) => (
                <div
                  key={lesson.key}
                  draggable
                  onDragStart={() => setDragIdx(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragIdx !== null) moveEditLesson(dragIdx, idx);
                    setDragIdx(null);
                  }}
                  onDragEnd={() => setDragIdx(null)}
                  className="flex items-center gap-1.5 rounded-xl border border-[#334155] bg-[#0f172a] px-2 py-1.5"
                >
                  <GripVertical className="h-4 w-4 text-[#475569] cursor-grab shrink-0" />
                  <input
                    type="text"
                    value={lesson.title}
                    onChange={(e) => {
                      const next = [...editLessons];
                      next[idx] = { ...next[idx], title: e.target.value };
                      setEditLessons(next);
                    }}
                    className="flex-1 min-w-0 bg-transparent px-1.5 py-1 text-sm text-[#e2e8f0] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveEditLesson(idx, idx - 1)}
                    aria-label="Move lesson up"
                    className="p-1 text-[#94a3b8] hover:text-[#e2e8f0] disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === editLessons.length - 1}
                    onClick={() => moveEditLesson(idx, idx + 1)}
                    aria-label="Move lesson down"
                    className="p-1 text-[#94a3b8] hover:text-[#e2e8f0] disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditLessons(editLessons.filter((_, i) => i !== idx))}
                    aria-label="Remove lesson"
                    className="p-1 text-[#94a3b8] hover:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                setEditLessons([
                  ...editLessons,
                  { key: nextTempKey(), title: '', is_completed: false },
                ])
              }
            >
              <Plus className="h-4 w-4" />
              <span>Add lesson</span>
            </Button>
          </div>

          <div className="flex justify-end gap-2.5 border-t border-[#334155]/70 pt-4">
            <Button variant="secondary" onClick={() => setEditTrack(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!editTitle.trim()}>
              Save Changes
            </Button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteTrack}
        title="Delete this track?"
        description={
          deleteTarget
            ? `This permanently deletes "${deleteTarget.title}" and all of its lessons. Tasks already completed in Analytics stay intact.`
            : ''
        }
        confirmLabel="Delete track"
        destructive
      />
    </div>
  );
};
