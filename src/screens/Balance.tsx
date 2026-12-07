import { useCallback, useEffect, useState } from 'react';
import { api, MyDebt, OwedToMeBill } from '../api';
import { CardNumber, CopyAmount, Empty, ScreenHeader, Spinner, StatusBadge, useToast } from '../components/ui';
import { date, money } from '../format';
import { useT } from '../i18n';
import { confirmAction, haptic } from '../telegram';

export type BalanceTab = 'iOwe' | 'owedToMe';

/**
 * Личный баланс по всем группам: «Qarzlarim» (кому я должен) или
 * «Menga qarzdorlar» (кто должен мне) — отдельные экраны с плиток главной.
 */
export function Balance({
  tab,
  onClose,
  onOpenBill,
}: {
  tab: BalanceTab;
  onClose: () => void;
  onOpenBill: (billId: string) => void;
}) {
  const t = useT();
  const [data, setData] = useState<{ myDebts: MyDebt[]; owedToMe: OwedToMeBill[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api.debts());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const owedPending = data?.owedToMe.reduce((acc, b) => acc + b.pendingAmount, 0) ?? 0;

  return (
    <>
      <ScreenHeader title={tab === 'iOwe' ? t.balance.titleIOwe : t.balance.titleOwedToMe} onBack={onClose} />
      <div className="page">
        {error && <div className="notice error">{error}</div>}
        {!data && !error && <Spinner />}
        {data && tab === 'iOwe' && <MyDebts debts={data.myDebts} onChange={load} onOpenBill={onOpenBill} />}
        {data && tab === 'owedToMe' && (
          <OwedToMe bills={data.owedToMe} total={owedPending} onChange={load} onOpenBill={onOpenBill} />
        )}
      </div>
    </>
  );
}

function MyDebts({
  debts,
  onChange,
  onOpenBill,
}: {
  debts: MyDebt[];
  onChange: () => Promise<void>;
  onOpenBill: (billId: string) => void;
}) {
  const t = useT();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const pending = debts.filter((d) => d.status === 'PENDING');
  const paid = debts.filter((d) => d.status === 'PAID');
  const total = pending.reduce((acc, d) => acc + d.amountDue, 0);

  // Итог по каждому плательщику: удобно, если должен одному человеку за несколько обедов.
  const byPayer = new Map<string, number>();
  for (const d of pending) byPayer.set(d.payerName, (byPayer.get(d.payerName) ?? 0) + d.amountDue);

  const markPaid = async (debt: MyDebt) => {
    if (!(await confirmAction(t.common.confirmTransfer(money(debt.amountDue), debt.payerName)))) return;
    setBusy(debt.billId);
    try {
      const { message } = await api.pay(debt.billId);
      haptic('success');
      toast(message);
      await onChange();
    } catch (e) {
      haptic('error');
      toast((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  if (debts.length === 0) {
    return <Empty icon="🎉">{t.balance.noDebts}</Empty>;
  }

  return (
    <>
      {pending.length > 0 && (
        <div className="summary">
          <div className="hint small">{t.balance.totalDebt}</div>
          <div className="amount big debt">
            {money(total)} {t.common.currency}
          </div>
          {byPayer.size > 1 &&
            [...byPayer].map(([name, amount]) => (
              <div className="row between small" key={name} style={{ marginTop: 6 }}>
                <span className="ellipsis">{name}</span>
                <span className="amount debt">{money(amount)}</span>
              </div>
            ))}
        </div>
      )}

      {pending.length > 0 && <h2>{t.balance.unpaid}</h2>}
      {pending.map((d) => (
        <div className="card" key={d.billId}>
          <div className="row between">
            <div className="grow tappable" onClick={() => onOpenBill(d.billId)}>
              <div className="ellipsis" style={{ fontWeight: 600 }}>
                {d.payerName}
              </div>
              <div className="hint small">
                {date(d.createdAt)} · {d.groupTitle} ›
              </div>
            </div>
            <CopyAmount amount={d.amountDue} className="amount big debt" />
          </div>
          {d.dishes.length > 0 && (
            <div className="hint small" style={{ marginTop: 6 }}>
              {d.dishes.join(', ')} · {t.balance.breakdown(money(d.itemsAmount), money(d.serviceFeeAmount))}
            </div>
          )}
          {d.payerCardNumber ? (
            <CardNumber number={d.payerCardNumber} holder={d.payerCardHolder} bank={d.payerCardBank} />
          ) : (
            <div className="hint small" style={{ marginTop: 8 }}>
              {t.balance.noCard}
            </div>
          )}
          <button className="primary" style={{ marginTop: 10 }} disabled={busy === d.billId} onClick={() => markPaid(d)}>
            ⛔ {t.common.iPaid}
          </button>
        </div>
      ))}

      {paid.length > 0 && <h2>{t.balance.paidRecently}</h2>}
      {paid.map((d) => (
        <div className="card muted tappable" key={d.billId} onClick={() => onOpenBill(d.billId)}>
          <div className="row between">
            <div className="grow">
              <div className="ellipsis">✅ {d.payerName}</div>
              <div className="hint small">
                {date(d.createdAt)} · {d.groupTitle}
              </div>
            </div>
            <div className="amount paid">{money(d.amountDue)}</div>
          </div>
        </div>
      ))}
    </>
  );
}

function OwedToMe({
  bills,
  total,
  onChange,
  onOpenBill,
}: {
  bills: OwedToMeBill[];
  total: number;
  onChange: () => Promise<void>;
  onOpenBill: (billId: string) => void;
}) {
  const t = useT();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  const toggle = async (bill: OwedToMeBill, debtor: OwedToMeBill['debtors'][number]) => {
    const next = debtor.status === 'PAID' ? 'PENDING' : 'PAID';
    const question =
      next === 'PAID'
        ? t.balance.confirmReturned(debtor.name, money(debtor.amountDue))
        : t.balance.confirmUndo(debtor.name);
    if (!(await confirmAction(question))) return;
    setBusy(`${bill.billId}:${debtor.userId}`);
    try {
      await api.setPaymentStatus(bill.billId, debtor.userId, next);
      haptic('success');
      await onChange();
    } catch (e) {
      haptic('error');
      toast((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  if (bills.length === 0) {
    return <Empty icon="🧾">{t.balance.noPaidBills}</Empty>;
  }

  return (
    <>
      <div className="summary">
        <div className="hint small">{t.balance.toBeReturned}</div>
        <div className={`amount big${total > 0 ? ' debt' : ' paid'}`}>
          {money(total)} {t.common.currency}
        </div>
      </div>
      {bills.map((bill) => {
        const paidCount = bill.debtors.filter((d) => d.status === 'PAID').length;
        return (
          <div className={`card${bill.pendingAmount === 0 ? ' muted' : ''}`} key={bill.billId}>
            <div className="row between">
              <div className="grow tappable" onClick={() => onOpenBill(bill.billId)}>
                <div style={{ fontWeight: 600 }}>
                  {date(bill.createdAt)} · {bill.groupTitle} ›
                </div>
                <div className="hint small">
                  {t.balance.billLine(money(bill.totalAmount), paidCount, bill.debtors.length)}
                </div>
              </div>
              {bill.pendingAmount > 0 && <div className="amount debt">{money(bill.pendingAmount)}</div>}
            </div>
            <div style={{ marginTop: 6 }}>
              {bill.debtors.map((d) => (
                <div className="list-row row" key={d.userId}>
                  <div className="grow">
                    <div className="ellipsis">
                      {d.name} {d.isGuest && <span className="badge guest">{t.common.guest}</span>}
                    </div>
                    <div className="small">
                      <span className={`amount ${d.status === 'PAID' ? 'paid' : 'debt'}`}>{money(d.amountDue)}</span>{' '}
                      <StatusBadge status={d.status} />
                    </div>
                  </div>
                  <button
                    className={`${d.status === 'PAID' ? 'ghost' : 'secondary'} small`}
                    disabled={busy === `${bill.billId}:${d.userId}`}
                    onClick={() => toggle(bill, d)}
                  >
                    {d.status === 'PAID' ? t.balance.undo : t.balance.returned}
                  </button>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </>
  );
}
