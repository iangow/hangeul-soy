import {selectPool} from '../game.js';
import {koreanSpeech, listeningDeck, listeningQuestion, contrastHint} from './listening.js';
import {newStudy, syllables, openClips, transact, makeExport, ratingsFor, sameVoice, saveRating} from './data.js';
import {capture, supported} from './recorder.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const task = $('#task');
const msg = $('#message');
const key = 'hangeul.review.v1';
let study, db, language = 'ko', persistent = true, preferredVoice;
try {
  study = JSON.parse(localStorage.getItem(key));
  language = localStorage.getItem(key+'.lang') || 'ko';
  preferredVoice = localStorage.getItem(key+'.voice');
} catch { persistent = false; }
if (!study?.id || study.version !== 1) study = newStudy();
const tr = (ko,en) => language === 'ko' ? ko : en;
const translations = $$('[data-en]').map(el => [el,el.textContent,el.dataset.en]);
const speaker = '<svg class="icon" aria-hidden="true"><use href="#speaker"/></svg>';
const clips = new Map();
let tab = location.hash === '#listen' ? 'hear' : 'pairs';
let stage = 3, previous, busy = false, stopRecording, take, clipUrl;
let voiceUsed, voiceSelection, plays, pending = false;
const deck = listeningDeck(selectPool('common').filter(s => syllables.includes(s.glyph)));
const list = () => ({pairs:study.pairs,hear:study.trials,record:syllables})[tab];
const position = () => study.positions[tab];
const complete = i => tab === 'pairs' ? study.judgments[study.pairs[i]] :
  tab === 'hear' ? ratingsFor(study,i).find(r => sameVoice(r.voice,speech.current())) : clips.has(syllables[i]);
const speech = koreanSpeech($('#voice'),$('#test-voice'),$('#voice-info'),voiceChanged,tr,preferredVoice);

function persist() {
  try {
    localStorage.setItem(key,JSON.stringify(study));
    localStorage.setItem(key+'.lang',language);
    if (preferredVoice) localStorage.setItem(key+'.voice',preferredVoice);
    else localStorage.removeItem(key+'.voice');
  } catch { persistent = false; }
  $('#storage').textContent = persistent && db ?
    tr('저장한 자료는 이 브라우저에만 남습니다. 내보내기로 직접 공유하세요.', 'Saved only in this browser. Export to share your results.') :
    tr('저장이 제한되어 있습니다. 창을 닫기 전에 내보내 주세요.', 'Storage is limited. Export before you close this window.');
}

function translate() {
  document.documentElement.lang = language;
  $('#language').textContent = tr('English','한국어');
  for (const [el,ko,en] of translations) el.textContent = tr(ko,en);
  speech.refresh();
}

function element(parent,tag,text,cls) {
  const el=document.createElement(tag);
  if (text) el.textContent=text;
  if (cls) el.className=cls;
  parent.append(el);
  return el;
}
function button(parent,label,handler,cls='outlined',audio=false) {
  const b=element(parent,'button',label,cls);
  if (audio) b.insertAdjacentHTML('afterbegin',speaker);
  b.onclick=handler;
  return b;
}
function glyphs(text) {
  const row=element(task,'div','','pair');
  row.lang='ko';
  [...text].forEach((g,i)=>element(row,'span',g,'glyph '+(i?'lilac':'yellow')));
}
function options(name,choices,selected,cls='',prompt) {
  if (prompt) element(task,'div',prompt,'legend').id=name+'-prompt';
  const row=element(task,'div','','options '+cls);
  row.setAttribute('role','radiogroup');
  row.setAttribute('aria-labelledby',prompt ? name+'-prompt' : 'question');
  for (const [value,text] of choices) {
    const label=element(row,'label',text);
    const input=element(label,'input');
    input.type='radio';
    input.name=name;
    input.value=value;
    input.checked=value===selected;
  }
}
function note(value,compact=false) {
  const parent=compact ? element(task,'details','','trial-note') : task;
  const title=tr('의견이나 수정 제안 (선택)','Notes or corrections (optional)');
  if (compact) {
    parent.open=!!value;
    element(parent,'summary',title);
  }
  const field=element(parent,'label','','field');
  if (!compact) element(field,'span',title);
  const el=element(field,'textarea');
  el.setAttribute('aria-label',title);
  el.rows=2;
  el.maxLength=700;
  el.value=value || '';
  el.id='note';
}
function radio(name) {
  return task.querySelector('input[name="'+name+'"]:checked')?.value;
}
function updateVoice() {
  for (const el of $$('.sound, [data-answer]')) el.disabled=$('#voice').disabled;
  if (tab==='hear') {
    $('#save').disabled=!voiceUsed;
    for (const el of $$('#task input')) el.disabled=!voiceUsed;
    // An OS voice can disappear from the list while a response is in progress.
    if (voiceUsed && !sameVoice(voiceUsed,speech.current()) && $('#play')) {
      $('#play').disabled=true;
      msg.textContent=tr('현재 응답을 저장할 음성 · ','This response will be saved for ')+voiceUsed.name;
    }
  }
}
function voiceChanged() {
  voiceSelection=$('#voice').value;
  $('#online-warning').hidden=speech.current()?.local!==false;
  if (tab==='hear' && !pending && task.childElementCount) render();
  else updateVoice();
}
function discardOK() {
  return !busy && (!pending || confirm(tr('저장하지 않은 내용을 버릴까요?', 'Discard the unsaved changes on this item?')));
}
function freeAudio() {
  speech.stop();
  if (clipUrl) URL.revokeObjectURL(clipUrl);
  clipUrl=null;
  take=null;
}

