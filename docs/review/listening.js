// Curated contrasts for the preview. A question always takes two members
// from one group, and both must be in the learner's selected set.
// Candidates for learners with English as a first language. The contrasts
// have been studied, but each generated voice still needs native review.
// https://doi.org/10.1121/1.4877747 and https://doi.org/10.1121/1.3655302
export const contrasts = [
  '가까카', '고꼬코', '구꾸쿠', '굴꿀', '공콩',
  '다따타', '도또토', '두뚜투', '달딸탈', '땅탕',
  '바빠파', '보뽀포', '부뿌푸', '불뿔풀', '발팔', '방빵',
  '사싸', '소쏘', '수쑤', '시씨', '살쌀',
];

const kinds = {
  'ᄀ': 'plain', 'ᄃ': 'plain', 'ᄇ': 'plain', 'ᄉ': 'plain',
  'ᄁ': 'tense', 'ᄄ': 'tense', 'ᄈ': 'tense', 'ᄊ': 'tense',
  'ᄏ': 'aspirated', 'ᄐ': 'aspirated', 'ᄑ': 'aspirated',
};

export function contrastHint(choices) {
  const names = choices.map(item => item.glyph + ' (' + kinds[item.letters[0]] + ')');
  const hint = choices.some(c => c.letters[0] === 'ᄉ')
    ? 'Compare the hiss and the breath before the vowel.'
    : 'Compare the puff of air and the pitch as the vowel starts.';
  return names.join(' vs. ') + '. ' + hint;
}

// Isolated coda neutralization and common vowel mergers. Intentionally
// conservative. This is not a pronunciation dictionary or a model of words.
const mergers = [
  'ㅐㅔ', 'ㅒㅖ', 'ㅙㅚㅞ',
  'ᆨᆩᆪᆰᆿ', 'ᆫᆬᆭ', 'ᆮᆺᆻᆽᆾᇀᇂ', 'ᆯᆲᆳᆴᆶ', 'ᆷᆱ', 'ᆸᆹᆵᇁ',
].map(group => group.normalize('NFKD'));

export function soundKey(item) {
  return item.letters.map(letter => mergers.find(group => group.includes(letter))?.[0] || letter).join('');
}

export function listeningDeck(pool) {
  const pairs = new Map();
  const byGlyph = new Map(pool.map(item => [item.glyph, item]));
  for (const group of contrasts) {
    const members = [...group].map(g => byGlyph.get(g)).filter(Boolean);
    for (const a of members) {
      for (const b of members) {
        if (a === b || soundKey(a) === soundKey(b)) continue;
        if (!pairs.has(a)) pairs.set(a, []);
        pairs.get(a).push(b);
      }
    }
  }
  return { pool, pairs, keys: new Set(pool.map(soundKey)) };
}

function randomMember(members) {
  return members[Math.floor(Math.random() * members.length)];
}

export function listeningQuestion({pool, pairs}, stage, previous) {
  const candidates = stage === 3 ? [...pairs.keys()] : pool;
  const previousKey = previous && soundKey(previous);
  const target = randomMember(candidates.filter(option => soundKey(option) !== previousKey));
  const choices = [target];
  if (stage === 3) {
    choices.push(randomMember(pairs.get(target)));
  } else {
    const used = new Set([soundKey(target)]);
    const options = [...pool];
    const count = stage === 1 ? 3 : 4;
    while (options.length && choices.length < count) {
      const index = Math.floor(Math.random() * options.length);
      const option = options[index];
      options[index] = options.at(-1);
      options.pop();
      const key = soundKey(option);
      if (used.has(key)) continue;
      used.add(key);
      choices.push(option);
    }
  }
  const index = Math.floor(Math.random() * choices.length);
  [choices[0], choices[index]] = [choices[index], target];
  return { target, choices };
}

export function koreanVoices(available) {
  const priority = v => /google/i.test(v.name) ? 0 : v.localService ? 1 : 2;
  return available.filter(v => /^ko([-_]|$)/i.test(v.lang))
    .sort((a,b) => priority(a) - priority(b));
}

// Speak one syllable per request. Ignore callbacks from a previous question.
export function koreanSpeech(select, test, info, onChange, tr, preferred) {
  const synthesizer = window.speechSynthesis;
  let voices = [];
  let active;

  function current() {
    const v = voices[select.selectedIndex];
    return v && {name:v.name, lang:v.lang, local:v.localService};
  }

  function stop() {
    if (!active) return;
    active.button.classList.remove('speaking');
    active = null;
    synthesizer.cancel();
  }

  function speak(glyph, button, message, started) {
    stop();
    message.textContent = '';
    const voice = voices[select.selectedIndex];
    if (!voice) {
      message.textContent = tr('한국어 음성을 먼저 선택해 주세요.', 'Select a Korean voice first.');
      return;
    }
    const speech = new SpeechSynthesisUtterance(glyph);
    // A second batch of voices can arrive after playback has begun.
    preferred = select.value;
    const source = current();
    speech.lang = voice.lang;
    speech.voice = voice;
    active = { speech, button };
    button.classList.add('speaking');
    speech.onstart = () => {
      if (active?.speech === speech) started?.(source);
    };
    speech.onend = speech.onerror = event => {
      if (active?.speech !== speech) return;
      active = null;
      button.classList.remove('speaking');
      if (event.type === 'error') message.textContent = tr('재생할 수 없습니다. 다른 음성을 선택해 보세요.', 'Playback failed. Try another voice.');
    };
    synthesizer.speak(speech);
  }

  function refresh() {
    const before = select.value;
    voices = koreanVoices(synthesizer?.getVoices() || []);
    select.replaceChildren(...voices.map(v => new Option(v.name + (v.localService ? '' : tr(' (온라인)',' (online)')), v.voiceURI)));
    if (voices.some(v => v.voiceURI === preferred)) select.value = preferred;
    select.disabled = test.disabled = !voices.length;
    if (!voices.length) select.add(new Option(tr('한국어 음성 없음', 'No Korean voice found'),''));
    info.textContent = voices.length ? '' : tr('기기에 한국어 음성을 설치하고 새로고침해 주세요. 음절 비교와 녹음은 음성 설치 없이도 가능합니다.', 'Install a Korean voice and reload. Compare and Record work without one.');
    if (before !== select.value) {
      stop();
      onChange();
    }
  }

  test.onclick = () => speak('한', test, info);
  function choose(value) {
    stop();
    info.textContent = '';
    preferred = value;
    refresh();
  }
  synthesizer?.addEventListener('voiceschanged', refresh);
  return { speak, stop, refresh, current, choose };
}
