import { useEffect, useMemo, useState } from 'react';
import { api, Card, CreateBillBody, GroupMembers, Member, SplitResult } from '../api';
import { Spinner, useToast } from '../components/ui';
import { groupAmountInput, groupCardInput, money, parseAmount, parseQuantity } from '../format';
import { prepareReceiptImage } from '../image';
import { haptic, setClosingConfirmation } from '../telegram';

interface Guest {
  key: string;
  fullName: string;
}

/**
 * Как делится позиция: поровну, по штукам (А — 1, Б — 3, В — 2 шашлыка из 6)
 * или долями без штук (плов 2 : 1 : 1). На backend всё это — ratio доли.
 */
type SplitMode = 'equal' | 'pieces' | 'shares';

interface Item {
  id: number;
  name: string;
  quantity: string;
  /** Цена за одну штуку (порцию); сумма строки = количество × цена. */
  price: string;
  mode: SplitMode;
  /** Кто ел и сколько: в режиме «поровну» — 1, иначе штуки или доли; 0 — не ел. */
  parts: Record<string, number>;
}

/** Больше 100 backend в одной доле не принимает. */
const MAX_PART = 100;

/** Сумма строки чека: количество × цена за штуку, целые сумы; null — что-то не введено. */
function itemTotal(item: Item): number | null {
  const quantity = parseQuantity(item.quantity);
  const price = parseAmount(item.price);
  return quantity === null || price === null ? null : Math.round(quantity * price);
}

/** Количество штук, если по нему можно делить: целое от 2 до 100; иначе null. */
function wholePieces(item: Item): number | null {
  const quantity = parseQuantity(item.quantity);
  return quantity !== null && Number.isInteger(quantity) && quantity >= 2 && quantity <= MAX_PART ? quantity : null;
}

/** Кто ел позицию — в порядке списка участников. */
function eatersOf(item: Item, participants: string[]): string[] {
  return participants.filter((key) => (item.parts[key] ?? 0) > 0);
}

function partsSum(item: Item, participants: string[]): number {
  return eatersOf(item, participants).reduce((acc, key) => acc + item.parts[key], 0);
}

type Payer = { kind: 'person'; key: string } | { kind: 'other'; name: string };

const FEE_PRESETS = [0, 10, 12, 15, 20];
const SPLIT_MODES: { id: SplitMode; label: string }[] = [
  { id: 'equal', label: 'Teng' },
  { id: 'pieces', label: 'Dona' },
  { id: 'shares', label: 'Ulush' },
];
const STEP_TITLES = ['Kimlar tushlik qildi?', 'Taomlar', 'Kim to‘ladi?', 'Tekshirish'];

let nextItemId = 1;
const newItem = (): Item => ({ id: nextItemId++, name: '', quantity: '1', price: '', mode: 'equal', parts: {} });

/**
 * Новый чек в 4 шага: участники → позиции и кто что ел → плательщик, карта и
 * процент → расчёт с сервера и подтверждение. Участник — это userId из группы
 * или ключ гостя, добавленного прямо здесь.
 */
