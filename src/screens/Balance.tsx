import { useCallback, useEffect, useState } from 'react';
import { api, MyDebt, OwedToMeBill } from '../api';
import { Icon } from '../components/icons';
import { CardNumber, CopyAmount, Empty, ScreenHeader, Spinner, StatusBadge, useToast } from '../components/ui';
import { date, isMaskedCard, money } from '../format';
import { useT } from '../i18n';
import { confirmAction, haptic } from '../telegram';

export type BalanceTab = 'iOwe' | 'owedToMe';

/**
 * Личный баланс по всем группам: «Qarzlarim» (кому я должен) или
 * «Menga qarzdorlar» (кто должен мне) — отдельные экраны с плиток главной.
 */
export function Balance({
  tab,
  initialGroupId = null,
  onClose,
  onOpenBill,
}: {
  tab: BalanceTab;
  /** Группа с главной: суммы там — по ней, и здесь сначала показываем её. */
  initialGroupId?: string | null;
  onClose: () => void;
  onOpenBill: (billId: string) => void;
}) {
  const t = useT();
  const [data, setData] = useState<{ myDebts: MyDebt[]; owedToMe: OwedToMeBill[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [group, setGroup] = useState<string | null>(initialGroupId);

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

  // Долги — по всем группам; если групп несколько, можно смотреть одну.
  const groups = new Map<string, string>();
  for (const d of data?.myDebts ?? []) groups.set(d.groupId, d.groupTitle);
  for (const b of data?.owedToMe ?? []) groups.set(b.groupId, b.groupTitle);
  const groupId = group !== null && groups.has(group) ? group : null;
  const myDebts = data?.myDebts.filter((d) => groupId === null || d.groupId === groupId) ?? [];
  const owedToMe = data?.owedToMe.filter((b) => groupId === null || b.groupId === groupId) ?? [];
  const owedPending = owedToMe.reduce((acc, b) => acc + b.pendingAmount, 0);

  return (
    <>
      <ScreenHeader title={tab === 'iOwe' ? t.balance.titleIOwe : t.balance.titleOwedToMe} onBack={onClose} />
      <div className="page">
        {error && <div className="notice error">{error}</div>}
        {!data && !error && <Spinner />}
        {data && groups.size > 1 && (
          <div className="chips" style={{ marginBottom: 12 }}>
            <button className={`chip${groupId === null ? ' on' : ''}`} onClick={() => setGroup(null)}>
              {t.balance.allGroups}
            </button>
            {[...groups].map(([id, title]) => (
              <button key={id} className={`chip${groupId === id ? ' on' : ''}`} onClick={() => setGroup(id)}>
                {title}
              </button>
            ))}
          </div>
        )}
        {data && tab === 'iOwe' && (
          <MyDebts debts={myDebts} owedToMe={owedToMe} groupId={groupId} onChange={load} onOpenBill={onOpenBill} />
        )}
        {data && tab === 'owedToMe' && (
          <OwedToMe bills={owedToMe} myDebts={myDebts} total={owedPending} onChange={load} onOpenBill={onOpenBill} />
        )}
      </div>
    </>
  );
}

/** Сколько человек (userId) ещё должен мне по чекам, где платил я. */
function owesMe(bills: OwedToMeBill[], userId: string): number {
  return bills
    .flatMap((b) => b.debtors)
    .filter((d) => d.userId === userId && d.status === 'PENDING')
    .reduce((acc, d) => acc + d.amountDue, 0);
}

/** Мои неоплаченные долги одному человеку и его встречный долг мне. */
interface Person {
  id: string;
  name: string;
  debts: MyDebt[];
  iOwe: number;
  owesMe: number;
}

function MyDebts({
  debts,
  owedToMe,
  groupId,
  onChange,
  onOpenBill,
}: {
  debts: MyDebt[];
  owedToMe: OwedToMeBill[];
  /** Выбранная группа (null — все): расчёт с человеком закрывается в её пределах. */
  groupId: string | null;
  onChange: () => Promise<void>;
  onOpenBill: (billId: string) => void;
}) {
  const t = useT();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const pending = debts.filter((d) => d.status === 'PENDING');
  const paid = debts.filter((d) => d.status === 'PAID');
  const total = pending.reduce((acc, d) => acc + d.amountDue, 0);

  // По людям: несколько чеков одному человеку закрываются разом, а его долг мне
  // зачитывается (взаимозачёт) — перевести остаётся разницу.
  const byPayer = new Map<string, Person>();
  for (const d of pending) {
    const person = byPayer.get(d.payerId) ?? { id: d.payerId, name: d.payerName, debts: [], iOwe: 0, owesMe: owesMe(owedToMe, d.payerId) };
    person.debts.push(d);
    person.iOwe += d.amountDue;
    byPayer.set(d.payerId, person);
  }
  const people = [...byPayer.values()].filter((p) => p.debts.length > 1 || p.owesMe > 0);

  const settle = async (person: Person) => {
    const net = person.iOwe - person.owesMe;
    // Закроются и мои чеки, и его чеки, зачтённые встречным долгом.
    const theirBills = owedToMe.filter((b) => b.debtors.some((d) => d.userId === person.id && d.status === 'PENDING'));
    const count = person.debts.length + theirBills.length;
    const question =
      net > 0
        ? t.balance.confirmSettle(money(net), person.name, count)
        : t.balance.confirmCloseMutual(person.name, count);
    if (!(await confirmAction(question))) return;
    setBusy(person.id);
    try {
      await api.settle(person.id, net, groupId ?? undefined);
      haptic('success');
      toast(t.balance.settled);
    } catch (e) {
      haptic('error');
      toast((e as Error).message);
    } finally {
      // И после ошибки: «долги изменились» — показываем свежие суммы.
      await onChange();
      setBusy(null);
    }
  };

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
    return <Empty icon="party">{t.balance.noDebts}</Empty>;
  }

  return (
    <>
      {pending.length > 0 && (
        <div className="summary">
          <div className="hint small">{t.balance.totalDebt}</div>
          <div className="amount big debt">
            {money(total)} <span className="currency">{t.common.currency}</span>
          </div>
        </div>
      )}

      {people.length > 0 && <h2>{t.balance.byPerson}</h2>}
      {people.map((person) => {
        const net = person.iOwe - person.owesMe;
        // Полный номер важнее замаскированного (карту удалили — остались 4 цифры).
        const withCard =
          person.debts.find((d) => d.payerCardNumber && !isMaskedCard(d.payerCardNumber)) ??
          person.debts.find((d) => d.payerCardNumber);
        return (
          <div className="card" key={person.id}>
            <div className="row between">
              <div className="grow">
                <div className="ellipsis" style={{ fontWeight: 600 }}>
                  {person.name}
                </div>
                <div className="hint small">{t.balance.personBills(person.debts.length, money(person.iOwe))}</div>
              </div>
              {net > 0 && person.owesMe === 0 && <CopyAmount amount={net} className="amount big debt" />}
            </div>
            {person.owesMe > 0 && (
              <>
                <div className="row between small" style={{ marginTop: 8 }}>
                  <span className="hint">{t.balance.owesYou}</span>
                  <span className="amount paid">− {money(person.owesMe)}</span>
                </div>
                {net > 0 && (
                  <div className="row between" style={{ marginTop: 6 }}>
                    <span>{t.balance.toTransfer}</span>
                    <CopyAmount amount={net} className="amount big debt" />
                  </div>
                )}
              </>
            )}
            {net > 0 && withCard?.payerCardNumber && (
              <CardNumber number={withCard.payerCardNumber} holder={withCard.payerCardHolder} bank={withCard.payerCardBank} />
            )}
            {net < 0 ? (
              <div className="hint small" style={{ marginTop: 8 }}>
                {t.balance.otherOwesMore(person.name, money(-net))}
              </div>
            ) : (
              <>
                {net === 0 && (
                  <div className="hint small" style={{ marginTop: 8 }}>
                    {t.balance.mutualEqual}
                  </div>
                )}
                <button className="primary" style={{ marginTop: 10 }} disabled={busy !== null} onClick={() => settle(person)}>
                  {net > 0 ? t.balance.payAll : t.balance.closeMutual}
                </button>
              </>
            )}
          </div>
        );
      })}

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
            {t.common.iPaid}
          </button>
        </div>
      ))}

      {paid.length > 0 && <h2>{t.balance.paidRecently}</h2>}
      {paid.map((d) => (
        <div className="card muted tappable" key={d.billId} onClick={() => onOpenBill(d.billId)}>
          <div className="row between">
            <div className="grow">
              <div className="ellipsis row" style={{ gap: 6 }}>
                <span className="paid-text">
                  <Icon name="check" size={16} stroke={2.6} />
                </span>
                {d.payerName}
              </div>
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
  myDebts,
  total,
  onChange,
  onOpenBill,
}: {
  bills: OwedToMeBill[];
  /** Мои долги — чтобы показать взаимозачёт с теми, кому должен я сам. */
  myDebts: MyDebt[];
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

  // Взаимозачёт: кто должен мне и кому при этом должен я сам.
  const mutual: { id: string; name: string; owes: number; iOwe: number }[] = [];
  for (const d of myDebts.filter((x) => x.status === 'PENDING')) {
    const found = mutual.find((m) => m.id === d.payerId);
    if (found) found.iOwe += d.amountDue;
    else {
      const owes = owesMe(bills, d.payerId);
      if (owes > 0) mutual.push({ id: d.payerId, name: d.payerName, owes, iOwe: d.amountDue });
    }
  }

  if (bills.length === 0) {
    return <Empty icon="receipt">{t.balance.noPaidBills}</Empty>;
  }

  return (
    <>
      <div className="summary">
        <div className="hint small">{t.balance.toBeReturned}</div>
        <div className={`amount big${total > 0 ? ' paid' : ''}`}>
          {money(total)} <span className="currency">{t.common.currency}</span>
        </div>
        {mutual.map((m) => (
          <div className="hint small" key={m.id} style={{ marginTop: 6 }}>
            {t.balance.mutualLine(m.name, money(m.iOwe), money(m.owes - m.iOwe))}
          </div>
        ))}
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
              {/* Мне вернут — зелёным, как на главной; красным — только мои долги. */}
              {bill.pendingAmount > 0 && <div className="amount paid">+{money(bill.pendingAmount)}</div>}
            </div>
            <div style={{ marginTop: 6 }}>
              {bill.debtors.map((d) => (
                <div className="list-row row" key={d.userId}>
                  <div className="grow">
                    <div className="ellipsis">
                      {d.name} {d.isGuest && <span className="badge guest">{t.common.guest}</span>}
                    </div>
                    <div className="small">
                      <span className={`amount${d.status === 'PAID' ? ' paid' : ''}`}>{money(d.amountDue)}</span>{' '}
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
