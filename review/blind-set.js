export function readPack(bytes,fflate) {
  if (bytes.length>64000000) throw Error('Size');
  let size=0;
  const seen=new Set();
  const archive=fflate.unzipSync(bytes,{filter: entry=>{
    size+=entry.size;
    if (entry.compression!==0 || entry.size!==entry.originalSize || !entry.size ||
        size>64000000 || entry.size>300000 || seen.has(entry.name) ||
        !/^(items\.json|[a-f0-9]{16}\.wav)$/.test(entry.name)) throw Error('Entry');
    seen.add(entry.name);
    return true;
  }});
  const {version,trials}=JSON.parse(fflate.strFromU8(archive['items.json']));
  if (version!==1 || !Array.isArray(trials) || !trials.length || trials.length>512 ||
      new Set(trials.map(t=>t.id)).size!==trials.length || seen.size!==trials.length+1) throw Error('Set');
  for(const {id,block,choices} of trials) {
    if (!/^[0-9a-f]{16}$/.test(id) || !/^[0-9a-f]{16}$/.test(block) || !/^[가-힣]{2}$/.test(choices) ||
        choices[0]===choices[1] || [...choices].sort().join('')!==choices) throw Error('Trial');
    const wav=archive[id+'.wav'];
    const header=new DataView(wav.buffer,wav.byteOffset,wav.byteLength);
    const word=i=>header.getUint32(i,true);
    if (wav.length<9644 || wav.length%2 || word(0)!==0x46464952 || word(4)!==wav.length-8 ||
        word(8)!==0x45564157 || word(12)!==0x20746d66 || word(16)!==16 || word(20)!==65537 ||
        word(24)!==48000 || word(28)!==96000 || word(32)!==1048578 ||
        word(36)!==0x61746164 || word(40)!==wav.length-44) throw Error('WAV');
  }
  return {archive,trials};
}

function shuffle(items) {
  for(let i=items.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [items[i],items[j]]=[items[j],items[i]];
  }
  return items;
}

// Sample matched clips without learning their sources or the target.
// Use one member of each block per pass so repeats are spaced apart.
export function sessionOrder(trials) {
  const groups=new Map();
  for (const t of trials) {
    if (!groups.has(t.block)) groups.set(t.block,[]);
    groups.get(t.block).push(t);
  }
  const width=groups.values().next().value.length;
  if (width>10 || [...groups.values()].some(g=>g.length!==width ||
      g.some(t=>t.choices!==g[0].choices))) throw Error('Unbalanced set');
  const chosen=[], used=new Set();
  for (const group of shuffle([...groups.values()])) {
    if (used.has(group[0].choices)) continue;
    chosen.push(shuffle(group));
    used.add(group[0].choices);
    if (chosen.length===Math.floor(10/width)) break;
  }
  const order=[];
  for (let pass=0;pass<width;pass++) {
    const round=shuffle(chosen.map(group=>group[pass]));
    // Avoid the last two pairs from the previous pass at the start.
    for (let j=0;j<round.length;j++) {
      const recent=order.slice(-2).map(t=>t.pair);
      const k=round.findIndex((t,i)=>i>=j && !recent.includes(t.choices));
      if (k>j) [round[j],round[k]]=[round[k],round[j]];
      const {id,choices}=round[j];
      order.push({id,pair:choices,options:shuffle([...choices]).join('')});
    }
  }
  return order;
}

// Invitations carry a fresh AES-GCM key in the URL fragment. Only the
// short public identifier is sent when requesting the sealed packet.
export async function openInvitation(id, fragment, request=fetch) {
  if (!/^[0-9a-f]{16}$/.test(id) || !/^[A-Za-z0-9_-]{43}$/.test(fragment)) {
    throw Error('Incomplete invitation');
  }
  const raw=atob(fragment.replaceAll('-','+').replaceAll('_','/')+'=');
  const key=await crypto.subtle.importKey('raw',Uint8Array.from(raw,c=>c.charCodeAt(0)),
    'AES-GCM',false,['decrypt']);
  const response=await request('./invitations/'+id+'.bin',{
    cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'
  });
  if (!response.ok) throw Error('Invitation unavailable');
  const bytes=new Uint8Array(await response.arrayBuffer());
  if (bytes.length<61 || bytes.length>3200000) throw Error('Invalid invitation');
  const clear=new Uint8Array(await crypto.subtle.decrypt({
    name:'AES-GCM',iv:bytes.subarray(0,12),additionalData:new TextEncoder().encode(id)
  },key,bytes.subarray(12)));
  const setId=Array.from(clear.subarray(0,32),v=>v.toString(16).padStart(2,'0')).join('');
  return {setId,pack:clear.subarray(32)};
}
