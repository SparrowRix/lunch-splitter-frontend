import { useCallback, useEffect, useState } from 'react';
import { api, BillDetails as Details } from '../api';
import { CardNumber, CopyAmount, ScreenHeader, Spinner, StatusBadge, useToast } from '../components/ui';
import { date, money } from '../format';
import { confirmAction, haptic } from '../telegram';

/**
 * «Chek tafsiloti»: кто платил, блюда, обслуживание, итог и доли участников
 * (красным — ещё должен, зелёным — вернул). Должнику — «To‘ladim» прямо здесь.
 */
export function BillDetails({ billId, onClose }: { billId: string; onClose: () => void }) {
  const toast = useToast();
  const [bill, setBill] = useState<Details | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setBill(await api.bill(billId));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [billId]);

  useEffect(() => {
    void load();
  }, [load]);

  const me = bill?.participants.find((p) => p.isMe && !p.isPayer);
  const debtors = bill?.participants.filter((p) => !p.isPayer) ?? [];
  const paidCount = debtors.filter((p) => p.status === 'PAID').length;

  const pay = async () => {
    if (!bill || !me) return;
    if (!(await confirmAction(`${money(me.amountDue)} so‘mni o‘tkazdingizmi? To‘lovchi: ${bill.payerName}`))) return;
    setBusy(true);
    try {
      const { message } = await api.pay(bill.billId);
      haptic('success');
      toast(message);
      await load();
    } catch (e) {
      haptic('error');
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <ScreenHeader title="Chek tafsiloti" onBack={onClose} />
      <div className="page">
        {error && <div className="notice error">{error}</div>}
        {!bill && !error && <Spinner />}
        {bill && (
          <>
            <div className="summary">
              <div className="hint small">
                {date(bill.createdAt)} · {bill.groupTitle}
              </div>
              <div className="row between" style={{ marginTop: 4 }}>
                <div className="grow">
                  <div className="hint small">To‘lovchi</div>
                  <div className="ellipsis" style={{ fontWeight: 600 }}>
                    {bill.isMePayer ? `${bill.payerName} (siz)` : bill.payerName}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div className="hint small">Jami</div>
                  <div className="amount big">{money(bill.totalAmount)}</div>
                </div>
              </div>
            </div>

            {me && me.status === 'PENDING' && (
              <div className="card">
                <div className="row between">
                  <span>Sizning ulushingiz</span>
                  <CopyAmount amount={me.amountDue} className="amount big debt" />
                </div>
                {bill.payerCardNumber && (
                  <CardNumber number={bill.payerCardNumber} holder={bill.payerCardHolder} bank={bill.payerCardBank} />
                )}
                <button className="primary" style={{ marginTop: 10 }} disabled={busy} onClick={pay}>
                  ⛔ To‘ladim
                </button>
              </div>
            )}

            <h2>Taomlar</h2>
            <div className="card">
              <table className="split">
                <tbody>
                  {bill.items.map((item, i) => (
                    <tr key={i}>
                      <td>
                        {item.name}
                        {item.quantity !== 1 && <span className="hint"> × {item.quantity}</span>}
                        <div className="hint small">{item.eaters.join(', ')}</div>
                      </td>
                      <td className="num">{money(item.totalPrice)}</td>
                    </tr>
                  ))}
                  <tr>
                    <td className="hint">Xizmat {bill.serviceFeePercent}%</td>
                    <td className="num hint">{money(bill.serviceFeeAmount)}</td>
                  </tr>
                  <tr>
                    <td style={{ fontWeight: 700 }}>Jami</td>
                    <td className="num amount">{money(bill.totalAmount)}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <h2>
              Ishtirokchilar{debtors.length > 0 && ` · qaytardi ${paidCount}/${debtors.length}`}
            </h2>
            <div className="card">
              {bill.participants.map((p) => (
                <div className="list-row row" key={p.userId}>
                  <div className="grow">
                    <div className="ellipsis">
                      {p.name}
                      {p.isMe && <span className="hint"> (siz)</span>}{' '}
                      {p.isGuest && <span className="badge guest">mehmon</span>}{' '}
                      {p.isPayer && <span className="badge primary">to‘lovchi</span>}
                    </div>
                    {p.dishes.length > 0 && <div className="hint small">{p.dishes.join(', ')}</div>}
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    {/* Доля плательщика — не долг: без цвета. */}
                    <div className={`amount${p.isPayer ? '' : p.status === 'PAID' ? ' paid' : ' debt'}`}>
                      {money(p.amountDue)}
                    </div>
                    {!p.isPayer && <StatusBadge status={p.status} />}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </>
  );
}
