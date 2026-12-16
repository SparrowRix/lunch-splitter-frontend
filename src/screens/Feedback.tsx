import { useState } from 'react';
import { api, FeedbackKind } from '../api';
import { Icon } from '../components/icons';
import { ScreenHeader, useToast } from '../components/ui';
import { useLang, useT } from '../i18n';
import { currentTheme, haptic } from '../telegram';

const KINDS: FeedbackKind[] = ['bug', 'idea', 'other'];
const MIN = 5;
const MAX = 1000;

/**
 * «Fikr bildirish» (иконка в шапке главной): вид — xato / taklif / boshqa, текст.
 * Сервер пересылает отзыв автору приложения в личку от бота; в базе не хранит.
 */
export function Feedback({ groupId, onClose }: { groupId: string | null; onClose: () => void }) {
  const t = useT();
  const { lang } = useLang();
  const toast = useToast();
  const [kind, setKind] = useState<FeedbackKind>('idea');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const length = text.trim().length;

  const send = async () => {
    setBusy(true);
    try {
      await api.feedback({
        kind,
        text: text.trim(),
        groupId: groupId ?? undefined,
        app: { version: __APP_VERSION__, language: lang, theme: currentTheme() },
      });
      haptic('success');
      toast(t.feedback.sent);
      onClose();
    } catch (e) {
      haptic('error');
      toast((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <>
      <ScreenHeader title={t.feedback.title} onBack={onClose} />
      <div className="page">
        <p className="hint" style={{ margin: '0 2px 4px', lineHeight: '20px' }}>
          {t.feedback.intro}
        </p>

        <h2>{t.feedback.kindTitle}</h2>
        <div className="chips">
          {KINDS.map((k) => (
            <button key={k} className={`chip${kind === k ? ' on' : ''}`} aria-pressed={kind === k} onClick={() => setKind(k)}>
              {t.feedback.kinds[k]}
            </button>
          ))}
        </div>

        <div className="card" style={{ marginTop: 16 }}>
          <label className="field" style={{ marginBottom: 6 }}>
            <span>{t.feedback.textLabel}</span>
            <textarea
              className="feedback-text"
              rows={7}
              maxLength={MAX}
              placeholder={t.feedback.placeholder}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </label>
          <div className="row between hint small">
            <span>{length < MIN ? t.feedback.minLength(MIN) : ''}</span>
            <span>
              {length} / {MAX}
            </span>
          </div>
        </div>

        <div className="row hint small" style={{ alignItems: 'flex-start', gap: 10, padding: '0 2px' }}>
          <Icon name="feedback" size={18} />
          <span style={{ lineHeight: '19px' }}>{t.feedback.privacy}</span>
        </div>
      </div>
      <div className="bottom">
        <div>
          <button className="primary" disabled={busy || length < MIN} onClick={send}>
            <Icon name="send" />
            {busy ? t.feedback.sending : t.feedback.send}
          </button>
        </div>
      </div>
    </>
  );
}
