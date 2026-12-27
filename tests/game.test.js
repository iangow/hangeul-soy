import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canStart, groupNames, matches, newScore, question, scoreAnswer, selectPool,
} from '../docs/game.js';

const all = selectPool('all');
const find = glyph => all[glyph.codePointAt(0) - 0xac00];

test('all three presets have distinct, valid syllables', () => {
  for (const [deck, count] of [['basic', 399], ['common', 2350], ['all', 11172]]) {
    const pool = selectPool(deck);
    assert.equal(pool.length, count);
    assert.equal(new Set(pool.map(item => item.glyph)).size, count);
    assert.ok(pool.every(item => /^[가-힣]$/.test(item.glyph)));
  }
  assert.ok(selectPool('basic').every(item => item.letters.length === 2));
  assert.equal(all[0].glyph, '가');
  assert.equal(all.at(-1).glyph, '힣');
});

test('the displayed reading works in typing mode for every syllable', () => {
  for (const item of all) {
    assert.match(item.reading, /^[a-z]+$/);
    assert.equal(matches(item, item.reading), true, item.glyph);
  }
});

test('isolated readings, silent initials, final consonants, and typing variations', () => {
  const examples = {
    가: 'ga', 한: 'han', 글: 'geul', 읽: 'ik', 앉: 'an', 끝: 'kkeut', 에: 'e',
    애: 'ae', 땅: 'ttang', 옷: 'ot', 꽃: 'kkot', 예: 'ye', 웨: 'we', 값: 'gap',
  };
  for (const [glyph, reading] of Object.entries(examples)) assert.equal(find(glyph).reading, reading);
  assert.ok(matches(find('한'), ' H aN '));
  assert.ok(matches(find('국'), 'gug'));
  assert.ok(!matches(find('한'), 'ha'));
  assert.ok(!matches(find('한'), 'hang'));
  assert.ok(!matches(find('아'), ' '));
});

test('empty, partial and combined letter groups filter both parts of final clusters', () => {
  const groups = ['Velar Consonants', 'Basic Vowels'];
  assert.equal(selectPool('all', []).length, 0);
  assert.equal(selectPool('common', ['Basic Vowels']).length, 0);
  assert.equal(selectPool('basic', groups).length, 12);
  assert.equal(selectPool('all', groups).length, 36);
  assert.equal(canStart(selectPool('basic', ['Velar Consonants', 'Basic Vowels +w'])), false);
  assert.ok(!selectPool('all', groups).includes(find('갃')));
  assert.ok(selectPool('all', [...groups, 'Sibilant Consonants']).includes(find('갃')));
  assert.ok(!selectPool('all', ['Tense/Doubled Consonants', 'Basic Vowels']).includes(find('깕')));
  assert.ok(selectPool('common', groups).every(item => selectPool('common').includes(item)));
});

function checkChoices(pool, stage, previous) {
  const { target, choices } = question(pool, stage, previous);
  assert.notEqual(target, previous);
  assert.ok(choices.includes(target));
  assert.equal(choices.length, 5);
  assert.equal(new Set(choices.map(item => item.reading)).size, 5);
  assert.ok(choices.every(item => pool.includes(item)));
  assert.deepEqual(choices.filter(item =>
    stage === 1 ? matches(target, item.reading) : matches(item, target.reading)), [target]);
  return target;
}

test('both directions use five distinct choices and avoid immediate repeats', () => {
  for (const deck of ['basic', 'common', 'all']) {
    const pool = selectPool(deck);
    for (const stage of [1, 2]) {
      let previous;
      for (let i = 0; i < 12; i++) previous = checkChoices(pool, stage, previous);
    }
    assert.deepEqual(question(pool, 3).choices, []);
  }
});

test('sparse selections cannot exhaust the supply of similar choices', () => {
  for (const deck of ['basic', 'common', 'all']) {
    for (const consonants of groupNames.slice(0, 6)) {
      for (const vowels of groupNames.slice(6)) {
        const pool = selectPool(deck, [consonants, vowels]);
        if (canStart(pool)) {
          checkChoices(pool, 1);
          checkChoices(pool, 2);
        }
      }
    }
  }
});

test('points floor at zero, mistakes reset streaks, and totals accumulate', () => {
  const score = newScore();
  for (const answer of [false, true, true, false, true]) scoreAnswer(score, answer);
  assert.deepEqual(score, { total: 5, correct: 3, points: 2, streak: 1, best: 2 });
});
