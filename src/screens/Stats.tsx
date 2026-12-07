import { useEffect, useState } from 'react';
import { api, GroupStats, StatsPeriod } from '../api';
import { Empty, ScreenHeader, Spinner } from '../components/ui';
import { money } from '../format';
import { useT } from '../i18n';

const PERIODS: StatsPeriod[] = ['week', 'month', 'year'];

/** «Statistika» группы: мои траты на обеды, график, любимые блюда, кто чаще платит. */
export function Stats({ groupId, onClose }: { groupId: string; onClose: () => void }) {
  const t = useT();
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
  const chartTitle = t.stats.charts[period];

  return (
    <>
      <ScreenHeader title={t.stats.title} onBack={onClose} />
      <div className="page">
        <div className="tabs" role="tablist">
          {PERIODS.map((p) => (
            <button
              key={p}
              role="tab"
              aria-selected={period === p}
              className={period === p ? 'on' : ''}
              onClick={() => setPeriod(p)}
            >
              {t.stats.periods[p]}
            </button>
          ))}
        </div>

        {error && <div className="notice error">{error}</div>}
        {!stats && !error && <Spinner />}
        {stats && stats.lunches === 0 && stats.topPayers.length === 0 && (
          <Empty icon="📊">{t.stats.empty}</Empty>
        )}
        {stats && (stats.lunches > 0 || stats.topPayers.length > 0) && (
          <>
            <div className="summary">
              <div className="hint small">{t.stats.spent}</div>
              <div className="amount big">
                {money(stats.spent)} {t.common.currency}
              </div>
            </div>
            <div className="stat-grid">
              <div className="card">
                <div className="hint small">{t.stats.average}</div>
                <div className="amount">{money(stats.averageLunch)}</div>
              </div>
              <div className="card">
                <div className="hint small">{t.stats.lunches}</div>
                <div className="amount">{stats.lunches}</div>
              </div>
              <div className="card">
                <div className="hint small">{t.stats.youPaid}</div>
                <div className="amount">{t.stats.times(stats.timesPaid)}</div>
              </div>
            </div>

            <h2>{chartTitle}</h2>
            <div className="card">
              <div className="bars" aria-label={t.stats.chartLabel}>
                {stats.buckets.map((b) => (
                  <div className="bar-col" key={b.from} title={`${money(b.amount)} ${t.common.currency}`}>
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
                <h2>{t.stats.favouriteDishes}</h2>
                <div className="card">
                  {stats.topDishes.map((d, i) => (
                    <div className="list-row row between" key={d.name}>
                      <span className="ellipsis">
                        {i + 1}. {d.name}
                      </span>
                      <span className="hint">{t.stats.times(d.count)}</span>
                    </div>
                  ))}
                </div>
              </>
            )}

            {stats.topPayers.length > 0 && (
              <>
                <h2>{t.stats.topPayers}</h2>
                <div className="card">
                  {stats.topPayers.map((p, i) => (
                    <div className="list-row row between" key={`${p.name}-${i}`}>
                      <div className="grow">
                        <div className="ellipsis">
                          {p.name}
                          {p.isMe && <span className="hint"> ({t.common.you})</span>}
                        </div>
                        <div className="hint small">
                          {money(p.amount)} {t.common.currency}
                        </div>
                      </div>
                      <span className="amount">{t.stats.times(p.times)}</span>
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
