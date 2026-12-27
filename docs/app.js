import {
  availableLetterSets, initialConsonants, vowels, finalConsonants, romanizations, LetterSetCategory,
} from './hangeul.js';
import {
  stages, groupNames, minimum, selectPool, canStart, describe, matches, question,
  newScore, scoreAnswer, goal,
} from './game.js';

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const number = n => n.toLocaleString('en-US');
const accuracy = score => score.total ? Math.round(100 * score.correct / score.total) + '%' : '—';
const storageKey = 'hangeul.soy.v2';
const deck = () => $('input[name=deck]:checked').value;
const single = () => $('input[name=mode]:checked').value === 'single';

let selected = groupNames;
let pool;
let session;
let nextTimer;
let canSave = true;
const totals = newScore();

function restore() {
  try {
    const data = JSON.parse(localStorage.getItem(storageKey));
    if (!data) return;
    for (const input of $$('input[type=radio]')) {
      if (data[input.name] === input.value) input.checked = true;
    }
    if (Array.isArray(data.groups)) {
      const known = groupNames.filter(name => data.groups.includes(name));
      if (known.length) selected = known;
    }
    const { total, correct, best } = data;
    if ([total, correct, best].every(n => Number.isSafeInteger(n) && n >= 0) &&
        best <= correct && correct <= total) Object.assign(totals, { total, correct, best });
  } catch {
    // Missing or corrupt storage must never prevent a quiz.
  }
}

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify({
      groups: selected, deck: deck(), mode: single() ? 'single' : 'all',
      stage: $('input[name=stage]:checked').value,
      total: totals.total, correct: totals.correct, best: totals.best,
    }));
  } catch {
    canSave = false;
  }
}

function updateSetup() {
  pool = selectPool(deck(), selected);
  $('.stages').classList.toggle('single', single());
  for (const input of $$('input[name=stage]')) input.disabled = !single();
  $('#custom-count').textContent = selected.length < groupNames.length ? number(pool.length) + ' selected' : '';
  $('#start').disabled = !canStart(pool);
  $('#warning').hidden = !$('#start').disabled;
  $('#warning').textContent = 'Choose more letter groups or a larger syllable set to get at least ' + minimum + ' syllables.';
  save();
}

function buildGroups() {
  for (const category of Object.values(LetterSetCategory)) {
    const section = document.createElement('section');
    section.innerHTML = '<div class="group-title"><h3></h3><button></button></div>';
    section.querySelector('h3').textContent = category;
    section.querySelector('button').onclick = () => {
      const inputs = [...section.querySelectorAll('input')];
      const all = inputs.every(input => input.checked);
      for (const input of inputs) input.checked = !all;
      updateGroups();
    };
    for (const [name, group] of Object.entries(availableLetterSets)) {
      if (group.category !== category) continue;
      const label = document.createElement('label');
      label.className = 'group';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.value = name;
      const letters = document.createElement('b');
      letters.lang = 'ko';
      letters.textContent = group.allowedLetters.map(describe).join(' ');
      const title = name.replace(' Consonants', '').replace('Tense/Doubled', 'Doubled')
        .replace('Basic Vowels', 'Basic');
      label.append(input, title, letters);
      section.append(label);
    }
    $('#groups').append(section);
  }
}

const checkedGroups = () => $$('#groups input:checked').map(input => input.value);

function updateGroups() {
  const proposed = selectPool(deck(), checkedGroups());
  const valid = canStart(proposed);
  $('#pool-size').textContent = number(proposed.length) + ' syllables' + (valid ? '' : ' · Select at least ' + minimum);
  $('#apply').disabled = !valid;
  for (const section of $$('#groups section')) {
    const all = !section.querySelector('input:not(:checked)');
    const button = section.querySelector('button');
    button.textContent = all ? 'Clear' : 'Select all';
    button.setAttribute('aria-label', button.textContent + ' ' + section.querySelector('h3').textContent);
  }
}

$('#groups').onchange = updateGroups;
$('#reset').onclick = () => {
  for (const input of $$('#groups input')) input.checked = true;
  updateGroups();
};
$('#apply').onclick = () => {
  selected = checkedGroups();
  updateSetup();
  $('#letters').close();
};

function buildGuide() {
  for (const [title, letters] of [
    ['Initial consonants', initialConsonants], ['Vowels', vowels], ['Final consonants', finalConsonants.slice(1)],
  ]) {
    const heading = document.createElement('h3');
    heading.textContent = title;
    const row = document.createElement('div');
    for (const letter of letters) {
      const pair = document.createElement('span');
      const symbol = document.createElement('b');
      symbol.lang = 'ko';
      symbol.textContent = describe(letter);
      pair.append(symbol, romanizations[letter][0] || 'silent');
      row.append(pair);
    }
    $('#guide').append(heading, row);
  }
}

