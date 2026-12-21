import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { createPortal } from 'react-dom';

type ToastKind = 'success' | 'error' | 'info';
type ToastItem = { id: number; kind: ToastKind; message: string };

const ToastContext = createContext<{ toast: (message: string, kind?: ToastKind) => void }>({
  toast: () => {},
});

export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const idRef = useRef(1);

  const dismiss = useCallback((id: number) => {
    setItems((list) => list.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback(
    (message: string, kind: ToastKind = 'info') => {
      const id = idRef.current++;
      setItems((list) => [...list.slice(-3), { id, kind, message }]);
      window.setTimeout(() => dismiss(id), kind === 'error' ? 6000 : 3500);
    },
    [dismiss],
  );

  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {createPortal(
        <div className="pointer-events-none fixed right-4 top-4 z-[200] flex w-[min(92vw,380px)] flex-col gap-2">
          {items.map((item) => (
            <div
              key={item.id}
              className="pointer-events-auto flex animate-scale-in items-start gap-2.5 rounded-xl border border-white/10 bg-zinc-900/95 px-3.5 py-3 text-sm text-zinc-100 shadow-2xl shadow-black/50 backdrop-blur"
              role="status"
            >
              {item.kind === 'success' && <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-400" />}
              {item.kind === 'error' && <AlertCircle className="mt-0.5 size-4 shrink-0 text-red-400" />}
              {item.kind === 'info' && <Info className="mt-0.5 size-4 shrink-0 text-indigo-400" />}
              <span className="min-w-0 flex-1 break-words">{item.message}</span>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                className="cursor-pointer rounded p-0.5 text-zinc-500 hover:bg-white/10 hover:text-white"
                aria-label="Dismiss notification"
              >
                <X className="size-3.5" />
              </button>
            </div>
          ))}
        </div>,
        document.body,
      )}
    </ToastContext.Provider>
  );
}
