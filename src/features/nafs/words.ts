import type { L10n } from '@/domain/types';
import type { EventKind, Facet } from '@/domain/nafs/types';

const NAMES: Record<Facet, L10n> = {
  'topic:prayer': { ar: 'الصلاة', en: 'Prayer' },
  'topic:purification': { ar: 'الطهارة', en: 'Purification' },
  'topic:quran': { ar: 'القرآن', en: 'Qur’an' },
  'topic:character': { ar: 'الأخلاق', en: 'Character' },
  'topic:beliefs': { ar: 'المعاني والعقيدة', en: 'Beliefs' },
  'topic:terminology': { ar: 'الكلمات والمصطلحات', en: 'Everyday terms' },
  'topic:fasting': { ar: 'الصيام', en: 'Fasting' },
  'topic:history': { ar: 'التاريخ', en: 'History' },
  'format:study': { ar: 'قراءة ومعرفة', en: 'Reading' },
  'format:mission': { ar: 'مهمات', en: 'Missions' },
  'format:hadith': { ar: 'أحاديث', en: 'Hadith' },
  'format:activity': { ar: 'أنشطة', en: 'Activities' },
  'format:story': { ar: 'حكايات', en: 'Stories' },
  'format:world': { ar: 'استكشاف العالم', en: 'World exploration' },
  'format:tool': { ar: 'أدوات', en: 'Tools' },
  'style:hands-on': { ar: 'التجربة بنفسي', en: 'Trying it myself' },
  'style:visual': { ar: 'العرض والمشاهدة', en: 'Demonstrations' },
  'style:story': { ar: 'الشرح بقصة', en: 'Explained as a story' },
  'style:guided': { ar: 'خطوة بخطوة مع إرشاد', en: 'Step-by-step guidance' },
};
export const facetName = (f: Facet): L10n => NAMES[f];

/** Words, not decimals: a percentage would look more exact than a handful of choices can be. */
export const sureness = (p: number): L10n =>
  p >= 0.75 ? { ar: 'واثقون إلى حد كبير', en: 'fairly sure' } : p >= 0.6 ? { ar: 'نظن ذلك', en: 'we think so' } : { ar: 'لسنا متأكدين', en: 'not sure yet' };

export const EVENT_WORDS: Record<EventKind, L10n> = {
  accepted: { ar: 'فتحته', en: 'You opened it' },
  completed: { ar: 'أكملته', en: 'You finished it' },
  more: { ar: 'طلبت المزيد مثله', en: 'You asked for more like it' },
  less: { ar: 'طلبت أقل منه', en: 'You asked for less like it' },
  'not-now': { ar: 'ليس الآن', en: 'Not now' },
  helpful: { ar: 'كان مفيدًا', en: 'It helped' },
  'not-helpful': { ar: 'لم يكن مفيدًا', en: 'It did not help' },
  'too-easy': { ar: 'كان سهلًا جدًا', en: 'Too easy' },
  'just-right': { ar: 'كان مناسبًا', en: 'Just right' },
  'too-hard': { ar: 'كان صعبًا جدًا', en: 'Too hard' },
};
