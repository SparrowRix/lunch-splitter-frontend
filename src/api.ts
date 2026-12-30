import { dict, Lang } from './i18n';
import { initData } from './telegram';

export interface Card {
  number: string;
  holder: string | null;
  bank: string | null;
  /** Есть у сохранённых карт (с backend); у введённой в форме — нет. */
  id?: string;
  isPrimary?: boolean;
}

/** Своя сохранённая карта («Mening kartalarim»). */
export interface SavedCard extends Card {
  id: string;
  isPrimary: boolean;
}

export interface Me {
  user: { id: string; fullName: string; card: Card | null };
  /** Язык интерфейса: выбранный здесь раньше, иначе язык Telegram. */
  language: Lang;
  /** language — язык таблицы и подписи в самой группе. */
  groups: { id: string; title: string; language: Lang }[];
  startGroupId: string | null;
  features: { receiptRecognition: boolean };
  /** Владелец сервиса: на главной видна строка «Admin panel». */
  isAdmin?: boolean;
}

export type HealthStatus = 'ok' | 'warn' | 'error';

export interface AdminStatus {
  status: HealthStatus;
  errors1h: number;
  warns1h: number;
  backupStale: boolean;
}

export interface AdminOverview {
  health: AdminStatus;
  app: { startedAt: string; uptimeSec: number; hostUptimeSec: number };
  server: {
    memTotal: number;
    memUsed: number;
    diskTotal: number | null;
    diskUsed: number | null;
    dbBytes: number;
    backup: { at: string; bytes: number } | null;
    recognition: boolean;
    certValidTo: string | null;
  };
  usage: {
    groups: number;
    activeGroups30d: number;
    users: number;
    guests: number;
    bills: number;
    bills7d: number;
    pendingPayments: number;
    billsByDay: { day: string; count: number }[];
  };
  groups: { title: string; members: number; bills: number; lastBillAt: string | null }[];
}

export interface AdminEvents {
  errors24h: number;
  warns24h: number;
  newFeedback: number;
  events: { id: string; level: 'INFO' | 'WARN' | 'ERROR'; source: string; message: string; createdAt: string }[];
  recognition: { ok: number; error: number; unavailable: number; limit: number; avgMs: number | null };
  feedback: {
    id: string;
    kind: FeedbackKind;
    text: string;
    groupTitle: string | null;
    createdAt: string;
    isNew: boolean;
    name: string;
    username: string | null;
    telegramId: number | null;
  }[];
}

export interface RecognizedReceipt {
  items: { name: string; quantity: number; totalPrice: number }[];
  serviceFeePercent: number | null;
  receiptTotal: number | null;
  warnings: string[];
  /** Сохранённое фото: уходит с чеком (`receiptImageId`) и видно в его деталях. */
  imageId: string | null;
}

export interface Member {
  userId: string;
  fullName: string;
  username: string | null;
  isGuest: boolean;
  isMe: boolean;
  /** Сколько раз обедал с группой за последние 90 дней — частые идут первыми. */
  lunchCount: number;
  card: Card | null;
  /** Сохранённые карты, последняя использованная — первой. */
  cards: Card[];
}

export interface GroupMembers {
  group: { id: string; title: string; hasObetiTopic: boolean };
  members: Member[];
}

export interface GroupTopics {
  /** threadId темы, куда уходят чеки; null — сам чат группы. */
  current: number | null;
  topics: { threadId: number; name: string }[];
}

export type PaymentStatus = 'PENDING' | 'PAID';

export interface MyDebt {
  billId: string;
  groupId: string;
  groupTitle: string;
  createdAt: string;
  payerId: string;
  payerName: string;
  payerCardNumber: string | null;
  payerCardHolder: string | null;
  payerCardBank: string | null;
  dishes: string[];
  itemsAmount: number;
  serviceFeeAmount: number;
  amountDue: number;
  status: PaymentStatus;
  paidAt: string | null;
}

export interface OwedToMeBill {
  billId: string;
  groupId: string;
  groupTitle: string;
  createdAt: string;
  totalAmount: number;
  pendingAmount: number;
  debtors: { userId: string; name: string; isGuest: boolean; amountDue: number; status: PaymentStatus; paidAt: string | null }[];
}

/** Фильтр списка чеков: все мои, незакрытые, закрытые, где платил я. */
export type BillsFilter = 'all' | 'open' | 'closed' | 'payer';

/** Строка «So‘nggi cheklar». */
export interface RecentBill {
  billId: string;
  createdAt: string;
  totalAmount: number;
  payerName: string;
  isMePayer: boolean;
  debtorsCount: number;
  paidCount: number;
  /** Моя доля (null — я в этом чеке не ел). */
  myAmount: number | null;
  myStatus: PaymentStatus | null;
}

/** PENDING — бот отправляет или повторит сам; UNKNOWN — таблица могла дойти до группы. */
export type PublishStatus = 'SENT' | 'PENDING' | 'FAILED' | 'UNKNOWN';