function render() {
  freeAudio();
  pending=false;
  task.replaceChildren();
  msg.textContent='';
  $('#save').disabled=false;
  const practice = tab==='practice';
  for (const b of $$('[data-tab]')) b.setAttribute('aria-pressed',String(b.dataset.tab===tab));
  $('#voice-tools').hidden=tab!=='hear' && !practice;
  $('#track').hidden=$('#actions').hidden=practice;
  if (practice) {
    drawPractice();
    return;
  }
  const items=list(), index=position(), done=items.filter((_,i)=>complete(i)).length;
  const count=done+' / '+items.length;
  $('#count').textContent=tab==='hear' ? tr('이 음성 · '+count+' 저장됨',count+' for this voice') : count+tr(' 저장됨',' saved');
  $('progress').max=items.length;
  $('progress').value=done;
  $('progress').setAttribute('aria-label',$('#count').textContent);
  $('#jump').replaceChildren(...items.map((item,i)=>new Option(
    (i+1)+(tab==='hear'?'':' · '+item)+(complete(i)?' ✓':''),i)));
  $('#jump').value=index;
  $('#prev').disabled=index===0;
  $('#skip').disabled=items.length<2;
  $('#save strong').textContent=tr('저장 후 다음','Save & next');
  if (tab==='pairs') {
    const pair=items[index], saved=study.judgments[pair];
    element(task,'h2',tr('두 음절의 발음이 다른가요?', 'Do these syllables sound different?')).id='question';
    element(task,'p',tr('평소 말투로 한 음절씩 따로 읽어 보세요.', 'Say each one in isolation in your usual accent.'));
    glyphs(pair);
    options('verdict',[
      ['distinct',tr('다르게 들림','Different')],['same',tr('같게 들림','Same')],
      ['depends',tr('경우에 따라 다름','It depends')],['awkward',tr('어색한 음절','Awkward syllable')],
      ['unsure',tr('잘 모르겠음','Unsure')]
    ],saved?.value);
    note(saved?.note);
  } else if (tab==='hear') drawTrial(items[index],complete(index));
  else drawRecording(items[index]);
  updateVoice();
}

