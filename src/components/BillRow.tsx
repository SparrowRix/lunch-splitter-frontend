import { RecentBill } from '../api';
import { date, money } from '../format';
import { useT } from '../i18n';

/** Строка чека в списках: дата · итог, плательщик, «вернули N/M» и моя доля. */
export function BillRow({ bill, onOpen }: { bill: RecentBill; onOpen: (billId: string) => void }) {
  const t = useT();
  return (
    <button className="list-row bill-row" onClick={() => onOpen(bill.billId)}>
      <div className="grow">
        <div className="ellipsis" style={{ fontWeight: 600 }}>
          {date(bill.createdAt)} · {money(bill.totalAmount)} {t.common.currency}
        </div>
        <div className="hint small ellipsis">
          {bill.isMePayer ? t.home.youPaid : bill.payerName}
          {bill.debtorsCount > 0 && (
            <>
              {' · '}
              <span className={bill.paidCount === bill.debtorsCount ? 'paid-text' : undefined}>
                {bill.paidCount}/{bill.debtorsCount}
              </span>
            </>
          )}
        </div>
      </div>
      <MyShare bill={bill} />
      <span className="chevron">›</span>
    </button>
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
