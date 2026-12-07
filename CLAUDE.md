# CLAUDE.md — lunch-splitter-frontend

Telegram Mini App для деления счёта за обед. Backend, бот и API — в репозитории
[lunch-splitter-backend](https://github.com/SparrowRix/lunch-splitter-backend)
(локально рядом: `../lunch-splitter-backend`; там же ТЗ в `docs/` и подробный
`CLAUDE.md` о предметной области).

Пользователь общается по-русски — отвечать по-русски. **Интерфейс на трёх языках:
узбекский (латиница, основной), русский и английский** — тексты только в `src/i18n`,
в компонентах строк нет. Названия экранов ниже даны по-узбекски. Комментарии в
коде — по-русски.

## Стек

React 19 · Vite 8 · TypeScript 5.9 (strict) · Telegram WebApp SDK
(`telegram-web-app.js` подключён в `index.html`) · без UI-библиотек, свой CSS. pnpm.

## Команды

```powershell
pnpm install
pnpm dev         # http://localhost:5173, /api проксируется на backend :3000
pnpm typecheck
pnpm build       # tsc + vite build → dist/
```

Тестов во фронтенде нет: проверять сборкой и в браузере. Вне Telegram приложение
открывается по ссылке с подписанным `initData` — их печатает `pnpm dev:seed <адрес>`
в backend (для `pnpm dev` адрес `http://localhost:5173`; ссылки действуют сутки).
Навигация на ту же ссылку с другим `#hash` не перезагружает страницу — после
пересборки обновлять страницу явно.

## Устройство `src/`

- `App.tsx` — загрузка `/api/me`, выбор группы (startapp → запомненная → первая),
  стек экранов (`push`/`back`: «‹ Orqaga» возвращает туда, откуда открыли) и одна
  кнопка «＋ Yangi chek» внизу главной.
- `screens/Home.tsx` — главная (вариант B1): «Salom, имя», группа, плитки 2×2
  «Qarzlarim» (сумма красным), «Menga qarz» (зелёным), «Statistika», «Kartalarim»
  (•••• последние 4 цифры основной карты) и «So‘nggi cheklar» группы
  (дата · итог, плательщик, вернули N/M, моя доля красным/зелёным).
- `screens/Balance.tsx` — экраны «Qarzlarim» (кому я должен, копирование карты,
  To‘ladim) и «Menga qarzdorlar» (плательщик отмечает «Qaytardi» / снимает отметку);
  долги по всем группам, нажатие на чек открывает детали.
- `screens/BillDetails.tsx` — «Chek tafsiloti»: плательщик, блюда и кто ел,
  Xizmat %, Jami, доли участников (mehmon, to‘lovchi, статус); должнику — «⛔ To‘ladim».
  Создателю чека и плательщику (`canEdit`) — «✏️ Tahrirlash» и «🗑 O‘chirish».
- `screens/Stats.tsx` — «Statistika» группы: Hafta/Oy/Yil, Tushlikka sarf,
  O‘rtacha tushlik, Tushliklar, Siz to‘lagan N marta, столбцы по дням/неделям/месяцам,
  «Sevimli taomlar», «Ko‘p to‘laydiganlar».
- `components/ui.tsx` — Spinner, Empty, StatusBadge, toast, CopyAmount, CardNumber,
  ScreenHeader (шапка вложенного экрана).
- `screens/NewBill.tsx` — мастер чека в 4 шага: участники и гости → блюда и кто что
  ел (+ «📷 Chekni skanerlash») (там же процент обслуживания и «Итого» из чека) → плательщик и карта →
  предпросмотр с сервера и подтверждение. `clientRequestId` один на заполнение формы.
  Пока читается чек, экран закрыт слоем «Chek o‘qilmoqda…», «Orqaga»/«Davom etish»
  выключены, а закрытие Mini App Telegram переспрашивает (`setClosingConfirmation`).
  С `editBillId` тот же мастер правит чек: форма заполняется из `GET /api/bills/:id`
  (`fillFromBill`, режим деления восстанавливается по весам долей), сохраняет
  `PUT /api/bills/:id`; группа — та, где создан чек (экран `edit` в `App.tsx`).
- Позиция делится одним из трёх способов (`SplitMode`): **Teng** — поровну (чипы «Kim yedi?»),
  **Dona** — по штукам (Шашлык × 6: 1 / 3 / 2, счётчики − / +; доступно при целом количестве
  2–100, дальше не пустит, пока штуки не сойдутся «6 / 6 ✓»), **Ulush** — долями без штук
  (плов 2 : 1 : 1). В форме это `parts` (кто → сколько), на backend уходит `ratio` доли;
  делит по долям сервер.
- Суммы долга — `.amount.debt` (красные), оплаченные — `.amount.paid` (зелёные).
- `screens/Cards.tsx` — «Mening kartalarim»: свои карты, добавить, сделать основной, удалить
  (плитка «Kartalarim» на главной).
- `i18n/` — словари `uz.ts` (образец, по нему тип `Dict`), `ru.ts`, `en.ts`; строки с
  числами и именами — функции (`billsCount(n)`). В компонентах — `const t = useT()`,
  вне React — `dict()`. Новая строка добавляется сразу в три словаря (иначе не соберётся).
- `api.ts` — клиент API (`Authorization: tma <initData>`), типы ответов.
- `telegram.ts` — обёртка SDK: `confirmAction` (нативное окно только внутри клиента
  Telegram, `platform !== 'unknown'`), haptic, копирование.
- `image.ts` — сжатие фото чека до 1568 px JPEG перед отправкой.
- `styles.css` — цвета из `--tg-theme-*` (светлая/тёмная тема Telegram), запасные
  значения для браузера.

## Решения

- Суммы считает только backend; фронтенд показывает его предпросмотр, сам долги не делит.
- В позиции чека поле цены — **за одну штуку**; на backend уходит `totalPrice` =
  округлённое «количество × цена» (`itemTotal`). Распознанный чек раскладывается так же
  (если сумма строки не делится на количество — «1 × сумма»).
- Числа в полях ввода разбиваются на группы при вводе (`groupAmountInput`,
  `groupCardInput`), а копируются и отправляются только цифры.
- Карта плательщика выбирается из его сохранённых (`Member.cards`) или вводится новая.
- `VITE_API_URL` — адрес backend, если Mini App выложен отдельно (тогда в backend
  нужен `CORS_ORIGINS`); пусто — тот же адрес (backend раздаёт `dist` через
  `WEBAPP_DIST`, или vite proxy в разработке).
- `base: './'` в Vite — сборка работает из подпапки (GitHub Pages).
- Язык: с сервера (`Me.language` — выбранный раньше, иначе язык Telegram, иначе uz).
  Переключатель UZ/RU/EN — на главной; выбор уходит на сервер (`PUT /api/me/language`)
  и действует также для личных сообщений бота. До ответа сервера — язык из
  `localStorage` или Telegram. Тексты ошибок, предупреждения распознавания, подписи
  графика и «3 dona / шт. / pcs» в деталях чека приходят с сервера уже на нужном языке.
  Сообщения в группе (таблица, подпись, кнопки) остаются на узбекском.
- `localStorage` — только для удобства (последняя группа, язык), всё в try/catch.

## Соглашения

- Версии зависимостей точные, релизы не моложе 2–3 недель.
- Ветка — `master`. Коммиты по просьбе пользователя; пушит пользователь сам.
- После правок — `pnpm build` (включает typecheck).
