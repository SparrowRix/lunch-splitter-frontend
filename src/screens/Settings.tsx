import { Me } from '../api';
import { ScreenHeader } from '../components/ui';
import { Lang, LANG_LABELS, LANGS, useLang, useT } from '../i18n';
import { confirmAction, haptic } from '../telegram';

/**
 * «Sozlamalar»: язык интерфейса (мой) и язык таблицы в группе (один на всех —
 * перед сменой спрашиваем, потому что изменение увидят все участники).
 */
export function Settings({
  me,
  groupId,
  onLanguageChange,
  onGroupLanguageChange,
  onClose,
}: {
  me: Me;
  groupId: string | null;
  onLanguageChange: (lang: Lang) => void;
  onGroupLanguageChange: (groupId: string, lang: Lang) => void;
  onClose: () => void;
}) {
  const t = useT();
  const { lang } = useLang();
  const group = me.groups.find((g) => g.id === groupId);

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
      </div>
    </>
  );
}
