// guesses what a copied snippet is, so each card can wear a label.
// Order matters: a link is checked before code, since "?a=1;b=2" contains a ";".
// ponytail: a few simple rules, not a parser. Misses e.g. a one-word shell command;
// add rules (or a real language detector) if the guesses annoy you.
const LINK = /^https?:\/\/\S+$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CODE = /[{};]|=>|^\s{2,}\S|^(def|function|const|import|class)\s|^(git|npm|npx|pip|python3?|cd|ls|curl|sudo|brew)\s/m;

export function detectKind(text) {
  const t = text.trim();
  if (LINK.test(t)) return 'Link';
  if (EMAIL.test(t)) return 'Email';
  if (CODE.test(t)) return 'Code';
  return 'Text';
}
