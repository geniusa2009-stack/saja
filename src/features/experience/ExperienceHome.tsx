import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Page } from '@/app/Page';
import { useI18n } from '@/i18n';
import { useProfile } from '@/store/profile';
import { HOME_CATALOG } from './catalogCore';
import { CATEGORIES, eligible, effectivePurpose, recommendationScore, varied } from './experienceModel';
import type { Candidate } from '@/domain/nafs/types';
import { useNafs } from '@/store/nafs';
import { lightDevice, tell, useOrder } from '@/features/nafs/suggest';
import { SuggestionNote } from '@/features/nafs/SuggestionNote';
import { ResumeQuest } from '@/features/nafs/ResumeQuest';
import { ContentTrustMark } from './ContentTrustMark';
import { displayFor, useExperience } from './experienceStore';
import './experience.css';

const TITLES = {
  child: { ar: 'عالمك مليان اكتشافات', en: 'A world to discover' },
  exploring: { ar: 'اكتشف الإسلام بطريقتك', en: 'Explore Islam your way' },
  'new-muslim': { ar: 'خطوتك التالية، براحتك', en: 'Your next step, at your pace' },
  'learn-more': { ar: 'معرفة أعمق، على اختيارك', en: 'Deeper knowledge, your choice' },
} as const;

const PATH_GUIDANCE = {
  child: {
    title: { ar: 'ابدأ بالمغامرة المناسبة ليك', en: 'Start with your own adventure' },
    note: { ar: 'ألعاب وحكايات وأنشطة قصيرة، مع استمرار ضوابط العمر وولي الأمر.', en: 'Short adventures and activities, with age and guardian protections kept in place.' },
    link: '/catalog?category=world',
  },
  exploring: {
    title: { ar: 'اكتشف بهدوء ومن غير افتراضات', en: 'Explore at your own pace' },
    note: { ar: 'ابدأ بالأسئلة والتاريخ والمفاهيم، واختار مستوى الشرح بنفسك.', en: 'Start with questions and foundations, and choose the depth you prefer.' },
    link: '/catalog?category=faith',
  },
  'new-muslim': {
    title: { ar: 'خطوات واضحة من الأساسيات', en: 'A gentle path through the foundations' },
    note: { ar: 'تعلّم العبادات والمعاني خطوة بخطوة، من غير اختبار أو ضغط.', en: 'Build understanding one step at a time, without tests or pressure.' },
    link: '/catalog?category=worship',
  },
  'learn-more': {
    title: { ar: 'تعمّق في المصادر والمعاني', en: 'Go deeper into sources and meaning' },
    note: { ar: 'القرآن والحديث ومسارات البحث، مع إظهار حالة مراجعة كل مادة.', en: 'Qur’an, hadith and deeper study, with visible review information.' },
    link: '/catalog?category=quran',
  },
} as const;

