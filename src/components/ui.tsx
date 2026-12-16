import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { card as formatCard, isMaskedCard, money as formatMoney } from '../format';
import { useT } from '../i18n';
import { copyText, haptic } from '../telegram';
import { Icon, IconName } from './icons';

export function Spinner() {
  const t = useT();
  return <div className="spinner" aria-label={t.common.loading} />;
}

export function Empty({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <Icon name={icon} size={28} />
      </div>
      {children}
    </div>
  );
}

export function StatusBadge({ status }: { status: 'PENDING' | 'PAID' }) {
  const t = useT();
  return status === 'PAID' ? (
    <span className="badge paid">{t.common.statusPaid}</span>
  ) : (
    <span className="badge pending">{t.common.statusPending}</span>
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

/** Сумма с пробелами между разрядами; нажатие копирует её без пробелов — только цифры. */
export function CopyAmount({ amount, className = 'amount big' }: { amount: number; className?: string }) {
  const t = useT();
  const toast = useToast();
  return (
    <button
      type="button"
      className={`copy-amount ${className}`}
      title={t.common.copy}
      onClick={async () => {
        const ok = await copyText(String(Math.round(amount)));
        haptic(ok ? 'success' : 'error');
        toast(ok ? t.common.amountCopied : t.common.copyFailed);
      }}
    >
      {formatMoney(amount)} <Icon name="copy" size={16} />
    </button>
  );
}

/** Номер карты с кнопкой копирования (без пробелов — так банковские приложения вставляют его целиком). */
export function CardNumber({ number, holder, bank }: { number: string; holder?: string | null; bank?: string | null }) {
  const t = useT();
  const toast = useToast();
  const caption = [holder, bank].filter(Boolean).join(' · ');
  return (
    <div className="cardnum">
      <Icon name="card" />
      <div className="grow">
        <code>{formatCard(number)}</code>
        {caption && <div className="hint small">{caption}</div>}
      </div>
      {/* Замаскированный номер копировать незачем: по нему не перевести. */}
      {!isMaskedCard(number) && (
        <button
          className="round"
          aria-label={t.common.copyCard}
          title={t.common.copyCard}
          onClick={async () => {
            const ok = await copyText(number);
            haptic(ok ? 'success' : 'error');
            toast(ok ? t.common.cardCopied : t.common.copyFailed);
          }}
        >
          <Icon name="copy" size={18} />
        </button>
      )}
    </div>
  );
}

/** Шапка вложенного экрана: круглая кнопка «назад» (или «закрыть») и заголовок. */
export function ScreenHeader({
  title,
  onBack,
  close = false,
  disabled = false,
  children,
}: {
  title: string;
  onBack: () => void;
  /** Крестик вместо стрелки — выход из мастера без сохранения. */
  close?: boolean;
  disabled?: boolean;
  /** Что-то справа: счётчик шагов, кнопка. */
  children?: ReactNode;
}) {
  const t = useT();
  const label = close ? t.common.cancel : t.common.back;
  return (
    <div className="topbar">
      <button className="round" aria-label={label} title={label} onClick={onBack} disabled={disabled}>
        <Icon name={close ? 'close' : 'back'} size={close ? 18 : 20} stroke={2.4} />
      </button>
      <h1 className="ellipsis">{title}</h1>
      {children}
    </div>
  );
}
