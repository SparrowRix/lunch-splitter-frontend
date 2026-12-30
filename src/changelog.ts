import { Lang } from './i18n';

/**
 * Что нового в каждой версии — экран «Versiyalar tarixi» (нажатие на номер версии в
 * «Ilova haqida»). Новая версия — сверху; номер первой записи должен совпадать с
 * `version` в package.json (иначе «yangi» не покажется). После каждого изменения
 * приложения: поднять версию и добавить сюда запись на трёх языках, коротко.
 */
export interface ChangelogEntry {
  version: string;
  /** «2026-12-16» */
  date: string;
  items: Record<Lang, string[]>;
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '0.9.6',
    date: '2026-12-30',
    items: {
      uz: ['Aloqa uzilsa, bot chekni guruhga o‘zi qayta yuboradi', 'Guruhga yetib bormagan chekda «Qayta yuborish» tugmasi'],
      ru: ['Если связь оборвалась, бот сам отправит чек в группу ещё раз', 'Кнопка «Отправить ещё раз» у чека, который не дошёл до группы'],
      en: ['If the connection drops, the bot sends the bill to the group again by itself', '“Send again” button on a bill that did not reach the group'],
    },
  },
  {
    version: '0.9.5',
    date: '2026-12-28',
    items: {
      uz: ['Chekni o‘qish uchun zaxira xizmat: asosiy band bo‘lsa, chekni boshqasi o‘qiydi'],
      ru: ['Запасной сервис распознавания чеков: если основной перегружен, чек читает другой'],
      en: ['Backup receipt scanning service: if the main one is overloaded, another reads the receipt'],
    },
  },
  {
    version: '0.9.4',
    date: '2026-12-28',
    items: {
      uz: ['Chekni o‘qish xizmati band bo‘lsa, javob tezroq keladi'],
      ru: ['Если сервис распознавания чеков перегружен, ответ приходит быстрее'],
      en: ['Faster response when the receipt scanning service is overloaded'],
    },
  },
  {
    version: '0.9.3',
    date: '2026-12-23',
    items: {
      uz: ['Statistikada «Ko‘p chek kiritadiganlar» ro‘yxati'],
      ru: ['В статистике — список «Кто чаще вносит чеки»'],
      en: ['Statistics: “Who adds bills most often” list'],
    },
  },
  {
    version: '0.9.2',
    date: '2026-12-23',
    items: {
      uz: ['«Sevimli taomlar»ga «Umumiy» deb belgilangan taomlar (choy, non) qo‘shilmaydi'],
      ru: ['«Umumiy» (общее на всех: чай, хлеб) больше не попадает в «Любимые блюда»'],
      en: ['Items marked “Umumiy” (shared by all: tea, bread) no longer count as favourite dishes'],
    },
  },
  {
    version: '0.9.1',
    date: '2026-12-21',
    items: {
      uz: ['Bot chatidagi «Ilova» tugmasi telefonda ham ochiladi'],
      ru: ['Кнопка «Ilova» в чате с ботом открывается и на телефоне'],
      en: ['The “Ilova” button in the bot chat now opens on phones too'],
    },
  },
  {
    version: '0.9.0',
    date: '2026-12-21',
    items: {
      uz: ['Ilova egasi uchun «Admin panel»: server holati, foydalanish, xatolar va fikrlar', 'Xavfsizlik: yangi himoya sarlavhalari'],
      ru: ['«Админ-панель» для владельца: состояние сервера, использование, ошибки и отзывы', 'Безопасность: новые защитные заголовки'],
      en: ['“Admin panel” for the owner: server health, usage, errors and feedback', 'Security: new protective headers'],
    },
  },
  {
    version: '0.8.0',
    date: '2026-12-16',
    items: {
      uz: ['«Ilova haqida» alohida oyna — asosiy oynadagi ikonka', 'Har bir versiyadagi o‘zgarishlar ro‘yxati'],
      ru: ['«О приложении» — отдельный экран, значок на главной', 'Список изменений в каждой версии'],
      en: ['“About” is its own screen, with an icon on the home screen', 'List of changes in every version'],
    },
  },
  {
    version: '0.7.0',
    date: '2026-12-16',
    items: {
      uz: ['Fikr bildirish — xabar muallifga bot orqali boradi', 'Guruh va ko‘rinish (Avto / Yorug‘ / Tungi) sozlamalarda'],
      ru: ['Обратная связь — сообщение приходит автору через бота', 'Группа и оформление (авто / светлое / тёмное) — в настройках'],
      en: ['Feedback — your message reaches the author via the bot', 'Group and appearance (auto / light / dark) in settings'],
    },
  },
  {
    version: '0.6.0',
    date: '2026-12-16',
    items: {
      uz: ['Yangi dizayn: balans kartochkasi va ikonlar', 'Tungi rejim'],
      ru: ['Новый дизайн: карточка баланса и значки', 'Тёмная тема'],
      en: ['New design: balance card and icons', 'Dark theme'],
    },
  },
  {
    version: '0.5.0',
    date: '2026-12-16',
    items: {
      uz: ['Mehmonni @username bilan qo‘shish — ilovaga kirganda cheklari o‘ziga o‘tadi'],
      ru: ['Гость с @username — когда он откроет приложение, чеки перейдут к нему'],
      en: ['Add a guest with @username — their bills move to them once they open the app'],
    },
  },
  {
    version: '0.4.0',
    date: '2026-12-09',
    items: {
      uz: ['Karta raqami ixtiyoriy', 'Boshqa ishtirokchining kartasini faqat o‘zi qo‘sha oladi', 'O‘chirilgan kartaning faqat oxirgi 4 raqami qoladi'],
      ru: ['Номер карты не обязателен', 'Карту участника добавляет только он сам', 'От удалённой карты остаются последние 4 цифры'],
      en: ['Card number is optional', 'Only members themselves can add their card', 'A deleted card keeps only its last 4 digits'],
    },
  },
  {
    version: '0.3.0',
    date: '2026-12-08',
    items: {
      uz: ['«Cheklar» oynasi va filtrlar', 'Cheklar qaysi mavzuga yuborilishini tanlash', 'Chekni kim kiritgani ko‘rinadi'],
      ru: ['Экран «Чеки» с фильтрами', 'Выбор темы, куда отправлять чеки', 'Видно, кто внёс чек'],
      en: ['“Bills” screen with filters', 'Choose the topic bills are posted to', 'Shows who entered a bill'],
    },
  },
  {
    version: '0.2.0',
    date: '2026-12-07',
    items: {
      uz: ['Uch til: o‘zbekcha, ruscha, inglizcha', 'Chekni tahrirlash va o‘chirish', 'Dona va ulush bo‘yicha bo‘lish, «Umumiy» taomlar', 'Odamlar bo‘yicha hisob va Excel hisobot'],
      ru: ['Три языка: узбекский, русский, английский', 'Правка и удаление чека', 'Деление по штукам и долям, общие блюда', 'Расчёт по людям и отчёт Excel'],
      en: ['Three languages: Uzbek, Russian, English', 'Edit and delete bills', 'Split by pieces and shares, shared dishes', 'Settle up by person and Excel report'],
    },
  },
  {
    version: '0.1.0',
    date: '2026-12-05',
    items: {
      uz: ['Birinchi versiya: chek kiritish, qarzlar, «To‘ladim»', 'Chekni rasmdan o‘qish', 'Mening kartalarim'],
      ru: ['Первая версия: ввод чека, долги, «To‘ladim»', 'Распознавание чека по фото', 'Мои карты'],
      en: ['First version: entering bills, debts, “To‘ladim”', 'Reading a bill from a photo', 'My cards'],
    },
  },
];
