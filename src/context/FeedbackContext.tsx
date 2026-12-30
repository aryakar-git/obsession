import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { Modal } from '../components/Modal';

export type ToastTone = 'success' | 'error' | 'info';

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

export interface ConfirmOptions {
  title: string;
  message?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'default' | 'danger';
}

interface FeedbackValue {
  toast: (message: string, tone?: ToastTone) => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

const FeedbackContext = createContext<FeedbackValue | null>(null);

export function useFeedback(): FeedbackValue {
  const value = useContext(FeedbackContext);
  if (!value) throw new Error('useFeedback must be used inside FeedbackProvider');
  return value;
}

const TOAST_ICON: Record<ToastTone, ReactNode> = {
  success: <CheckCircle2 size={18} className="text-gold-300" aria-hidden="true" />,
  error: <AlertTriangle size={18} className="text-ember-400" aria-hidden="true" />,
  info: <Info size={18} className="text-gold-200" aria-hidden="true" />,
};

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, number>());

  const dismissToast = useCallback((id: number) => {
    setToasts((list) => list.filter((t) => t.id !== id));
    const timer = timers.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timers.current.delete(id);
    }
  }, []);

  const toast = useCallback(
    (message: string, tone: ToastTone = 'success') => {
      const id = nextId.current;
      nextId.current += 1;
      setToasts((list) => [...list.slice(-3), { id, message, tone }]);
      const timer = window.setTimeout(() => dismissToast(id), tone === 'error' ? 6000 : 4200);
      timers.current.set(id, timer);
    },
    [dismissToast],
  );

  const [confirmOptions, setConfirmOptions] = useState<ConfirmOptions | null>(null);
  const resolverRef = useRef<((ok: boolean) => void) | null>(null);

  const confirm = useCallback((options: ConfirmOptions): Promise<boolean> => {
    // If a confirmation is already open, treat it as cancelled first.
    resolverRef.current?.(false);
    return new Promise<boolean>((resolve) => {
      resolverRef.current = (ok: boolean) => {
        resolverRef.current = null;
        setConfirmOptions(null);
        resolve(ok);
      };
      setConfirmOptions(options);
    });
  }, []);

  const closeConfirm = useCallback((ok: boolean) => {
    resolverRef.current?.(ok);
  }, []);

  const value = useMemo<FeedbackValue>(() => ({ toast, confirm }), [toast, confirm]);

  const options = confirmOptions ?? undefined;
  const danger = options?.tone === 'danger';

  return (
    <FeedbackContext.Provider value={value}>
      {children}

      {/* Toasts */}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-4 z-[95] flex flex-col items-center gap-2 px-4 sm:inset-x-auto sm:right-5 sm:items-end"
        aria-live="polite"
        aria-atomic="false"
      >
        <AnimatePresence initial={false}>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: 14, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.97 }}
              transition={{ duration: 0.2 }}
              className="toast pointer-events-auto"
              role="status"
            >
              {TOAST_ICON[t.tone]}
              <p className="min-w-0 flex-1 break-words">{t.message}</p>
              <button
                type="button"
                className="btn btn-quiet btn-icon-sm -mr-1.5 -mt-1.5 shrink-0"
                onClick={() => dismissToast(t.id)}
                aria-label="Dismiss notification"
              >
                <X size={14} />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Confirm dialog */}
      <Modal
        open={confirmOptions !== null}
        onClose={() => closeConfirm(false)}
        title={options?.title ?? ''}
        icon={danger ? <AlertTriangle size={20} className="text-ember-300" aria-hidden="true" /> : <Info size={20} aria-hidden="true" />}
        size="sm"
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => closeConfirm(false)}>
              {options?.cancelLabel ?? 'Cancel'}
            </button>
            <button type="button" className={danger ? 'btn btn-danger' : 'btn btn-gold'} onClick={() => closeConfirm(true)}>
              {options?.confirmLabel ?? 'Confirm'}
            </button>
          </>
        }
      >
        {options?.message ? <div className="text-sm leading-relaxed text-cream-200">{options.message}</div> : null}
      </Modal>
    </FeedbackContext.Provider>
  );
}
