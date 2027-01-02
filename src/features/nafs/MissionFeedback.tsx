/** Two optional questions after a mission. Skipping them changes nothing and is never noted. */
import { useState } from 'react';
import { useI18n } from '@/i18n';
import type { Mission } from '@/domain/types';
import type { Ranked } from '@/domain/nafs/engine';
import type { EventKind } from '@/domain/nafs/types';
import { missionCandidate } from '@/domain/nafs/missions';
import { tell } from './suggest';
import './nafs.css';

const LEVEL: readonly EventKind[] = ['too-easy', 'just-right', 'too-hard'];
const HELPED: readonly EventKind[] = ['helpful', 'not-helpful'];

export function MissionFeedback({ mission, rank }: { mission: Mission; rank?: Ranked }) {
  const { l } = useI18n();
  const [given, setGiven] = useState<Partial<Record<'level' | 'helped', EventKind>>>({});
  const words: Partial<Record<EventKind, string>> = {
    'too-easy': l({ ar: 'سهلة جدًا', en: 'Too easy' }),
    'just-right': l({ ar: 'مناسبة', en: 'Just right' }),
    'too-hard': l({ ar: 'صعبة جدًا', en: 'Too hard' }),
    helpful: l({ ar: 'نعم', en: 'Yes' }),
    'not-helpful': l({ ar: 'ليس كثيرًا', en: 'Not really' }),
  };
  const ask = (key: 'level' | 'helped', question: string, options: readonly EventKind[]) => (
    <div className="nafs-ask" role="group" aria-label={question}>
      <span>{question}</span>
      <div className="nafs-note__answers">
        {options.map((k) => (
          <button key={k} type="button" aria-pressed={given[key] === k} onClick={() => { if (given[key] === k) return; setGiven((g) => ({ ...g, [key]: k })); tell(k, missionCandidate(mission), rank); }}>{words[k]}</button>
        ))}
      </div>
    </div>
  );
  return (
    <section className="card nafs-feedback" aria-label={l({ ar: 'رأيك، إن أحببت', en: 'Your opinion, if you like' })}>
      {ask('level', l({ ar: 'كيف كانت صعوبة هذه المهمة؟', en: 'How hard was this mission?' }), LEVEL)}
      {ask('helped', l({ ar: 'هل أفادتك طريقة الشرح؟', en: 'Did this way of explaining help?' }), HELPED)}
      <p className="t-small muted">{l({ ar: 'اختياري. يضبط ما نقترحه لاحقًا فقط.', en: 'Optional. It only adjusts what we suggest next.' })}</p>
    </section>
  );
}
