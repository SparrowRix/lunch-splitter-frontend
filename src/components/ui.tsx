import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { card as formatCard } from '../format';
import { copyText, haptic } from '../telegram';

export function Spinner() {
  return <div className="spinner" aria-label="Yuklanmoqda" />;
}

export function Empty({ icon, children }: { icon: string; children: ReactNode }) {
  return (
    <div className="empty">
      <div className="icon">{icon}</div>
      {children}
    </div>
  );
}

export function StatusBadge({ status }: { status: 'PENDING' | 'PAID' }) {
  return status === 'PAID' ? (
    <span className="badge paid">To‘langan</span>
  ) : (
    <span className="badge pending">Kutilmoqda</span>
  );
}

const ToastContext = createContext<(message: string) => void>(() => undefined);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const show = useCallback((text: string) => {
    setMessage(text);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMessage(null), 2200);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      {message && (
        <div className="toast" role="status">
          {message}
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}

/** Номер карты с кнопкой копирования (без пробелов — так банковские приложения вставляют его целиком). */
export function CardNumber({ number, holder, bank }: { number: string; holder?: string | null; bank?: string | null }) {
  const toast = useToast();
  const caption = [holder, bank].filter(Boolean).join(' · ');
  return (
    <div className="cardnum">
      <div className="grow">
        <code>{formatCard(number)}</code>
        {caption && <div className="hint small">{caption}</div>}
      </div>
      <button
        className="secondary small"
        onClick={async () => {
          const ok = await copyText(number);
          haptic(ok ? 'success' : 'error');
          toast(ok ? 'Karta raqami nusxalandi' : 'Nusxalab bo‘lmadi');
        }}
      >
        Nusxalash
      </button>
    </div>
  );
}
