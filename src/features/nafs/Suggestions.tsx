/**
 * HOW SAJA CHOOSES FOR YOU — everything NAFS knows, in plain words, with a way to correct,
 * switch off or delete each part.
 */
import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Page } from '@/app/Page';
import { Button, Segmented, Switch, toast } from '@/design-system';
import { useI18n } from '@/i18n';
import { HOME_CATALOG } from '@/features/experience/catalogCore';
import { guessesOf } from '@/domain/nafs/engine';
import { FACETS, LIMITS, type Facet, type Pin } from '@/domain/nafs/types';
import { route } from '@/domain/nafs/router';
import { useProfile } from '@/store/profile';
import { useNafs } from '@/store/nafs';
import { useConnection } from '@/store/connection';
import { api } from '@/api/client';
import { EVENT_WORDS, facetName, sureness } from './words';
import { governor } from './suggest';
import { setRemember } from './remember';
import './nafs.css';

const DAY = 86_400_000;
const GROUPS = [
  { prefix: 'topic:', title: { ar: 'الموضوعات', en: 'Topics' } },
  { prefix: 'format:', title: { ar: 'أنواع المحتوى', en: 'Kinds of content' } },
  { prefix: 'style:', title: { ar: 'طريقة الشرح', en: 'Ways of explaining' } },
] as const;
const titles = new Map(HOME_CATALOG.map((i) => [i.id, i.title]));

