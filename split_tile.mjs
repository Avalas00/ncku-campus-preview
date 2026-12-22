const CAP=16*1024*1024, SHA=/^[0-9a-f]{64}$/;
const integer=n=>Number.isSafeInteger(n)&&n>=0;
const sha=async buf=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buf)),x=>x.toString(16).padStart(2,'0')).join('');
export function validateSplitTile(tile,base){
 const root=new URL('./',base),dir=new URL('assets/scene01/',root),logical=new URL(tile.url,root);
 const parts=tile.parts;
 if(logical.origin!==dir.origin||!logical.pathname.startsWith(dir.pathname)||logical.search||logical.hash||!logical.pathname.endsWith('.glb')||!SHA.test(tile.sha256)||!integer(tile.bytes)||tile.bytes<20||tile.bytes>100*1024*1024||!Array.isArray(parts)||parts.length!==Math.ceil(tile.bytes/CAP)||parts.length<2)throw Error('split tile definition');
 let next=0;return parts.map((p,i)=>{const u=new URL(p.url,root),expected=logical.pathname.slice(0,-4)+'.'+tile.sha256+'.part'+String(i).padStart(2,'0')+'.bin';
  if(u.origin!==dir.origin||u.pathname!==expected||u.search||u.hash||p.index!==i||p.offset!==next||p.bytes!==Math.min(CAP,tile.bytes-next)||!SHA.test(p.sha256))throw Error('split part definition '+i);
  next+=p.bytes;return {...p,abs:u.href};});
}
export async function readSplitTile(tile,base,{abort=()=>false,request=(...args)=>fetch(...args)}={}){
 const plan=validateSplitTile(tile,base);
 if(!globalThis.crypto?.subtle)throw Error('split integrity needs HTTPS or localhost');
 const result=new Uint8Array(tile.bytes);
 for(const p of plan){if(abort())throw Error('split tile cancelled');
  const r=await request(p.abs,{mode:'same-origin',redirect:'error'});if(!r.ok)throw Error('split part HTTP '+r.status+' '+p.index);
  if(r.headers.has('content-length')&&r.headers.get('content-encoding')===null&&Number(r.headers.get('content-length'))!==p.bytes)throw Error('split part content-length '+p.index);
  const b=await r.arrayBuffer();if(abort())throw Error('split tile cancelled');if(b.byteLength!==p.bytes)throw Error('split part byte length '+p.index);
  if(await sha(b)!==p.sha256)throw Error('split part SHA-256 '+p.index);result.set(new Uint8Array(b),p.offset);
 }
 if(await sha(result)!==tile.sha256)throw Error('split tile SHA-256');
 const h=new DataView(result.buffer);if(h.getUint32(0,true)!==0x46546c67||h.getUint32(4,true)!==2||h.getUint32(8,true)!==result.byteLength)throw Error('split GLB header');
 if(abort())throw Error('split tile cancelled');return result.buffer;
}
