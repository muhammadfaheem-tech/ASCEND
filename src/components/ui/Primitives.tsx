import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { playSound } from '@/lib/sound';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  silent?: boolean;
  glow?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'primary',
      size = 'md',
      className = '',
      onClick,
      silent = false,
      glow = false,
      type = 'button',
      ...rest
    },
    ref
  ) => {
    const base =
      'inline-flex items-center justify-center gap-2 font-medium rounded-xl transition-all whitespace-nowrap shrink-0 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8ea2ff]';
    const variants: Record<ButtonVariant, string> = {
      primary: `bg-[#6366f1] text-white hover:bg-[#585cf0] active:bg-[#4f46e5] ${
        glow ? 'ascend-glow-btn' : ''
      }`,
      secondary:
        'bg-[#1e263c] text-[#dbe3f2] border border-[#2d3a56] hover:bg-[#26304c] hover:border-[#3b4b6e]',
      ghost: 'text-[#94a3b8] hover:text-[#f1f5f9] hover:bg-[#1e263c]/80',
      danger: 'bg-rose-500/15 text-rose-300 border border-rose-500/30 hover:bg-rose-500/25',
    };
    const sizes: Record<ButtonSize, string> = {
      sm: 'text-xs px-3.5 py-1.5 min-h-[36px]',
      md: 'text-sm px-4 py-2 min-h-[40px]',
      lg: 'text-sm px-5 py-2.5 min-h-[44px]',
    };

    const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
      if (!silent) playSound('click');
      onClick?.(e);
    };

    return (
      <button
        ref={ref}
        type={type}
        onClick={handleClick}
        className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
        {...rest}
      />
    );
  }
);
Button.displayName = 'Button';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ label, hint, error, id, className = '', ...rest }, ref) => {
    const inputId = id || (label ? `input-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` : undefined);
    return (
      <div className="w-full space-y-1.5">
        {label && (
          <label htmlFor={inputId} className="block text-sm font-medium text-[#e2e8f0]">
            {label}
          </label>
        )}
        <input
          ref={ref}
          id={inputId}
          className={`w-full rounded-xl bg-[#0e1424] border ${
            error ? 'border-rose-500/60' : 'border-[#26314c]'
          } px-3.5 py-2.5 text-sm text-[#f1f5f9] placeholder:text-[#64748b] transition-colors focus:border-[#8ea2ff] focus:outline-none min-h-[42px] ${className}`}
          {...rest}
        />
        {error && <p className="text-xs text-rose-400">{error}</p>}
        {!error && hint && <p className="text-xs text-[#94a3b8]">{hint}</p>}
      </div>
    );
  }
);
Input.displayName = 'Input';

interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ label, hint, id, className = '', ...rest }, ref) => {
    const taId = id || (label ? `ta-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` : undefined);
    return (
      <div className="w-full space-y-1.5">
        {label && (
          <label htmlFor={taId} className="block text-sm font-medium text-[#e2e8f0]">
            {label}
          </label>
        )}
        <textarea
          ref={ref}
          id={taId}
          className={`w-full rounded-xl bg-[#0e1424] border border-[#26314c] px-3.5 py-2.5 text-sm text-[#f1f5f9] placeholder:text-[#64748b] transition-colors focus:border-[#8ea2ff] focus:outline-none resize-y ${className}`}
          {...rest}
        />
        {hint && <p className="text-xs text-[#94a3b8]">{hint}</p>}
      </div>
    );
  }
);
Textarea.displayName = 'Textarea';

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  elevated?: boolean;
}

export const Card: React.FC<CardProps> = ({ className = '', elevated = false, children, ...rest }) => (
  <div
    className={`rounded-2xl border border-[#26314c] ${
      elevated ? 'bg-[#171f33] shadow-xl shadow-black/30' : 'bg-[#151c2e]/90'
    } ${className}`}
    {...rest}
  >
    {children}
  </div>
);

interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({ icon, title, description, action }) => (
  <div className="rounded-2xl border border-dashed border-[#26314c] bg-[#151c2e]/50 px-6 py-10 text-center">
    <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-[#1e263c] text-[#8ea2ff] border border-[#2d3a56]">
      {icon}
    </div>
    <h3 className="text-base font-semibold text-[#f1f5f9]">{title}</h3>
    <p className="mx-auto mt-1.5 max-w-sm text-sm leading-relaxed text-[#94a3b8]">{description}</p>
    {action && <div className="mt-5 flex justify-center">{action}</div>}
  </div>
);

export type StatusTone = 'indigo' | 'emerald' | 'amber' | 'orange' | 'slate' | 'rose';

interface StatusLabelProps {
  tone?: StatusTone;
  icon?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export const StatusLabel: React.FC<StatusLabelProps> = ({
  tone = 'slate',
  icon,
  children,
  className = '',
}) => {
  const tones: Record<StatusTone, string> = {
    indigo: 'text-[#8ea2ff]',
    emerald: 'text-emerald-400',
    amber: 'text-amber-400',
    orange: 'text-orange-400',
    slate: 'text-[#94a3b8]',
    rose: 'text-rose-400',
  };
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-medium ${tones[tone]} ${className}`}>
      {icon}
      <span>{children}</span>
    </span>
  );
};

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  description?: string;
  icon?: React.ReactNode;
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl';
  children: React.ReactNode;
  hideCloseButton?: boolean;
  footer?: React.ReactNode;
}

export const Dialog: React.FC<DialogProps> = ({
  open,
  onClose,
  title,
  subtitle,
  description,
  icon,
  maxWidth = 'md',
  children,
  hideCloseButton = false,
  footer,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const lastFocusedRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const titleId = `dialog-title-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    lastFocusedRef.current = document.activeElement as HTMLElement | null;

    const timer = window.setTimeout(() => {
      const focusable = panelRef.current?.querySelector<HTMLElement>(
        'input, textarea, select, button:not([data-close-ignore])'
      );
      (focusable || panelRef.current)?.focus();
    }, 20);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key === 'Tab' && panelRef.current) {
        const items = panelRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearTimeout(timer);
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKeyDown);
      lastFocusedRef.current?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  const widths: Record<'sm' | 'md' | 'lg' | 'xl', string> = {
    sm: 'max-w-sm',
    md: 'max-w-lg',
    lg: 'max-w-xl',
    xl: 'max-w-2xl',
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div
        className="fixed inset-0 bg-[#060913]/65 backdrop-blur-md"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        tabIndex={-1}
        className={`relative z-10 w-full ${widths[maxWidth]} max-h-[90dvh] flex flex-col rounded-t-2xl sm:rounded-2xl border border-[#2d3955] bg-[#1a2236] shadow-2xl shadow-black/60 animate-scale-in focus:outline-none overflow-hidden`}
      >
        <div className="flex items-center justify-between gap-4 border-b border-[#2b3650] bg-[#1e273e]/80 px-6 py-4">
          <div className="flex items-center gap-3.5 min-w-0">
            {icon && (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#6366f1]/20 text-[#8ea2ff] border border-[#6366f1]/30">
                {icon}
              </div>
            )}
            <div className="min-w-0">
              <h2 id={titleId} className="text-lg font-bold text-white leading-snug">
                {title}
              </h2>
              {subtitle && (
                <p className="text-[11px] font-semibold tracking-wider text-[#8ea2ff] uppercase mt-0.5">
                  {subtitle}
                </p>
              )}
              {description && !subtitle && (
                <p className="mt-0.5 text-xs text-[#94a3b8] leading-relaxed">{description}</p>
              )}
            </div>
          </div>
          {!hideCloseButton && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dialog"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[#94a3b8] hover:bg-[#2b3650] hover:text-white transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <div className="overflow-y-auto px-6 py-5 flex-1">{children}</div>
        {footer && (
          <div className="border-t border-[#2b3650] bg-[#171e30]/70 px-6 py-4 flex items-center justify-end gap-2.5">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  busy = false,
}) => (
  <Dialog open={open} onClose={onClose} title={title} maxWidth="sm">
    <p className="text-sm leading-relaxed text-[#cbd5e1]">{description}</p>
    <div className="mt-6 flex flex-wrap justify-end gap-2.5">
      <Button variant="secondary" onClick={onClose} disabled={busy}>
        {cancelLabel}
      </Button>
      <Button
        variant={destructive ? 'danger' : 'primary'}
        onClick={onConfirm}
        disabled={busy}
      >
        {busy ? 'Working...' : confirmLabel}
      </Button>
    </div>
  </Dialog>
);