/** Итог отправки таблицы в группу. publishStatus — отправить теперь можно только кнопкой. */
export interface PublishOutcome {
  published: boolean;
  publishPending?: boolean;
  publishError?: string;
  publishStatus?: 'FAILED' | 'UNKNOWN';
}

export interface BillDetails {
  billId: string;
  groupId: string;
  groupTitle: string;
  createdAt: string;
  payerName: string;
  isMePayer: boolean;
  payerCardNumber: string | null;
  payerCardHolder: string | null;
  payerCardBank: string | null;
  subtotal: number;
  serviceFeePercent: number;
  serviceFeeAmount: number;
  totalAmount: number;
  payerId: string;
  editedAt: string | null;
  /** Кто внёс чек; null — у старых чеков автор не записан. */
  createdByName: string | null;
  isMeCreator: boolean;
  /** Править могут тот, кто создал чек, и плательщик — пока чек не закрыт. */
  canEdit: boolean;
  /** Удалить — они же и только пока никто не оплатил. */
  canDelete: boolean;
  /** Дошла ли таблица до группы. */
  publishStatus: PublishStatus;
  /** «Qayta yuborish»: создателю чека и плательщику, если таблицы в группе нет. */
  canResend: boolean;
  hasReceiptImage: boolean;
  items: {
    name: string;
    quantity: number;
    totalPrice: number;
    /** «Umumiy» — на всех поровну. */
    shared: boolean;
    eaters: string[];
    /** Кто ел и с каким весом — по ним заполняется форма правки. */
    shares: { userId: string; ratio: number }[];
  }[];
  participants: {
    userId: string;
    name: string;
    isGuest: boolean;
    isPayer: boolean;
    isMe: boolean;
    dishes: string[];
    itemsAmount: number;
    serviceFeeAmount: number;
    amountDue: number;
    status: PaymentStatus;
    /** Чек исправили после оплаты: > 0 — доплатить, < 0 — плательщик должен вернуть. */
    adjustment: number | null;
  }[];
}

export type StatsPeriod = 'week' | 'month' | 'year';

export interface GroupStats {
  period: StatsPeriod;
  from: string;
  to: string;
  spent: number;
  lunches: number;
  averageLunch: number;
  timesPaid: number;
  buckets: { label: string; from: string; amount: number }[];
  topDishes: { name: string; count: number }[];
  topPayers: { name: string; isMe: boolean; times: number; amount: number }[];
  /** Кто чаще вносит чеки. */
  topCreators: { name: string; isMe: boolean; count: number }[];
}

export interface BillItemBody {
  name: string;
  quantity?: number;
  totalPrice: number;
  /** «Umumiy»: сервер не считает такое блюдо в «Sevimli taomlar». */
  shared?: boolean;
  shares: { participant: string; ratio?: number }[];
}

export interface CalculationBody {
  serviceFeePercent: number;
  receiptTotal?: number;
  items: BillItemBody[];
}

export interface CreateBillBody extends CalculationBody {
  /** Один на заполнение формы: повторная отправка после обрыва связи не создаст второй чек. */
  clientRequestId: string;
  receiptImageId?: string;
  payer: { userId: string } | { fullName: string } | { guestKey: string };
  /** null — чек без карты (карта не обязательна). */
  payerCard?: { number: string; holder?: string; bank?: string } | null;
  guests?: { key: string; fullName: string; username?: string }[];
}

