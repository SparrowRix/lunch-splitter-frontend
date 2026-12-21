import { useEffect, useState } from 'react';
import { api, ApiError, Me } from './api';
import { Icon } from './components/icons';
import { Empty, Spinner } from './components/ui';
import { Lang, useLang, useT } from './i18n';
import { About, Versions } from './screens/About';
import { Admin } from './screens/Admin';
import { Balance } from './screens/Balance';
import { BillDetails } from './screens/BillDetails';
import { Bills } from './screens/Bills';
import { Cards } from './screens/Cards';
import { Feedback } from './screens/Feedback';
import { Home, HomeTarget } from './screens/Home';
import { NewBill } from './screens/NewBill';
import { Settings } from './screens/Settings';
import { Stats } from './screens/Stats';
import { initData } from './telegram';

const GROUP_KEY = 'lunch-splitter:group';

function rememberedGroup(): string | null {
  try {
    return localStorage.getItem(GROUP_KEY);
  } catch {
    return null;
  }
}

function rememberGroup(id: string): void {
  try {
    localStorage.setItem(GROUP_KEY, id);
  } catch {
    // приватный режим / WebView без storage — просто не запоминаем
  }
}

type Screen =
  | { name: 'home' }
  | { name: 'new' }
  | { name: 'cards' }
  | { name: 'settings' }
  | { name: 'feedback' }
  | { name: 'about' }
  | { name: 'admin' }
  | { name: 'versions' }
  | { name: 'debts' }
  | { name: 'owed' }
  | { name: 'stats' }
  | { name: 'bills' }
  | { name: 'bill'; billId: string }
  | { name: 'edit'; billId: string; groupId: string };

export function App() {
  const t = useT();
  const { setLang } = useLang();
  const [me, setMe] = useState<Me | null>(null);
  // 'no-telegram' и 'offline' переводятся при показе; остальное — текст с сервера.
  const [error, setError] = useState<string | null>(null);
  const [groupId, setGroupId] = useState<string | null>(null);
  // Стек экранов: «Orqaga» из деталей чека возвращает туда, откуда их открыли.
  const [stack, setStack] = useState<Screen[]>([{ name: 'home' }]);

  useEffect(() => {
    if (!initData()) {
      setError('no-telegram');
      return;
    }
    api
      .me()
      .then((data) => {
        setMe(data);
        setLang(data.language);
        const remembered = rememberedGroup();
        const initial =
          data.startGroupId ??
          (remembered && data.groups.some((g) => g.id === remembered) ? remembered : null) ??
          data.groups[0]?.id ??
          null;
        setGroupId(initial);
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : 'offline'));
  }, [setLang]);

  /** Переключатель языка: выбор хранит сервер — он же действует для сообщений бота. */
  const changeLanguage = (lang: Lang) => {
    setLang(lang);
    setMe((prev) => (prev ? { ...prev, language: lang } : prev));
    api.setLanguage(lang).catch(() => undefined);
  };

  /** Язык сообщений бота в группе; не сохранился — возвращаем прежний. */
  const changeGroupLanguage = (id: string, lang: Lang) => {
    const set = (language: Lang) =>
      setMe((prev) => (prev ? { ...prev, groups: prev.groups.map((g) => (g.id === id ? { ...g, language } : g)) } : prev));
    const before = me?.groups.find((g) => g.id === id)?.language;
    set(lang);
    api.setGroupLanguage(id, lang).catch(() => before && set(before));
  };

  useEffect(() => {
    if (groupId) rememberGroup(groupId);
  }, [groupId]);

  if (error) {
    return (
      <div className="page">
        <Empty icon="receipt">
          {error === 'no-telegram' ? t.app.openFromTelegram : error === 'offline' ? t.common.connectionError : error}
        </Empty>
      </div>
    );
  }
  if (!me) return <Spinner />;

  const screen = stack[stack.length - 1];
  const push = (next: Screen) => {
    setStack((s) => [...s, next]);
    window.scrollTo(0, 0);
  };
  const back = () => {
    // Карты могли измениться — плитка «Kartalarim» показывает основную.
    if (screen.name === 'cards') api.me().then(setMe, () => undefined);
    setStack((s) => (s.length > 1 ? s.slice(0, -1) : s));
    window.scrollTo(0, 0);
  };
  const openBill = (billId: string) => push({ name: 'bill', billId });
  const open = (target: HomeTarget) => push({ name: target });

  switch (screen.name) {
    case 'cards':
      return <Cards onClose={back} />;
    case 'settings':
      return (
        <Settings
          me={me}
          groupId={groupId}
          onGroupChange={setGroupId}
          onLanguageChange={changeLanguage}
          onGroupLanguageChange={changeGroupLanguage}
          onClose={back}
        />
      );
    case 'debts':
      return <Balance tab="iOwe" initialGroupId={groupId} onClose={back} onOpenBill={openBill} />;
    case 'owed':
      return <Balance tab="owedToMe" initialGroupId={groupId} onClose={back} onOpenBill={openBill} />;
    case 'feedback':
      return <Feedback groupId={groupId} onClose={back} />;
    case 'admin':
      return <Admin onClose={back} />;
    case 'about':
      return <About onClose={back} onVersions={() => push({ name: 'versions' })} />;
    case 'versions':
      return <Versions onClose={back} />;
    case 'bill':
      return (
        <BillDetails
          billId={screen.billId}
          onClose={back}
          onEdit={(billId, billGroupId) => push({ name: 'edit', billId, groupId: billGroupId })}
        />
      );
    case 'edit':
      // Группа — та, где создан чек: его могли открыть из долгов другой группы.
      return (
        <NewBill
          groupId={screen.groupId}
          editBillId={screen.billId}
          recognitionEnabled={me.features.receiptRecognition}
          onClose={back}
          onCreated={() => undefined}
        />
      );
    case 'stats':
      if (groupId) return <Stats groupId={groupId} onClose={back} />;
      break;
    case 'bills':
      if (groupId) return <Bills groupId={groupId} onClose={back} onOpenBill={openBill} />;
      break;
    case 'new':
      if (groupId) {
        return (
          <NewBill
            groupId={groupId}
            recognitionEnabled={me.features.receiptRecognition}
            onClose={back}
            onCreated={() => undefined}
          />
        );
      }
      break;
  }

  return (
    <>
      <Home
        me={me}
        groupId={groupId}
        onOpen={open}
        onOpenBill={openBill}
      />
      <div className="bottom">
        <div>
          <button className="primary" disabled={!groupId} onClick={() => push({ name: 'new' })}>
            <Icon name="plus" stroke={2.6} />
            {t.app.newBill}
          </button>
        </div>
        {!groupId && (
          <div className="hint small" style={{ textAlign: 'center', marginTop: 6 }}>
            {t.app.openFromGroupToAdd}
          </div>
        )}
      </div>
    </>
  );
}
