import { AnimatePresence, motion } from 'motion/react';
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { RoyalSvg } from './RoyalIcons';

export type ToastKind = 'success' | 'error' | 'info' | 'chat';

export interface ToastInput {
  type?: ToastKind;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
  durationMs?: number;
}

interface ToastRecord extends ToastInput {
  id: string;
  type: ToastKind;
}

type Listener = (toast: ToastRecord) => void;
const listeners = new Set<Listener>();

export function showToast(input: ToastInput): void {
  const id = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const record: ToastRecord = {
    ...input,
    id,
    type: input.type || 'info',
  };
  listeners.forEach((fn) => fn(record));
}

export const ToastViewport: React.FC<{ hasHeader?: boolean }> = ({ hasHeader = true }) => {
  const [toasts, setToasts] = useState<ToastRecord[]>([]);

  useEffect(() => {
    const onToast: Listener = (incoming) => {
      setToasts((prev) => {
        const deduped = prev.filter(
          (t) => !(t.title === incoming.title && t.message === incoming.message)
        );
        return [incoming, ...deduped].slice(0, 3);
      });

      const delay = incoming.durationMs ?? 4500;
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== incoming.id));
      }, delay);
    };

    listeners.add(onToast);
    return () => {
      listeners.delete(onToast);
    };
  }, []);

  if (typeof document === 'undefined') return null;

  const dismiss = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const stylesFor = (kind: ToastKind) => {
    switch (kind) {
      case 'success':
        return {
          border: 'border-emerald-400/80',
          badgeBg: 'bg-emerald-600 text-white',
          titleColor: 'text-emerald-200',
          icon: 'check' as const,
        };
      case 'error':
        return {
          border: 'border-red-400/85',
          badgeBg: 'bg-red-600 text-white',
          titleColor: 'text-red-200',
          icon: 'close' as const,
        };
      case 'chat':
        return {
          border: 'border-[#FDE68A]/90',
          badgeBg: 'bg-emerald-600 text-white',
          titleColor: 'text-[#FDE68A]',
          icon: 'bell' as const,
        };
      default:
        return {
          border: 'border-[#FDE68A]/85',
          badgeBg: 'bg-[#6D28D9] text-[#FDE68A]',
          titleColor: 'text-[#FDE68A]',
          icon: 'bell' as const,
        };
    }
  };

  return createPortal(
    <div
      role="region"
      aria-label="Notifications"
      style={{
        top: hasHeader ? '74px' : '16px',
      }}
      className="fixed left-1/2 -translate-x-1/2 z-[9999] w-[calc(100%-1.5rem)] max-w-md pointer-events-none flex flex-col gap-2.5"
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const st = stylesFor(toast.type);
          return (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: -14, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.96 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className={`pointer-events-auto w-full rounded-2xl bg-[#220747]/98 backdrop-blur-xl border ${st.border} shadow-2xl shadow-[#0E021F]/90 px-4 py-3 flex items-start gap-3 text-left`}
            >
              <span
                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${st.badgeBg}`}
              >
                <RoyalSvg kind={st.icon} className="w-4 h-4" />
              </span>

              <div className="min-w-0 flex-1 space-y-0.5">
                <p className={`text-xs sm:text-sm font-bold leading-snug break-words ${st.titleColor}`}>
                  {toast.title}
                </p>
                {toast.message && (
                  <p className="text-xs text-white/95 leading-relaxed break-words">
                    {toast.message}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {toast.actionLabel && toast.onAction && (
                  <button
                    type="button"
                    onClick={() => {
                      toast.onAction?.();
                      dismiss(toast.id);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-[#F5C94C] text-[#1E073B] text-[11px] font-bold hover:brightness-105 cursor-pointer whitespace-nowrap"
                  >
                    {toast.actionLabel}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => dismiss(toast.id)}
                  aria-label="Dismiss notification"
                  className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-white/90 flex items-center justify-center cursor-pointer"
                >
                  <RoyalSvg kind="close" className="w-3.5 h-3.5" />
                </button>
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>,
    document.body
  );
};
