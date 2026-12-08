// Языки интерфейса — все 54 локали Chrome Web Store. Русский и английский встроены в i18n.ts, остальные словари —
// src/viewer/locales/<код>.json, грузятся по требованию (отдельный чанк на язык).

export const LANGS = [
  'ar', 'am', 'bg', 'bn', 'ca', 'cs', 'da', 'de', 'el', 'en', 'en_GB', 'en_US', 'es', 'es_419', 'et', 'fa', 'fi', 'fil',
  'fr', 'gu', 'he', 'hi', 'hr', 'hu', 'id', 'it', 'ja', 'kn', 'ko', 'lt', 'lv', 'ml', 'mr', 'ms', 'nl', 'no', 'pl',
  'pt_BR', 'pt_PT', 'ro', 'ru', 'sk', 'sl', 'sr', 'sv', 'sw', 'ta', 'te', 'th', 'tr', 'uk', 'vi', 'zh_CN', 'zh_TW',
] as const;
export type Lang = (typeof LANGS)[number];

/** Название языка на нём самом — для списка выбора. */
export const LANG_NAMES: Record<Lang, string> = {
  ar: 'العربية', am: 'አማርኛ', bg: 'Български', bn: 'বাংলা', ca: 'Català', cs: 'Čeština', da: 'Dansk', de: 'Deutsch',
  el: 'Ελληνικά', en: 'English', en_GB: 'English (UK)', en_US: 'English (US)', es: 'Español', es_419: 'Español (Latinoamérica)',
  et: 'Eesti', fa: 'فارسی', fi: 'Suomi', fil: 'Filipino', fr: 'Français', gu: 'ગુજરાતી', he: 'עברית', hi: 'हिन्दी',
  hr: 'Hrvatski', hu: 'Magyar', id: 'Bahasa Indonesia', it: 'Italiano', ja: '日本語', kn: 'ಕನ್ನಡ', ko: '한국어',
  lt: 'Lietuvių', lv: 'Latviešu', ml: 'മലയാളം', mr: 'मराठी', ms: 'Bahasa Melayu', nl: 'Nederlands', no: 'Norsk (bokmål)',
  pl: 'Polski', pt_BR: 'Português (Brasil)', pt_PT: 'Português (Portugal)', ro: 'Română', ru: 'Русский', sk: 'Slovenčina',
  sl: 'Slovenščina', sr: 'Српски', sv: 'Svenska', sw: 'Kiswahili', ta: 'தமிழ்', te: 'తెలుగు', th: 'ไทย', tr: 'Türkçe',
  uk: 'Українська', vi: 'Tiếng Việt', zh_CN: '简体中文', zh_TW: '繁體中文',
};

export const RTL_LANGS: ReadonlySet<Lang> = new Set<Lang>(['ar', 'fa', 'he']);
export const isLang = (v: unknown): v is Lang => typeof v === 'string' && (LANGS as readonly string[]).includes(v);

/** BCP 47 для атрибута lang и форматирования чисел. */
export const bcp47 = (l: Lang): string => (l === 'no' ? 'nb' : l.replace('_', '-'));

const EN_GB = /^(gb|uk|ie|au|nz|za|in|sg|hk|mt)$/;
const ES_419 = /^(419|mx|ar|co|cl|pe|ve|ec|gt|cu|bo|do|hn|py|sv|ni|cr|pa|uy|pr|us)$/;

/** Язык браузера («de-AT», «zh-Hant-HK», «es-419», «iw») → язык интерфейса; незнакомые — английский. */
export function matchBrowserLang(raw: string | undefined | null): Lang {
  const parts = String(raw ?? '').trim().replace(/_/g, '-').toLowerCase().split('-').filter(Boolean);
  let base = parts[0] ?? 'en';
  base = ({ iw: 'he', in: 'id', tl: 'fil', nb: 'no', nn: 'no', be: 'ru' } as Record<string, string>)[base] ?? base;
  const rest = parts.slice(1);
  const region = rest.find((p) => /^([a-z]{2}|\d{3})$/.test(p)) ?? '';
  const script = rest.find((p) => /^[a-z]{4}$/.test(p)) ?? '';
  switch (base) {
    case 'en': return region === 'us' ? 'en_US' : EN_GB.test(region) ? 'en_GB' : 'en';
    case 'es': return !region || region === 'es' ? 'es' : ES_419.test(region) ? 'es_419' : 'es';
    case 'pt': return !region || region === 'br' ? 'pt_BR' : 'pt_PT';
    case 'zh': return script === 'hant' || /^(tw|hk|mo)$/.test(region) ? 'zh_TW' : 'zh_CN';
    default: return isLang(base) ? base : 'en';
  }
}
