import { useEffect, useState } from 'react';
import { api, SavedCard } from '../api';
import { Empty, Spinner, useToast } from '../components/ui';
import { card as formatCard, groupCardInput } from '../format';
import { confirmAction, copyText, haptic } from '../telegram';

/**
 * «Mening kartalarim»: свои карты для приёма переводов. Основная карта сама
 * выбирается, когда человек — плательщик в новом чеке.
 */
export function Cards({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const [cards, setCards] = useState<SavedCard[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const [number, setNumber] = useState('');
  const [holder, setHolder] = useState('');
  const [bank, setBank] = useState('');
  const [makePrimary, setMakePrimary] = useState(false);

  useEffect(() => {
    api
      .cards()
      .then((r) => setCards(r.cards))
      .catch((e) => setError((e as Error).message));
  }, []);

  /** Любое действие возвращает свежий список карт. */
  const run = async (key: string, action: () => Promise<{ cards: SavedCard[] }>, done: string) => {
    setBusy(key);
    try {
      setCards((await action()).cards);
      haptic('success');
      toast(done);
      return true;
    } catch (e) {
      haptic('error');
      toast((e as Error).message);
      return false;
    } finally {
      setBusy(null);
    }
  };

  const digits = number.replace(/\D/g, '');
  const add = async () => {
    const ok = await run(
      'add',
      () =>
        api.addCard({
          number: digits,
          holder: holder.trim() || undefined,
          bank: bank.trim() || undefined,
          makePrimary,
        }),
      'Karta qo‘shildi',
    );
    if (ok) {
      setNumber('');
      setHolder('');
      setBank('');
      setMakePrimary(false);
    }
  };

  const remove = async (c: SavedCard) => {
    if (!(await confirmAction(`${formatCard(c.number)} kartasini o‘chirasizmi?`))) return;
    await run(c.id, () => api.deleteCard(c.id), 'Karta o‘chirildi');
  };

  return (
    <>
      <div className="topbar">
        <button className="back" onClick={onClose}>
          ‹ Orqaga
        </button>
        <h1 className="ellipsis" style={{ fontSize: 18, textAlign: 'center' }}>
          Mening kartalarim
        </h1>
        <span style={{ width: 56 }} />
      </div>
      <div className="page">
        {error && <div className="notice error">{error}</div>}
        {!cards && !error && <Spinner />}
        {cards && cards.length === 0 && (
          <Empty icon="💳">Hali karta yo‘q. Pastda qo‘shing — chek yaratganda tanlash oson bo‘ladi.</Empty>
        )}
        {cards?.map((c) => (
          <div className={`card${c.isPrimary ? ' primary-card' : ''}`} key={c.id}>
            <div className="row between">
              <code className="cardno grow">{formatCard(c.number)}</code>
              {c.isPrimary && <span className="badge primary">Asosiy</span>}
            </div>
            {(c.holder || c.bank) && (
              <div className="hint small" style={{ marginTop: 4 }}>
                {[c.holder, c.bank].filter(Boolean).join(' · ')}
              </div>
            )}
            <div className="row" style={{ marginTop: 10, gap: 8, flexWrap: 'wrap' }}>
              <button
                className="secondary small"
                onClick={async () => {
                  const ok = await copyText(c.number);
                  haptic(ok ? 'success' : 'error');
                  toast(ok ? 'Karta raqami nusxalandi' : 'Nusxalab bo‘lmadi');
                }}
              >
                Nusxalash
              </button>
              {!c.isPrimary && (
                <button
                  className="secondary small"
                  disabled={busy !== null}
                  onClick={() => run(c.id, () => api.setPrimaryCard(c.id), 'Asosiy karta o‘zgardi')}
                >
                  Asosiy qilish
                </button>
              )}
              <button className="ghost small danger" disabled={busy !== null} onClick={() => remove(c)}>
                O‘chirish
              </button>
            </div>
          </div>
        ))}

        <h2>Karta qo‘shish</h2>
        <div className="card">
          <label className="field">
            <span>Karta raqami</span>
            <input
              inputMode="numeric"
              autoComplete="off"
              placeholder="8600 0000 0000 0000"
              value={number}
              onChange={(e) => setNumber(groupCardInput(e.target.value))}
            />
          </label>
          <div className="row">
            <label className="field grow">
              <span>Egasi (ixtiyoriy)</span>
              <input value={holder} maxLength={100} onChange={(e) => setHolder(e.target.value)} />
            </label>
            <label className="field grow">
              <span>Bank (ixtiyoriy)</span>
              <input value={bank} maxLength={60} onChange={(e) => setBank(e.target.value)} />
            </label>
          </div>
          {cards && cards.length > 0 && (
            <label className="check" style={{ borderBottom: 0 }}>
              <input type="checkbox" checked={makePrimary} onChange={(e) => setMakePrimary(e.target.checked)} />
              <span className="grow">Asosiy karta qilish</span>
            </label>
          )}
          <button className="primary" style={{ marginTop: 8 }} disabled={digits.length !== 16 || busy !== null} onClick={add}>
            {busy === 'add' ? 'Saqlanmoqda…' : 'Qo‘shish'}
          </button>
        </div>
        <p className="hint small">Asosiy karta yangi chekda to‘lovchi siz bo‘lsangiz avtomatik tanlanadi.</p>
      </div>
    </>
  );
}