export interface SplitResult {
  subtotal: number;
  serviceFeeAmount: number;
  totalAmount: number;
  expectedTotal: number;
  totalDifference: number;
  participants: {
    participantKey: string;
    itemsAmount: number;
    serviceFeeAmount: number;
    totalDue: number;
    shares: { itemIndex: number; ratio: number; amount: number }[];
  }[];
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/**
 * Адрес backend (lunch-splitter-backend) без завершающего «/». Пусто — тот же
 * адрес, с которого открыто приложение (backend раздаёт сборку или vite proxy).
 */
const API_BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '');

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${API_BASE}/api${path}`, {
    method,
    headers: {
      Authorization: `tma ${initData()}`,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = Array.isArray(data.message) ? data.message.join(', ') : data.message;
    // Понятные пользователю ошибки сервер уже отдаёт на его языке.
    throw new ApiError(message || dict().common.serverError(response.status), response.status);
  }
  return data as T;
}

export const api = {
  me: () => request<Me>('GET', '/me'),
  setLanguage: (language: Lang) => request<{ language: Lang }>('PUT', '/me/language', { language }),
  setGroupLanguage: (groupId: string, language: Lang) =>
    request<{ language: Lang }>('PUT', `/groups/${groupId}/language`, { language }),
  /** Темы группы-форума, которые знает бот, и куда сейчас уходят чеки (null — сам чат). */
  topics: (groupId: string) => request<GroupTopics>('GET', `/groups/${groupId}/topics`),
  setTopic: (groupId: string, threadId: number | null) =>
    request<GroupTopics>('PUT', `/groups/${groupId}/topic`, { threadId }),
  /** Отчёт за месяц («2026-12»; пусто — текущий): бот присылает Excel в личку. */
  report: (groupId: string, month?: string) =>
    request<{ sent: boolean; month: string; bills: number }>('POST', `/groups/${groupId}/report`, { month }),
  cards: () => request<{ cards: SavedCard[] }>('GET', '/cards'),
  addCard: (card: { number: string; holder?: string; bank?: string; makePrimary?: boolean }) =>
    request<{ cards: SavedCard[] }>('POST', '/cards', card),
  setPrimaryCard: (cardId: string) => request<{ cards: SavedCard[] }>('PUT', `/cards/${cardId}/primary`),
  deleteCard: (cardId: string) => request<{ cards: SavedCard[] }>('DELETE', `/cards/${cardId}`),
  members: (groupId: string) => request<GroupMembers>('GET', `/groups/${groupId}/members`),
  preview: (groupId: string, body: CalculationBody) =>
    request<SplitResult>('POST', `/groups/${groupId}/bills/preview`, body),
  createBill: (groupId: string, body: CreateBillBody) =>
    request<{ billId: string; totalAmount: number } & PublishOutcome>(
      'POST',
      `/groups/${groupId}/bills`,
      body,
    ),
  recognizeReceipt: (groupId: string, image: { mediaType: 'image/jpeg'; image: string }) =>
    request<RecognizedReceipt>('POST', `/groups/${groupId}/receipts/recognize`, image),
  debts: () => request<{ myDebts: MyDebt[]; owedToMe: OwedToMeBill[] }>('GET', '/debts'),
  /** Все мои долги одному человеку разом; его долги мне зачитываются. */
  settle: (userId: string, expectedAmount: number, groupId?: string) =>
    request<{ transferred: number; offset: number; bills: number }>('POST', '/debts/settle', {
      userId,
      expectedAmount,
      groupId,
    }),
  /** Чеки группы, где я участвовал (ел, платил или сам внёс), новые первыми. */
  recentBills: (groupId: string, options: { limit?: number; offset?: number; filter?: BillsFilter } = {}) =>
    request<{ bills: RecentBill[]; hasMore: boolean }>(
      'GET',
      `/groups/${groupId}/bills?limit=${options.limit ?? 20}&offset=${options.offset ?? 0}&filter=${options.filter ?? 'all'}`,
    ),
  bill: (billId: string) => request<BillDetails>('GET', `/bills/${billId}`),
  /** Фото чека: запрос с авторизацией, поэтому не <img src>, а blob. */
  receiptImage: async (billId: string): Promise<Blob> => {
    const response = await fetch(`${API_BASE}/api/bills/${billId}/receipt-image`, {
      headers: { Authorization: `tma ${initData()}` },
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new ApiError(data.message || dict().common.serverError(response.status), response.status);
    }
    return response.blob();
  },
  updateBill: (billId: string, body: CreateBillBody) =>
    request<{ billId: string; totalAmount: number } & PublishOutcome>(
      'PUT',
      `/bills/${billId}`,
      body,
    ),
  /** «Farq to‘g‘irlandi»: разницу после правки чека я доплатил или получил обратно. */
  resolveAdjustment: (billId: string) =>
    request<{ result: string; message: string }>('POST', `/bills/${billId}/adjustment/resolve`),
  /** «Qayta yuborish»; force — чек мог дойти, но человек проверил группу. */
  resendBill: (billId: string, force: boolean) => request<PublishOutcome>('POST', `/bills/${billId}/publish`, { force }),
  deleteBill: (billId: string) => request<{ deleted: boolean }>('DELETE', `/bills/${billId}`),
  stats: (groupId: string, period: StatsPeriod) => request<GroupStats>('GET', `/groups/${groupId}/stats?period=${period}`),
  pay: (billId: string) => request<{ result: string; message: string }>('POST', `/bills/${billId}/pay`),
  setPaymentStatus: (billId: string, userId: string, status: PaymentStatus) =>
    request<{ result: string }>('PUT', `/bills/${billId}/payments/${userId}`, { status }),
  /** «Fikr bildirish»: бот пересылает отзыв автору приложения. */
  feedback: (body: {
    kind: FeedbackKind;
    text: string;
    groupId?: string;
    app?: { version?: string; language?: string; theme?: string };
  }) => request<{ sent: boolean }>('POST', '/feedback', body),
  /** «Admin panel» — только владельцу (иначе 403). */
  adminStatus: () => request<AdminStatus>('GET', '/admin/status'),
  adminOverview: () => request<AdminOverview>('GET', '/admin/overview'),
  adminEvents: () => request<AdminEvents>('GET', '/admin/events'),
};

export type FeedbackKind = 'bug' | 'idea' | 'other';
