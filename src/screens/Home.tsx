import { useEffect, useState } from 'react';
import { api, Me, MyDebt, OwedToMeBill, RecentBill } from '../api';
import { Empty, Spinner } from '../components/ui';
import { date, money } from '../format';

export type HomeTarget = 'debts' | 'owed' | 'stats' | 'cards';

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
      .recentBills(groupId, 10)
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
          <div className="hint small">Salom,</div>
          <h1 className="ellipsis">{me.user.fullName}</h1>
        </div>
        {me.groups.length > 1 && (
          <select aria-label="Guruh" value={groupId ?? ''} onChange={(e) => onGroupChange(e.target.value)}>
            {me.groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title}
              </option>
            ))}
          </select>
        )}
        {me.groups.length === 1 && <span className="group-pill ellipsis">{me.groups[0].title}</span>}
      </div>

      <div className="page">
        {error && <div className="notice error">{error}</div>}

        <div className="tiles">
          <button className="tile" onClick={() => onOpen('debts')}>
            <span className="tile-icon">💸</span>
            <span className="tile-title">Qarzlarim</span>
            {debts ? (
              <span className={`amount ${iOwe > 0 ? 'debt' : 'paid'}`}>{money(iOwe)}</span>
            ) : (
              <span className="hint">…</span>
            )}
            <span className="hint small">{pending.length ? `${pending.length} ta chek` : 'Qarz yo‘q'}</span>
          </button>
          <button className="tile" onClick={() => onOpen('owed')}>
            <span className="tile-icon">🤝</span>
            <span className="tile-title">Menga qarz</span>
            {debts ? <span className="amount paid">{money(owedToMe)}</span> : <span className="hint">…</span>}
            <span className="hint small">{owedPeople ? `${owedPeople} kishi` : 'Hamma qaytardi'}</span>
          </button>
          <button className="tile" onClick={() => onOpen('stats')} disabled={!groupId}>
            <span className="tile-icon">📊</span>
            <span className="tile-title">Statistika</span>
            <span className="hint small">Hafta · Oy · Yil</span>
          </button>
          <button className="tile" onClick={() => onOpen('cards')}>
            <span className="tile-icon">💳</span>
            <span className="tile-title">Kartalarim</span>
            <span className="hint small">{card ? `•••• ${card.number.slice(-4)}` : 'Karta qo‘shing'}</span>
          </button>
        </div>

        <h2>So‘nggi cheklar</h2>
        {!groupId && <Empty icon="👥">Cheklarni ko‘rish uchun ilovani guruhdan oching</Empty>}
        {groupId && !bills && !error && <Spinner />}
        {bills && bills.length === 0 && <Empty icon="🧾">Bu guruhda hali chek yo‘q</Empty>}
        {bills && bills.length > 0 && (
          <div className="card list">
            {bills.map((b) => (
              <button className="list-row bill-row" key={b.billId} onClick={() => onOpenBill(b.billId)}>
                <div className="grow">
                  <div className="ellipsis" style={{ fontWeight: 600 }}>
                    {date(b.createdAt)} · {money(b.totalAmount)} so‘m
                  </div>
                  <div className="hint small ellipsis">
                    {b.isMePayer ? 'Siz to‘lagansiz' : b.payerName}
                    {b.debtorsCount > 0 && (
                      <>
                        {' · '}
                        <span className={b.paidCount === b.debtorsCount ? 'paid-text' : undefined}>
                          {b.paidCount}/{b.debtorsCount}
                        </span>
                      </>
                    )}
                  </div>
                </div>
                <MyShare bill={b} />
                <span className="chevron">›</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

/** Моя доля: должен — красным, вернул — зелёным; плательщику — галочка, когда вернули все. */
function MyShare({ bill }: { bill: RecentBill }) {
  if (bill.isMePayer) {
    return bill.paidCount === bill.debtorsCount ? <span className="amount small paid">✓</span> : null;
  }
  if (bill.myAmount === null) return null;
  return <span className={`amount small ${bill.myStatus === 'PAID' ? 'paid' : 'debt'}`}>{money(bill.myAmount)}</span>;
}
