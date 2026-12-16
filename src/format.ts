/** 296700 → «296 700» (неразрывный пробел). */
export function money(amount: number): string {
  return String(Math.round(amount)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/** Владелец удалил карту: в чеке от номера остались последние 4 цифры («************9012»). */
export function isMaskedCard(number: string): boolean {
  return number.startsWith('*');
}

/** «8600 1234 5678 9012»; замаскированный номер — «•••• 9012». */
export function card(digits: string): string {
  if (isMaskedCard(digits)) return `•••• ${digits.slice(-4)}`;
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

/** «Alisher Valiyev» → «AV», «Dilnoza» → «D», «@ali_v» → «A»: для кружка с инициалами. */
export function initials(name: string): string {
  const words = name.replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  return words
    .slice(0, 2)
    .map((w) => [...w][0]!.toUpperCase())
    .join('');
}

export function date(iso: string): string {
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Asia/Tashkent',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(iso));
}

/** Ввод суммы: оставляет цифры и разбивает их на разряды, «45000» → «45 000». */
export function groupAmountInput(value: string): string {
  const digits = value.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 12);
  return digits ? money(Number(digits)) : '';
}

/** Ввод номера карты: только цифры, по 4, не больше 16 — «8600 1234 5678 9012». */
export function groupCardInput(value: string): string {
  return card(value.replace(/\D/g, '').slice(0, 16));
}

/** «5», «0,5» → число больше нуля; пусто или мусор → null. */
export function parseQuantity(value: string): number | null {
  const n = Number(value.trim().replace(',', '.'));
  return value.trim() && Number.isFinite(n) && n > 0 && n <= 1000 ? n : null;
}

/** «45 000» → 45000; пусто или мусор → null. */
export function parseAmount(value: string): number | null {
  const digits = value.replace(/[\s ]/g, '');
  if (!/^\d+$/.test(digits)) return null;
  return Number(digits);
}
