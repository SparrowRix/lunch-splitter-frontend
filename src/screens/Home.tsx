import { useEffect, useState } from 'react';
import { AdminStatus, api, Me, MyDebt, OwedToMeBill, RecentBill } from '../api';
import { statusText } from './Admin';
import { BillRow } from '../components/BillRow';
import { Icon } from '../components/icons';
import { Empty, Spinner } from '../components/ui';
import { initials, money } from '../format';
import { useT } from '../i18n';

export type HomeTarget = 'debts' | 'owed' | 'stats' | 'cards' | 'settings' | 'bills' | 'feedback' | 'about' | 'admin';

/** «Alisher Valiyev» → «Alisher»: в шапке рядом две кнопки, полное имя не помещается. */
function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] || fullName;
}

/** Сколько последних чеков показывать на главной; остальные — на экране «Cheklar». */
const RECENT_ON_HOME = 5;

/**
 * Главная (вариант A · Balans): «Salom, имя» и название группы (выбирается в
 * настройках), кнопки «Fikr bildirish», «Ilova haqida» и настроек; тёмная карточка с балансом по
 * этой группе (мне должны − я должен) и двумя суммами — «Qarzlarim» и «Menga
 * qarz»; три кнопки «Statistika», «Kartalarim», «Cheklar»; «So‘nggi cheklar» группы.
 * «Yangi chek» — одна кнопка внизу, её рисует App.
 */
