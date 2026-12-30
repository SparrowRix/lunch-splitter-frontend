import { useCallback, useEffect, useState } from 'react';
import { api, BillDetails as Details } from '../api';
import { Icon } from '../components/icons';
import { CardNumber, CopyAmount, ScreenHeader, Spinner, StatusBadge, useToast } from '../components/ui';
import { date, money } from '../format';
import { useT } from '../i18n';
import { confirmAction, haptic } from '../telegram';

const PENDING_REFRESH_MS = 5_000;

/**
 * «Chek tafsiloti»: кто платил, блюда, обслуживание, итог и доли участников
 * (красным — ещё должен, зелёным — вернул). Должнику — «To‘ladim» прямо здесь.
 */
export function BillDetails({
  billId,
  onClose,
  onEdit,
}: {
  billId: string;
  onClose: () => void;
  onEdit: (billId: string, groupId: string) => void;
}) {
  const t = useT();
  const toast = useToast();
  const [bill, setBill] = useState<Details | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);

  useEffect(() => {
    // Адрес blob живёт, пока его не освободить.
    return () => {
      if (receiptUrl) URL.revokeObjectURL(receiptUrl);
    };
  }, [receiptUrl]);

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

  // Бот ещё отправляет таблицу — обновляем, пока не станет ясно, дошла ли она.
  const pending = bill?.publishStatus === 'PENDING';
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(() => void load(), PENDING_REFRESH_MS);
    return () => clearInterval(timer);
  }, [pending, load]);

  const me = bill?.participants.find((p) => p.isMe && !p.isPayer);
  const mine = me;
  const debtors = bill?.participants.filter((p) => !p.isPayer) ?? [];
  const paidCount = debtors.filter((p) => p.status === 'PAID').length;

  const pay = async () => {
    if (!bill || !me) return;
    if (!(await confirmAction(t.common.confirmTransfer(money(me.amountDue), bill.payerName)))) return;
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

  // Фото чека загружается по нажатию: оно нужно редко, а весит сотни килобайт.
  const toggleReceipt = async () => {
    if (receiptUrl) {
      setReceiptUrl(null);
      return;
    }
    setBusy(true);
    try {
      setReceiptUrl(URL.createObjectURL(await api.receiptImage(billId)));
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  // Чек исправили после моей оплаты: разницу доплатил (или получил обратно) — отмечаю.
  const resolveDifference = async () => {
    if (!bill || mine?.adjustment == null) return;
    const amount = money(Math.abs(mine.adjustment));
    if (!(await confirmAction((mine.adjustment > 0 ? t.bill.confirmDiffOwe : t.bill.confirmDiffRefund)(amount)))) return;
    setBusy(true);
    try {
      const { message } = await api.resolveAdjustment(bill.billId);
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

  const resend = async () => {
    if (!bill) return;
    const force = bill.publishStatus === 'UNKNOWN';
    if (force && !(await confirmAction(t.bill.confirmResend))) return;
    setBusy(true);
    setResending(true);
    try {
      const outcome = await api.resendBill(bill.billId, force);
      haptic(outcome.published ? 'success' : 'error');
      toast(outcome.published ? t.bill.resent : outcome.publishPending ? t.bill.publishPending : t.bill.resendFailed);
    } catch (e) {
      haptic('error');
      toast((e as Error).message);
    } finally {
      await load();
      setResending(false);
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!bill || !(await confirmAction(t.bill.confirmDelete))) return;
    setBusy(true);
    try {
      await api.deleteBill(bill.billId);
      haptic('success');
      toast(t.bill.deleted);
      onClose();
    } catch (e) {
      haptic('error');
      toast((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <>
      <ScreenHeader title={t.bill.title} onBack={onClose} />
      <div className="page">
        {error && <div className="notice error">{error}</div>}
        {!bill && !error && <Spinner />}
        {bill && (
          <>
            <div className="summary">
              <div className="hint small">
                {date(bill.createdAt)} · {bill.groupTitle}
                {bill.editedAt && ` · ${t.bill.edited}`}
              </div>
              <div className="row between" style={{ marginTop: 4 }}>
                <div className="grow">
                  <div className="hint small">{t.bill.payer}</div>
                  <div className="ellipsis" style={{ fontWeight: 600 }}>
                    {bill.isMePayer ? `${bill.payerName} (${t.common.you})` : bill.payerName}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div className="hint small">{t.common.total}</div>
                  <div className="amount big">{money(bill.totalAmount)}</div>
                </div>
              </div>
              {bill.createdByName && (
                <div className="hint small" style={{ marginTop: 6 }}>
                  {t.bill.createdBy}: {bill.createdByName}
                  {bill.isMeCreator && ` (${t.common.you})`}
                </div>
              )}
            </div>

            {bill.publishStatus !== 'SENT' && (
              <div className="notice">
                {bill.publishStatus === 'PENDING'
                  ? t.bill.publishPending
                  : bill.publishStatus === 'UNKNOWN'
                    ? t.bill.publishUnknown
                    : t.bill.publishFailed}
                {bill.canResend && (
                  <button className="secondary" style={{ marginTop: 10 }} disabled={busy} onClick={resend}>
                    <Icon name="send" size={18} />
                    {resending ? t.bill.resending : t.bill.resend}
                  </button>
                )}
              </div>
            )}

            {me && me.status === 'PENDING' && (
              <div className="card">
                <div className="row between">
                  <span>{t.bill.yourShare}</span>
                  <CopyAmount amount={me.amountDue} className="amount big debt" />
                </div>
                {bill.payerCardNumber && (
                  <CardNumber number={bill.payerCardNumber} holder={bill.payerCardHolder} bank={bill.payerCardBank} />
                )}
                <button className="primary" style={{ marginTop: 10 }} disabled={busy} onClick={pay}>
                  {t.common.iPaid}
                </button>
              </div>
            )}

            {mine?.adjustment != null && (
              <div className="card">
                <div className="row between">
                  <span style={{ fontWeight: 600 }}>{t.bill.diffTitle}</span>
                  <CopyAmount
                    amount={Math.abs(mine.adjustment)}
                    className={`amount big ${mine.adjustment > 0 ? 'debt' : 'paid'}`}
                  />
                </div>
                <div className="hint small" style={{ marginTop: 6 }}>
                  {(mine.adjustment > 0 ? t.bill.diffOwe : t.bill.diffRefund)(money(Math.abs(mine.adjustment)), bill.payerName)}
                </div>
                {mine.adjustment > 0 && bill.payerCardNumber && (
                  <CardNumber number={bill.payerCardNumber} holder={bill.payerCardHolder} bank={bill.payerCardBank} />
                )}
                <button className="primary" style={{ marginTop: 10 }} disabled={busy} onClick={resolveDifference}>
                  <Icon name="check" stroke={2.6} />
                  {t.bill.diffResolve}
                </button>
              </div>
            )}

            <h2>{t.bill.dishes}</h2>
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
                    <td className="hint">{t.bill.service(bill.serviceFeePercent)}</td>
                    <td className="num hint">{money(bill.serviceFeeAmount)}</td>
                  </tr>
                  <tr>
                    <td style={{ fontWeight: 700 }}>{t.common.total}</td>
                    <td className="num amount">{money(bill.totalAmount)}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {bill.hasReceiptImage && (
              <>
                <button className="secondary" style={{ marginTop: 10 }} disabled={busy} onClick={toggleReceipt}>
                  <Icon name="image" />
                  {receiptUrl ? t.bill.hideReceipt : t.bill.showReceipt}
                </button>
                {receiptUrl && (
                  <img src={receiptUrl} alt={t.bill.receiptAlt} style={{ width: '100%', borderRadius: 12, marginTop: 10 }} />
                )}
              </>
            )}

            <h2>
              {t.bill.participants}
              {debtors.length > 0 && ` · ${t.bill.returnedCount(paidCount, debtors.length)}`}
            </h2>
            <div className="card">
              {bill.participants.map((p) => (
                <div className="list-row row" key={p.userId}>
                  <div className="grow">
                    <div className="ellipsis">
                      {p.name}
                      {p.isMe && <span className="hint"> ({t.common.you})</span>}{' '}
                      {p.isGuest && <span className="badge guest">{t.common.guest}</span>}{' '}
                      {p.isPayer && <span className="badge primary">{t.common.payerBadge}</span>}
                    </div>
                    {p.dishes.length > 0 && <div className="hint small">{p.dishes.join(', ')}</div>}
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    {/* Доля плательщика — не долг: без цвета. */}
                    <div className={`amount${p.isPayer ? '' : p.status === 'PAID' ? ' paid' : ' debt'}`}>
                      {money(p.amountDue)}
                    </div>
                    {!p.isPayer && <StatusBadge status={p.status} />}
                    {p.adjustment != null && (
                      <div className="hint small">
                        {t.bill.diffBadge(`${p.adjustment > 0 ? '+' : '−'}${money(Math.abs(p.adjustment))}`)}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Править — пока чек не закрыт; удалить — пока никто не оплатил. */}
            {(bill.canEdit || bill.canDelete) && (
              <div className="row" style={{ marginTop: 16 }}>
                {bill.canEdit && (
                  <button className="secondary grow" disabled={busy} onClick={() => onEdit(bill.billId, bill.groupId)}>
                    <Icon name="edit" size={18} />
                    {t.bill.edit}
                  </button>
                )}
                {bill.canDelete && (
                  <button className="secondary grow danger" disabled={busy} onClick={remove}>
                    <Icon name="trash" size={18} />
                    {t.bill.delete}
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}