export function NewBill({
  groupId,
  recognitionEnabled,
  onClose,
  onCreated,
}: {
  groupId: string;
  recognitionEnabled: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const toast = useToast();
  const [data, setData] = useState<GroupMembers | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [step, setStep] = useState(0);

  const [selected, setSelected] = useState<string[]>([]);
  const [guests, setGuests] = useState<Guest[]>([]);
  const [guestName, setGuestName] = useState('');
  const [items, setItems] = useState<Item[]>([newItem()]);
  const [payer, setPayer] = useState<Payer | null>(null);
  const [otherPayerName, setOtherPayerName] = useState('');
  /** Номер выбранной сохранённой карты плательщика или 'new' — вводится новая. */
  const [cardChoice, setCardChoice] = useState<string>('new');
  const [cardNumber, setCardNumber] = useState('');
  const [cardHolder, setCardHolder] = useState('');
  const [cardBank, setCardBank] = useState('');
  const [feePercent, setFeePercent] = useState('15');
  const [receiptTotal, setReceiptTotal] = useState('');

  const [scanning, setScanning] = useState(false);
  const [scanNotes, setScanNotes] = useState<{ ok: boolean; lines: string[] } | null>(null);
  const [clientRequestId] = useState(() => crypto.randomUUID());
  const [preview, setPreview] = useState<SplitResult | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{
    published: boolean;
    publishPending?: boolean;
    publishError?: string;
    totalAmount: number;
  } | null>(null);

  useEffect(() => {
    api
      .members(groupId)
      .then((d) => {
        setData(d);
        const me = d.members.find((m) => m.isMe);
        if (me) {
          setSelected([me.userId]);
          choosePayer({ kind: 'person', key: me.userId }, d.members);
        }
      })
      .catch((e) => setLoadError((e as Error).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupId]);

  const memberById = useMemo(() => new Map(data?.members.map((m) => [m.userId, m]) ?? []), [data]);
  const nameOf = (key: string) => memberById.get(key)?.fullName ?? guests.find((g) => g.key === key)?.fullName ?? '?';
  const participants = selected;

  function choosePayer(next: Payer, members: Member[] = data?.members ?? []) {
    setPayer(next);
    // По умолчанию — последняя использованная карта плательщика.
    const saved = next.kind === 'person' ? members.find((m) => m.userId === next.key)?.cards[0] : undefined;
    chooseCard(saved ?? null);
  }

  /** Сохранённая карта заполняет поля; null — «Yangi karta», поля пустые. */
  function chooseCard(saved: Card | null) {
    setCardChoice(saved?.number ?? 'new');
    setCardNumber(saved ? groupCardInput(saved.number) : '');
    setCardHolder(saved?.holder ?? '');
    setCardBank(saved?.bank ?? '');
  }

  const payerCards: Card[] =
    payer?.kind === 'person' ? (data?.members.find((m) => m.userId === payer.key)?.cards ?? []) : [];

  const toggleParticipant = (key: string) => {
    haptic('light');
    const removing = selected.includes(key);
    setSelected((prev) => (removing ? prev.filter((k) => k !== key) : [...prev, key]));
    // Убранный участник исчезает и из позиций.
    if (removing) {
      setItems((prev) =>
        prev.map((it) => {
          const parts = { ...it.parts };
          delete parts[key];
          return { ...it, parts };
        }),
      );
    }
  };

  const addGuest = () => {
    const fullName = guestName.trim();
    if (!fullName) return;
    const key = `guest-${Date.now().toString(36)}`;
    setGuests((prev) => [...prev, { key, fullName }]);
    setSelected((prev) => [...prev, key]);
    setGuestName('');
  };

  /**
   * Фото чека → позиции формы. Распознанное только заполняет форму: кто что ел,
   * пользователь отмечает сам, и всё можно поправить перед расчётом.
   */
  const scanReceipt = async (file: File) => {
    setScanning(true);
    setScanNotes(null);
    try {
      const recognized = await api.recognizeReceipt(groupId, await prepareReceiptImage(file));
      if (recognized.items.length === 0) {
        haptic('warning');
        setScanNotes({ ok: false, lines: recognized.warnings.length ? recognized.warnings : ['Taomlar topilmadi'] });
        return;
      }
      const scanned: Item[] = recognized.items.map((it) => {
        // В форме — цена за штуку. Если сумма строки не делится на количество
        // нацело (0,7 порции и т. п.), оставляем строку целиком: 1 × сумма.
        const unit = it.totalPrice / it.quantity;
        const exact = Number.isInteger(unit);
        return {
          id: nextItemId++,
          name: exact || it.quantity === 1 ? it.name : `${it.name} (${String(it.quantity).replace('.', ',')})`,
          quantity: exact ? String(it.quantity).replace('.', ',') : '1',
          price: money(exact ? unit : it.totalPrice),
          mode: 'equal' as const,
          parts: {},
        };
      });
      // Пустую заготовку заменяем, уже введённые позиции оставляем.
      setItems((prev) => [...prev.filter((it) => it.name.trim() || it.price.trim()), ...scanned]);
      if (recognized.serviceFeePercent !== null) setFeePercent(String(recognized.serviceFeePercent));
      if (recognized.receiptTotal !== null) setReceiptTotal(groupAmountInput(String(recognized.receiptTotal)));
      haptic('success');
      setScanNotes({
        ok: true,
        lines: [`${scanned.length} ta taom qo‘shildi — nomlar va narxlarni tekshiring, kim nima yeganini belgilang.`, ...recognized.warnings],
      });
    } catch (e) {
      haptic('error');
      setScanNotes({ ok: false, lines: [(e as Error).message] });
    } finally {
      setScanning(false);
    }
  };

  // Пока чек читается, случайно закрытый Mini App потерял бы результат.
  useEffect(() => {
    setClosingConfirmation(scanning);
    return () => setClosingConfirmation(false);
  }, [scanning]);

  const updateItem = (id: number, patch: Partial<Item>) =>
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));

  const toggleEater = (item: Item, key: string) => {
    haptic('light');
    updateItem(item.id, { parts: { ...item.parts, [key]: (item.parts[key] ?? 0) > 0 ? 0 : 1 } });
  };

  /** Штуки или доли одного человека: − / +, от 0 до 100. */
  const changePart = (item: Item, key: string, delta: number) => {
    const next = Math.min(MAX_PART, Math.max(0, (item.parts[key] ?? 0) + delta));
    if (next === (item.parts[key] ?? 0)) return;
    haptic('light');
    updateItem(item.id, { parts: { ...item.parts, [key]: next } });
  };

  /**
   * Смена режима сохраняет, кто ел. В «по штукам» штуки сразу раскладываются
   * поровну, если делятся нацело (6 на троих — по 2), иначе по одной — дальше
   * поправить счётчиками. Назад в «поровну» — каждому по 1.
   */
  const changeMode = (item: Item, mode: SplitMode) => {
    if (mode === item.mode) return;
    haptic('light');
    const eaters = eatersOf(item, participants);
    const pieces = wholePieces(item);
    const each = mode === 'pieces' && pieces !== null && eaters.length > 0 && pieces % eaters.length === 0 ? pieces / eaters.length : 1;
    updateItem(item.id, { mode, parts: Object.fromEntries(eaters.map((key) => [key, each])) });
  };

  // ---- проверки шагов ----
  const itemErrors = items.map((it) => {
    if (!it.name.trim()) return 'Taom nomini yozing';
    if (parseQuantity(it.quantity) === null) return 'Sonini yozing';
    if (parseAmount(it.price) === null) return 'Narxini yozing';
    const eaters = eatersOf(it, participants);
    if (eaters.length === 0) return 'Kim yeganini belgilang';
    if (it.mode === 'pieces') {
      const pieces = wholePieces(it);
      if (pieces === null) return 'Dona bo‘yicha bo‘lish uchun sonini butun yozing (2–100)';
      const sum = partsSum(it, participants);
      if (sum !== pieces) return `${sum}/${pieces} dona taqsimlandi`;
    }
    return null;
  });
  const subtotal = items.reduce((acc, it) => acc + (itemTotal(it) ?? 0), 0);
  const fee = Number(feePercent.replace(',', '.'));
  const feeValid = Number.isFinite(fee) && fee >= 0 && fee <= 100;
  const cardDigits = cardNumber.replace(/[\s-]/g, '');
  const cardValid = /^\d{16}$/.test(cardDigits);
  const receiptTotalValue = receiptTotal.trim() ? parseAmount(receiptTotal) : undefined;
  const payerValid = payer?.kind === 'person' || (payer?.kind === 'other' && otherPayerName.trim().length > 0);

  const canNext = [
    participants.length > 0,
    items.length > 0 && itemErrors.every((e) => e === null) && subtotal > 0 && feeValid && receiptTotalValue !== null,
    payerValid && cardValid,
    preview !== null && !saving,
  ][step];

  const body = (): CreateBillBody => {
    const usedGuests = guests.filter((g) => participants.includes(g.key) || (payer?.kind === 'person' && payer.key === g.key));
    return {
      clientRequestId,
      serviceFeePercent: fee,
      receiptTotal: receiptTotalValue ?? undefined,
      items: items.map((it) => ({
        name: it.name.trim(),
        quantity: parseQuantity(it.quantity) ?? 1,
        totalPrice: itemTotal(it) ?? 0,
        shares: eatersOf(it, participants).map((participant) => ({
          participant,
          ...(it.mode === 'equal' ? {} : { ratio: it.parts[participant] }),
        })),
      })),
      payer:
        payer?.kind === 'other'
          ? { fullName: otherPayerName.trim() }
          : guests.some((g) => g.key === payer?.key)
            ? { guestKey: payer!.key }
            : { userId: (payer as { key: string }).key },
      payerCard: { number: cardDigits, holder: cardHolder.trim() || undefined, bank: cardBank.trim() || undefined },
      guests: usedGuests,
    };
  };

  const goNext = async () => {
    if (step === 2) {
      setPreview(null);
      setPreviewError(null);
      setStep(3);
      try {
        const b = body();
        setPreview(await api.preview(groupId, { items: b.items, serviceFeePercent: b.serviceFeePercent, receiptTotal: b.receiptTotal }));
      } catch (e) {
        setPreviewError((e as Error).message);
      }
      return;
    }
    if (step === 3) {
      setSaving(true);
      try {
        const created = await api.createBill(groupId, body());
        haptic('success');
        setResult(created);
        onCreated();
      } catch (e) {
        haptic('error');
        toast((e as Error).message);
      } finally {
        setSaving(false);
      }
      return;
    }
    setStep(step + 1);
    window.scrollTo(0, 0);
  };

  /** «Шашлык 3 dona», «Плов 2/4», «Чай» — что человек ел, для предпросмотра. */
  const shareLabel = (index: number, ratio: number) => {
    const item = items[index];
    if (!item) return '';
    const name = item.name.trim();
    if (item.mode === 'pieces') return `${name} ${ratio} dona`;
    if (item.mode === 'shares') return `${name} ${ratio}/${partsSum(item, participants)}`;
    return name;
  };

  const goBack = () => (step === 0 ? onClose() : setStep(step - 1));

  if (loadError) {
    return (
      <div className="page">
        <div className="notice error">{loadError}</div>
        <button className="secondary" onClick={onClose}>
          Orqaga
        </button>
      </div>
    );
  }
  if (!data) return <Spinner />;

  if (result) {
    return (
      <div className="page">
        <div className="empty">
          <div className="icon">{result.published ? '✅' : result.publishPending ? '⏳' : '💾'}</div>
          <div style={{ color: 'var(--text)', fontWeight: 600, fontSize: 18 }}>Chek saqlandi · {money(result.totalAmount)} so‘m</div>
          <p>
            {result.published
              ? 'Jadval guruhdagi mavzuga yuborildi. Ishtirokchilar «To‘ladim» tugmasini bosishadi.'
              : result.publishPending
                ? 'Telegram sekin javob bermoqda — jadval guruhda biroz keyinroq paydo bo‘ladi. Qarzlar ilovada allaqachon ko‘rinadi.'
                : 'Guruhga yuborib bo‘lmadi, lekin qarzlar ilovada ko‘rinadi.'}
          </p>
          {!result.published && result.publishError && <div className="notice">{result.publishError}</div>}
        </div>
        <button className="primary" onClick={onClose}>
          Tayyor
        </button>
      </div>
    );
  }

  const people: { key: string; name: string; member?: Member }[] = [
    ...data.members.map((m) => ({ key: m.userId, name: m.fullName, member: m })),
    ...guests.map((g) => ({ key: g.key, name: g.fullName })),
  ];

  return (
    <>
      <div className="topbar">
        <button className="back" onClick={goBack} disabled={scanning}>
          ‹ {step === 0 ? 'Bekor' : 'Orqaga'}
        </button>
        <h1 className="ellipsis" style={{ fontSize: 18, textAlign: 'center' }}>
          {STEP_TITLES[step]}
        </h1>
        <span style={{ width: 56 }} />
      </div>
      <div className="steps">
        {STEP_TITLES.map((t, i) => (
          <span key={t} className={i <= step ? 'on' : ''} />
        ))}
      </div>

      <div className="page">
        {!data.group.hasObetiTopic && step === 0 && (
          <div className="notice">
            Bot guruhdagi «Obeti» mavzusini hali bilmaydi — chek saqlanadi, lekin guruhga yuborilmaydi. Mavzu ichida
            /obeti yozing.
          </div>
        )}

        {step === 0 && (
          <>
            <h2>{data.group.title}</h2>
            <div className="card">
              {people.map((p) => (
                <label className="check" key={p.key}>
                  <input type="checkbox" checked={selected.includes(p.key)} onChange={() => toggleParticipant(p.key)} />
                  <span className="grow ellipsis">
                    {p.name}
                    {p.member?.isMe && <span className="hint"> (siz)</span>}
                  </span>
                  {(!p.member || p.member.isGuest) && <span className="badge guest">mehmon</span>}
                </label>
              ))}
            </div>
            <h2>Mehmon qo‘shish</h2>
            <div className="card row">
              <input
                placeholder="Ismi"
                value={guestName}
                maxLength={100}
                onChange={(e) => setGuestName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addGuest()}
              />
              <button className="secondary small" onClick={addGuest} disabled={!guestName.trim()}>
                Qo‘shish
              </button>
            </div>
            <p className="hint small">Guruhda yo‘q, lekin tushlikda bo‘lganlar. Keyingi safar ro‘yxatda chiqadi.</p>
          </>
        )}

        {step === 1 && (
          <>
            {recognitionEnabled && (
              <div className="card">
                <label className={`scan${scanning ? ' busy' : ''}`}>
                  <input
                    type="file"
                    accept="image/*"
                    hidden
                    disabled={scanning}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file) void scanReceipt(file);
                    }}
                  />
                  {scanning ? 'Chek o‘qilmoqda…' : '📷 Chekni skanerlash'}
                </label>
                <div className="hint small" style={{ marginTop: 8 }}>
                  Rasmdan taomlar va narxlar avtomatik to‘ldiriladi. Rasm faqat o‘qish uchun yuboriladi va saqlanmaydi.
                </div>
                {scanNotes && (
                  <div className={`notice${scanNotes.ok ? '' : ' error'}`} style={{ marginBottom: 0 }}>
                    {scanNotes.lines.map((line) => (
                      <div key={line}>{line}</div>
                    ))}
                  </div>
                )}
              </div>
            )}
            {items.map((item, index) => {
              const eaters = eatersOf(item, participants);
              const allOn = participants.every((k) => (item.parts[k] ?? 0) > 0);
              const total = itemTotal(item);
              const pieces = wholePieces(item);
              const sum = partsSum(item, participants);
              // Сумма человека — по штукам от цены штуки, по долям — пропорционально (≈, точное — на сервере).
              const shareOf = (n: number) => (item.mode === 'pieces' && pieces !== null ? (total! / pieces) * n : (total! * n) / sum);
              const bad = itemErrors[index] !== null && (item.name || item.price) !== '';
              return (
                <div className={`card${bad && eaters.length > 0 ? ' item-bad' : ''}`} key={item.id}>
                  <div className="row between" style={{ marginBottom: 8 }}>
                    <span className="hint small">#{index + 1}</span>
                    {items.length > 1 && (
                      <button className="ghost small" onClick={() => setItems((prev) => prev.filter((it) => it.id !== item.id))}>
                        O‘chirish
                      </button>
                    )}
                  </div>
                  <input
                    placeholder="Taom nomi, masalan: Хаш"
                    value={item.name}
                    maxLength={120}
                    onChange={(e) => updateItem(item.id, { name: e.target.value })}
                  />
                  <div className="row" style={{ marginTop: 8 }}>
                    <input
                      style={{ width: 80, flex: 'none' }}
                      inputMode="decimal"
                      aria-label="Soni"
                      value={item.quantity}
                      onChange={(e) => updateItem(item.id, { quantity: e.target.value })}
                    />
                    <span className="hint">×</span>
                    <input
                      className="price"
                      inputMode="numeric"
                      placeholder="1 donasi narxi, so‘m"
                      value={item.price}
                      onChange={(e) => updateItem(item.id, { price: groupAmountInput(e.target.value) })}
                    />
                  </div>
                  {parseQuantity(item.quantity) !== 1 && itemTotal(item) !== null && (
                    <div className="hint small" style={{ marginTop: 6, textAlign: 'right' }}>
                      = {money(itemTotal(item)!)} so‘m
                    </div>
                  )}
                  <div className="segmented" role="radiogroup" aria-label="Qanday bo‘linadi">
                    {SPLIT_MODES.map((m) => (
                      <button
                        key={m.id}
                        role="radio"
                        aria-checked={item.mode === m.id}
                        className={item.mode === m.id ? 'on' : ''}
                        disabled={m.id === 'pieces' && pieces === null && item.mode !== 'pieces'}
                        onClick={() => changeMode(item, m.id)}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  {item.mode === 'equal' ? (
                    <>
                      <div className="row between" style={{ margin: '10px 0 8px' }}>
                        <span className="hint small">Kim yedi?</span>
                        <button
                          className="ghost small"
                          onClick={() =>
                            updateItem(item.id, {
                              parts: allOn ? {} : Object.fromEntries(participants.map((k) => [k, 1])),
                            })
                          }
                        >
                          {allOn ? 'Hech kim' : 'Hammasi'}
                        </button>
                      </div>
                      <div className="chips">
                        {participants.map((key) => (
                          <button
                            key={key}
                            className={`chip${(item.parts[key] ?? 0) > 0 ? ' on' : ''}`}
                            onClick={() => toggleEater(item, key)}
                          >
                            {nameOf(key)}
                          </button>
                        ))}
                      </div>
                      {eaters.length > 1 && total !== null && (
                        <div className="hint small" style={{ marginTop: 8 }}>
                          Har biriga ≈ {money(total / eaters.length)} so‘m
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <div className="hint small" style={{ margin: '10px 0 4px' }}>
                        {item.mode === 'pieces'
                          ? pieces !== null && total !== null
                            ? `Kim necha dona yedi? 1 dona = ${money(total / pieces)} so‘m`
                            : 'Dona bo‘yicha bo‘lish uchun sonini butun yozing (2–100)'
                          : 'Kim necha ulush yedi? Masalan, 2 : 1 : 1'}
                      </div>
                      {participants.map((key) => {
                        const n = item.parts[key] ?? 0;
                        return (
                          <div className={`part-row${n > 0 ? '' : ' off'}`} key={key}>
                            <span className="grow ellipsis">{nameOf(key)}</span>
                            <button className="step-btn" aria-label="Kamaytirish" disabled={n === 0} onClick={() => changePart(item, key, -1)}>
                              −
                            </button>
                            <span className="part-n">{n}</span>
                            <button
                              className="step-btn"
                              aria-label="Ko‘paytirish"
                              disabled={item.mode === 'pieces' && pieces !== null && sum >= pieces}
                              onClick={() => changePart(item, key, 1)}
                            >
                              +
                            </button>
                            <span className="part-sum">{n > 0 && total !== null && sum > 0 ? money(shareOf(n)) : ''}</span>
                          </div>
                        );
                      })}
                      {item.mode === 'pieces' && pieces !== null && (
                        <div className="row between" style={{ marginTop: 8 }}>
                          <span className="hint small">
                            {sum < pieces && total !== null
                              ? `${pieces - sum} dona hech kimga berilmagan — ${money((total / pieces) * (pieces - sum))} so‘m`
                              : 'Taqsimlandi'}
                          </span>
                          <span className={`amount small ${sum === pieces ? 'paid' : 'debt'}`}>
                            {sum} / {pieces}
                            {sum === pieces ? ' ✓' : ''}
                          </span>
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })}
            <button className="secondary" onClick={() => setItems((prev) => [...prev, newItem()])}>
              + Taom qo‘shish
            </button>
            <div className="row between" style={{ margin: '16px 4px' }}>
              <span className="hint">Taomlar jami</span>
              <span className="amount">{money(subtotal)} so‘m</span>
            </div>
            {itemErrors.some(Boolean) && items.some((it) => it.name || it.price) && (
              <p className="hint small">{itemErrors.map((e, i) => (e ? `#${i + 1}: ${e}` : null)).filter(Boolean).join(' · ')}</p>
            )}

            <h2>Xizmat haqi, %</h2>
            <div className="card">
              <div className="chips">
                {FEE_PRESETS.map((p) => (
                  <button key={p} className={`chip${fee === p ? ' on' : ''}`} onClick={() => setFeePercent(String(p))}>
                    {p}%
                  </button>
                ))}
                <input
                  style={{ width: 90 }}
                  inputMode="decimal"
                  aria-label="Boshqa foiz"
                  value={feePercent}
                  onChange={(e) => setFeePercent(e.target.value)}
                />
              </div>
              <label className="field" style={{ marginTop: 12, marginBottom: 0 }}>
                <span>Chekdagi «Итого к оплате» (ixtiyoriy, tekshirish uchun)</span>
                <input
                  className="price"
                  inputMode="numeric"
                  placeholder={money(subtotal + Math.round((subtotal * (feeValid ? fee : 0)) / 100))}
                  value={receiptTotal}
                  onChange={(e) => setReceiptTotal(groupAmountInput(e.target.value))}
                />
              </label>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <h2>To‘lovchi</h2>
            <div className="card">
              <div className="chips">
                {people
                  .filter((p) => participants.includes(p.key) || !p.member?.isGuest)
                  .map((p) => (
                    <button
                      key={p.key}
                      className={`chip${payer?.kind === 'person' && payer.key === p.key ? ' on' : ''}`}
                      onClick={() => choosePayer({ kind: 'person', key: p.key })}
                    >
                      {p.name}
                    </button>
                  ))}
                <button
                  className={`chip${payer?.kind === 'other' ? ' on' : ''}`}
                  onClick={() => choosePayer({ kind: 'other', name: '' })}
                >
                  Boshqa odam…
                </button>
              </div>
              {payer?.kind === 'other' && (
                <input
                  style={{ marginTop: 10 }}
                  placeholder="To‘lovchining ismi"
                  value={otherPayerName}
                  maxLength={100}
                  onChange={(e) => setOtherPayerName(e.target.value)}
                />
              )}
            </div>

            <h2>Karta</h2>
            <div className="card">
              {payerCards.length > 0 && (
                <div style={{ marginBottom: cardChoice === 'new' ? 12 : 0 }}>
                  {payerCards.map((c) => (
                    <label className="check" key={c.number}>
                      <input type="radio" name="card" checked={cardChoice === c.number} onChange={() => chooseCard(c)} />
                      <span className="grow">
                        <span className="amount">{groupCardInput(c.number)}</span>
                        {c.isPrimary && (
                          <span className="badge primary" style={{ marginLeft: 8 }}>
                            Asosiy
                          </span>
                        )}
                        {(c.holder || c.bank) && (
                          <span className="hint small" style={{ display: 'block' }}>
                            {[c.holder, c.bank].filter(Boolean).join(' · ')}
                          </span>
                        )}
                      </span>
                    </label>
                  ))}
                  <label className="check">
                    <input type="radio" name="card" checked={cardChoice === 'new'} onChange={() => chooseCard(null)} />
                    <span className="grow">+ Yangi karta</span>
                  </label>
                </div>
              )}
              {cardChoice === 'new' && (
                <>
                  <label className="field">
                    <span>Karta raqami</span>
                    <input
                      inputMode="numeric"
                      autoComplete="off"
                      placeholder="8600 0000 0000 0000"
                      value={cardNumber}
                      onChange={(e) => setCardNumber(groupCardInput(e.target.value))}
                    />
                  </label>
                  <div className="row">
                    <label className="field grow">
                      <span>Egasi (ixtiyoriy)</span>
                      <input value={cardHolder} maxLength={100} onChange={(e) => setCardHolder(e.target.value)} />
                    </label>
                    <label className="field grow">
                      <span>Bank (ixtiyoriy)</span>
                      <input value={cardBank} maxLength={60} onChange={(e) => setCardBank(e.target.value)} />
                    </label>
                  </div>
                  <div className="hint small">Yangi karta keyingi safar uchun ro‘yxatda saqlanadi.</div>
                </>
              )}
            </div>
          </>
        )}

        {step === 3 && (
          <>
            {previewError && <div className="notice error">{previewError}</div>}
            {!preview && !previewError && <Spinner />}
            {preview && (
              <>
                {preview.totalDifference !== 0 && (
                  <div className="notice">
                    Chekdagi jami hisoblangandan {money(Math.abs(preview.totalDifference))} so‘m{' '}
                    {preview.totalDifference > 0 ? 'ko‘p' : 'kam'}. Farq xizmat haqiga qo‘shildi — narxlarni tekshiring.
                  </div>
                )}
                <div className="card">
                  <table className="split">
                    <tbody>
                      {preview.participants.map((p) => (
                        <tr key={p.participantKey}>
                          <td>
                            <div>{nameOf(p.participantKey)}</div>
                            <div className="hint small">
                              {p.shares.map((s) => shareLabel(s.itemIndex, s.ratio)).join(', ')}
                            </div>
                          </td>
                          <td className="num">
                            <div className="amount">{money(p.totalDue)}</div>
                            <div className="hint small">
                              {money(p.itemsAmount)} + {money(p.serviceFeeAmount)}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="card">
                  <div className="row between">
                    <span className="hint">Taomlar</span>
                    <span className="amount">{money(preview.subtotal)}</span>
                  </div>
                  <div className="row between" style={{ marginTop: 6 }}>
                    <span className="hint">Xizmat haqi {fee}%</span>
                    <span className="amount">{money(preview.serviceFeeAmount)}</span>
                  </div>
                  <div className="row between" style={{ marginTop: 10 }}>
                    <span style={{ fontWeight: 600 }}>Jami</span>
                    <span className="amount big">{money(preview.totalAmount)} so‘m</span>
                  </div>
                  <div className="hint small" style={{ marginTop: 8 }}>
                    To‘lovchi: {payer?.kind === 'other' ? otherPayerName.trim() : nameOf((payer as { key: string }).key)}
                  </div>
                </div>
              </>
            )}
          </>
        )}
      </div>

      {scanning && (
        // Пока чек читается, форма недоступна: позиции из чека заменят пустые строки,
        // и правки, сделанные в это время, перепутались бы с распознанным.
        <div className="scan-overlay" role="status" aria-live="polite">
          <div className="scan-box">
            <Spinner />
            <div style={{ fontWeight: 600, marginTop: 12 }}>Chek o‘qilmoqda…</div>
            <div className="hint small" style={{ marginTop: 4 }}>
              Bir necha soniya kuting
            </div>
          </div>
        </div>
      )}

      <div className="bottom">
        <div>
          <button className="primary" disabled={!canNext || scanning} onClick={goNext}>
            {step === 3 ? (saving ? 'Yuborilmoqda…' : 'Tasdiqlash va yuborish') : step === 2 ? 'Hisoblash' : 'Davom etish'}
          </button>
        </div>
      </div>
    </>
  );
}
