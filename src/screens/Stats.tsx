import { useEffect, useState } from 'react';
import { api, GroupStats, StatsPeriod } from '../api';
import { Empty, ScreenHeader, Spinner } from '../components/ui';
import { money } from '../format';

const PERIODS: { id: StatsPeriod; label: string; chart: string }[] = [
  { id: 'week', label: 'Hafta', chart: 'Kunlar bo‘yicha' },
  { id: 'month', label: 'Oy', chart: 'Haftalar bo‘yicha' },
  { id: 'year', label: 'Yil', chart: 'Oylar bo‘yicha' },
];

/** «Statistika» группы: мои траты на обеды, график, любимые блюда, кто чаще платит. */
export function Stats({ groupId, onClose }: { groupId: string; onClose: () => void }) {
  const [period, setPeriod] = useState<StatsPeriod>('month');
  const [stats, setStats] = useState<GroupStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setStats(null);
    setError(null);
    api
      .stats(groupId, period)
      .then((s) => alive && setStats(s))
      .catch((e) => alive && setError((e as Error).message));
    return () => {
      alive = false;
    };
  }, [groupId, period]);

  const max = Math.max(1, ...(stats?.buckets.map((b) => b.amount) ?? []));
  const chartTitle = PERIODS.find((p) => p.id === period)?.chart;

  return (
    <>
      <ScreenHeader title="Statistika" onBack={onClose} />
      <div className="page">
        <div className="tabs" role="tablist">
          {PERIODS.map((p) => (
            <button
              key={p.id}
              role="tab"
              aria-selected={period === p.id}
              className={period === p.id ? 'on' : ''}
              onClick={() => setPeriod(p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>

        {error && <div className="notice error">{error}</div>}
        {!stats && !error && <Spinner />}
        {stats && stats.lunches === 0 && stats.topPayers.length === 0 && (
          <Empty icon="📊">Bu davrda tushliklar yo‘q</Empty>
        )}
        {stats && (stats.lunches > 0 || stats.topPayers.length > 0) && (
          <>
            <div className="summary">
              <div className="hint small">Tushlikka sarf</div>
              <div className="amount big">{money(stats.spent)} so‘m</div>
            </div>
            <div className="stat-grid">
              <div className="card">
                <div className="hint small">O‘rtacha tushlik</div>
                <div className="amount">{money(stats.averageLunch)}</div>
              </div>
              <div className="card">
                <div className="hint small">Tushliklar</div>
                <div className="amount">{stats.lunches}</div>
              </div>
              <div className="card">
                <div className="hint small">Siz to‘lagan</div>
                <div className="amount">{stats.timesPaid} marta</div>
              </div>
            </div>

            <h2>{chartTitle}</h2>
            <div className="card">
              <div className="bars" aria-label="Sarf grafigi">
                {stats.buckets.map((b) => (
                  <div className="bar-col" key={b.from} title={`${money(b.amount)} so‘m`}>
                    <div className="bar-value">{b.amount > 0 ? short(b.amount) : ''}</div>
                    <div className="bar-track">
                      <div className="bar" style={{ height: `${Math.round((b.amount / max) * 100)}%` }} />
                    </div>
                    <div className="bar-label">{b.label}</div>
                  </div>
                ))}
              </div>
            </div>

            {stats.topDishes.length > 0 && (
              <>
                <h2>Sevimli taomlar</h2>
                <div className="card">
                  {stats.topDishes.map((d, i) => (
                    <div className="list-row row between" key={d.name}>
                      <span className="ellipsis">
                        {i + 1}. {d.name}
                      </span>
                      <span className="hint">{d.count} marta</span>
                    </div>
                  ))}
                </div>
              </>
            )}

            {stats.topPayers.length > 0 && (
              <>
                <h2>Ko‘p to‘laydiganlar</h2>
                <div className="card">
                  {stats.topPayers.map((p, i) => (
                    <div className="list-row row between" key={`${p.name}-${i}`}>
                      <div className="grow">
                        <div className="ellipsis">
                          {p.name}
                          {p.isMe && <span className="hint"> (siz)</span>}
                        </div>
                        <div className="hint small">{money(p.amount)} so‘m</div>
                      </div>
                      <span className="amount">{p.times} marta</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </>
  );
}

/** 125 000 → «125k», 1 250 000 → «1,3M» — подпись над столбцом. */
function short(amount: number): string {
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toFixed(1).replace('.', ',').replace(',0', '')}M`;
  if (amount >= 1_000) return `${Math.round(amount / 1_000)}k`;
  return String(amount);
}
