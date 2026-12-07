import { useEffect, useState } from 'react';
import { api, Me, MyDebt, OwedToMeBill, RecentBill } from '../api';
import { Empty, Spinner } from '../components/ui';
import { date, money } from '../format';
import { Lang, LANG_LABELS, LANGS, useLang, useT } from '../i18n';

export type HomeTarget = 'debts' | 'owed' | 'stats' | 'cards';

/**
 * Главная (вариант B1): приветствие, выбор группы, плитки 2×2 — «Qarzlarim»,
 * «Menga qarz», «Statistika», «Kartalarim» — и «So‘nggi cheklar» группы.
 * «＋ Yangi chek» — одна кнопка внизу, её рисует App.
 */
export function Home({
  me,
  groupId,
  onGroupChange,
  onLanguageChange,
  onGroupLanguageChange,
  onOpen,
  onOpenBill,
}: {
  /** Язык таблицы и подписи в группе — один на всех, меняет любой участник. */
  onGroupLanguageChange: (groupId: string, lang: Lang) => void;
  me: Me;
  groupId: string | null;
  onGroupChange: (groupId: string) => void;
  onLanguageChange: (lang: Lang) => void;
  onOpen: (target: HomeTarget) => void;
  onOpenBill: (billId: string) => void;
}) {
  const t = useT();
  const { lang } = useLang();
  const [debts, setDebts] = useState<{ myDebts: MyDebt[]; owedToMe: OwedToMeBill[] } | null>(null);
  const [bills, setBills] = useState<RecentBill[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .debts()
      .then(setDebts)
      .catch((e) => setError((e as Error).message));
  }, []);

  useEffect(() => {
    setBills(null);
    if (!groupId) return;
    let alive = true;
    api
      .recentBills(groupId, 10)
      .then((r) => alive && setBills(r.bills))
      .catch((e) => alive && setError((e as Error).message));
    return () => {
      alive = false;
    };
  }, [groupId]);

  const pending = debts?.myDebts.filter((d) => d.status === 'PENDING') ?? [];
  const iOwe = pending.reduce((acc, d) => acc + d.amountDue, 0);
  const owedBills = debts?.owedToMe.filter((b) => b.pendingAmount > 0) ?? [];
  const owedToMe = owedBills.reduce((acc, b) => acc + b.pendingAmount, 0);
  const owedPeople = new Set(
    owedBills.flatMap((b) => b.debtors.filter((d) => d.status === 'PENDING').map((d) => d.userId)),
  ).size;
  const card = me.user.card;
  const group = me.groups.find((g) => g.id === groupId);

  return (
    <>
      <div className="topbar home-top">
        <div className="grow">
          <div className="hint small">{t.home.hello}</div>
          <h1 className="ellipsis">{me.user.fullName}</h1>
        </div>
        <select
          className="lang-select"
          aria-label={t.common.language}
          title={LANG_LABELS[lang]}
          value={lang}
          onChange={(e) => onLanguageChange(e.target.value as Lang)}
        >
          {LANGS.map((code) => (
            <option key={code} value={code}>
              {code.toUpperCase()}
            </option>
          ))}
        </select>
        {me.groups.length > 1 && (
          <select aria-label={t.home.group} value={groupId ?? ''} onChange={(e) => onGroupChange(e.target.value)}>
            {me.groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title}
              </option>
            ))}
          </select>
        )}
        {me.groups.length === 1 && <span className="group-pill ellipsis">{me.groups[0].title}</span>}
      </div>

      <div className="page">
        {error && <div className="notice error">{error}</div>}

        <div className="tiles">
          <button className="tile" onClick={() => onOpen('debts')}>
            <span className="tile-icon">💸</span>
            <span className="tile-title">{t.home.myDebts}</span>
            {debts ? (
              <span className={`amount ${iOwe > 0 ? 'debt' : 'paid'}`}>{money(iOwe)}</span>
            ) : (
              <span className="hint">…</span>
            )}
            <span className="hint small">{pending.length ? t.home.billsCount(pending.length) : t.home.noDebt}</span>
          </button>
          <button className="tile" onClick={() => onOpen('owed')}>
            <span className="tile-icon">🤝</span>
            <span className="tile-title">{t.home.owedToMe}</span>
            {debts ? <span className="amount paid">{money(owedToMe)}</span> : <span className="hint">…</span>}
            <span className="hint small">{owedPeople ? t.home.peopleCount(owedPeople) : t.home.allReturned}</span>
          </button>
          <button className="tile" onClick={() => onOpen('stats')} disabled={!groupId}>
            <span className="tile-icon">📊</span>
            <span className="tile-title">{t.home.stats}</span>
            <span className="hint small">{t.home.statsHint}</span>
          </button>
          <button className="tile" onClick={() => onOpen('cards')}>
            <span className="tile-icon">💳</span>
            <span className="tile-title">{t.home.cards}</span>
            <span className="hint small">{card ? `•••• ${card.number.slice(-4)}` : t.home.addCard}</span>
          </button>
        </div>

        <h2>{t.home.recentBills}</h2>
        {!groupId && <Empty icon="👥">{t.home.openFromGroupToSee}</Empty>}
        {groupId && !bills && !error && <Spinner />}
        {bills && bills.length === 0 && <Empty icon="🧾">{t.home.noBills}</Empty>}
        {bills && bills.length > 0 && (
          <div className="card list">
            {bills.map((b) => (
              <button className="list-row bill-row" key={b.billId} onClick={() => onOpenBill(b.billId)}>
                <div className="grow">
                  <div className="ellipsis" style={{ fontWeight: 600 }}>
                    {date(b.createdAt)} · {money(b.totalAmount)} {t.common.currency}
                  </div>
                  <div className="hint small ellipsis">
                    {b.isMePayer ? t.home.youPaid : b.payerName}
                    {b.debtorsCount > 0 && (
                      <>
                        {' · '}
                        <span className={b.paidCount === b.debtorsCount ? 'paid-text' : undefined}>
                          {b.paidCount}/{b.debtorsCount}
                        </span>
                      </>
                    )}
                  </div>
                </div>
                <MyShare bill={b} />
                <span className="chevron">›</span>
              </button>
            ))}
          </div>
        )}

        {group && (
          <>
            <h2>{t.home.groupLanguage}</h2>
            <div className="card">
              <div className="chips">
                {LANGS.map((code) => (
                  <button
                    key={code}
                    className={`chip${group.language === code ? ' on' : ''}`}
                    onClick={() => group.language !== code && onGroupLanguageChange(group.id, code)}
                  >
                    {LANG_LABELS[code]}
                  </button>
                ))}
              </div>
              <div className="hint small" style={{ marginTop: 8 }}>
                {t.home.groupLanguageHint}
              </div>
            </div>
          </>
        )}
      </div>
    </>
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
