import { useEffect, useState } from 'react';
import { api, BillsFilter, RecentBill } from '../api';
import { BillRow } from '../components/BillRow';
import { Empty, ScreenHeader, Spinner } from '../components/ui';
import { useT } from '../i18n';

const FILTERS: BillsFilter[] = ['all', 'open', 'closed', 'payer'];
const PAGE = 20;

/**
 * «Cheklar»: все чеки группы, в которых я участвовал (ел, платил или сам внёс),
 * с фильтром и подгрузкой страницами. Чужие обеды сюда не попадают.
 */
export function Bills({
  groupId,
  onClose,
  onOpenBill,
}: {
  groupId: string;
  onClose: () => void;
  onOpenBill: (billId: string) => void;
}) {
  const t = useT();
  const [filter, setFilter] = useState<BillsFilter>('all');
  const [bills, setBills] = useState<RecentBill[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setBills(null);
    setError(null);
    api
      .recentBills(groupId, { limit: PAGE, filter })
      .then((r) => {
        if (!alive) return;
        setBills(r.bills);
        setHasMore(r.hasMore);
      })
      .catch((e) => alive && setError((e as Error).message));
    return () => {
      alive = false;
    };
  }, [groupId, filter]);

  const loadMore = async () => {
    if (!bills) return;
    setLoadingMore(true);
    try {
      const next = await api.recentBills(groupId, { limit: PAGE, offset: bills.length, filter });
      setBills([...bills, ...next.bills]);
      setHasMore(next.hasMore);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <>
      <ScreenHeader title={t.bills.title} onBack={onClose} />
      <div className="page">
        <div className="chips" style={{ marginBottom: 12 }}>
          {FILTERS.map((f) => (
            <button key={f} className={`chip${filter === f ? ' on' : ''}`} aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {t.bills.filters[f]}
            </button>
          ))}
        </div>
        {error && <div className="notice error">{error}</div>}
        {!bills && !error && <Spinner />}
        {bills && bills.length === 0 && <Empty icon="receipt">{filter === 'all' ? t.home.noBills : t.bills.nothingFound}</Empty>}
        {bills && bills.length > 0 && (
          <div className="card list">
            {bills.map((b) => (
              <BillRow key={b.billId} bill={b} onOpen={onOpenBill} />
            ))}
          </div>
        )}
        {bills && hasMore && (
          <button className="secondary" style={{ marginTop: 12 }} disabled={loadingMore} onClick={loadMore}>
            {t.bills.more}
          </button>
        )}
        <p className="hint small" style={{ marginTop: 12 }}>
          {t.bills.onlyMine}
        </p>
      </div>
    </>
  );
}
