import test from 'node:test';
import assert from 'node:assert/strict';
import {selectPool} from '../docs/game.js';
import {csv, newStudy, pairList, syllables} from '../docs/review/data.js';
import {listeningDeck, listeningQuestion, soundKey} from '../docs/review/listening.js';

const pool = selectPool('common').filter(s => syllables.includes(s.glyph));
const deck = listeningDeck(pool);
const sorted = text => [...text].sort().join('');

test('each candidate pair differs only in the initial consonant', () => {
  assert.equal(new Set(pairList.map(sorted)).size,43);
  assert.equal(pool.length,53);
  assert.equal(deck.pairs.size,syllables.length);
  for (const pair of pairList) {
    const [a,b] = [...pair].map(g => pool.find(s => s.glyph === g));
    assert.notEqual(a.letters[0],b.letters[0]);
    assert.deepEqual(a.letters.slice(1),b.letters.slice(1));
    assert.ok(deck.pairs.get(a).includes(b) && deck.pairs.get(b).includes(a));
  }
});

test('each block covers every pair, with opposite targets across blocks', () => {
  const {trials,pairs} = newStudy();
  assert.deepEqual(new Set(pairs),new Set(pairList));
  assert.equal(trials.length,2 * pairs.length);
  for (const trial of trials) assert.equal(sorted(trial.options),sorted(trial.pair));
  for (const pair of pairs) {
    const targets = [0,1].map(block => trials.slice(block*pairs.length,(block+1)*pairs.length)
      .find(t => t.pair === pair).target);
    assert.equal(sorted(targets),sorted(pair));
  }
});

test('listening practice has one matching choice and uses only candidate pairs for minimal pairs', () => {
  let previous;
  for (const [stage,n] of [[1,3],[2,4],[3,2]]) {
    for (let i=0; i<100; i++) {
      const {target,choices} = listeningQuestion(deck,stage,previous);
      assert.notEqual(target,previous);
      assert.ok(choices.includes(target));
      assert.equal(choices.length,n);
      assert.equal(new Set(choices.map(soundKey)).size,n);
      if (stage === 3) assert.ok(deck.pairs.get(choices[0]).includes(choices[1]));
      previous = target;
    }
  }
});

test('CSV preserves Korean, quotes comments and escapes spreadsheet formulas', () => {
  assert.equal(csv([['가','"안녕", 가','=1+1']]),'\uFEFF"가","""안녕"", 가","\'=1+1"\r\n');
});
