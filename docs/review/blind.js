import {readPack,sessionOrder,openInvitation} from './blind-set.js?v=2';
// The review set has only randomly assigned IDs, unordered choices and PCM.
// The answer key, source labels and originals never enter the reviewer app.
const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const translations = $$('[data-en]').map(el=>[el,el.textContent,el.dataset.en]);
const msg=$('#message');
let lang='ko', files, data, key, audio, url, pending=false, plays=0, persistent=true;
const tr = (ko,en) => lang==='ko' ? ko : en;
const current = () => data.order[data.index];
const answered = i => data.ratings[data.order[i].id];
const count = () => Object.keys(data.ratings).length;

function translate() {
  document.documentElement.lang=lang;
  $('#language').textContent=tr('English','한국어');
  translations.forEach(([el,ko,en])=>el.textContent=tr(ko,en));
}

let inventory;
function fresh(setId) {
  return {setId,reviewId:crypto.randomUUID(),order:sessionOrder(inventory),index:0,ratings:{},pairs:{},length:'',accent:'',general:'',startedAt:null};
}

function save() {
  try { localStorage.setItem(key,JSON.stringify(data)); } catch { persistent=false; }
  $('#storage').textContent=persistent ?
    tr('응답은 이 브라우저에만 저장됩니다. 내보내기로 직접 공유하세요.','Saved only in this browser. Export to share your results.') :
    tr('저장 공간이 제한되어 있습니다. 창을 닫기 전에 내보내세요.','Storage is limited. Export before closing this window.');
}

async function start(bytes, originalSetId) {
  const {archive,trials}=readPack(bytes,window.fflate);
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  const packId=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
  // Keep progress specific to the ten clips while preserving the private key join.
  const setId=originalSetId || packId;
  files=archive;
  inventory=trials;
  key='hangeul.blind.v1.'+packId;
  try { data=JSON.parse(localStorage.getItem(key)); } catch { persistent=false; }
  if (!data || data.setId!==setId) data=fresh(setId);
  if ($('#loader')) $('#loader').hidden=true;
  if ($('#invitation')) $('#invitation').hidden=true;
  $('#session').hidden=$('#export').hidden=$('#erase').hidden=false;
  save();
  render(count()===data.order.length);
}

function group(name,items,value,title,parent=$('#fields')) {
  if (title) {
    const heading=document.createElement('div');
    heading.className='legend';
    heading.id=name+'-prompt';
    heading.textContent=title;
    parent.append(heading);
  }
  const row=document.createElement('div');
  row.className='options '+(name==='heard'?'answers':'rating')+(name==='own'?' pair-rating':'');
  row.setAttribute('role','radiogroup');
  row.setAttribute('aria-labelledby',name==='heard'?'question':name+'-prompt');
  for (const [id,text] of items) {
    const label=document.createElement('label');
    const input=document.createElement('input');
    input.type='radio';
    input.name=name;
    input.value=id;
    input.checked=id===value;
    label.append(text,input);
    row.append(label);
  }
  parent.append(row);
}
function selected(name) { return $('input[name="'+name+'"]:checked')?.value || ''; }

