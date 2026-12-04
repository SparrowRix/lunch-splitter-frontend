/** 296700 → «296 700» (неразрывный пробел). */
export function money(amount: number): string {
  return String(Math.round(amount)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export function card(digits: string): string {
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

export function date(iso: string): string {
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Asia/Tashkent',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(iso));
}

/** «45 000» → 45000; пусто или мусор → null. */
export function parseAmount(value: string): number | null {
  const digits = value.replace(/[\s ]/g, '');
  if (!/^\d+$/.test(digits)) return null;
  return Number(digits);
}
