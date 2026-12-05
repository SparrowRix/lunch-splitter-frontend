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
  groups: { id: string; title: string }[];
  startGroupId: string | null;
  features: { receiptRecognition: boolean };
}

export interface RecognizedReceipt {
  items: { name: string; quantity: number; totalPrice: number }[];
  serviceFeePercent: number | null;
  receiptTotal: number | null;
  warnings: string[];
}

export interface Member {
  userId: string;
  fullName: string;
  username: string | null;
  isGuest: boolean;
  isMe: boolean;
  card: Card | null;
  /** Сохранённые карты, последняя использованная — первой. */
  cards: Card[];
}

export interface GroupMembers {
  group: { id: string; title: string; hasObetiTopic: boolean };
  members: Member[];
}

export type PaymentStatus = 'PENDING' | 'PAID';

export interface MyDebt {
  billId: string;
  groupTitle: string;
  createdAt: string;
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
  groupTitle: string;
  createdAt: string;
  totalAmount: number;
  pendingAmount: number;
  debtors: { userId: string; name: string; isGuest: boolean; amountDue: number; status: PaymentStatus; paidAt: string | null }[];
}

export interface BillItemBody {
  name: string;
  quantity?: number;
  totalPrice: number;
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
  payer: { userId: string } | { fullName: string } | { guestKey: string };
  payerCard?: { number: string; holder?: string; bank?: string };
  guests?: { key: string; fullName: string }[];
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
    throw new ApiError(message || `Xatolik (${response.status})`, response.status);
  }
  return data as T;
}

export const api = {
  me: () => request<Me>('GET', '/me'),
  cards: () => request<{ cards: SavedCard[] }>('GET', '/cards'),
  addCard: (card: { number: string; holder?: string; bank?: string; makePrimary?: boolean }) =>
    request<{ cards: SavedCard[] }>('POST', '/cards', card),
  setPrimaryCard: (cardId: string) => request<{ cards: SavedCard[] }>('PUT', `/cards/${cardId}/primary`),
  deleteCard: (cardId: string) => request<{ cards: SavedCard[] }>('DELETE', `/cards/${cardId}`),
  members: (groupId: string) => request<GroupMembers>('GET', `/groups/${groupId}/members`),
  preview: (groupId: string, body: CalculationBody) =>
    request<SplitResult>('POST', `/groups/${groupId}/bills/preview`, body),
  createBill: (groupId: string, body: CreateBillBody) =>
    request<{ billId: string; totalAmount: number; published: boolean; publishPending?: boolean; publishError?: string }>(
      'POST',
      `/groups/${groupId}/bills`,
      body,
    ),
  recognizeReceipt: (groupId: string, image: { mediaType: 'image/jpeg'; image: string }) =>
    request<RecognizedReceipt>('POST', `/groups/${groupId}/receipts/recognize`, image),
  debts: () => request<{ myDebts: MyDebt[]; owedToMe: OwedToMeBill[] }>('GET', '/debts'),
  pay: (billId: string) => request<{ result: string; message: string }>('POST', `/bills/${billId}/pay`),
  setPaymentStatus: (billId: string, userId: string, status: PaymentStatus) =>
    request<{ result: string }>('PUT', `/bills/${billId}/payments/${userId}`, { status }),
};