for (const button of $$('[data-open]')) {
  button.onclick = () => {
    const dialog = document.getElementById(button.dataset.open);
    if (dialog.id === 'letters') {
      for (const input of $$('#groups input')) input.checked = selected.includes(input.value);
      updateGroups();
    } else if (dialog.id === 'history') {
      $('#total').textContent = number(totals.total);
      $('#correct').textContent = number(totals.correct);
      $('#accuracy').textContent = accuracy(totals);
      $('#best').textContent = number(totals.best);
      $('#storage-note').textContent = canSave ? 'Your stats are saved in this browser.' :
        'Storage is unavailable. Your stats will reset when you reload.';
    }
    dialog.showModal();
    dialog.querySelector('.scroll').scrollTop = 0;
  };
}
for (const button of $$('[data-close]')) button.onclick = () => button.closest('dialog').close();
for (const dialog of $$('dialog')) {
  dialog.onclick = event => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right ||
        event.clientY < box.top || event.clientY > box.bottom) dialog.close();
  };
}

function screen(id) {
  clearTimeout(nextTimer);
  for (const section of $$('main > section')) section.hidden = section.id !== id;
  $('footer').hidden = id !== 'setup';
  window.scrollTo(0, 0);
}

function start(stage, locked) {
  session = { stage, locked, score: newScore(), current: null };
  totals.streak = 0;
  screen('quiz');
  ask();
}

function renderScore() {
  const { score, stage, locked } = session;
  $('#stage-label').textContent = 'Stage ' + stage + (locked ? ' · Practice' : ' of 3');
  $('#score').textContent = locked ? score.correct + ' correct' : score.points + ' / ' + goal;
  $('progress').hidden = locked;
  $('progress').max = goal;
  $('progress').value = Math.min(score.points, goal);
}

function ask() {
  const { stage, current } = session;
  session.current = question(pool, stage, current?.target);
  session.answered = false;
  const { target, choices } = session.current;
  renderScore();
  $('#prompt').textContent = stages[stage - 1];
  $('#syllable').lang = stage === 2 ? 'en' : 'ko';
  $('#syllable').textContent = stage === 2 ? target.reading : target.glyph;
  $('#result').textContent = '';
  $('#result').className = '';
  $('#next').hidden = true;
  $('#choices').hidden = stage === 3;
  $('#typing').hidden = stage !== 3;
  $('#choices').replaceChildren();
  if (stage === 3) {
    $('#answer').value = '';
    $('#answer').readOnly = false;
    $('#typing button').disabled = false;
    $('#answer').focus();
    return;
  }
  choices.forEach((option, index) => {
    const button = document.createElement('button');
    button.className = 'outlined';
    button.lang = stage === 1 ? 'en' : 'ko';
    button.textContent = stage === 1 ? option.reading : option.glyph;
    button.setAttribute('aria-keyshortcuts', String(index + 1));
    button.onclick = () => mark(option === target, index);
    $('#choices').append(button);
  });
  $('#syllable').focus({ preventScroll: true });
}

function mark(right, index) {
  if (session.answered) return;
  session.answered = true;
  const { current, score } = session;
  scoreAnswer(score, right);
  scoreAnswer(totals, right);
  save();
  renderScore();

  const { target, choices } = current;
  $$('#choices button').forEach((button, i) => {
    button.disabled = true;
    if (choices[i] === target) button.classList.add('correct');
    else if (i === index) button.classList.add('wrong');
  });
  $('#answer').readOnly = true;
  $('#typing button').disabled = true;
  $('#result').className = right ? 'correct' : 'wrong';
  $('#result').textContent = (right ? 'Correct!  ' : 'Not quite.  ') + target.glyph + ' = ' + target.reading;
  if (right) {
    nextTimer = setTimeout(advance, 650);
  } else {
    $('#next').hidden = false;
    $('#next').focus({ preventScroll: true });
  }
}

function advance() {
  const { stage, score, locked } = session;
  if (!locked && score.points >= goal) {
    if (stage === 3) return finish(true);
    session.stage++;
    score.points = 0;
  }
  ask();
}

function setup() {
  session = null;
  screen('setup');
  $('#title').focus({ preventScroll: true });
}

function finish(completed) {
  const { score, stage, locked } = session;
  if (!score.total) return setup();
  screen('summary');
  $('#summary h1').textContent = completed ? 'All stages complete!' : 'Practice recap';
  $('#summary p').textContent = score.correct + ' of ' + score.total + ' correct · ' +
    accuracy(score) + ' accuracy · Best streak of ' + score.best;
  $('#continue').textContent = completed ? 'Keep typing' : 'Play again';
  $('#continue').onclick = () => completed ? start(3, true) : start(locked ? stage : 1, locked);
  $('#summary h1').focus({ preventScroll: true });
}

$('#start').onclick = () => start(single() ? Number($('input[name=stage]:checked').value) : 1, single());
$('#leave').onclick = () => finish(false);
$('#menu').onclick = setup;
$('#next').onclick = advance;
$('#typing').onsubmit = event => {
  event.preventDefault();
  const answer = $('#answer').value.trim();
  if (answer) mark(matches(session.current.target, answer));
};
document.addEventListener('keydown', event => {
  if ($('#quiz').hidden || $('dialog[open]') || event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
  if (!session.answered && session.stage !== 3 && /^[1-5]$/.test(event.key)) {
    $('#choices').children[Number(event.key) - 1]?.click();
  }
});

$('.brand').onclick = event => {
  event.preventDefault();
  setup();
};

restore();
buildGroups();
buildGuide();
$('#setup').onchange = updateSetup;
updateSetup();
