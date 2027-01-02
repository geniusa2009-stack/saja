/**
 * Admin view of NAFS: totals only. The server hides any number about fewer than five people,
 * and there is no way from here to a person, a child or a conversation.
 */
import { Section } from '@/design-system';
import { useI18n } from '@/i18n';
import { TASKS, route } from '@/domain/nafs/router';
import result from '@/content/nafsEvaluation.json';
import { useLoad } from './hooks';

interface Quality { people: number; opinions: number; liked: number; accepted: number }
interface Overview {
  minPeople: number;
  consent: { on: number; total: number } | null;
  quality: { learned: Quality | null; existing: Quality | null };
  weeks: { week: string; people: number; opinions: number; liked: number }[];
  confidence: { band: number; n: number; expected: number; liked: number }[];
  memory: { events: number | null; busiest: number | null; oldestDays: number | null; limits: Record<'adult' | 'teen' | 'child', { events: number; days: number }> };
  safety: { childRecords: number; withoutConsent: number };
  externalAi: { personalisation: number; siraj: { state: string; providers: { provider: string; requests: number }[] } };
}

/** What each unmet criterion means, in words. */
const CRITERIA: Record<string, { ar: string; en: string }> = {
  E4: { ar: 'من كانت اقتراحاتهم مناسبة أصلًا خسروا أكثر من الحد المسموح', en: 'People whose suggestions already suited them lost more than the limit allows' },
  E5: { ar: 'نسبة من ساءت اقتراحاتهم بوضوح تجاوزت ١٠٪', en: 'More than 10% of people ended clearly worse off' },
};

const pct = (x: number) => `${Math.round(x * 100)}%`;