function drawTrial(trial,saved) {
  voiceUsed=saved?.voice;
  plays=saved?.plays || 0;
  element(task,'h2',tr('어떤 음절로 들리나요?', 'Which syllable do you hear?')).id='question';
  const play=button(task,tr('소리 듣기','Play sound'),()=>{
    speech.speak(trial.target,play,msg,voice=>{
      voiceUsed=voice;
      plays++;
      updateVoice();
      play.lastChild.textContent=tr('다시 듣기','Replay');
    });
  },'outlined sound',true);
  play.id='play';
  options('heard',[
    ...[...trial.options].map(g=>[g,g]),['other',tr('다른 소리','Something else')],['unclear',tr('구별하기 어려움','Can’t tell')]
  ],saved?.heard,'answers');
  options('pronunciation',[
    ['good',tr('좋음','Good')],['slightly_off',tr('조금 어색함','Slightly off')],
    ['poor',tr('부적절함','Poor')],['unsure',tr('판단하기 어려움','Unsure')]
  ],saved?.pronunciation,'rating',tr('학습자가 따라 하기 좋은 발음인가요?', 'How good is the pronunciation for practice?'));
  options('voiceSound',[
    ['natural',tr('사람 목소리 같음','Human-like')],['slightly_synthetic',tr('약간 인공적임','Slightly synthetic')],
    ['clearly_synthetic',tr('확실히 합성음 같음','Clearly synthetic')],['unsure',tr('판단하기 어려움','Unsure')]
  ],saved?.voiceSound,'rating',tr('목소리 자체는 어떻게 들리나요? (선택)', 'How does the voice itself sound? (optional)'));
  if (saved?.quality) {
    const labels={natural:tr('자연스러움','Natural'),odd:tr('어색함','Unnatural'),unclear:tr('불분명함','Unclear')};
    element(task,'small',tr('이전 평가 · ','Original rating · ')+labels[saved.quality]);
  }
  note(saved?.note,true);
}

function recordingLock(value) {
  busy=value;
  for (const control of $$('header button, .tabs button, #jump, #actions button, #instructions')) control.disabled=value;
  $('header a').inert=value;
}
function drawRecording(glyph) {
  const existing=clips.get(glyph);
  element(task,'h2',tr('한 번만 자연스럽게 읽어 주세요.', 'Say the syllable once, naturally.'));
  element(task,'p',tr('선택 사항입니다. 조용한 곳에서 녹음해 주세요. 5초 후 자동으로 멈춥니다.', 'Optional. Find a quiet place. Recording stops automatically after five seconds.'));
  glyphs(glyph);
  const record=button(task,tr('녹음 시작','Start recording'),async()=>{
    if (stopRecording) {
      record.disabled=true;
      stopRecording();
      return;
    }
    if (busy) return;
    if (take && !discardOK()) return;
    task.querySelector('audio')?.pause();
    playback.replaceChildren();
    recordingLock(true);
    record.disabled=true;
    msg.textContent=tr('마이크 사용을 허용해 주세요.', 'Allow microphone access to record.');
    const failed=()=>{
      recordingLock(false);
      stopRecording=null;
      render();
      msg.textContent=tr('녹음할 수 없습니다. 마이크 권한을 확인하고 다시 해 주세요.', 'Could not record. Check microphone access and try again.');
    };
    try {
      stopRecording=await capture(clip=>{
        recordingLock(false);
        stopRecording=null;
        record.disabled=false;
        record.textContent=tr('다시 녹음','Record again');
        record.classList.remove('live');
        $('#prev').disabled=position()===0;
        msg.textContent='';
        pending=true;
        take=clip;
        preview(clip,true);
        $('#save').disabled=false;
      },failed);
      record.textContent=tr('■ 중지','■ Stop');
      record.classList.add('live');
      record.disabled=false;
      msg.textContent=tr('녹음 중…','Recording…');
    } catch { failed(); }
  });
  record.id='record';
  $('#save').disabled=true;
  if (!supported()) {
    record.disabled=true;
    msg.textContent=tr('이 브라우저는 녹음을 지원하지 않습니다. Safari 또는 Chrome을 사용해 보세요.', 'Recording is unavailable here. Try Safari or Chrome over HTTPS.');
  }
  const playback=element(task,'div');
  function preview(clip,draft) {
    playback.replaceChildren();
    if (clipUrl) URL.revokeObjectURL(clipUrl);
    clipUrl=URL.createObjectURL(new Blob([clip.bytes],{type:clip.mime}));
    element(playback,'small',draft?tr('저장 전 · 듣고 확인하세요.','Unsaved take · Listen before saving.'):tr('저장된 녹음','Saved take'),'record-label');
    const player=element(playback,'audio');
    player.controls=true;
    player.src=clipUrl;
    button(playback,draft?tr('다시 녹음하기 위해 버리기','Discard take'):tr('저장된 녹음 삭제','Delete saved clip'),async()=>{
      if (!draft) {
        if (!confirm(tr('이 녹음을 삭제할까요?', 'Delete this saved clip?'))) return;
        if (db) await transact(db,s=>s.delete(study.id+glyph));
        clips.delete(glyph);
      }
      render();
    },'danger');
    if (draft && existing) $('#save strong').textContent=tr('녹음 교체','Replace clip');
  }
  if (existing) preview(existing,false);
}

