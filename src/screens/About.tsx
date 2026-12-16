import { CHANGELOG } from '../changelog';
import { Icon } from '../components/icons';
import { ScreenHeader } from '../components/ui';
import { date } from '../format';
import { useLang, useT } from '../i18n';
import { openTelegramLink } from '../telegram';

/**
 * Автор приложения: имя и, если есть, ссылка (например, на Telegram).
 * null — строка «Muallif» не показывается.
 */
const AUTHOR: { name: string; url?: string } | null = { name: '@DevAlisher', url: 'https://t.me/DevAlisher' };

/** Запись о текущей версии (из package.json) — её изменения показываются здесь же. */
const CURRENT = CHANGELOG.find((entry) => entry.version === __APP_VERSION__);

/**
 * «Ilova haqida» (значок «i» в шапке главной): название, версия, дата сборки, автор
 * и что нового в этой версии. Нажатие на версию открывает «Versiyalar tarixi».
 */
export function About({ onClose, onVersions }: { onClose: () => void; onVersions: () => void }) {
  const t = useT();
  const { lang } = useLang();
  return (
    <>
      <ScreenHeader title={t.about.title} onBack={onClose} />
      <div className="page">
        <div className="about-head">
          <div className="about-logo" aria-hidden="true">
            <Icon name="receipt" size={40} stroke={1.8} />
          </div>
          <div className="about-name">Tushlik hisobi</div>
          <div className="hint">{t.about.tagline}</div>
        </div>

        <div className="card list">
          <button className="choice-row" onClick={onVersions}>
            <span className="grow hint" style={{ fontSize: 15, fontWeight: 400 }}>
              {t.about.version}
            </span>
            <span>{__APP_VERSION__}</span>
            {CURRENT && <span className="badge paid">{t.about.newBadge}</span>}
            <span className="hint">
              <Icon name="chevronRight" size={18} stroke={2.4} />
            </span>
          </button>
          <div className="list-row row between">
            <span className="hint">{t.about.updated}</span>
            <span>{date(__BUILD_DATE__)}</span>
          </div>
          {AUTHOR && (
            <div className="list-row row between">
              <span className="hint">{t.about.author}</span>
              {AUTHOR.url ? (
                <a
                  href={AUTHOR.url}
                  style={{ color: 'var(--link)', fontWeight: 600, textDecoration: 'none' }}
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

        {CURRENT && (
          <>
            <h2>{t.about.whatsNew}</h2>
            <div className="card">
              <ChangeList items={CURRENT.items[lang]} />
            </div>
          </>
        )}
        <div style={{ textAlign: 'center' }}>
          <button className="ghost" onClick={onVersions}>
            {t.about.allVersions}
          </button>
        </div>
      </div>
    </>
  );
}

/** «Versiyalar tarixi»: каждая версия — карточка с датой и коротким списком изменений. */
export function Versions({ onClose }: { onClose: () => void }) {
  const t = useT();
  const { lang } = useLang();
  return (
    <>
      <ScreenHeader title={t.about.versionsTitle} onBack={onClose} />
      <div className="page">
        {CHANGELOG.map((entry) => {
          const current = entry.version === __APP_VERSION__;
          return (
            <div className={`card${current ? ' version-current' : ''}`} key={entry.version}>
              <div className="row" style={{ gap: 8, marginBottom: 6 }}>
                <span style={{ fontSize: 16, fontWeight: 700 }}>{entry.version}</span>
                {current && <span className="badge version-badge">{t.about.currentBadge}</span>}
                <span className="grow" />
                <span className="hint small">{date(`${entry.date}T12:00:00+05:00`)}</span>
              </div>
              <ChangeList items={entry.items[lang]} />
            </div>
          );
        })}
      </div>
    </>
  );
}

function ChangeList({ items }: { items: string[] }) {
  return (
    <ul className="change-list">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}
