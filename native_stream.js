import {readSplitTile, validateSplitTile} from './split_tile.mjs';
import * as THREE from 'three';
import {batchNativeTile} from './tile_batch.js';
export async function openNativeWorld({loader,manifestURL='data/native-tiles.json',quality='desktop',beforeBatch=()=>{},start=[23,1.97,21],progress=()=>{},failed=()=>{},abort=()=>false}){
 const base=new URL('./',location.href),murl=new URL(manifestURL,base);if(murl.origin!==base.origin)throw Error('native manifest origin');
 const r=await fetch(murl);if(!r.ok)throw Error('native manifest '+r.status);
 const m=await r.json(),ts=m.tiles;
 if(!Array.isArray(ts)||!ts.length||m.sourceTriangles!==ts.reduce((n,t)=>n+t.triangles,0)||m.sourceMeshes!==ts.reduce((n,t)=>n+t.sourceMeshes,0))throw Error('native manifest incomplete');
 const path=new URL('assets/scene01/',base);const ids=new Set();
 for(const t of ts){const u=new URL(t.url,base);if(u.origin!==base.origin||!u.pathname.startsWith(path.pathname)||!u.pathname.endsWith('.glb')||ids.has(t.url)||t.bounds?.length!==4||!t.bounds.every(Number.isFinite))throw Error('native tile definition invalid');ids.add(t.url);t.abs=u.href;if(t.parts!==undefined)validateSplitTile(t,base);}
 const dist=(p,b)=>Math.hypot(Math.max(b[0]-p.x,p.x-b[2],0),Math.max(b[1]-p.z,p.z-b[3],0));
 const origin=new THREE.Vector3(...start),rank=x=>x.layer==='network'?0:x.layer==='native'?1:2;
 ts.sort((a,b)=>rank(a)-rank(b)||dist(origin,a.bounds)-dist(origin,b.bounds)||a.url.localeCompare(b.url));
 const root=new THREE.Group(),loaded=new Map(),inflight=new Map();let dead=false,mobileRun=false,mobilePos=null;
 const dispose=o=>{const tex=new Set(),mats=new Set(),geo=new Set();
 o?.traverse(x=>{if(x.geometry)geo.add(x.geometry);for(const m of [].concat(x.material||[])){mats.add(m);for(const v of Object.values(m))if(v?.isTexture)tex.add(v);}});
 geo.forEach(g=>g.dispose());mats.forEach(m=>m.dispose());const images=new Set();
 tex.forEach(t=>{if(t.source?.data?.close)images.add(t.source.data);t.dispose();});images.forEach(i=>i.close());
 };
 const isDead=()=>dead||abort();
 function get(t){
  if(loaded.has(t.url))return Promise.resolve(loaded.get(t.url));if(inflight.has(t.url))return inflight.get(t.url);
  const p=(t.parts?readSplitTile(t,base,{abort:isDead}).then(bytes=>loader.parseAsync(bytes,new URL('.',t.abs).href)):loader.loadAsync(t.abs)).then(g=>{if(isDead()){dispose(g.scene);return null;}beforeBatch(g.scene,t);const stats=batchNativeTile(g.scene);(root.userData.batchedTiles??=[]).push(stats);root.add(g.scene);root.userData.nativeRevision=(root.userData.nativeRevision||0)+1;loaded.set(t.url,g.scene);progress({loaded:loaded.size,total:ts.length,quality});return g.scene;}).finally(()=>inflight.delete(t.url));inflight.set(t.url,p);return p;
 }
 async function many(list){const err=[];let i=0;const worker=async()=>{while(i<list.length&&!isDead()){const t=list[i++];try{await get(t);}catch(e){err.push(t.url);}}};await Promise.all(Array.from({length:Math.min(3,list.length)},worker));if(err.length)throw Error('native tiles failed '+err.join(','));}
 const pick=(p,radius)=>ts.filter(t=>t.layer==='network'||dist(p,t.bounds)<radius);
 root.userData.nativeDispose=()=>{dead=true;for(const o of loaded.values()){root.remove(o);dispose(o);}loaded.clear();};
 if(quality==='desktop'){
  try{await many(ts);}catch(e){root.userData.nativeDispose();throw e;}if(!isDead()&&loaded.size!==ts.length){root.userData.nativeDispose();throw Error('native world incomplete');}
 }else{
  try{await many(pick(origin,114));}catch(e){root.userData.nativeDispose();throw e;}
  root.userData.nativeUpdate=p=>{mobilePos=p.clone();if(mobileRun||isDead())return;mobileRun=true;void(async()=>{try{while(mobilePos&&!isDead()){const now=mobilePos;mobilePos=null;await many(pick(now,114));for(const t of ts){if(t.layer==='network'||dist(now,t.bounds)<165)continue;const o=loaded.get(t.url);if(o){root.remove(o);dispose(o);loaded.delete(t.url);root.userData.nativeRevision=(root.userData.nativeRevision||0)+1;}}}}catch(e){failed(e);}finally{mobileRun=false;}})();};
 }
 return {scene:root,metadata:m};
}