function drawPractice() {
  const menu=element(task,'div','','practice');
  [tr('소리 고르기','Pick a sound'),tr('글자 고르기','Pick a syllable'),tr('비슷한 소리','Minimal pairs')].forEach((name,i)=>{
    const control=button(menu,name,()=>{stage=i+1; render();},'');
    control.setAttribute('aria-pressed',String(stage===i+1));
  });
  const {target,choices}=listeningQuestion(deck,stage,previous);
  previous=target;
  element(task,'h2',stage===1 ? tr('글자에 맞는 소리를 고르세요.', 'Which sound matches this syllable?') :
    tr('소리를 듣고 글자를 고르세요.', 'Listen and choose the syllable.'));
  const speak=(parent,glyph,label)=>{
    const b=button(parent,label,()=>speech.speak(glyph,b,msg),'outlined sound',true);
    return b;
  };
  if (stage===1) glyphs(target.glyph);
  else speak(task,target.glyph,tr('소리 듣기','Play sound')).id='play';
  const row=element(task,'div','','buttons');
  const answers=[];
  for (const [i,item] of choices.entries()) {
    const parent=stage===1 ? element(row,'div','','clip-row') : row;
    if (stage===1) speak(parent,item.glyph,tr('듣기 ','Play ')+(i+1));
    const b=button(parent,stage===1?tr('선택 ','Pick ')+(i+1):item.glyph,()=>answer(i),'outlined'+(stage===1?'':' big'));
    b.dataset.answer='';
    answers.push(b);
  }
  const feedback=element(task,'div',tr('연습 내용은 검토 자료에 저장되지 않습니다.', 'Practice answers are excluded from your review.'),'feedback');
  function answer(i) {
    speech.stop();
    answers.forEach((b,j)=>{
      delete b.dataset.answer;
      b.disabled=true;
      if (stage===1) b.textContent=choices[j].glyph;
      if (choices[j]===target) b.classList.add('good');
      else if (j===i) b.classList.add('bad');
    });
    feedback.textContent=(choices[i]===target?tr('맞았어요! ','Correct! '):tr('정답은 ','Answer · '))+target.glyph;
    if (stage===3) element(feedback,'p',tr('첫소리의 숨과 뒤따르는 모음의 높이를 비교해 보세요.',contrastHint(choices)));
    if (stage!==1) {
      const compare=element(task,'div','','buttons');
      choices.forEach(item=>speak(compare,item.glyph,item.glyph));
    }
    button(task,tr('다음 문제','Next question'),render,'primary');
    updateVoice();
  }
  updateVoice();
}

function move(index) {
  study.positions[tab]=index;
  persist();
  render();
}
function nextOpen() {
  const n=list().length;
  for(let offset=1;offset<=n;offset++){
    const i=(position()+offset)%n;
    if (!complete(i)) return move(i);
  }
  persist();
  render();
  task.replaceChildren();
  $('#actions').hidden=true;
  $('#voice-tools').hidden=tab!=='hear';
  const box=element(task,'div','','done');
  element(box,'h2',tr('이 활동을 모두 마쳤습니다!', 'Activity complete!'));
  element(box,'p',tr('다른 활동을 선택하거나 결과를 내보내세요.', 'Try another activity or export your results.'));
  button(box,tr('내보내기','Export feedback'),()=>$('#export').click(),'primary');
}
$('#save').onclick=async()=>{
  if (busy) return;
  const i=position();
  const time=new Date().toISOString();
  const note=$('#note')?.value.trim();
  if (tab==='pairs') {
    const value=radio('verdict');
    if (!value) { msg.textContent=tr('응답을 선택해 주세요.', 'Select an answer first.'); return; }
    study.judgments[study.pairs[i]]={value,note,time};
  } else if (tab==='hear') {
    const heard=radio('heard'),pronunciation=radio('pronunciation');
    if (!heard || !pronunciation || !voiceUsed) {
      msg.textContent=tr('들리는 음절을 고르고 발음을 평가해 주세요.', 'Choose what you hear and rate the pronunciation.');
      return;
    }
    saveRating(study,i,{heard,pronunciation,voiceSound:radio('voiceSound') || null,note,time,voice:voiceUsed,plays});
  } else {
    if (!take) return;
    const glyph=syllables[i];
    recordingLock(true);
    try { if (db) await transact(db,s=>s.put(take,study.id+glyph)); }
    catch { persistent=false; }
    clips.set(glyph,take);
    recordingLock(false);
  }
  nextOpen();
};

