import { useEffect, useState } from 'react';
import { api, Me, MyDebt, OwedToMeBill, RecentBill } from '../api';
import { BillRow } from '../components/BillRow';
import { Empty, Spinner } from '../components/ui';
import { money } from '../format';
import { useT } from '../i18n';

export type HomeTarget = 'debts' | 'owed' | 'stats' | 'cards' | 'settings' | 'bills';

/** Сколько последних чеков показывать на главной; остальные — на экране «Cheklar». */
const RECENT_ON_HOME = 5;

/**
 * Главная (вариант B1): приветствие, выбор группы, плитки 2×2 — «Qarzlarim»,
 * «Menga qarz», «Statistika», «Kartalarim» — и «So‘nggi cheklar» группы.
 * «＋ Yangi chek» — одна кнопка внизу, её рисует App.
 */
export function Home({
  me,
  groupId,
  onGroupChange,
  onOpen,
  onOpenBill,
}: {
  me: Me;
  groupId: string | null;
  onGroupChange: (groupId: string) => void;
  onOpen: (target: HomeTarget) => void;
  onOpenBill: (billId: string) => void;
}) {
  const t = useT();
  const [debts, setDebts] = useState<{ myDebts: MyDebt[]; owedToMe: OwedToMeBill[] } | null>(null);
  const [bills, setBills] = useState<RecentBill[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .debts()
      .then(setDebts)
      .catch((e) => setError((e as Error).message));
  }, []);

  useEffect(() => {
    setBills(null);
    if (!groupId) return;
    let alive = true;
    api
      .recentBills(groupId, { limit: RECENT_ON_HOME })
      .then((r) => alive && setBills(r.bills))
      .catch((e) => alive && setError((e as Error).message));
    return () => {
      alive = false;
    };
  }, [groupId]);

  const pending = debts?.myDebts.filter((d) => d.status === 'PENDING') ?? [];
  const iOwe = pending.reduce((acc, d) => acc + d.amountDue, 0);
  const owedBills = debts?.owedToMe.filter((b) => b.pendingAmount > 0) ?? [];
  const owedToMe = owedBills.reduce((acc, b) => acc + b.pendingAmount, 0);
  const owedPeople = new Set(
    owedBills.flatMap((b) => b.debtors.filter((d) => d.status === 'PENDING').map((d) => d.userId)),
  ).size;
  const card = me.user.card;

  return (
    <>
      <div className="topbar home-top">
        <div className="grow">
          <div className="hint small">{t.home.hello}</div>
          <h1 className="ellipsis">{me.user.fullName}</h1>
        </div>
        {me.groups.length > 1 && (
          <select aria-label={t.home.group} value={groupId ?? ''} onChange={(e) => onGroupChange(e.target.value)}>
            {me.groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title}
              </option>
            ))}
          </select>
        )}
        {me.groups.length === 1 && <span className="group-pill ellipsis">{me.groups[0].title}</span>}
        {/* Язык приложения и язык таблицы в группе — в настройках. */}
        <button className="settings-btn" aria-label={t.settings.title} title={t.settings.title} onClick={() => onOpen('settings')}>
          ⚙️
        </button>
      </div>

      <div className="page">
        {error && <div className="notice error">{error}</div>}

        <div className="tiles">
          <button className="tile" onClick={() => onOpen('debts')}>
            <span className="tile-icon">💸</span>
            <span className="tile-title">{t.home.myDebts}</span>
            {debts ? (
              <span className={`amount ${iOwe > 0 ? 'debt' : 'paid'}`}>{money(iOwe)}</span>
            ) : (
              <span className="hint">…</span>
            )}
            <span className="hint small">{pending.length ? t.home.billsCount(pending.length) : t.home.noDebt}</span>
          </button>
          <button className="tile" onClick={() => onOpen('owed')}>
            <span className="tile-icon">🤝</span>
            <span className="tile-title">{t.home.owedToMe}</span>
            {debts ? <span className="amount paid">{money(owedToMe)}</span> : <span className="hint">…</span>}
            <span className="hint small">{owedPeople ? t.home.peopleCount(owedPeople) : t.home.allReturned}</span>
          </button>
          <button className="tile" onClick={() => onOpen('stats')} disabled={!groupId}>
            <span className="tile-icon">📊</span>
            <span className="tile-title">{t.home.stats}</span>
            <span className="hint small">{t.home.statsHint}</span>
          </button>
          <button className="tile" onClick={() => onOpen('cards')}>
            <span className="tile-icon">💳</span>
            <span className="tile-title">{t.home.cards}</span>
            <span className="hint small">{card ? `•••• ${card.number.slice(-4)}` : t.home.addCard}</span>
          </button>
        </div>

        <div className="row between">
          <h2>{t.home.recentBills}</h2>
          {groupId && bills && bills.length > 0 && (
            <button className="ghost small" onClick={() => onOpen('bills')}>
              {t.home.allBills} ›
            </button>
          )}
        </div>
        {!groupId && <Empty icon="👥">{t.home.openFromGroupToSee}</Empty>}
        {groupId && !bills && !error && <Spinner />}
        {bills && bills.length === 0 && <Empty icon="🧾">{t.home.noBills}</Empty>}
        {bills && bills.length > 0 && (
          <div className="card list">
            {bills.map((b) => (
              <BillRow key={b.billId} bill={b} onOpen={onOpenBill} />
            ))}
          </div>
        )}
      </div>
    </>
  );
}
