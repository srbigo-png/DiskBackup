'use strict';
// Interface languages. Each file in locales/ adds one language to I18N.
// The language follows Windows (navigator.languages); Hebrew and Arabic are right-to-left.
// Strings that need numbers are functions; they use N() (number), B() (size) and pl() (plural form),
// which renderer.js defines.

window.I18N = {};
window.LANGS = ['he', 'en', 'es', 'fr', 'de', 'ru', 'ar', 'pt', 'zh', 'ja', 'it', 'ko'];

// Plural form for the current language, e.g. pl(n, { one: 'file', other: 'files' }).
// Russian and Arabic also use few / many / two / zero; a missing form falls back to other.
function pl(n, forms) {
  const r = window.PLURAL ? window.PLURAL.select(n) : 'other';
  return forms[r] ?? forms.other;
}