function stop() {
  if (audio) {
    audio.pause();
    audio=null;
  }
  if (url) URL.revokeObjectURL(url);
  url=null;
  $('#play').classList.remove('speaking');
}
function lock() {
  $('#save').disabled=!plays;
  for (const item of $$('#fields input')) item.disabled=!plays;
  $('#play-label').textContent=plays ? tr('다시 듣기','Replay') : tr('소리 듣기','Play sound');
}
// Accumulate visible response time from first playback to save.
// Exclude background tabs and time inside help and export dialogs.
let elapsed=0, since=null, timing=false;
function updateTimer() {
  const now=performance.now();
  if (since!==null) elapsed+=now-since;
  since=timing && !document.hidden && !$('dialog[open]') ? now : null;
}
document.addEventListener('visibilitychange',updateTimer);
for (const dialog of $$('dialog')) dialog.addEventListener('close',updateTimer);
function render(done=false) {
  timing=false;
  since=null;
  elapsed=0;
  stop();
  pending=false;
  msg.textContent='';
  const n=data.order.length;
  $('#count').textContent=count()+' / '+n+tr(' 저장됨',' saved');
  $('progress').max=n;
  $('progress').value=count();
  $('progress').setAttribute('aria-label',$('#count').textContent);
  $('#jump').replaceChildren(...data.order.map((_,i)=>new Option((i+1)+(answered(i)?' ✓':''),i)));
  $('#jump').value=done?'':data.index;
  $('#prev').disabled=data.index===0;
  $('#task').hidden=$('#actions').hidden=done;
  $('#done').hidden=!done;
  if (done) return;
  const item=current(), old=answered(data.index), own=data.pairs[item.pair];
  plays=old?.plays || 0;
  elapsed=old?.activeMs || 0;
  $('#fields').replaceChildren();
  group('heard',[
    ...[...item.options].map(g=>[g,g]),['other',tr('다른 소리','Something else')],['unclear',tr('구별하기 어려움','Can’t tell')]
  ],old?.heard);
  group('pronunciation',[
    ['good',tr('좋음','Good')],['slightly_off',tr('조금 어색함','Slightly off')],
    ['poor',tr('부적절함','Poor')],['unsure',tr('판단하기 어려움','Unsure')]
  ],old?.pronunciation,tr('학습자가 따라 하기 좋은 발음인가요?', 'How good is the pronunciation for practice?'));
  group('voiceSound',[
    ['natural',tr('자연스러움','Natural')],['slightly_synthetic',tr('약간 인공적임','Slightly synthetic')],
    ['clearly_synthetic',tr('확실히 합성음 같음','Clearly synthetic')],['unsure',tr('판단하기 어려움','Unsure')]
  ],old?.voiceSound,tr('목소리 자체는 얼마나 자연스럽게 들리나요?', 'How natural does the voice sound?'));

  const titles=[
    ['clearly_different',tr('뚜렷하게 다르게','Clearly differently')],
    ['subtly_different',tr('미묘하게 다르게','Subtly differently')],
    ['same',tr('같게','The same')],['unsure',tr('잘 모르겠음','Unsure')]
  ];
  const ownBox=document.createElement('details');
  ownBox.open=!own;
  const prompt=document.createElement('summary');
  prompt.id='own-prompt';
  const pair=[...item.options].join(' · ');
  prompt.textContent=pair+tr('  평소에 두 음절을 어떻게 발음하시나요? (선택)','  I pronounce these… (optional)')+
    (own ? '  ✓' : '');
  ownBox.append(prompt);
  $('#fields').append(ownBox);
  group('own',titles,own?.value,null,ownBox);
  $('#extra').open=!!(old?.note || old?.issues?.length);
  $('#note').value=old?.note || '';
  for (const box of $$('#issues input')) box.checked=!!old?.issues?.includes(box.value);
  lock();
}
$('#play').onclick=()=>{
  stop();
  msg.textContent='';
  url=URL.createObjectURL(new Blob([files[current().id+'.wav']],{type:'audio/wav'}));
  const player=audio=new Audio(url);
  const fail=()=>{
    if (player!==audio) return;
    stop();
    msg.textContent=tr('재생할 수 없습니다. 다시 시도해 주세요.','Playback failed. Please try again.');
  };
  player.onplaying=()=>{
    if (player!==audio) return;
    data.startedAt ??= new Date().toISOString();
    timing=true;
    updateTimer();
    $('#play').classList.add('speaking');
  };
  player.onended=()=>{ if (player===audio) { plays++; lock(); stop(); } };
  player.onerror=fail;
  player.play().catch(fail);
};

function discard() {
  return !pending || confirm(tr('저장하지 않은 응답을 버릴까요?','Discard your unsaved response?'));
}
function go(i) {
  data.index=i;
  save();
  render();
  if ($('#question').getBoundingClientRect().top<0) $('#question').scrollIntoView({block:'start'});
}
$('#task').oninput=()=>{pending=true;msg.textContent='';};
$('#save').onclick=()=>{
  const heard=selected('heard'), pronunciation=selected('pronunciation');
  if (!plays || !heard || !pronunciation || !selected('voiceSound')) {
    msg.textContent=tr('소리를 듣고 세 문항에 답해 주세요.','Select what you heard, then rate the pronunciation and the voice.');
    return;
  }
  const item=current(), own=selected('own'), time=new Date().toISOString();
  const issues=$$('#issues input:checked').map(box=>box.value);
  updateTimer();
  data.ratings[item.id]={activeMs:Math.round(elapsed),heard,pronunciation,voiceSound:selected('voiceSound'),plays,issues,note:$('#note').value.trim(),time};
  if (own && own!==data.pairs[item.pair]?.value) data.pairs[item.pair]={value:own,time};
  for(let offset=1;offset<data.order.length;offset++){
    const i=(data.index+offset)%data.order.length;
    if (!answered(i)) return go(i);
  }
  save();
  render(true);
};
$('#jump').onchange=()=>{ if(discard()) go(Number($('#jump').value)); else $('#jump').value=data.index; };
$('#prev').onclick=()=>{if(discard()) go(data.index-1);};
$('#skip').onclick=()=>{if(discard()) go((data.index+1)%data.order.length);};
$('#language').onclick=()=>{
  if (!discard()) return;
  lang=tr('en','ko');
  translate();
  if (data) { save();render(!$('#done').hidden); }
};
$('#instructions').onclick=()=>{ $('#help').showModal(); updateTimer(); };
for (const b of $$('[data-close]')) b.onclick=()=>b.closest('dialog').close();
$('#erase').onclick=()=>{
  if (!confirm(tr('이 자료에 대한 모든 응답을 삭제할까요?','Delete every response for this set?'))) return;
  data=fresh(data.setId);
  $('#help').close();
  save();
  render();
};

