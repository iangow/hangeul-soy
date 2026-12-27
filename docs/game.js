import {
  availableLetterSets, koreanStandard, first, last,
  initialConsonants, vowels, finalConsonants, romanizations,
} from './hangeul.js';

export const groupNames = Object.keys(availableLetterSets);
export const goal = 20;
export const minimum = 10;
export const stages = [
  'Choose the romanization',
  'Choose the matching syllable',
  'Type the romanization',
];

// Use stand-alone jamo for the letter picker. A final cluster is available
// only if both consonants are included, e.g. ㄺ needs both ㄹ and ㄱ.
const endings = ' ㄱ ㄲ ㄱㅅ ㄴ ㄴㅈ ㄴㅎ ㄷ ㄹ ㄹㄱ ㄹㅁ ㄹㅂ ㄹㅅ ㄹㅌ ㄹㅍ ㄹㅎ ㅁ ㅂ ㅂㅅ ㅅ ㅆ ㅇ ㅈ ㅊ ㅋ ㅌ ㅍ ㅎ'.split(' ');
const symbols = new Map([
  ...initialConsonants.map((letter, i) => [letter, 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'[i]]),
  ...vowels.map((letter, i) => [letter, String.fromCodePoint(0x314f + i)]),
  ...finalConsonants.map((letter, i) => [letter, endings[i]]),
]);

export function describe(letter) {
  return symbols.get(letter);
}

function makeSyllable(glyph) {
  const letters = [...glyph.normalize('NFD')];
  const reading = letters.map(letter => romanizations[letter][0]).join('');
  return { glyph, letters, reading };
}

const firstCodePoint = parseInt(first, 16);
const all = Array.from({ length: parseInt(last, 16) - firstCodePoint + 1 }, (_, i) =>
  makeSyllable(String.fromCodePoint(firstCodePoint + i)));
const decks = {
  basic: all.filter(item => item.letters.length === 2),
  common: koreanStandard.map(hex => all[parseInt(hex, 16) - firstCodePoint]),
  all,
};

export function selectPool(deck, selected = groupNames) {
  if (groupNames.every(name => selected.includes(name))) return decks[deck];
  const allowed = new Set(selected.flatMap(name => availableLetterSets[name].allowedLetters.map(describe)));
  return decks[deck].filter(({ letters }) =>
    letters.every(letter => [...describe(letter)].every(part => allowed.has(part))));
}

export function canStart(pool) {
  return pool.length >= minimum && new Set(pool.map(item => item.reading)).size >= 5;
}

export function matches(syllable, answer) {
  const text = answer.toLowerCase().replace(/\s/g, '');
  function matchFrom(index, rest) {
    if (index === syllable.letters.length) return rest === '';
    return romanizations[syllable.letters[index]].some(part =>
      rest.startsWith(part) && matchFrom(index + 1, rest.slice(part.length)));
  }
  return matchFrom(0, text);
}

function shuffle(items) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

export function question(pool, stage, previous) {
  // Draw without immediately repeating the last question.
  const lastIndex = pool.indexOf(previous);
  let index = Math.floor(Math.random() * (pool.length - (lastIndex >= 0 ? 1 : 0)));
  if (lastIndex >= 0 && index >= lastIndex) index++;
  const target = pool[index];
  if (stage === 3) return { target, choices: [] };

  // Prefer options that differ in just one letter. If a filtered set has few
  // near matches, sample the rest of the set instead of retrying indefinitely.
  const near = [];
  const other = [];
  for (const candidate of pool) {
    const { letters } = candidate;
    if (candidate.reading === target.reading) continue;
    const similar = letters.length === target.letters.length &&
      letters.filter((letter, i) => target.letters[i] !== letter).length === 1;
    (similar ? near : other).push(candidate);
  }

  const choices = [target];
  const seen = new Set([target.reading]);
  for (const group of [near, other]) {
    for (const candidate of shuffle(group)) {
      if (seen.has(candidate.reading)) continue;
      if (stage === 1 ? matches(target, candidate.reading) : matches(candidate, target.reading)) continue;
      seen.add(candidate.reading);
      choices.push(candidate);
      if (choices.length === 5) break;
    }
    if (choices.length === 5) break;
  }
  return { target, choices: shuffle(choices) };
}

export function newScore() {
  return { points: 0, total: 0, correct: 0, streak: 0, best: 0 };
}

export function scoreAnswer(score, right) {
  score.total++;
  score.points = Math.max(0, score.points + (right ? 1 : -1));
  if (right) score.correct++;
  score.streak = right ? score.streak + 1 : 0;
  score.best = Math.max(score.best, score.streak);
}