export default function ExperienceHome() {
  const profile = useProfile((s) => s.profile)!;
  const stored = useExperience((s) => s.byTraveller);
  const display = displayFor(profile, stored);
  const { l, locale } = useI18n();
  const track = effectivePurpose(profile);
  const { showStories, showWorld, showAdvanced } = display;
  const pool = useMemo(() => {
    const items = eligible(HOME_CATALOG, profile, { showStories, showWorld, showAdvanced });
    return { items: new Map(items.map((i) => [i.id, i])), candidates: items.map((i): Candidate => ({ id: i.id, topics: i.topics, format: i.format, modality: i.modality, difficulty: i.difficulty, minutes: i.minutes, prior: recommendationScore(i, profile) })) };
  }, [profile, showStories, showWorld, showAdvanced]);
  const ordered = useOrder(pool.candidates);
  const density = useNafs((s) => s.prefs.density);
  const calm = density === 'calm' || (density === 'auto' && lightDevice());
  const picks = varied(ordered.ranked.map((r) => pool.items.get(r.id)!), density === 'full' ? 9 : calm ? 3 : 6);
  const learned = ordered.engine === 'learned';
  const shown = picks.map((item) => ({ item, rank: ordered.ranked.find((r) => r.id === item.id)!, c: pool.candidates.find((c) => c.id === item.id)! }));
  const guide = PATH_GUIDANCE[track];
  const welcome = locale === 'ar' ? `أهلًا، ${profile.name}` : `Welcome, ${profile.name}`;
  return <Page wide eyebrow="SAJA · YOUR JOURNEY" title={welcome} sub={l({ ar: 'الصفحة دي مبنية على اختياراتك، مش على افتراضات عن معتقدك أو مستواك.', en: 'Built from your choices, not assumptions about your beliefs or knowledge.' })}>
    <div className="exph">
      <section className="exph-hero" aria-labelledby="exph-hero-heading">
        <div>
          <span className="exph-eyebrow">✦ SAJA</span>
          <h2 id="exph-hero-heading">{l(TITLES[track])}</h2>
          <p>{l({ ar: 'تابع موضوعًا يهمك، أو افتح المكتبة الكاملة. القصص والمغامرات اختيارية دائمًا.', en: 'Continue with something that interests you, or browse the full library. Stories and adventures are always optional.' })}</p>
          <div className="exph-actions">
            <Link to="/catalog" className="exph-primary">{l({ ar: 'تصفح كل المحتوى', en: 'Browse all content' })}</Link>
            <Link to="/profile#experience" className="exph-secondary">{l({ ar: 'تخصيص تجربتي', en: 'Personalise my experience' })}</Link>
          </div>
        </div>
        <span className="exph-orbit" aria-hidden="true">✦</span>
      </section>

      <ResumeQuest />

      <section className="exph-guidance" aria-labelledby="exph-guide-heading">
        <div>
          <span className="exph-eyebrow">{l({ ar: 'المسار اللي اخترته', en: 'YOUR CHOSEN PATH' })}</span>
          <h2 id="exph-guide-heading">{l(guide.title)}</h2>
          <p>{l(guide.note)}</p>
        </div>
        <Link to={guide.link} className="exph-guide-link">{l({ ar: 'ابدأ من هنا', en: 'Start here' })}</Link>
      </section>
      <section aria-labelledby="exph-picks-heading">
        <div className="exph-heading"><h2 id="exph-picks-heading">{l({ ar: 'مقترح ليك', en: 'Chosen for your interests' })}</h2><Link to="/profile/suggestions">{l({ ar: 'كيف نختار لك؟', en: 'How we choose' })}</Link></div>
        <div className="exph-grid">
          {shown.map(({ item, rank, c }) => <div key={item.id} className="exph-pick"><Link to={item.href} className="exph-card" onClick={() => tell('accepted', c, rank, shown.filter((x) => x.item.id !== item.id).map((x) => ({ c: x.c, z: x.rank.z })), learned)}>
            <small>{l(CATEGORIES.find((cat) => cat.id === item.category)!.label)} · {item.format === 'story' ? l({ ar: 'قصة خيالية', en: 'Fictional story' }) : item.format === 'mission' ? l({ ar: 'تجربة', en: 'Activity' }) : l({ ar: 'قراءة ومعرفة', en: 'Study & learning' })}</small>
            <strong>{l(item.title)}</strong>
            <span>{l(item.summary)}</span>
            <ContentTrustMark status={item.status} />
          </Link><SuggestionNote title={l(item.title)} candidate={c} rank={rank} learned={learned} /></div>)}
        </div>
      </section>

      <section aria-labelledby="exph-sections-heading">
        <div className="exph-heading"><h2 id="exph-sections-heading">{l({ ar: 'المحتوى حسب الموضوع', en: 'Explore by subject' })}</h2></div>
        <nav className="exph-categories" aria-label={l({ ar: 'أقسام المحتوى', en: 'Content categories' })}>
          {CATEGORIES.filter((category) => category.id !== 'world' || display.showWorld || display.showStories).map((cat) => <Link key={cat.id} to={`/catalog?category=${cat.id}`}>{l(cat.label)}<span aria-hidden>↗</span></Link>)}
        </nav>
      </section>

      {(display.showWorld || display.showStories) && <section className="exph-extra" aria-label={l({ ar: 'التجارب التفاعلية', en: 'Interactive experiences' })}>
        <div><h2>{l({ ar: 'اكتشف بالتجربة', en: 'Learn by experiencing' })}</h2><p>{l({ ar: 'عالم القرية والحكايات مش شرط لرحلتك؛ افتحهم وقت ما تحب.', en: 'World exploration and stories are optional — visit whenever you like.' })}</p></div>
        <div className="exph-actions">{display.showWorld && <Link className="exph-secondary" to="/">{l({ ar: 'دخول العالم', en: 'Enter the world' })}</Link>}{display.showStories && <Link className="exph-secondary" to="/stories">{l({ ar: 'الحكايات', en: 'Stories' })}</Link>}</div>
      </section>}
    </div>
  </Page>;
}