export function Home({
  me,
  groupId,
  onOpen,
  onOpenBill,
}: {
  me: Me;
  groupId: string | null;
  onOpen: (target: HomeTarget) => void;
  onOpenBill: (billId: string) => void;
}) {
  const t = useT();
  const [debts, setDebts] = useState<{ myDebts: MyDebt[]; owedToMe: OwedToMeBill[] } | null>(null);
  const [bills, setBills] = useState<RecentBill[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .debts()
      .then(setDebts)
      .catch((e) => setError((e as Error).message));
  }, []);

  // Владельцу — светофор «Admin panel»; не загрузился — строка просто без статуса.
  const [admin, setAdmin] = useState<AdminStatus | null>(null);
  useEffect(() => {
    if (!me.isAdmin) return;
    api.adminStatus().then(setAdmin, () => undefined);
  }, [me.isAdmin]);

  useEffect(() => {
    setBills(null);
    if (!groupId) return;
    let alive = true;
    api
      .recentBills(groupId, { limit: RECENT_ON_HOME })
      .then((r) => alive && setBills(r.bills))
      .catch((e) => alive && setError((e as Error).message));
    return () => {
      alive = false;
    };
  }, [groupId]);

  // Суммы — по выбранной группе (вне группы — по всем).
  const inGroup = (id: string) => groupId === null || id === groupId;
  const pending = debts?.myDebts.filter((d) => d.status === 'PENDING' && inGroup(d.groupId)) ?? [];
  const iOwe = pending.reduce((acc, d) => acc + d.amountDue, 0);
  const owedBills = debts?.owedToMe.filter((b) => b.pendingAmount > 0 && inGroup(b.groupId)) ?? [];
  const owedToMe = owedBills.reduce((acc, b) => acc + b.pendingAmount, 0);
  const owedPeople = new Set(
    owedBills.flatMap((b) => b.debtors.filter((d) => d.status === 'PENDING').map((d) => d.userId)),
  ).size;
  const balance = owedToMe - iOwe;
  const card = me.user.card;
  const group = me.groups.find((g) => g.id === groupId);

  return (
    <>
      <div className="topbar home-top">
        <div className="avatar" aria-hidden="true">
          {initials(me.user.fullName)}
        </div>
        <div className="grow">
          <div className="home-name ellipsis">
            {t.home.hello} {firstName(me.user.fullName)}
          </div>
          {group && <div className="home-hello ellipsis">{group.title}</div>}
        </div>
        <button className="round" aria-label={t.feedback.title} title={t.feedback.title} onClick={() => onOpen('feedback')}>
          <Icon name="feedback" />
        </button>
        <button className="round" aria-label={t.about.title} title={t.about.title} onClick={() => onOpen('about')}>
          <Icon name="info" />
        </button>
        {/* Группа, тема, язык приложения, язык таблицы в группе и тема для чеков — в настройках. */}
        <button className="round" aria-label={t.settings.title} title={t.settings.title} onClick={() => onOpen('settings')}>
          <Icon name="settings" />
        </button>
      </div>

      <div className="page">
        {error && <div className="notice error">{error}</div>}

        <div className="balance-hero">
          <div>
            <div className="balance-label">{t.home.balance}</div>
            <div className="balance-total">
              {debts ? `${balance > 0 ? '+' : balance < 0 ? '−' : ''}${money(Math.abs(balance))}` : '…'}{' '}
              <span className="currency">{t.common.currency}</span>
            </div>
            {debts && (
              <div className="balance-label">
                {balance > 0 ? t.home.balanceUp : balance < 0 ? t.home.balanceDown : t.home.balanceEven}
              </div>
            )}
          </div>
          <div className="balance-tiles">
            <button className="balance-tile" onClick={() => onOpen('debts')}>
              <span className="balance-tile-title">
                <span style={{ color: 'var(--hero-debt)' }}>
                  <Icon name="out" size={14} stroke={2.6} />
                </span>
                {t.home.myDebts}
              </span>
              <span className={`balance-tile-amount${iOwe > 0 ? ' debt' : ''}`}>{debts ? money(iOwe) : '…'}</span>
              <span className="balance-tile-hint">{pending.length ? t.home.billsCount(pending.length) : t.home.noDebt}</span>
            </button>
            <button className="balance-tile" onClick={() => onOpen('owed')}>
              <span className="balance-tile-title">
                <span style={{ color: 'var(--hero-paid)' }}>
                  <Icon name="in" size={14} stroke={2.6} />
                </span>
                {t.home.owedToMe}
              </span>
              <span className={`balance-tile-amount${owedToMe > 0 ? ' paid' : ''}`}>{debts ? money(owedToMe) : '…'}</span>
              <span className="balance-tile-hint">{owedPeople ? t.home.peopleCount(owedPeople) : t.home.allReturned}</span>
            </button>
          </div>
        </div>

        <div className="shortcuts">
          <button className="shortcut" onClick={() => onOpen('stats')} disabled={!groupId}>
            <Icon name="chart" size={22} />
            {t.home.stats}
          </button>
          <button className="shortcut" onClick={() => onOpen('cards')}>
            <Icon name="card" size={22} />
            {t.home.cards}
            <span className="shortcut-hint">{card ? `•••• ${card.number.slice(-4)}` : t.home.addCard}</span>
          </button>
          <button className="shortcut" onClick={() => onOpen('bills')} disabled={!groupId}>
            <Icon name="receipt" size={22} />
            {t.bills.title}
          </button>
        </div>

        {me.isAdmin && (
          <button className="admin-row" onClick={() => onOpen('admin')}>
            <span className="admin-row-icon" aria-hidden="true">
              <Icon name="pulse" size={22} />
            </span>
            <span className="grow">
              <span className="admin-row-title">{t.admin.title}</span>
              <span className="admin-row-hint">
                {admin && <span className={`status-dot small ${admin.status}`} aria-hidden="true" />}
                {admin ? statusText(admin.status, admin, t) : t.admin.rowHint}
              </span>
            </span>
            <span className="hint">
              <Icon name="chevronRight" size={18} stroke={2.4} />
            </span>
          </button>
        )}

        <div className="section-head">
          <h2>{t.home.recentBills}</h2>
          {groupId && bills && bills.length > 0 && (
            <button className="ghost small" onClick={() => onOpen('bills')}>
              {t.home.allBills}
            </button>
          )}
        </div>
        {!groupId && <Empty icon="people">{t.home.openFromGroupToSee}</Empty>}
        {groupId && !bills && !error && <Spinner />}
        {bills && bills.length === 0 && <Empty icon="receipt">{t.home.noBills}</Empty>}
        {bills && bills.length > 0 && (
          <div className="card list">
            {bills.map((b) => (
              <BillRow key={b.billId} bill={b} onOpen={onOpenBill} />
            ))}
          </div>
        )}
      </div>
    </>
  );
}
