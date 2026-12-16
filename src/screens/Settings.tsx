import { useEffect, useState } from 'react';
import { api, GroupTopics, Me } from '../api';
import { Icon, IconName } from '../components/icons';
import { ScreenHeader, useToast } from '../components/ui';
import { date, initials } from '../format';
import { Lang, LANG_LABELS, LANGS, useLang, useT } from '../i18n';
import { confirmAction, haptic, openTelegramLink, setThemePref, ThemePref, themePref } from '../telegram';

const THEMES: { pref: ThemePref; icon: IconName }[] = [
  { pref: 'auto', icon: 'auto' },
  { pref: 'light', icon: 'sun' },
  { pref: 'dark', icon: 'moon' },
];

/**
 * Автор приложения для раздела «Ilova haqida»: имя и, если есть, ссылка
 * (например, на Telegram). null — строка «Muallif» не показывается.
 */
const AUTHOR: { name: string; url?: string } | null = { name: '@DevAlisher', url: 'https://t.me/DevAlisher' };

/**
 * «Sozlamalar»: какая группа на главной, светлая/тёмная тема (только на этом
 * устройстве), язык интерфейса (мой) и язык таблицы в группе (один на всех —
 * перед сменой спрашиваем, потому что изменение увидят все участники).
 */
export function Settings({
  me,
  groupId,
  onGroupChange,
  onLanguageChange,
  onGroupLanguageChange,
  onClose,
}: {
  me: Me;
  groupId: string | null;
  onGroupChange: (groupId: string) => void;
  onLanguageChange: (lang: Lang) => void;
  onGroupLanguageChange: (groupId: string, lang: Lang) => void;
  onClose: () => void;
}) {
  const t = useT();
  const { lang } = useLang();
  const group = me.groups.find((g) => g.id === groupId);
  const [theme, setTheme] = useState<ThemePref>(themePref);

  const chooseTheme = (pref: ThemePref) => {
    setTheme(pref);
    setThemePref(pref);
    haptic('light');
  };

  const toast = useToast();
  const [topics, setTopics] = useState<GroupTopics | null>(null);

  useEffect(() => {
    setTopics(null);
    if (!groupId) return;
    let alive = true;
    // Не загрузились — блок выбора темы просто не показывается.
    api.topics(groupId).then((r) => alive && setTopics(r), () => undefined);
    return () => {
      alive = false;
    };
  }, [groupId]);

  // Куда бот шлёт чеки — настройка на всю группу, как и язык таблицы: спрашиваем.
  const changeTopic = async (threadId: number | null, name: string) => {
    if (!group || !topics || topics.current === threadId) return;
    if (!(await confirmAction(t.settings.confirmTopic(group.title, name)))) return;
    try {
      setTopics(await api.setTopic(group.id, threadId));
      haptic('success');
    } catch (e) {
      haptic('error');
      toast((e as Error).message);
    }
  };

  const changeGroupLanguage = async (code: Lang) => {
    if (!group || group.language === code) return;
    if (!(await confirmAction(t.settings.confirmGroupLanguage(group.title, LANG_LABELS[code])))) return;
    haptic('success');
    onGroupLanguageChange(group.id, code);
  };

  return (
    <>
      <ScreenHeader title={t.settings.title} onBack={onClose} />
      <div className="page">
        {me.groups.length > 0 && (
          <>
            <h2>{t.settings.groupTitle}</h2>
            <div className="card list" role="radiogroup" aria-label={t.settings.groupTitle}>
              {me.groups.map((g) => (
                <button
                  key={g.id}
                  className="choice-row"
                  role="radio"
                  aria-checked={g.id === groupId}
                  onClick={() => {
                    if (g.id === groupId) return;
                    haptic('light');
                    onGroupChange(g.id);
                  }}
                >
                  <span className={`bill-avatar${g.id === groupId ? ' on' : ''}`} aria-hidden="true">
                    {initials(g.title)}
                  </span>
                  <span className="grow ellipsis">{g.title}</span>
                  {g.id === groupId && (
                    <span className="check-mark">
                      <Icon name="check" stroke={2.6} />
                    </span>
                  )}
                </button>
              ))}
            </div>
            <div className="hint small" style={{ margin: '-4px 2px 0' }}>
              {t.settings.groupHint}
            </div>
          </>
        )}

        <h2>{t.settings.theme}</h2>
        <div className="tabs" role="radiogroup" aria-label={t.settings.theme} style={{ margin: 0 }}>
          {THEMES.map(({ pref, icon }) => (
            <button
              key={pref}
              role="radio"
              aria-checked={theme === pref}
              className={theme === pref ? 'on' : ''}
              onClick={() => chooseTheme(pref)}
            >
              <Icon name={icon} size={16} />
              {t.settings.themes[pref]}
            </button>
          ))}
        </div>
        <div className="hint small" style={{ margin: '8px 2px 0' }}>
          {t.settings.themeHint}
        </div>

        <h2>{t.settings.language}</h2>
        <div className="card">
          <div className="chips">
            {LANGS.map((code) => (
              <button key={code} className={`chip${lang === code ? ' on' : ''}`} onClick={() => lang !== code && onLanguageChange(code)}>
                {LANG_LABELS[code]}
              </button>
            ))}
          </div>
          <div className="hint small" style={{ marginTop: 8 }}>
            {t.settings.languageHint}
          </div>
        </div>

        {group && (
          <>
            <h2>
              {t.home.groupLanguage} · {group.title}
            </h2>
            <div className="card">
              <div className="chips">
                {LANGS.map((code) => (
                  <button
                    key={code}
                    className={`chip${group.language === code ? ' on' : ''}`}
                    onClick={() => void changeGroupLanguage(code)}
                  >
                    {LANG_LABELS[code]}
                  </button>
                ))}
              </div>
              <div className="hint small" style={{ marginTop: 8 }}>
                {t.home.groupLanguageHint}
              </div>
            </div>
          </>
        )}

        {/* Выбор темы — только у группы с темами; в обычной чек уходит в сам чат. */}
        {group && topics && topics.topics.length > 0 && (
          <>
            <h2>{t.settings.topicTitle}</h2>
            <div className="card">
              <div className="chips">
                <button className={`chip${topics.current === null ? ' on' : ''}`} onClick={() => void changeTopic(null, t.settings.topicGeneral)}>
                  {t.settings.topicGeneral}
                </button>
                {topics.topics.map((topic) => (
                  <button
                    key={topic.threadId}
                    className={`chip${topics.current === topic.threadId ? ' on' : ''}`}
                    onClick={() => void changeTopic(topic.threadId, topic.name)}
                  >
                    {topic.name}
                  </button>
                ))}
              </div>
              <div className="hint small" style={{ marginTop: 8 }}>
                {t.settings.topicHint}
              </div>
            </div>
          </>
        )}

        <h2>{t.settings.about}</h2>
        <div className="card">
          <div className="list-row row between">
            <span className="hint">{t.settings.appName}</span>
            <span>Tushlik hisobi</span>
          </div>
          <div className="list-row row between">
            <span className="hint">{t.settings.version}</span>
            <span>{__APP_VERSION__}</span>
          </div>
          <div className="list-row row between">
            <span className="hint">{t.settings.updated}</span>
            <span>{date(__BUILD_DATE__)}</span>
          </div>
          {AUTHOR && (
            <div className="list-row row between">
              <span className="hint">{t.settings.author}</span>
              {AUTHOR.url ? (
                <a
                  href={AUTHOR.url}
                  onClick={(e) => {
                    // В Telegram ссылка t.me открывает профиль в самом клиенте, а не в браузере.
                    e.preventDefault();
                    openTelegramLink(AUTHOR.url!);
                  }}
                >
                  {AUTHOR.name}
                </a>
              ) : (
                <span>{AUTHOR.name}</span>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
