import React, { useEffect, useState } from 'react';
import { Moon, Sparkles, Loader2, ShieldAlert } from 'lucide-react';
import { db, ensureDefaults } from '@/db';
import { getTodayStr } from '@/lib/dates';
import { generateDailyReview, type DailyReviewResult } from '@/lib/gemini';
import { Button, Dialog } from '@/components/ui/Primitives';

interface DailyReviewModalProps {
  open: boolean;
  onClose: () => void;
}

export const DailyReviewModal: React.FC<DailyReviewModalProps> = ({ open, onClose }) => {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<DailyReviewResult | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setResult(null);

    const run = async () => {
      const today = getTodayStr();
      const [settings, allItems] = await Promise.all([ensureDefaults(), db.items.toArray()]);
      const todayItems = allItems.filter(
        (i) => i.planned_date === today || (i.planned_date < today && i.status === 'pending')
      );
      const completed = todayItems.filter((i) => i.status === 'done');
      const pending = todayItems.filter((i) => i.status === 'pending');

      const review = await generateDailyReview(settings.gemini_api_key || '', completed, pending);
      if (!active) return;
      setResult(review);
      setLoading(false);
    };

    void run();
    return () => {
      active = false;
    };
  }, [open]);

  const subtitle =
    result?.source === 'gemini'
      ? 'ASCEND AI · GENERATED WITH GEMINI'
      : result?.source === 'local'
      ? 'LOCAL SUMMARY'
      : 'ASCEND AI';

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Daily Review"
      subtitle={subtitle}
      icon={<Sparkles className="h-5 w-5" />}
      maxWidth="md"
      footer={
        <Button glow onClick={onClose}>
          <Moon className="h-4 w-4" />
          <span>Goodnight</span>
        </Button>
      }
    >
      {loading ? (
        <div className="py-12 flex flex-col items-center justify-center gap-3 text-sm text-[#94a3b8]">
          <Loader2 className="h-6 w-6 animate-spin text-[#8ea2ff]" />
          <span>Reflecting on your day...</span>
        </div>
      ) : (
        result && (
          <div className="space-y-4">
            {result.source === 'local' && result.reason && (
              <div className="flex items-start gap-2.5 rounded-xl border border-[#2b3650] bg-[#121829]/80 px-3.5 py-2.5 text-xs text-[#94a3b8]">
                <ShieldAlert className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                <span>{result.reason}</span>
              </div>
            )}

            <div className="space-y-4 text-[15px] leading-relaxed text-[#e8edf5]">
              {result.summary
                .split(/\n{2,}/)
                .map((para) => para.trim())
                .filter(Boolean)
                .map((para, idx) => (
                  <p key={idx}>{para}</p>
                ))}
            </div>
          </div>
        )
      )}
    </Dialog>
  );
};
