# Lunch Splitter — Mini App

Telegram Mini App для деления счёта за обед: новый чек (участники → блюда и кто
что ел → плательщик, карта и процент → расчёт), фото чека с распознаванием,
главная с плитками «Qarzlarim», «Menga qarz», «Statistika», «Kartalarim» и
последними чеками группы, детали чека, статистика за неделю, месяц и год.
Интерфейс на узбекском, цвета — из темы Telegram.

Backend, бот и API — в репозитории
[lunch-splitter-backend](https://github.com/SparrowRix/lunch-splitter-backend).

React 19 · Vite 8 · TypeScript · Telegram WebApp SDK.

## Запуск

```powershell
pnpm install
pnpm dev        # http://localhost:5173, /api проксируется на backend :3000
pnpm build      # сборка в dist/
```

Вне Telegram приложение нужно открывать по ссылке с подписанным `initData` —
их печатает `pnpm dev:seed http://localhost:5173` в backend-репозитории.

## Деплой

Telegram открывает Mini App только по HTTPS.

- **Отдельно от backend** (GitHub Pages, Vercel…): собрать с адресом API —
  `VITE_API_URL=https://<backend> pnpm build` (или в `.env`), выложить `dist/`, а в
  backend добавить адрес фронтенда в `CORS_ORIGINS`.
- **Вместе с backend**: собрать без `VITE_API_URL` и указать путь к `dist` в
  `WEBAPP_DIST` backend-а — тогда всё работает с одного адреса.

URL Mini App регистрируется в @BotFather (`/newapp`).