function csv(rows) {
  const cell=value=>{
    let s=String(value??'');
    if (/^\s*[=+@-]/.test(s)) s="'"+s;
    return '"'+s.replaceAll('"','""')+'"';
  };
  return '\uFEFF'+rows.map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n';
}
function results() {
  const {zipSync,strToU8}=window.fflate;
  const ids=[data.reviewId,data.setId];
  const pairs=[['review_id','set_id','pair','own_pronunciation','saved_at']];
  for (const [pair,r] of Object.entries(data.pairs)) pairs.push([...ids,pair,r.value,r.time]);
  const rows=[['review_id','set_id','trial','clip_id','pair','left','right','heard','pronunciation','voice_sound','plays','active_ms','issues','note','saved_at']];
  data.order.forEach((t,i)=>{
    const r=answered(i);
    if (r) rows.push([...ids,i+1,t.id,t.pair,...t.options,r.heard,r.pronunciation,r.voiceSound,r.plays,r.activeMs,r.issues.join('|'),r.note,r.time]);
  });
  return zipSync({
    'listening.csv':strToU8(csv(rows)),
    'pairs.csv':strToU8(csv(pairs)),
    'comments.csv':strToU8(csv([['review_id','set_id','accent','comments','length','first_play_at','exported_at'],[...ids,data.accent,data.general,data.length,data.startedAt,new Date().toISOString()]])),
    'review.json':strToU8(JSON.stringify(data,null,2))
  });
}
$('#finish').onclick=()=>$('#export').click();
$('#export').onclick=()=>{
  stop();
  $('#saved-count').textContent=count()+' / '+data.order.length+tr(' 저장됨',' saved');
  $('#length').value=data.length || '';
  $('#accent').value=data.accent;
  $('#general').value=data.general;
  $('#export-status').textContent=pending?tr('저장 전인 응답은 포함되지 않습니다.','The current unsaved response is excluded.'):'';
  const share=$('#send-results');
  share.hidden=true;
  try {
    share.hidden=!navigator.share || !navigator.canShare?.({files:[ratingsFile()]});
  } catch { /* The ZIP download remains available. */ }
  $('#download').className=share.hidden?'primary':'outlined';
  $('#results').showModal();
  updateTimer();
};
for (const el of [$('#accent'),$('#general'),$('#length')]) el.oninput=()=>{data[el.id]=el.value;save();};
function ratingsFile() {
  return new File([results()],'ratings-'+data.reviewId.slice(0,8)+'.zip',{type:'application/zip'});
}
$('#send-results').onclick=async()=>{
  try {
    await navigator.share({files:[ratingsFile()]});
  } catch (error) {
    if (error.name!=='AbortError') $('#export-status').textContent=tr(
      '공유할 수 없습니다. ZIP 파일을 내려받아 보내 주세요.','Sharing is unavailable. Download and send the ZIP instead.');
  }
};
$('#download').onclick=()=>{
  try {
    const link=document.createElement('a');
    const file=ratingsFile();
    link.download=file.name;
    link.href=URL.createObjectURL(file);
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(link.href),60000);
    $('#export-status').textContent=tr('다운로드 폴더에서 ZIP 파일을 확인해 주세요.','Check your downloads for the ZIP file.');
  } catch { $('#export-status').textContent=tr('내보내기 실패. 다시 시도해 주세요.','Export failed. Please try again.'); }
};
window.addEventListener('beforeunload',e=>{if(pending){e.preventDefault();e.returnValue=true;}});
window.addEventListener('pagehide',stop);
translate();
function failed() {
  msg.textContent=tr('듣기 자료 ZIP을 열 수 없습니다. 받은 파일을 그대로 선택해 주세요.','Could not open this listening set. Choose the original review ZIP.');
}
if ($('#pack')) {
  const bytes=Uint8Array.from(atob($('#pack').textContent),c=>c.charCodeAt(0));
  start(bytes).catch(failed);
} else if (new URLSearchParams(location.search).has('test')) {
  const id=new URLSearchParams(location.search).get('test');
  async function join() {
    $('#invitation').hidden=false;
    $('#loading').hidden=false;
    $('#load-error').hidden=true;
    try {
      const {setId,pack}=await openInvitation(id,location.hash.slice(1));
      await start(pack,setId);
    } catch {
      $('#loading').hidden=true;
      $('#load-error').hidden=false;
    }
  }
  $('#retry').onclick=join;
  window.addEventListener('hashchange',()=>location.reload());
  join();
} else if (['#record','#practice'].includes(location.hash)) {
  location.replace('./studio.html'+location.hash);
} else {
  $('#loader').hidden=false;
  $('#choose').onclick=()=>$('#file').click();
  $('#file').onchange=async()=>{
    const file=$('#file').files[0];
    if (!file) return;
    $('#choose').disabled=true;
    try {
      if(file.size>64000000) throw Error('Size');
      await start(new Uint8Array(await file.arrayBuffer()));
    } catch { failed(); }
    finally { $('#choose').disabled=false;$('#file').value=''; }
  };
}