task.oninput=e=>{
  if (e.target.matches('input,textarea')) pending=true;
  if (e.target.matches('input[type=radio]')) msg.textContent='';
};
$('#jump').onchange=()=>{
  if (discardOK()) move(Number($('#jump').value));
  else $('#jump').value=position();
};
$('#prev').onclick=()=>{if(discardOK()) move(position()-1);};
$('#skip').onclick=()=>{if(discardOK()) move((position()+1)%list().length);};
for (const b of $$('[data-tab]')) b.onclick=()=>{
  if (!discardOK()) return;
  tab=b.dataset.tab;
  render();
};
$('#voice').onchange=()=>{
  if (!discardOK()) { $('#voice').value=voiceSelection; return; }
  pending=false;
  preferredVoice=$('#voice').value;
  speech.choose(preferredVoice);
  persist();
  voiceChanged();
  if (tab==='practice') render();
};
$('#language').onclick=()=>{
  if (!discardOK()) return;
  language=tr('en','ko');
  translate();
  persist();
  render();
};
$('#instructions').onclick=()=>$('#help').showModal();
for (const b of $$('[data-close]')) b.onclick=()=>b.closest('dialog').close();
$('#erase').onclick=async()=>{
  if (!confirm(tr('이 브라우저의 모든 검토 응답과 녹음을 삭제할까요?', 'Delete all review answers and clips from this browser?'))) return;
  if (db) await transact(db,s=>s.clear());
  clips.clear();
  study=newStudy();
  tab='pairs';
  preferredVoice=null;
  speech.choose(null);
  persist();
  $('#help').close();
  render();
};
$('#export').onclick=()=>{
  speech.stop();
  $('#totals').replaceChildren();
  for (const [name,n] of [[tr('비교','Pairs'),Object.keys(study.judgments).length],
    [tr('듣기 평가','Ratings'),study.trials.reduce((n,_,i)=>n+ratingsFor(study,i).length,0)],[tr('녹음','Clips'),clips.size]]) {
    const box=element($('#totals'),'div');
    element(box,'dt',name);
    element(box,'dd',n);
  }
  $('#share-row').hidden=!clips.size;
  $('#share').checked=false;
  $('#accent').value=study.accent;
  $('#general').value=study.general;
  $('#export-status').textContent=pending?tr('현재 저장 전인 내용은 포함되지 않습니다.', 'Your current unsaved item will not be included.'):'';
  $('#results').showModal();
};
for(const el of [$('#accent'),$('#general')]) el.oninput=()=>{
  study[el.id]=el.value;
  persist();
};
$('#download').onclick=()=>{
  try {
    const archive=makeExport(study,clips,$('#share').checked);
    const a=document.createElement('a');
    a.href=URL.createObjectURL(archive);
    a.download='hangeul-review-'+study.id.slice(0,8)+($('#share').checked?'-audio':'')+'.zip';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),60000);
    $('#export-status').textContent=tr('다운로드 폴더에서 ZIP 파일을 확인해 주세요.', 'Check your downloads for the ZIP file.');
  } catch { $('#export-status').textContent=tr('내보내기 실패. 창을 닫지 말고 다시 시도하세요.', 'Export failed. Keep this tab open and try again.'); }
};
window.addEventListener('beforeunload',e=>{if(busy||pending){e.preventDefault();e.returnValue=true;}});
window.addEventListener('pagehide',()=>{stopRecording?.();speech.stop();});
async function init() {
  translate();
  try {
    db=await openClips();
    const records=await transact(db,s=>s.getAll(IDBKeyRange.bound(study.id,study.id+'\uffff')));
    const keys=await transact(db,s=>s.getAllKeys(IDBKeyRange.bound(study.id,study.id+'\uffff')));
    keys.forEach((key,i)=>clips.set(key.slice(study.id.length),records[i]));
  } catch { db=null; }
  persist();
  render();
}
init();