export default function Suggestions() {
  const { l, t, intl } = useI18n();
  const navigate = useNavigate();
  const profile = useProfile((s) => s.profile)!;
  const on = useProfile((s) => s.memory.suggestions === true);
  const child = profile.ageBand === 'child';
  const { events, prefs, pin, setPref, forgetEvent } = useNafs();
  const guesses = useMemo(() => (prefs.paused ? [] : guessesOf(events, profile.level, prefs.pins)), [events, prefs, profile.level]);
  const num = (n: number) => new Intl.NumberFormat(intl, { maximumFractionDigits: 1 }).format(n);
  const date = (at: number) => new Intl.DateTimeFormat(intl, { dateStyle: 'medium' }).format(at);
  const days = LIMITS[profile.ageBand].days;
  const usage = governor.usage();
  const engine = route('order-content', { active: !prefs.paused, history: events.length > 0, budget: !usage.paused }).engine;

  const forgetAll = async () => {
    const c = useConnection.getState();
    if (c.status === 'online' && c.me && !child) {
      try { await api.del('/profile/memory/suggestions'); } catch { return toast(t('err.internal')); }
    }
    useNafs.getState().forgetAll();
    toast(t('mem.forgotten'));
  };

  return (
    <Page eyebrow={t('nav.profile')} title={l({ ar: 'كيف تختار سَجَى لك', en: 'How SAJA chooses for you' })} sub={l({ ar: 'هذه اقتراحات عن المحتوى فقط، وليست رأيًا فيك ولا في إيمانك.', en: 'These are suggestions about content, never an opinion about you or your faith.' })} actions={<Button variant="ghost" icon="back" onClick={() => navigate('/profile')}>{t('a.back')}</Button>}>
      <div className="stack nafs-page">
        <section className="card stack" aria-labelledby="nafs-learn">
          <div className="pref-row">
            <div>
              <h2 id="nafs-learn" className="t-h3">{l({ ar: 'تعلّم من اختياراتي', en: 'Learn from my choices' })}</h2>
              <p className="t-small muted">
                {child
                  ? l({ ar: 'في وضع الأطفال لا نحفظ أي شيء من هذا. أزرار «المزيد» و«أقل» تعمل حتى تغلق التطبيق فقط.', en: 'In Kids Mode none of this is ever saved. “More” and “Less” work only until the app is closed.' })
                  : l({ ar: `نتذكر ما فتحته وأكملته من الاقتراحات وما قلته عنها، لمدة ${num(days)} يومًا على الأكثر. لا نسجل الصلاة ولا الأسئلة ولا الوقت.`, en: `Remembers which suggestions you open and finish and what you say about them, for ${days} days at most. Never prayer, questions or time spent.` })}
              </p>
            </div>
            <Switch checked={on && !child} disabled={child} label={l({ ar: 'تعلّم من اختياراتي', en: 'Learn from my choices' })} onChange={async (v) => { if (!(await setRemember(v))) toast(t('err.internal')); }} />
          </div>
          <div className="pref-row">
            <div>
              <h3 className="t-h3">{l({ ar: 'أوقف التخمين مؤقتًا', en: 'Pause guessing' })}</h3>
              <p className="t-small muted">{l({ ar: 'يعود الترتيب الأصلي، وتبقى قراراتك أنت كما هي.', en: 'Goes back to the original order. What you decided yourself still counts.' })}</p>
            </div>
            <Switch checked={prefs.paused} label={l({ ar: 'أوقف التخمين مؤقتًا', en: 'Pause guessing' })} onChange={(paused) => setPref({ paused })} />
          </div>
        </section>

        <section className="card stack" aria-labelledby="nafs-guess">
          <h2 id="nafs-guess" className="t-h3">{l({ ar: 'ما نخمّنه الآن', en: 'What we are guessing' })}</h2>
          {guesses.length === 0 ? (
            <p className="t-small muted">{l({ ar: 'لا شيء بعد. لا نخمّن قبل أن تكفي اختياراتك.', en: 'Nothing yet. We do not guess until your choices say enough.' })}</p>
          ) : (
            <ul className="nafs-list" data-testid="nafs-guesses">
              {guesses.map((g) => (
                <li key={g.facet}>
                  <div>
                    <strong>{g.direction === 'more' ? l({ ar: 'نقترح أكثر: ', en: 'Suggest more: ' }) : l({ ar: 'نقترح أقل: ', en: 'Suggest less: ' })}{l(facetName(g.facet))}</strong>
                    <span className="t-small muted">{l(sureness(g.confidence - 0.15))} · {l({ ar: `من ${num(g.items)} اختيارات، آخرها ${date(g.lastAt)}. ينتهي ${date(g.lastAt + days * DAY)} إن لم يتجدد.`, en: `from ${g.items} things you chose, last on ${date(g.lastAt)}. Expires ${date(g.lastAt + days * DAY)} unless renewed.` })}</span>
                  </div>
                  <div className="nafs-note__answers">
                    <button type="button" onClick={() => pin(g.facet, g.direction === 'more' ? 1 : -1)}>{l({ ar: 'صحيح', en: 'That’s right' })}</button>
                    <button type="button" onClick={() => pin(g.facet, 0)}>{l({ ar: 'غير صحيح', en: 'Not true' })}</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card stack" aria-labelledby="nafs-pins">
          <div>
            <h2 id="nafs-pins" className="t-h3">{l({ ar: 'قراراتك أنت', en: 'What you decide' })}</h2>
            <p className="t-small muted">{l({ ar: 'تسبق أي تخمين. «أقل» يضع الشيء في آخر الاقتراحات ولا يخفيه من المكتبة.', en: 'These come before any guess. “Less” puts something last in suggestions; it stays in the library.' })}</p>
          </div>
          {GROUPS.map((g) => (
            <details key={g.prefix}>
              <summary>{l(g.title)}</summary>
              <div className="stack">
                {FACETS.filter((f) => f.startsWith(g.prefix)).map((f: Facet) => (
                  <div key={f} className="pref-row nafs-pin">
                    <span>{l(facetName(f))}</span>
                    <Segmented label={l(facetName(f))} value={prefs.pins[f] === undefined ? 'auto' : String(prefs.pins[f])} onChange={(v) => pin(f, v === 'auto' ? undefined : (Number(v) as Pin))} options={[
                      { value: '-1', label: l({ ar: 'أقل', en: 'Less' }) },
                      { value: 'auto', label: l({ ar: 'تلقائي', en: 'Auto' }) },
                      { value: '0', label: l({ ar: 'لا تخمّن', en: 'Don’t guess' }) },
                      { value: '1', label: l({ ar: 'أكثر', en: 'More' }) },
                    ]} />
                  </div>
                ))}
              </div>
            </details>
          ))}
          <div className="pref-row nafs-pin">
            <span>{l({ ar: 'الوقت المتاح لي عادةً', en: 'Time I usually have' })}</span>
            <Segmented label={l({ ar: 'الوقت المتاح لي عادةً', en: 'Time I usually have' })} value={String(prefs.minutes ?? 'any')} onChange={(v) => setPref({ minutes: v === 'any' ? null : Number(v) })} options={[{ value: 'any', label: l({ ar: 'أي وقت', en: 'Any' }) }, ...[5, 10, 20].map((n) => ({ value: String(n), label: t('time.min', { n }) }))]} />
          </div>
          <div className="pref-row nafs-pin">
            <span>{l({ ar: 'عدد الاقتراحات', en: 'How many suggestions' })}</span>
            <Segmented label={l({ ar: 'عدد الاقتراحات', en: 'How many suggestions' })} value={prefs.density} onChange={(v) => setPref({ density: v as typeof prefs.density })} options={[{ value: 'auto', label: l({ ar: 'تلقائي', en: 'Auto' }) }, { value: 'calm', label: l({ ar: 'قليل', en: 'Few' }) }, { value: 'full', label: l({ ar: 'أكثر', en: 'More' }) }]} />
          </div>
        </section>

        <section className="card stack" aria-labelledby="nafs-history">
          <div className="pref-row">
            <h2 id="nafs-history" className="t-h3">{l({ ar: 'ما تعلّمنا منه', en: 'What this is based on' })} ({num(events.length)})</h2>
            <Button size="sm" variant="ghost" icon="trash" disabled={!events.length} onClick={() => void forgetAll()}>{l({ ar: 'احذف الكل', en: 'Delete all' })}</Button>
          </div>
          {events.length > 0 && (
            <details>
              <summary>{l({ ar: 'اعرض القائمة', en: 'Show the list' })}</summary>
              <ul className="nafs-list" data-testid="nafs-events">
                {[...events].reverse().map((e) => {
                  const name = titles.get(e.item);
                  const title = name ? l(name) : e.item;
                  return (
                    <li key={e.id}>
                      <div><strong>{title}</strong><span className="t-small muted">{l(EVENT_WORDS[e.kind])} · {date(e.at)}</span></div>
                      <div className="nafs-note__answers"><button type="button" aria-label={l({ ar: `احذف: ${title}`, en: `Delete: ${title}` })} onClick={() => forgetEvent(e.id)}>{l({ ar: 'احذف', en: 'Delete' })}</button></div>
                    </li>
                  );
                })}
              </ul>
            </details>
          )}
        </section>

        <section className="card stack" aria-labelledby="nafs-how">
          <h2 id="nafs-how" className="t-h3">{l({ ar: 'كيف يعمل', en: 'How it works' })}</h2>
          <p className="t-small" data-testid="nafs-engine">
            {engine === 'learned'
              ? l({ ar: 'الترتيب الآن: مسارك واهتماماتك، مع ما تعلّمناه من اختياراتك.', en: 'The order right now: your path and interests, adjusted by what your choices taught us.' })
              : l({ ar: 'الترتيب الآن: مسارك واهتماماتك المعلنة فقط.', en: 'The order right now: only your declared path and interests.' })}
          </p>
          <p className="t-small muted">{l({ ar: 'تُحسب الاقتراحات على جهازك، بلا ذكاء اصطناعي خارجي. لا تغيّر النصوص الدينية ولا مراجعتها ولا ما يُسمح به لعمرك.', en: 'Suggestions are worked out on your device, with no outside AI. They never change religious texts, their review, or what your age allows.' })}</p>
          {usage.runs > 0 && <p className="t-small muted">{l({ ar: `الوقت المستغرق على هذا الجهاز: ${num(usage.p95)} مللي ثانية.`, en: `Time it takes on this device: ${usage.p95.toFixed(1)} ms.` })}{usage.paused && l({ ar: ' متوقف قليلًا لأن الجهاز مشغول.', en: ' Resting for a moment because the device is busy.' })}</p>}
        </section>
      </div>
    </Page>
  );
}
