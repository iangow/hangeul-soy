import test from 'node:test';
import assert from 'node:assert/strict';
import {selectPool} from '../docs/game.js';
import {csv, newStudy, pairList, syllables, saveRating, listeningRows} from '../docs/review/data.js';
import {koreanVoices, listeningDeck, listeningQuestion, soundKey} from '../docs/review/listening.js';

const pool = selectPool('common').filter(s => syllables.includes(s.glyph));
const deck = listeningDeck(pool);
const sorted = text => [...text].sort().join('');

test('Korean voice list prefers Google, then local options and excludes other languages', () => {
  const yuna = {name:'Yuna', lang:'ko-KR', localService:true};
  const google = {name:'Google 한국의', lang:'ko_KR', localService:false};
  const other = {name:'Other', lang:'ko', localService:false};
  assert.deepEqual(koreanVoices([other,yuna,google,{...google,lang:'en-US'}]),[google,yuna,other]);
  assert.deepEqual(koreanVoices([other,yuna]),[yuna,other]);
  assert.deepEqual(koreanVoices([]),[]);
});

test('a good but synthetic pronunciation is independent of correct identification and earlier voice ratings', () => {
  const study = newStudy();
  const {target, pair} = study.trials[0];
  const original = {voice:{name:'One',lang:'ko-KR',local:true},heard:target,quality:'odd',plays:1};
  study.listening[0] = original;
  const rating = {voice:{name:'Two',lang:'ko-KR',local:false},heard:pair.replace(target,''),
    pronunciation:'good',voiceSound:'clearly_synthetic',plays:2};
  saveRating(study,0,rating);
  const [columns,second,first] = listeningRows(JSON.parse(JSON.stringify(study)));
  const column = name => columns.indexOf(name);
  assert.equal(second[column('pronunciation')],'good');
  assert.equal(second[column('voice_sound')],'clearly_synthetic');
  assert.equal(second[column('match')],0);
  assert.equal(second[column('quality')],undefined);
  assert.equal(first[column('quality')],'odd');
  assert.equal(first[column('match')],1);
  assert.equal(first[column('pronunciation')],undefined);
  assert.equal(first[column('voice_sound')],undefined);
  saveRating(study,0,{...rating,voiceSound:null,heard:'unclear'});
  assert.equal(listeningRows(study).length,3);
  assert.equal(listeningRows(study)[1][column('match')],'');
  assert.equal(listeningRows(study)[1][column('voice_sound')],null);
  saveRating(study,0,{...original,heard:'other'});
  assert.equal(listeningRows(study).length,3);
  assert.equal(listeningRows(study)[1][column('voice')],'One');
  assert.equal(listeningRows(study)[2][column('voice')],'Two');
});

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
