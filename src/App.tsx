import { useEffect, useState } from 'react';
import { api, ApiError, Me } from './api';
import { Spinner } from './components/ui';
import { Balance } from './screens/Balance';
import { Cards } from './screens/Cards';
import { NewBill } from './screens/NewBill';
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

export function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [groupId, setGroupId] = useState<string | null>(null);
  const [screen, setScreen] = useState<'home' | 'new' | 'cards'>('home');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!initData()) {
      setError('Ilovani Telegram orqali oching: guruhdagi «📱 Ilova» tugmasi yoki /app buyrug‘i.');
      return;
    }
    api
      .me()
      .then((data) => {
        setMe(data);
        const remembered = rememberedGroup();
        const initial =
          data.startGroupId ??
          (remembered && data.groups.some((g) => g.id === remembered) ? remembered : null) ??
          data.groups[0]?.id ??
          null;
        setGroupId(initial);
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Serverga ulanib bo‘lmadi'));
  }, []);

  useEffect(() => {
    if (groupId) rememberGroup(groupId);
  }, [groupId]);

  if (error) {
    return (
      <div className="page">
        <div className="empty">
          <div className="icon">🍽</div>
          {error}
        </div>
      </div>
    );
  }
  if (!me) return <Spinner />;

  const goHome = () => {
    setScreen('home');
    window.scrollTo(0, 0);
  };

  if (screen === 'cards') return <Cards onClose={goHome} />;

  if (screen === 'new' && groupId) {
    return (
      <NewBill
        groupId={groupId}
        recognitionEnabled={me.features.receiptRecognition}
        onClose={() => {
          setScreen('home');
          window.scrollTo(0, 0);
        }}
        onCreated={() => setReloadKey((k) => k + 1)}
      />
    );
  }

  return (
    <>
      <div className="topbar">
        <h1>Tushlik hisobi</h1>
        {me.groups.length > 1 && (
          <select aria-label="Guruh" value={groupId ?? ''} onChange={(e) => setGroupId(e.target.value)}>
            {me.groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title}
              </option>
            ))}
          </select>
        )}
        {me.groups.length === 1 && <span className="hint small ellipsis">{me.groups[0].title}</span>}
      </div>
      <div className="page">
        <div className="row between" style={{ margin: '0 4px 8px' }}>
          <span className="hint small ellipsis">Salom, {me.user.fullName}!</span>
          <button className="secondary small" onClick={() => setScreen('cards')}>
            💳 Mening kartalarim
          </button>
        </div>
        <Balance reloadKey={reloadKey} />
      </div>
      <div className="bottom">
        <div>
          <button className="primary" disabled={!groupId} onClick={() => setScreen('new')}>
            ＋ Yangi chek
          </button>
        </div>
        {!groupId && (
          <div className="hint small" style={{ textAlign: 'center', marginTop: 6 }}>
            Chek qo‘shish uchun ilovani guruhdan oching
          </div>
        )}
      </div>
    </>
  );
}
