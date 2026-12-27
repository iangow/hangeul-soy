import { contrasts } from './listening.js';

export const pairList = contrasts.flatMap(group =>
  [...group].flatMap((left, i) => [...group].slice(i+1).map(right => left + right))
);
export const syllables = [...new Set(contrasts.join(''))];

function shuffled(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i+1));
    [a[i],a[j]] = [a[j],a[i]];
  }
  return a;
}

export function newStudy() {
  // Two blocks with independent left/right positions. Even a partial first
  // block samples one target per contrast before hearing the other member.
  const pairs = shuffled(pairList);
  const first = pairs.map(pair => ({pair, target: pair[Math.random() < .5 ? 0 : 1]}));
  const second = shuffled(first).map(({pair,target}) => ({pair,target:pair.replace(target,'')}));
  return {
    version: 1, id: crypto.randomUUID(), created: new Date().toISOString(),
    pairs, trials: [...first,...second].map(t => ({...t, options: shuffled(t.pair).join('')})),
    positions: { pairs: 0, hear: 0, record: 0 }, judgments: {}, listening: {}, accent: '', general: '',
  };
}

export function csv(rows) {
  const field = value => {
    let text = String(value ?? '');
    // Prevent spreadsheet formulas in reviewer-supplied text.
    if (/^\s*[=+@-]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"','""') + '"';
  };
  return '\uFEFF' + rows.map(row => row.map(field).join(',')).join('\r\n') + '\r\n';
}

// Preserve the original single-response field and keep any other voices
// alongside it. A new rating replaces only the same voice on the same trial.
export function ratingsFor(study, index) {
  const latest = study.listening[index];
  return latest ? [latest, ...(study.otherVoices?.[index] || [])] : [];
}

export function sameVoice(a, b) {
  return !!a && !!b && a.name === b.name && a.lang === b.lang && a.local === b.local;
}

export function saveRating(study, index, rating) {
  const others = ratingsFor(study, index).filter(r => !sameVoice(r.voice, rating.voice));
  if (others.length) {
    study.otherVoices ??= {};
    study.otherVoices[index] = others;
  }
  study.listening[index] = rating;
}

export function listeningRows(study) {
  const rows = [['review_id','trial','pair','target','left','right','heard','match','quality','plays','voice','language','local_voice','note','saved_at','pronunciation','voice_sound']];
  study.trials.forEach((t,i) => {
    for (const r of ratingsFor(study,i)) {
      rows.push([study.id,i+1,t.pair,t.target,...t.options,r.heard,
        r.heard === 'unclear' ? '' : Number(t.target === r.heard),r.quality,r.plays,
        r.voice.name,r.voice.lang,r.voice.local,r.note,r.time,r.pronunciation,r.voiceSound]);
    }
  });
  return rows;
}

export function makeExport(study, clips, include) {
  const {strToU8, zipSync} = window.fflate;
  const exported = new Date().toISOString();
  const files = {};
  const recordings = [];
  const pairRows = [['review_id','pair','judgment','note','saved_at']];
  study.pairs.forEach(pair => {
    const r = study.judgments[pair];
    if (r) pairRows.push([study.id,pair,r.value,r.note,r.time]);
  });
  const clipRows = [['review_id','syllable','file','mime_type','duration_ms','saved_at']];
  for (const [glyph, clip] of clips) {
    const {mime, duration, time, bytes} = clip;
    const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : mime.includes('wav') ? 'wav' : 'webm';
    const path = include ? 'audio/' + glyph + '.' + ext : '';
    if (include) files[path] = new Uint8Array(bytes);
    recordings.push({glyph,path,mime,duration,time});
    clipRows.push([study.id,glyph,path,mime,duration,time]);
  }
  files['pairs.csv'] = strToU8(csv(pairRows));
  files['listening.csv'] = strToU8(csv(listeningRows(study)));
  files['recordings.csv'] = strToU8(csv(clipRows));
  files['comments.csv'] = strToU8(csv([['review_id','accent','comments'],[study.id,study.accent,study.general]]));
  files['review.json'] = strToU8(JSON.stringify({...study,exported,recordings,audioIncluded:include && clips.size>0},null,2));
  files['README.txt'] = strToU8([
    'Hangeul.soy review v1. Private review only. No permission to publish recordings is implied.',
    'Each export is a snapshot. Use the latest snapshot per review_id to avoid counting answers twice.',
    'pairs.csv contains speaker judgments of unprompted pronunciation, independent of any computer voice.',
    'listening.csv contains blind identification of synthetic speech. Unclear is not scored. Other counts as a mismatch.',
    'One row per rated trial and voice. Use the voice, language and local_voice columns to compare voices.',
    'pronunciation rates suitability for practice (good, slightly_off, poor, unsure).',
    'voice_sound is optional (natural, slightly_synthetic, clearly_synthetic, unsure). Blank means unrated.',
    'quality contains only original single-question ratings. Do not infer either new score from it.',
    'In review.json, listening holds the latest rating per trial and otherVoices holds additional voices.',
    'Each intended target occurs once in each pair. Only saved responses appear in the CSVs.',
    'recordings.csv lists saved takes. Audio is included only by explicit selection.',
    'comments.csv contains optional notes. review.json contains full assignment order and saved answers.',
    'A single speaker can flag issues, but cannot establish difficulty for learners or dialect-wide consensus.'
  ].join('\n'));
  return new Blob([zipSync(files,{level:0})], {type:'application/zip'});
}

// No audio is sent to a server. Store one accepted take per syllable.
export function openClips() {
  return new Promise((resolve,reject) => {
    const request = indexedDB.open('hangeul-review-audio-v1',1);
    request.onupgradeneeded = () => request.result.createObjectStore('clips');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

export function transact(db, action) {
  return new Promise((resolve,reject) => {
    const tx = db.transaction('clips','readwrite');
    const result = action(tx.objectStore('clips'));
    tx.oncomplete = () => resolve(result.result);
    tx.onabort = () => reject(tx.error);
  });
}
