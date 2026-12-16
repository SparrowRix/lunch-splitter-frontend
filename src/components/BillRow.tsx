import { RecentBill } from '../api';
import { date, initials, money } from '../format';
import { useT } from '../i18n';
import { Icon } from './icons';

/**
 * Строка чека в списках: инициалы плательщика, дата · итог, плательщик, «вернули N/M»
 * и моя доля. Цвет квадратика: зелёный — мне ещё должны, красный — должен я.
 */
export function BillRow({ bill, onOpen }: { bill: RecentBill; onOpen: (billId: string) => void }) {
  const t = useT();
  const owedToMe = bill.isMePayer && bill.paidCount < bill.debtorsCount;
  const iOwe = !bill.isMePayer && bill.myAmount !== null && bill.myStatus === 'PENDING';
  return (
    <button className="bill-row" onClick={() => onOpen(bill.billId)}>
      <span className={`bill-avatar${owedToMe ? ' plus' : iOwe ? ' minus' : ''}`} aria-hidden="true">
        {initials(bill.payerName)}
      </span>
      <span className="grow">
        <span className="bill-title ellipsis" style={{ display: 'block' }}>
          {date(bill.createdAt)} · {money(bill.totalAmount)}
        </span>
        <span className="hint small ellipsis" style={{ display: 'block' }}>
          {bill.isMePayer ? t.home.youPaid : bill.payerName}
          {bill.debtorsCount > 0 && (
            <>
              {' · '}
              <span className={bill.paidCount === bill.debtorsCount ? 'paid-text' : undefined}>
                {t.bill.returnedCount(bill.paidCount, bill.debtorsCount)}
              </span>
            </>
          )}
        </span>
      </span>
      <MyShare bill={bill} />
    </button>
  );
}

/** Моя доля: должен — красным, вернул — зелёным; плательщику — галочка, когда вернули все. */
function MyShare({ bill }: { bill: RecentBill }) {
  if (bill.isMePayer) {
    return bill.debtorsCount > 0 && bill.paidCount === bill.debtorsCount ? (
      <span className="amount small paid">
        <Icon name="check" size={18} stroke={2.6} />
      </span>
    ) : null;
  }
  if (bill.myAmount === null) return null;
  return (
    <span className={`amount small ${bill.myStatus === 'PAID' ? 'paid' : 'debt'}`}>
      {bill.myStatus === 'PAID' ? '' : '−'}
      {money(bill.myAmount)}
    </span>
  );
}
