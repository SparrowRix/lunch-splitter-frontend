import { useCallback, useEffect, useState } from 'react';
import { AdminEvents, AdminOverview, api, HealthStatus } from '../api';
import { Icon } from '../components/icons';
import { Empty, ScreenHeader, Spinner } from '../components/ui';
import { date } from '../format';
import { Dict, useT } from '../i18n';
import { openTelegramLink } from '../telegram';

type Tab = 'health' | 'events';

/**
 * «Admin panel» — только владельцу сервиса (сервер проверяет сам, остальным 403):
 * «Holat» — здоровье, сервер, использование, группы; «Xatolar va fikrlar» — журнал,
 * итоги распознавания чеков, отзывы. Данные — на момент открытия, обновить — кнопкой.
 */
export function Admin({ onClose }: { onClose: () => void }) {
  const t = useT();
  const [tab, setTab] = useState<Tab>('health');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [events, setEvents] = useState<AdminEvents | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [o, e] = await Promise.all([api.adminOverview(), api.adminEvents()]);
      setOverview(o);
      setEvents(e);
      setLoadedAt(new Date());
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <>
      <ScreenHeader title={t.admin.title} onBack={onClose}>
        <button className="round" aria-label={t.admin.refresh} title={t.admin.refresh} onClick={() => void load()}>
          <Icon name="pulse" size={18} />
        </button>
      </ScreenHeader>
      <div className="page">
        <div className="tabs" role="tablist" style={{ marginTop: 0 }}>
          {(['health', 'events'] as const).map((key) => (
            <button key={key} role="tab" aria-selected={tab === key} className={tab === key ? 'on' : ''} onClick={() => setTab(key)}>
              {key === 'health' ? t.admin.tabHealth : t.admin.tabEvents}
              {key === 'events' && events && events.newFeedback > 0 && <span className="badge pending" style={{ marginLeft: 6 }}>{events.newFeedback}</span>}
            </button>
          ))}
        </div>
        {loadedAt && <div className="hint small" style={{ margin: '0 2px 8px' }}>{t.admin.updatedAt(time(loadedAt))}</div>}
        {error && <div className="notice error">{error}</div>}
        {!error && (!overview || !events) && <Spinner />}
        {overview && tab === 'health' && <Health data={overview} t={t} />}
        {events && tab === 'events' && <Events data={events} t={t} />}
      </div>
    </>
  );
}

