import { useEffect, useMemo, useState } from 'react';
import { api, BillDetails, Card, CreateBillBody, GroupMembers, Member, PublishOutcome, SplitResult } from '../api';
import { Icon } from '../components/icons';
import { ScreenHeader, Spinner, useToast } from '../components/ui';
import { card as formatCard, groupAmountInput, groupCardInput, money, parseAmount, parseQuantity } from '../format';
import { useT } from '../i18n';
import { prepareReceiptImage } from '../image';
import { confirmAction, haptic, setClosingConfirmation } from '../telegram';

interface Guest {
  key: string;
  fullName: string;
  /** Username в Telegram без «@»: по нему гость сам станет участником, когда появится. */
  username?: string;
}

/** «@Ali_V», «t.me/ali_v» → «ali_v»; '' — пусто; null — не похоже на username Telegram. */
function normalizeUsername(raw: string): string | null {
  const value = raw.trim().replace(/^(https?:\/\/)?t\.me\//i, '').replace(/^@/, '').toLowerCase();
  if (!value) return '';
  return /^[a-z0-9_]{4,32}$/.test(value) ? value : null;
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
  /**
   * «Umumiy»: блюдо ели все — делится поровну на всех участников чека, карточка
   * с «Kim yedi?» скрыта. parts при этом не трогаем: снимут отметку — вернутся.
   */
  shared: boolean;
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
const SPLIT_MODES: SplitMode[] = ['equal', 'pieces', 'shares'];

let nextItemId = 1;
const newItem = (): Item => ({ id: nextItemId++, name: '', quantity: '1', price: '', mode: 'equal', parts: {}, shared: false });

/** Сколько часто выходящих показывать чипами над общим списком. */
const FREQUENT_SHOWN = 8;

/**
 * Новый чек в 4 шага: участники → позиции и кто что ел → плательщик, карта и
 * процент → расчёт с сервера и подтверждение. Участник — это userId из группы
 * или ключ гостя, добавленного прямо здесь.
 */
export function NewBill({
  groupId,
  editBillId,
  recognitionEnabled,
  onClose,
  onCreated,
}: {
  groupId: string;
  /** Задан — форма правит этот чек, а не создаёт новый. */
  editBillId?: string;
  recognitionEnabled: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const [data, setData] = useState<GroupMembers | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [step, setStep] = useState(0);

  const [selected, setSelected] = useState<string[]>([]);
  const [guests, setGuests] = useState<Guest[]>([]);
  const [guestName, setGuestName] = useState('');
  const [guestUsername, setGuestUsername] = useState('');
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<Item[]>([newItem()]);
  const [payer, setPayer] = useState<Payer | null>(null);
  const [otherPayerName, setOtherPayerName] = useState('');
  /**
   * Номер выбранной сохранённой карты плательщика, 'new' — вводится новая, 'none' — без
   * карты, 'bill' — карта, уже записанная в правимом чеке (`billCard`).
   */
  const [cardChoice, setCardChoice] = useState<string>('new');
  const [billCard, setBillCard] = useState<{ payerId: string; card: Card } | null>(null);
  const [cardNumber, setCardNumber] = useState('');
  const [cardHolder, setCardHolder] = useState('');
  const [cardBank, setCardBank] = useState('');
  const [feePercent, setFeePercent] = useState('15');
  const [receiptTotal, setReceiptTotal] = useState('');

  /** Фото последнего распознанного чека — прикрепится к чеку при сохранении. */
  const [receiptImageId, setReceiptImageId] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanNotes, setScanNotes] = useState<{ ok: boolean; lines: string[] } | null>(null);
  const [clientRequestId] = useState(() => crypto.randomUUID());
  const [preview, setPreview] = useState<SplitResult | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<({ billId: string; totalAmount: number } & PublishOutcome) | null>(null);
  const [resending, setResending] = useState(false);

  useEffect(() => {
    Promise.all([api.members(groupId), editBillId ? api.bill(editBillId) : null])
      .then(([d, bill]) => {
        if (bill) {
          fillFromBill(d, bill);
          return;
        }
        setData(d);
        const me = d.members.find((m) => m.isMe);
        if (me) {
          setSelected([me.userId]);
          choosePayer({ kind: 'person', key: me.userId }, d.members);
        }
      })
      .catch((e) => setLoadError((e as Error).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupId, editBillId]);

  /** Правка: форма заполняется сохранённым чеком — те же люди, блюда, доли, плательщик и карта. */
  function fillFromBill(d: GroupMembers, bill: BillDetails) {
    // Кто был в чеке, но уже вышел из группы, остаётся в списке — иначе его доля пропала бы.
    const known = new Set(d.members.map((m) => m.userId));
    const gone: Member[] = [
      ...bill.participants.map((p) => ({ userId: p.userId, fullName: p.name, isGuest: p.isGuest, isMe: p.isMe })),
      { userId: bill.payerId, fullName: bill.payerName, isGuest: false, isMe: bill.isMePayer },
    ]
      .filter((p, i, all) => !known.has(p.userId) && all.findIndex((x) => x.userId === p.userId) === i)
      .map((p) => ({ ...p, username: null, lunchCount: 0, card: null, cards: [] }));
    const members = [...d.members, ...gone];
    setData({ ...d, members });

    setSelected([...new Set(bill.items.flatMap((it) => it.shares.map((s) => s.userId)))]);
    setItems(
      bill.items.map((it) => {
        // В форме — цена за штуку; если сумма строки на количество не делится — 1 × сумма.
        const unit = it.totalPrice / it.quantity;
        const exact = Number.isInteger(unit);
        const quantity = exact ? it.quantity : 1;
        const sum = it.shares.reduce((acc, s) => acc + s.ratio, 0);
        const mode: SplitMode = it.shares.every((s) => s.ratio === 1)
          ? 'equal'
          : Number.isInteger(quantity) && quantity >= 2 && quantity <= MAX_PART && sum === quantity
            ? 'pieces'
            : 'shares';
        return {
          id: nextItemId++,
          name: it.name,
          quantity: String(quantity).replace('.', ','),
          price: money(exact ? unit : it.totalPrice),
          mode,
          parts: Object.fromEntries(it.shares.map((s) => [s.userId, s.ratio])),
          shared: it.shared ?? false,
        };
      }),
    );
    setFeePercent(String(bill.serviceFeePercent).replace('.', ','));
    // Итог вводили с чека, если сбор не равен проценту от блюд.
    if (bill.serviceFeeAmount !== Math.round((bill.subtotal * bill.serviceFeePercent) / 100)) {
      setReceiptTotal(groupAmountInput(String(bill.totalAmount)));
    }

    setPayer({ kind: 'person', key: bill.payerId });
    const payerMember = members.find((m) => m.userId === bill.payerId);
    const payerSaved = payerMember?.cards ?? [];
    const saved = payerSaved.find((c) => c.number === bill.payerCardNumber);
    if (saved) chooseCard(saved);
    else if (bill.payerCardNumber) {
      // Карты чека нет среди сохранённых (владелец её удалил — номер замаскирован — или
      // ввели когда-то вручную): оставляем отдельным вариантом «chekdagi karta».
      setBillCard({
        payerId: bill.payerId,
        card: { number: bill.payerCardNumber, holder: bill.payerCardHolder, bank: bill.payerCardBank },
      });
      setCardChoice('bill');
    } else if (payerSaved.length > 0 || !(payerMember?.isMe || payerMember?.isGuest)) chooseNoCard();
    else chooseCard(null);
  }

  const memberById = useMemo(() => new Map(data?.members.map((m) => [m.userId, m]) ?? []), [data]);
  const nameOf = (key: string) => memberById.get(key)?.fullName ?? guests.find((g) => g.key === key)?.fullName ?? '?';
  const participants = selected;

  /**
   * Новую карту можно ввести только себе, гостю или «Boshqa odam…»: другой участник
   * группы добавляет свою карту сам, иначе под его именем оказался бы чужой номер.
   */
  function canEnterCardFor(p: Payer, members: Member[] = data?.members ?? []): boolean {
    if (p.kind === 'other') return true;
    if (guests.some((g) => g.key === p.key)) return true;
    const member = members.find((m) => m.userId === p.key);
    return member?.isMe === true || member?.isGuest === true;
  }

  function choosePayer(next: Payer, members: Member[] = data?.members ?? []) {
    setPayer(next);
    if (next.kind === 'person' && billCard?.payerId === next.key) {
      // Вернулись к плательщику чека — снова его карта из чека.
      setCardChoice('bill');
      return;
    }
    // По умолчанию — последняя использованная карта плательщика.
    const saved = next.kind === 'person' ? members.find((m) => m.userId === next.key)?.cards[0] : undefined;
    if (saved) chooseCard(saved);
    else if (canEnterCardFor(next, members)) chooseCard(null);
    else chooseNoCard();
  }

  /** Сохранённая карта заполняет поля; null — «Yangi karta», поля пустые. */
  function chooseCard(saved: Card | null) {
    setCardChoice(saved?.number ?? 'new');
    setCardNumber(saved ? groupCardInput(saved.number) : '');
    setCardHolder(saved?.holder ?? '');
    setCardBank(saved?.bank ?? '');
  }

  /** «Kartasiz»: чек уйдёт без номера карты. */
  function chooseNoCard() {
    setCardChoice('none');
    setCardNumber('');
    setCardHolder('');
    setCardBank('');
  }

  const payerCards: Card[] =
    payer?.kind === 'person' ? (data?.members.find((m) => m.userId === payer.key)?.cards ?? []) : [];
  const canEnterCard = payer !== null && canEnterCardFor(payer);
  /** Карта, записанная в правимом чеке, — пока плательщик тот же. */
  const keptCard = billCard && payer?.kind === 'person' && payer.key === billCard.payerId ? billCard.card : null;

  const toggleParticipant = (key: string) => {
    haptic('light');
    const removing = selected.includes(key);
    setSelected((prev) => (removing ? prev.filter((k) => k !== key) : [...prev, key]));
    // Убранный участник исчезает и из позиций, и из плательщиков: платит тот, кто обедал.
    if (removing) {
      if (payer?.kind === 'person' && payer.key === key) setPayer(null);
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
    const username = normalizeUsername(guestUsername);
    if (username === null) {
      toast(t.newBill.guestUsernameInvalid);
      return;
    }
    if (username) {
      // Человек с таким username уже в списке — отмечаем его, второй записи не нужно.
      const known =
        data?.members.find((m) => m.username?.toLowerCase() === username)?.userId ??
        guests.find((g) => g.username === username)?.key;
      if (known) {
        setSelected((prev) => (prev.includes(known) ? prev : [...prev, known]));
        setGuestName('');
        setGuestUsername('');
        toast(t.newBill.guestAlreadyListed);
        return;
      }
    }
    const key = `guest-${Date.now().toString(36)}`;
    setGuests((prev) => [...prev, { key, fullName, ...(username ? { username } : {}) }]);
    setSelected((prev) => [...prev, key]);
    setGuestName('');
    setGuestUsername('');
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
        setScanNotes({ ok: false, lines: recognized.warnings.length ? recognized.warnings : [t.newBill.noItemsFound] });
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
          shared: false,
        };
      });
      // Пустую заготовку заменяем, уже введённые позиции оставляем.
      setItems((prev) => [...prev.filter((it) => it.name.trim() || it.price.trim()), ...scanned]);
      if (recognized.imageId) setReceiptImageId(recognized.imageId);
      if (recognized.serviceFeePercent !== null) setFeePercent(String(recognized.serviceFeePercent));
      if (recognized.receiptTotal !== null) setReceiptTotal(groupAmountInput(String(recognized.receiptTotal)));
      haptic('success');
      setScanNotes({
        ok: true,
        lines: [t.newBill.scanned(scanned.length), ...recognized.warnings],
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

  /** Блюдо можно сделать общим, когда у него есть название и цена: в общем их не поправить. */
  const canShare = (it: Item) => it.name.trim() !== '' && itemTotal(it) !== null;

  /** Общее блюдо считается так, будто его поровну ели все участники чека. */
  const effective = (it: Item): Item =>
    it.shared ? { ...it, mode: 'equal', parts: Object.fromEntries(participants.map((key) => [key, 1])) } : it;

  // ---- проверки шагов ----
  const itemErrors = items.map(effective).map((it) => {
    if (!it.name.trim()) return t.newBill.errName;
    if (parseQuantity(it.quantity) === null) return t.newBill.errQuantity;
    if (parseAmount(it.price) === null) return t.newBill.errPrice;
    const eaters = eatersOf(it, participants);
    if (eaters.length === 0) return t.newBill.errEaters;
    if (it.mode === 'pieces') {
      const pieces = wholePieces(it);
      if (pieces === null) return t.newBill.errPiecesWhole;
      const sum = partsSum(it, participants);
      if (sum !== pieces) return t.newBill.piecesDistributed(sum, pieces);
    }
    return null;
  });
  const sharedCount = items.filter((it) => it.shared).length;
  const subtotal = items.reduce((acc, it) => acc + (itemTotal(it) ?? 0), 0);
  const fee = Number(feePercent.replace(',', '.'));
  const feeValid = Number.isFinite(fee) && fee >= 0 && fee <= 100;
  const cardDigits = cardNumber.replace(/[\s-]/g, '');
  // Карта не обязательна: пустое поле — чек без карты; начали вводить — нужны все 16 цифр.
  const cardValid = cardChoice !== 'new' || cardDigits === '' || /^\d{16}$/.test(cardDigits);
  /** Карта, с которой чек уйдёт на сервер; null — без карты. */
  const chosenCard: CreateBillBody['payerCard'] =
    cardChoice === 'bill'
      ? keptCard && { number: keptCard.number }
      : cardChoice !== 'none' && cardDigits
        ? { number: cardDigits, holder: cardHolder.trim() || undefined, bank: cardBank.trim() || undefined }
        : null;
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
      receiptImageId: receiptImageId ?? undefined,
      serviceFeePercent: fee,
      receiptTotal: receiptTotalValue ?? undefined,
      items: items.map(effective).map((it) => ({
        name: it.name.trim(),
        quantity: parseQuantity(it.quantity) ?? 1,
        totalPrice: itemTotal(it) ?? 0,
        ...(it.shared ? { shared: true } : {}),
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
      // null — явно «без карты»: иначе сервер подставил бы сохранённую карту плательщика.
      payerCard: chosenCard ?? null,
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
        const created = editBillId ? await api.updateBill(editBillId, body()) : await api.createBill(groupId, body());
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
    const item = items[index] && effective(items[index]);
    if (!item) return '';
    const name = item.name.trim();
    if (item.mode === 'pieces') return `${name} ${t.common.pieces(ratio)}`;
    if (item.mode === 'shares') return `${name} ${ratio}/${partsSum(item, participants)}`;
    return name;
  };

  /** Чек сохранён, но таблица до группы не дошла — отправить ещё раз. */
  const resend = async () => {
    if (!result) return;
    const force = result.publishStatus === 'UNKNOWN';
    if (force && !(await confirmAction(t.bill.confirmResend))) return;
    setResending(true);
    try {
      const outcome = await api.resendBill(result.billId, force);
      haptic(outcome.published ? 'success' : 'error');
      setResult({ billId: result.billId, totalAmount: result.totalAmount, ...outcome });
    } catch (e) {
      haptic('error');
      toast((e as Error).message);
    } finally {
      setResending(false);
    }
  };

  const goBack = () => (step === 0 ? onClose() : setStep(step - 1));

  if (loadError) {
    return (
      <div className="page">
        <div className="notice error">{loadError}</div>
        <button className="secondary" onClick={onClose}>
          {t.common.back}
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
          <div style={{ color: 'var(--text)', fontWeight: 600, fontSize: 18 }}>
            {(editBillId ? t.newBill.updated : t.newBill.saved)(money(result.totalAmount))}
          </div>
          <p>
            {result.published
              ? editBillId
                ? t.newBill.updatedPublished
                : t.newBill.published
              : result.publishPending
                ? t.newBill.publishPending
                : result.publishStatus === 'UNKNOWN'
                  ? t.newBill.publishUnknown
                  : t.newBill.publishFailed}
          </p>
          {!result.published && result.publishError && <div className="notice">{result.publishError}</div>}
        </div>
        {result.publishStatus && (
          <button className="secondary" style={{ marginBottom: 10 }} disabled={resending} onClick={resend}>
            <Icon name="send" size={18} />
            {resending ? t.bill.resending : t.bill.resend}
          </button>
        )}
        <button className="primary" disabled={resending} onClick={onClose}>
          {t.common.done}
        </button>
      </div>
    );
  }

  const people: { key: string; name: string; member?: Member; username?: string }[] = [
    ...data.members.map((m) => ({ key: m.userId, name: m.fullName, member: m })),
    ...guests.map((g) => ({ key: g.key, name: g.fullName, username: g.username })),
  ];

  // Шаг «кто обедал»: в большой группе обычно ходит одна и та же компания — частые
  // (и я сам) чипами наверху, остальных ищут по имени.
  const query = search.trim().toLowerCase();
  const found = query ? people.filter((p) => p.name.toLowerCase().includes(query)) : people;
  const frequent =
    people.length > FREQUENT_SHOWN
      ? people
          .filter((p) => p.member && (p.member.isMe || p.member.lunchCount > 0))
          .sort((a, b) => Number(b.member!.isMe) - Number(a.member!.isMe) || b.member!.lunchCount - a.member!.lunchCount)
          .slice(0, FREQUENT_SHOWN)
      : [];

  return (
    <>
      <ScreenHeader title={t.newBill.steps[step]} onBack={goBack} close={step === 0} disabled={scanning}>
        <span className="step-count">
          {step + 1} / {t.newBill.steps.length}
        </span>
      </ScreenHeader>
      <div className="steps">
        {t.newBill.steps.map((title, i) => (
          <span key={title} className={i <= step ? 'on' : ''} />
        ))}
      </div>

      <div className="page">

        {step === 0 && (
          <>
            <input
              type="search"
              placeholder={t.newBill.searchPeople}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {!query && frequent.length > 0 && (
              <>
                <h2>{t.newBill.frequent}</h2>
                <div className="card">
                  <div className="chips">
                    {frequent.map((p) => (
                      <button
                        key={p.key}
                        className={`chip${selected.includes(p.key) ? ' on' : ''}`}
                        aria-pressed={selected.includes(p.key)}
                        onClick={() => toggleParticipant(p.key)}
                      >
                        {p.name}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
            <h2>
              {data.group.title} · {t.newBill.everyoneCount(people.length)}
            </h2>
            <div className="card">
              {found.length === 0 && <div className="hint">{t.newBill.nobodyFound}</div>}
              {found.map((p) => (
                <label className="check" key={p.key}>
                  <input type="checkbox" checked={selected.includes(p.key)} onChange={() => toggleParticipant(p.key)} />
                  <span className="grow ellipsis">
                    {p.name}
                    {p.member?.isMe && <span className="hint"> ({t.common.you})</span>}
                    {(p.username ?? (p.member?.isGuest ? p.member.username : null)) && (
                      <span className="hint"> @{p.username ?? p.member?.username}</span>
                    )}
                  </span>
                  {(!p.member || p.member.isGuest) && <span className="badge guest">{t.common.guest}</span>}
                </label>
              ))}
            </div>
            <p className="hint small">{t.newBill.selectedCount(selected.length)}</p>
            <h2>{t.newBill.addGuest}</h2>
            <div className="card">
              <input
                placeholder={t.newBill.guestName}
                value={guestName}
                maxLength={100}
                onChange={(e) => setGuestName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addGuest()}
              />
              <div className="row" style={{ marginTop: 8 }}>
                <input
                  className="grow"
                  placeholder={t.newBill.guestUsername}
                  value={guestUsername}
                  maxLength={60}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  onChange={(e) => setGuestUsername(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && addGuest()}
                />
                <button className="secondary small" onClick={addGuest} disabled={!guestName.trim()}>
                  {t.common.add}
                </button>
              </div>
            </div>
            <p className="hint small">{t.newBill.guestHint}</p>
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
                  <Icon name="camera" size={22} />
                  {scanning ? t.newBill.scanning : t.newBill.scan}
                </label>
                <div className="hint small" style={{ marginTop: 8 }}>
                  {t.newBill.scanHint}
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
            {items.some(canShare) && (
              <>
                <h2>{t.newBill.sharedTitle}</h2>
                <div className="card">
                  <div className="chips">
                    {items.filter(canShare).map((item) => (
                      <button
                        key={item.id}
                        className={`chip${item.shared ? ' on' : ''}`}
                        aria-pressed={item.shared}
                        onClick={() => {
                          haptic('light');
                          updateItem(item.id, { shared: !item.shared });
                        }}
                      >
                        {item.name.trim()}
                      </button>
                    ))}
                  </div>
                  <div className="hint small" style={{ marginTop: 8 }}>
                    {sharedCount > 0 ? t.newBill.sharedSummary(sharedCount, participants.length) : t.newBill.sharedPick}
                  </div>
                </div>
                <h2>{t.newBill.dishesTitle(items.length - sharedCount)}</h2>
                {sharedCount === items.length && <p className="hint small">{t.newBill.allShared}</p>}
              </>
            )}
            {items.map((item, index) => {
              // Общее блюдо живёт чипом наверху; карточка вернётся, когда отметку снимут.
              if (item.shared) return null;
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
                        {t.common.remove}
                      </button>
                    )}
                  </div>
                  <input
                    placeholder={t.newBill.dishPlaceholder}
                    value={item.name}
                    maxLength={120}
                    onChange={(e) => updateItem(item.id, { name: e.target.value })}
                  />
                  <div className="row" style={{ marginTop: 8 }}>
                    <input
                      style={{ width: 80, flex: 'none' }}
                      inputMode="decimal"
                      aria-label={t.newBill.quantity}
                      value={item.quantity}
                      onChange={(e) => updateItem(item.id, { quantity: e.target.value })}
                    />
                    <span className="hint">×</span>
                    <input
                      className="price"
                      inputMode="numeric"
                      placeholder={t.newBill.pricePlaceholder}
                      value={item.price}
                      onChange={(e) => updateItem(item.id, { price: groupAmountInput(e.target.value) })}
                    />
                  </div>
                  {parseQuantity(item.quantity) !== 1 && itemTotal(item) !== null && (
                    <div className="hint small" style={{ marginTop: 6, textAlign: 'right' }}>
                      = {money(itemTotal(item)!)} {t.common.currency}
                    </div>
                  )}
                  <div className="segmented" role="radiogroup" aria-label={t.newBill.howSplit}>
                    {SPLIT_MODES.map((mode) => (
                      <button
                        key={mode}
                        role="radio"
                        aria-checked={item.mode === mode}
                        className={item.mode === mode ? 'on' : ''}
                        disabled={mode === 'pieces' && pieces === null && item.mode !== 'pieces'}
                        onClick={() => changeMode(item, mode)}
                      >
                        {t.newBill.modes[mode]}
                      </button>
                    ))}
                  </div>

                  {item.mode === 'equal' ? (
                    <>
                      <div className="row between" style={{ margin: '10px 0 8px' }}>
                        <span className="hint small">{t.newBill.whoAte}</span>
                        <button
                          className="ghost small"
                          onClick={() =>
                            updateItem(item.id, {
                              parts: allOn ? {} : Object.fromEntries(participants.map((k) => [k, 1])),
                            })
                          }
                        >
                          {allOn ? t.newBill.nobody : t.newBill.everyone}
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
                          {t.newBill.each(money(total / eaters.length))}
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <div className="hint small" style={{ margin: '10px 0 4px' }}>
                        {item.mode === 'pieces'
                          ? pieces !== null && total !== null
                            ? t.newBill.piecesQuestion(money(total / pieces))
                            : t.newBill.errPiecesWhole
                          : t.newBill.sharesQuestion}
                      </div>
                      {participants.map((key) => {
                        const n = item.parts[key] ?? 0;
                        return (
                          <div className={`part-row${n > 0 ? '' : ' off'}`} key={key}>
                            <span className="grow ellipsis">{nameOf(key)}</span>
                            <button className="step-btn" aria-label={t.newBill.decrease} disabled={n === 0} onClick={() => changePart(item, key, -1)}>
                              −
                            </button>
                            <span className="part-n">{n}</span>
                            <button
                              className="step-btn"
                              aria-label={t.newBill.increase}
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
                              ? t.newBill.piecesLeft(pieces - sum, money((total / pieces) * (pieces - sum)))
                              : t.newBill.distributed}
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
              {t.newBill.addDish}
            </button>
            <div className="row between" style={{ margin: '16px 4px' }}>
              <span className="hint">{t.newBill.dishesTotal}</span>
              <span className="amount">
                {money(subtotal)} {t.common.currency}
              </span>
            </div>
            {itemErrors.some(Boolean) && items.some((it) => it.name || it.price) && (
              <p className="hint small">{itemErrors.map((e, i) => (e ? `#${i + 1}: ${e}` : null)).filter(Boolean).join(' · ')}</p>
            )}

            <h2>{t.newBill.feeTitle}</h2>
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
                  aria-label={t.newBill.otherPercent}
                  value={feePercent}
                  onChange={(e) => setFeePercent(e.target.value)}
                />
              </div>
              <label className="field" style={{ marginTop: 12, marginBottom: 0 }}>
                <span>{t.newBill.receiptTotalLabel}</span>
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
            <h2>{t.newBill.payer}</h2>
            <div className="card">
              <div className="chips">
                {people
                  // Платит обычно один из обедавших; остальные — через «Boshqa odam…».
                  // Уже выбранный плательщик виден всегда (при правке чека он мог не есть сам).
                  .filter((p) => participants.includes(p.key) || (payer?.kind === 'person' && payer.key === p.key))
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
                  {t.newBill.otherPerson}
                </button>
              </div>
              {payer?.kind === 'other' && (
                <input
                  style={{ marginTop: 10 }}
                  placeholder={t.newBill.payerName}
                  value={otherPayerName}
                  maxLength={100}
                  onChange={(e) => setOtherPayerName(e.target.value)}
                />
              )}
            </div>

            {/* Карта — того, кто платил: пока плательщик не выбран, показывать нечего. */}
            {payer && (
              <>
            <h2>{t.newBill.card}</h2>
            <div className="card">
              {(payerCards.length > 0 || keptCard) && (
                <div style={{ marginBottom: cardChoice === 'new' ? 12 : 0 }}>
                  {keptCard && (
                    <label className="check">
                      <input type="radio" name="card" checked={cardChoice === 'bill'} onChange={() => setCardChoice('bill')} />
                      <span className="grow">
                        <span className="amount">{formatCard(keptCard.number)}</span>
                        <span className="hint small" style={{ display: 'block' }}>
                          {[t.newBill.billCard, keptCard.holder, keptCard.bank].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                    </label>
                  )}
                  {payerCards.map((c) => (
                    <label className="check" key={c.number}>
                      <input type="radio" name="card" checked={cardChoice === c.number} onChange={() => chooseCard(c)} />
                      <span className="grow">
                        <span className="amount">{groupCardInput(c.number)}</span>
                        {c.isPrimary && (
                          <span className="badge primary" style={{ marginLeft: 8 }}>
                            {t.common.primary}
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
                  {canEnterCard && (
                    <label className="check">
                      <input type="radio" name="card" checked={cardChoice === 'new'} onChange={() => chooseCard(null)} />
                      <span className="grow">{t.newBill.newCard}</span>
                    </label>
                  )}
                  <label className="check">
                    <input type="radio" name="card" checked={cardChoice === 'none'} onChange={chooseNoCard} />
                    <span className="grow">{t.newBill.withoutCard}</span>
                  </label>
                </div>
              )}
              {!canEnterCard && <div className="hint small">{t.newBill.onlyOwnerCardHint}</div>}
              {cardChoice === 'none' && (
                <div className="hint small" style={{ marginTop: canEnterCard ? 0 : 6 }}>
                  {t.newBill.withoutCardHint}
                </div>
              )}
              {cardChoice === 'new' && canEnterCard && (
                <>
                  <label className="field">
                    <span>{t.newBill.cardNumberOptional}</span>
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
                      <span>{t.common.holderOptional}</span>
                      <input value={cardHolder} maxLength={100} onChange={(e) => setCardHolder(e.target.value)} />
                    </label>
                    <label className="field grow">
                      <span>{t.common.bankOptional}</span>
                      <input value={cardBank} maxLength={60} onChange={(e) => setCardBank(e.target.value)} />
                    </label>
                  </div>
                  <div className="hint small">{cardDigits ? t.newBill.newCardHint : t.newBill.withoutCardHint}</div>
                </>
              )}
            </div>
              </>
            )}
          </>
        )}

        {step === 3 && (
          <>
            {previewError && <div className="notice error">{previewError}</div>}
            {!preview && !previewError && <Spinner />}
            {preview && (
              <>
                {editBillId && <div className="notice">{t.newBill.editNotice}</div>}
                {preview.totalDifference !== 0 && (
                  <div className="notice">
                    {t.newBill.totalDiff(money(Math.abs(preview.totalDifference)), preview.totalDifference > 0)}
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
                    <span className="hint">{t.newBill.dishes}</span>
                    <span className="amount">{money(preview.subtotal)}</span>
                  </div>
                  <div className="row between" style={{ marginTop: 6 }}>
                    <span className="hint">{t.newBill.fee(fee)}</span>
                    <span className="amount">{money(preview.serviceFeeAmount)}</span>
                  </div>
                  <div className="row between" style={{ marginTop: 10 }}>
                    <span style={{ fontWeight: 600 }}>{t.common.total}</span>
                    <span className="amount big">
                      {money(preview.totalAmount)} {t.common.currency}
                    </span>
                  </div>
                  <div className="hint small" style={{ marginTop: 8 }}>
                    {t.newBill.payerLine(
                      payer?.kind === 'other' ? otherPayerName.trim() : nameOf((payer as { key: string }).key),
                    )}
                  </div>
                  {/* Карта не обязательна — показываем, с чем чек уйдёт в группу. */}
                  <div className="hint small" style={{ marginTop: 4 }}>
                    {chosenCard ? `${t.newBill.card}: ${formatCard(chosenCard.number)}` : t.balance.noCard}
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
            <div style={{ fontWeight: 600, marginTop: 12 }}>{t.newBill.scanning}</div>
            <div className="hint small" style={{ marginTop: 4 }}>
              {t.newBill.waitSeconds}
            </div>
          </div>
        </div>
      )}

      <div className="bottom">
        <div>
          <button className="primary" disabled={!canNext || scanning} onClick={goNext}>
            {step === 3
              ? editBillId
                ? saving
                  ? t.newBill.saving
                  : t.newBill.saveChanges
                : saving
                  ? t.newBill.sending
                  : t.newBill.confirmSend
              : step === 2
                ? t.newBill.calculate
                : t.newBill.next}
          </button>
        </div>
      </div>
    </>
  );
}