export function NafsDashboard() {
  const { l } = useI18n();
  const { data } = useLoad<Overview>('/admin/nafs');
  const few = l({ ar: 'عدد قليل جدًا من الناس لعرضه', en: 'Too few people to show' });
  const share = (q: Quality | null) => (q && q.opinions ? `${pct(q.liked / q.opinions)} (${q.liked}/${q.opinions})` : few);
  const entries = Object.entries(result.criteria);
  const passed = entries.filter(([, ok]) => ok).length;
  return (
    <div className="stack" data-testid="nafs-dashboard">
      <p className="t-small muted">{l({ ar: 'مجاميع فقط. لا يمكن الوصول من هنا إلى شخص أو طفل أو محادثة.', en: 'Totals only. Nothing here leads to a person, a child or a conversation.' })}</p>
      {data && (
        <>
          <Section title={l({ ar: 'جودة الاقتراحات، آخر ٣٠ يومًا', en: 'Suggestion quality, last 30 days' })} id="nafs-quality">
            <dl className="kv t-small card">
              <dt>{l({ ar: 'أعجبتهم مع التعلّم', en: 'Liked, with learning' })}</dt><dd>{share(data.quality.learned)}</dd>
              <dt>{l({ ar: 'أعجبتهم بدون تعلّم', en: 'Liked, without learning' })}</dt><dd>{share(data.quality.existing)}</dd>
              <dt>{l({ ar: 'اختاروا التذكّر', en: 'Turned remembering on' })}</dt><dd>{data.consent ? `${data.consent.on} / ${data.consent.total}` : few}</dd>
            </dl>
            <p className="t-small muted">{l({ ar: 'المجموعتان ليستا تجربة عشوائية، فالفرق بينهما ليس دليلًا على السبب.', en: 'The two groups are not a randomised test, so a difference does not show a cause.' })}</p>
          </Section>
          <Section title={l({ ar: 'الثقة مقابل الواقع', en: 'Confidence against what people said' })} id="nafs-confidence">
            {data.confidence.length ? (
              <table className="t-small card"><thead><tr><th>{l({ ar: 'توقعنا', en: 'We expected' })}</th><th>{l({ ar: 'أعجبهم فعلًا', en: 'They liked it' })}</th><th>{l({ ar: 'عدد الآراء', en: 'Opinions' })}</th></tr></thead>
                <tbody>{data.confidence.map((c) => <tr key={c.band}><td>{pct(c.expected)}</td><td>{pct(c.liked)}</td><td>{c.n}</td></tr>)}</tbody></table>
            ) : <p className="t-small muted">{few}</p>}
          </Section>
          <Section title={l({ ar: 'الخصوصية والذاكرة', en: 'Privacy and memory' })} id="nafs-privacy">
            <dl className="kv t-small card">
              <dt>{l({ ar: 'سجلات لأطفال (يجب أن تكون ٠)', en: 'Records from children (must be 0)' })}</dt><dd data-testid="nafs-child-records">{data.safety.childRecords}</dd>
              <dt>{l({ ar: 'سجلات بلا موافقة (يجب أن تكون ٠)', en: 'Records without consent (must be 0)' })}</dt><dd>{data.safety.withoutConsent}</dd>
              <dt>{l({ ar: 'أكبر سجل لشخص', en: 'Largest single history' })}</dt><dd>{data.memory.busiest === null ? few : `${data.memory.busiest} / ${data.memory.limits.adult.events}`}</dd>
              <dt>{l({ ar: 'أقدم سجل', en: 'Oldest record' })}</dt><dd>{data.memory.oldestDays === null ? few : l({ ar: `${data.memory.oldestDays} يومًا من ${data.memory.limits.adult.days}`, en: `${data.memory.oldestDays} of ${data.memory.limits.adult.days} days` })}</dd>
              <dt>{l({ ar: 'طلبات خارجية للتخصيص', en: 'Outside requests for personalisation' })}</dt><dd>{data.externalAi.personalisation}</dd>
              <dt>{l({ ar: 'مزوّد إجابات سراج', en: 'Siraj answer provider' })}</dt><dd>{data.externalAi.siraj.state} · {data.externalAi.siraj.providers.reduce((n, p) => n + p.requests, 0)} {l({ ar: 'طلبًا', en: 'requests' })}</dd>
            </dl>
          </Section>
        </>
      )}
      <Section title={l({ ar: 'المحركات المستخدمة', en: 'Which engine does what' })} id="nafs-engines">
        <dl className="kv t-small card">
          {TASKS.map((task) => { const best = route(task, { active: true, history: true, practice: true, budget: true, online: true, approvedAi: data?.externalAi.siraj.state === 'available' || data?.externalAi.siraj.state === 'fallback' }); const plain = route(task, {}); return <div key={task} style={{ display: 'contents' }}><dt>{task}</dt><dd>{best.engine}{best.engine !== plain.engine && ` → ${plain.engine}`}{best.external && ` (${l({ ar: 'خارجي', en: 'outside' })})`}</dd></div>; })}
        </dl>
      </Section>
      <Section title={l({ ar: 'التقييم المختوم (أشخاص محاكاة)', en: 'Sealed evaluation (simulated people)' })} id="nafs-evaluation">
        <div className="card stack t-small">
          <p>{l({ ar: `${passed} من ${entries.length} معايير تحققت مع ${result.people} شخصًا محاكًى. هذا ليس دليلًا على متعلمين حقيقيين.`, en: `${passed} of ${entries.length} criteria met with ${result.people} simulated people. This is not evidence about real learners.` })}</p>
          <dl className="kv">
            <dt>{l({ ar: 'ترتيب ثابت', en: 'Fixed order' })}</dt><dd>{result.relevance.static}</dd>
            <dt>{l({ ar: 'تخصيص سَجَى السابق', en: 'SAJA before NAFS' })}</dt><dd>{result.relevance.existing}</dd>
            <dt>{l({ ar: 'نفس بلا آراء', en: 'NAFS, no feedback' })}</dt><dd>{result.relevance.none}</dd>
            <dt>{l({ ar: 'نفس مع الآراء', en: 'NAFS, with feedback' })}</dt><dd>{result.relevance.learned[result.relevance.learned.length - 1]}</dd>
          </dl>
          {passed < entries.length && <p>{l({ ar: 'لم تتحقق: ', en: 'Not met: ' })}</p>}
          {passed < entries.length && <ul data-testid="nafs-unmet">{entries.filter(([, ok]) => !ok).map(([k]) => <li key={k}>{k}{CRITERIA[k] && ` · ${l(CRITERIA[k])}`}</li>)}</ul>}
        </div>
      </Section>
    </div>
  );
}