function Health({ data, t }: { data: AdminOverview; t: Dict }) {
  const { server, usage } = data;
  const maxDay = Math.max(1, ...usage.billsByDay.map((d) => d.count));
  return (
    <>
      <div className="summary admin-hero">
        <div className="row" style={{ gap: 10 }}>
          <span className={`status-dot ${data.health.status}`} aria-hidden="true" />
          <span style={{ fontSize: 17, fontWeight: 700 }}>{statusText(data.health.status, data.health, t)}</span>
          <span className="grow" />
          <span className="hint small">v{__APP_VERSION__}</span>
        </div>
        <div className="balance-tiles" style={{ marginTop: 14 }}>
          <div className="balance-tile">
            <span className="balance-tile-title">{t.admin.appUptime}</span>
            <span className="balance-tile-amount" style={{ fontSize: 17 }}>{duration(data.app.uptimeSec, t)}</span>
          </div>
          <div className="balance-tile">
            <span className="balance-tile-title">{t.admin.serverUptime}</span>
            <span className="balance-tile-amount" style={{ fontSize: 17 }}>{duration(data.app.hostUptimeSec, t)}</span>
          </div>
        </div>
      </div>

      <h2>{t.admin.server}</h2>
      <div className="card">
        <Meter label={t.admin.memory} used={server.memUsed} total={server.memTotal} unit="MB" />
        {server.diskTotal !== null && server.diskUsed !== null && (
          <Meter label={t.admin.disk} used={server.diskUsed} total={server.diskTotal} unit="GB" />
        )}
        <div className="list-row row between">
          <span className="hint">{t.admin.database}</span>
          <span style={{ fontWeight: 600 }}>{bytes(server.dbBytes)}</span>
        </div>
        <div className="list-row row between">
          <span className="hint">{t.admin.backup}</span>
          <span className="row" style={{ gap: 6, fontWeight: 600 }}>
            <span className={`status-dot small ${!server.backup ? 'warn' : data.health.backupStale ? 'warn' : 'ok'}`} aria-hidden="true" />
            {server.backup ? `${dateTime(server.backup.at)} · ${bytes(server.backup.bytes)}` : t.admin.unknown}
          </span>
        </div>
        <div className="list-row row between">
          <span className="hint">{t.admin.recognition}</span>
          <span className="row" style={{ gap: 6, fontWeight: 600 }}>
            <span className={`status-dot small ${server.recognition ? 'ok' : 'warn'}`} aria-hidden="true" />
            {server.recognition ? t.admin.on : t.admin.off}
          </span>
        </div>
        <div className="list-row row between">
          <span className="hint">{t.admin.certificate}</span>
          <span style={{ fontWeight: 600 }}>{server.certValidTo ? t.admin.until(date(server.certValidTo)) : t.admin.unknown}</span>
        </div>
      </div>

      <h2>{t.admin.usage}</h2>
      <div className="admin-tiles">
        <Tile label={t.admin.groups} value={usage.groups} hint={t.admin.activeGroups(usage.activeGroups30d)} />
        <Tile label={t.admin.users} value={usage.users} hint={t.admin.guests(usage.guests)} />
        <Tile label={t.admin.bills} value={usage.bills} hint={t.admin.bills7d(usage.bills7d)} />
        <Tile label={t.admin.pending} value={usage.pendingPayments} hint={t.admin.pendingHint} debt={usage.pendingPayments > 0} />
      </div>
      <div className="card" style={{ marginTop: 12 }}>
        <div className="hint small" style={{ fontWeight: 600 }}>{t.admin.billsChart}</div>
        <div className="admin-bars" role="img" aria-label={t.admin.billsChartLabel(usage.billsByDay.reduce((a, d) => a + d.count, 0))}>
          {usage.billsByDay.map((d, i) => (
            <div
              key={d.day}
              className={`admin-bar${d.count === 0 ? ' zero' : i === usage.billsByDay.length - 1 ? ' today' : ''}`}
              style={{ height: d.count === 0 ? 4 : `${Math.max(12, Math.round((d.count / maxDay) * 100))}%` }}
              title={`${d.day}: ${d.count}`}
            />
          ))}
        </div>
        <div className="row between hint small" style={{ marginTop: 6 }}>
          <span>{shortDay(usage.billsByDay[0]?.day)}</span>
          <span>{t.admin.today}</span>
        </div>
      </div>

      {data.groups.length > 0 && (
        <>
          <h2>{t.admin.groupsTitle}</h2>
          <div className="card list">
            {data.groups.map((g) => (
              <div className="list-row row" key={g.title}>
                <div className="grow">
                  <div className="ellipsis" style={{ fontWeight: 600 }}>{g.title}</div>
                  <div className="hint small">
                    {t.admin.groupLine(g.members, g.lastBillAt ? date(g.lastBillAt) : null)}
                  </div>
                </div>
                <span className="amount">{g.bills}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}

function Events({ data, t }: { data: AdminEvents; t: Dict }) {
  const r = data.recognition;
  const total = r.ok + r.error + r.unavailable + r.limit;
  return (
    <>
      <div className="admin-tiles three">
        <Tile label={t.admin.errors24h} value={data.errors24h} debt={data.errors24h > 0} />
        <Tile label={t.admin.warns24h} value={data.warns24h} warn={data.warns24h > 0} />
        <Tile label={t.admin.newFeedback} value={data.newFeedback} accent={data.newFeedback > 0} />
      </div>

      <h2>{t.admin.eventsTitle}</h2>
      {data.events.length === 0 ? (
        <Empty icon="check">{t.admin.noEvents}</Empty>
      ) : (
        <div className="card list">
          {data.events.map((e) => (
            <div className="list-row row" key={e.id} style={{ alignItems: 'flex-start', gap: 12 }}>
              <span className={`level-badge ${e.level.toLowerCase()}`}>{t.admin.levels[e.level]}</span>
              <div className="grow">
                <div style={{ fontSize: 14, lineHeight: '20px', wordBreak: 'break-word' }}>{e.message}</div>
                <div className="hint small">
                  {dateTime(e.createdAt)} · {e.source}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <h2>{t.admin.recognitionTitle}</h2>
      <div className="card">
        {total === 0 ? (
          <div className="hint">{t.admin.noRecognitions}</div>
        ) : (
          <>
            <div className="admin-split" aria-hidden="true">
              <span className="ok" style={{ flex: r.ok }} />
              <span className="warn" style={{ flex: r.limit }} />
              <span className="error" style={{ flex: r.error + r.unavailable }} />
            </div>
            <div className="row between small" style={{ marginTop: 8 }}>
              <span>{t.admin.recOk(r.ok)}</span>
              <span>{t.admin.recLimit(r.limit)}</span>
              <span>{t.admin.recError(r.error + r.unavailable)}</span>
            </div>
            {r.avgMs !== null && (
              <div className="hint small" style={{ marginTop: 6 }}>
                {t.admin.recAvg((r.avgMs / 1000).toFixed(1).replace('.', ','))}
              </div>
            )}
          </>
        )}
      </div>

      <h2>{t.admin.feedbackTitle}</h2>
      {data.feedback.length === 0 ? (
        <Empty icon="feedback">{t.admin.noFeedback}</Empty>
      ) : (
        <div className="card list">
          {data.feedback.map((f) => {
            const link = f.username ? `https://t.me/${f.username}` : f.telegramId ? `tg://user?id=${f.telegramId}` : null;
            return (
              <div className="list-row" key={f.id}>
                <div className="row" style={{ gap: 8 }}>
                  <span className={`badge ${f.kind === 'bug' ? 'pending' : 'guest'}`}>{t.feedback.kinds[f.kind]}</span>
                  <span className="ellipsis" style={{ fontWeight: 600 }}>{f.name}</span>
                  {f.isNew && <span className="status-dot small new" aria-label={t.admin.newLabel} />}
                  <span className="grow" />
                  <span className="hint small">{date(f.createdAt)}</span>
                </div>
                <div style={{ fontSize: 14, lineHeight: '20px', marginTop: 6, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{f.text}</div>
                {f.groupTitle && <div className="hint small" style={{ marginTop: 4 }}>{f.groupTitle}</div>}
                {link && (
                  <button className="ghost small" style={{ padding: '6px 0', minHeight: 36 }} onClick={() => openTelegramLink(link)}>
                    {t.admin.reply}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

function Meter({ label, used, total, unit }: { label: string; used: number; total: number; unit: 'MB' | 'GB' }) {
  const div = unit === 'MB' ? 1024 ** 2 : 1024 ** 3;
  const fmt = (n: number) => (unit === 'MB' ? String(Math.round(n / div)) : (n / div).toFixed(1).replace('.', ','));
  const percent = total > 0 ? Math.round((used / total) * 100) : 0;
  return (
    <div style={{ marginBottom: 12 }}>
      <div className="row between" style={{ fontSize: 14 }}>
        <span className="hint">{label}</span>
        <span style={{ fontWeight: 600 }}>
          {fmt(used)} / {fmt(total)} {unit}
        </span>
      </div>
      <div className="meter" role="img" aria-label={`${label}: ${percent}%`}>
        <span className={percent >= 90 ? 'high' : ''} style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

function Tile({
  label,
  value,
  hint,
  debt,
  warn,
  accent,
}: {
  label: string;
  value: number;
  hint?: string;
  debt?: boolean;
  warn?: boolean;
  accent?: boolean;
}) {
  return (
    <div className="card admin-tile">
      <div className="hint small">{label}</div>
      <div className={`admin-tile-value${debt ? ' debt' : warn ? ' warn' : accent ? ' accent' : ''}`}>{value}</div>
      {hint && <div className="hint small">{hint}</div>}
    </div>
  );
}

export function statusText(status: HealthStatus, health: { errors1h: number; warns1h: number; backupStale: boolean }, t: Dict): string {
  if (status === 'error') return t.admin.statusErrors(health.errors1h);
  if (status === 'warn') return health.warns1h > 0 ? t.admin.statusWarns(health.warns1h) : t.admin.statusBackup;
  return t.admin.statusOk;
}

function duration(sec: number, t: Dict): string {
  const days = Math.floor(sec / 86400);
  const hours = Math.floor((sec % 86400) / 3600);
  if (days > 0) return t.admin.daysHours(days, hours);
  return t.admin.hoursMinutes(hours, Math.floor((sec % 3600) / 60));
}

function bytes(n: number): string {
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(1).replace('.', ',')} GB`;
  if (n >= 1024 ** 2) return `${Math.round(n / 1024 ** 2)} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}

function time(d: Date): string {
  return new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Tashkent', hour: '2-digit', minute: '2-digit' }).format(d);
}

function dateTime(iso: string): string {
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Asia/Tashkent',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

function shortDay(day: string | undefined): string {
  return day ? `${day.slice(8, 10)}.${day.slice(5, 7)}` : '';
}
