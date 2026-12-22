import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
export function startFallback(){
 const el=id=>document.getElementById(id), map=el('map'), select=el('choose'), msg=el('message'), hint=el('hint');
 const canvas=document.createElement('canvas');canvas.setAttribute('aria-label','校園模型俯視圖');canvas.tabIndex=0;map.prepend(canvas);
 const g=canvas.getContext('2d');if(!g){msg.textContent='此瀏覽器無法顯示 3D 或俯視圖。';return;}
 const tool=document.createElement('div');Object.assign(tool.style,{position:'absolute',right:'12px',bottom:'65px',display:'flex',gap:'5px'});map.append(tool);
 const say=t=>{msg.textContent=t;msg.hidden=!t;};
 const zoomIn=document.createElement('button'),zoomOut=document.createElement('button');for(const [b,title,txt] of [[zoomIn,'放大','＋'],[zoomOut,'縮小','－']]){b.type='button';b.textContent=txt;b.setAttribute('aria-label',title);tool.append(b);}
 el('orbit').textContent='俯視拖曳';el('orbit').disabled=true;el('walk').disabled=true;hint.textContent='2D 俯視備援 · 拖曳平移、＋／－或滾輪縮放。此模式不含步行。';
 let manifest,triangles=[],limits,epoch=0,cx=0,cz=0,scale=1,w=0,h=0;const v=[new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3()];
 function path(value){const u=new URL(value,location.href),prefix=new URL('./assets/',location.href);if(u.origin!==prefix.origin||!u.pathname.startsWith(prefix.pathname)||!u.pathname.endsWith('.glb'))throw Error('Invalid asset URL');return u.href;}
 function project(root){root.updateWorldMatrix(true,true);const out=[],meshes=[];let total=0;
  root.traverse(o=>{const p=o.geometry?.attributes?.position;if(o.isMesh&&p){const n=Math.floor((o.geometry.index?.count??p.count)/3);meshes.push([o,p,n]);total+=n;}});
  const stride=Math.max(1,Math.ceil(total/60000));
  for(const [o,p,n] of meshes){const idx=o.geometry.index;const mats=[].concat(o.material||[]),groups=o.geometry.groups;
   const palette=mats.map(m=>m?.color?'#'+m.color.getHexString(THREE.SRGBColorSpace):'#a1a9a3');
   function add(j,i){for(let k=0;k<3;k++){const m=3*j+k;v[k].fromBufferAttribute(p,idx?idx.getX(m):m).applyMatrix4(o.matrixWorld);}
    const [a,b,c]=v;if(!Number.isFinite(a.x+a.y+a.z+b.x+b.y+b.z+c.x+c.y+c.z))return;
    if(Math.abs((b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x))<.008)return;
    out.push([a.x,a.z,b.x,b.z,c.x,c.z,(a.y+b.y+c.y)/3,palette[i]||'#a1a9a3']);}
   if(groups.length>1){for(const gr of groups){const end=Math.min(n,Math.floor((gr.start+gr.count)/3));for(let j=Math.floor(gr.start/3);j<end;j+=stride)add(j,gr.materialIndex);}}
   else for(let j=0;j<n;j+=stride)add(j,groups[0]?.materialIndex??0);
  }
  return out.sort((a,b)=>a[6]-b[6]);
 }
 function draw(){const ratio=Math.min(window.devicePixelRatio||1,1.5);w=map.clientWidth;h=map.clientHeight;if(!w||!h)return;
  const W=Math.round(w*ratio),H=Math.round(h*ratio);if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H;}
  g.setTransform(ratio,0,0,ratio,0,0);g.fillStyle='#233547';g.fillRect(0,0,w,h);
  const sx=x=>(x-cx)*scale+w/2,sy=z=>(z-cz)*scale+h/2;for(const t of triangles){const x1=sx(t[0]),y1=sy(t[1]),x2=sx(t[2]),y2=sy(t[3]),x3=sx(t[4]),y3=sy(t[5]);if(Math.max(x1,x2,x3)<0||Math.min(x1,x2,x3)>w||Math.max(y1,y2,y3)<0||Math.min(y1,y2,y3)>h)continue;
   g.fillStyle=t[7];g.beginPath();g.moveTo(x1,y1);g.lineTo(x2,y2);g.lineTo(x3,y3);g.closePath();g.fill();}
  g.fillStyle='#eaf4fb';g.font='600 13px system-ui';g.fillText('↑ 北',w-40,23);
 }
 let raf=0;const redraw=()=>{if(!raf)raf=requestAnimationFrame(()=>{raf=0;draw();});};
 function fit(){if(!limits)return;w=map.clientWidth;h=map.clientHeight;const [a,b,c,d]=limits;cx=(a+c)/2;cz=(b+d)/2;scale=Math.max(.02,.89*Math.min(w/Math.max(1,c-a),h/Math.max(1,d-b)));redraw();}
 function zoom(k,x=w/2,y=h/2){const old=scale;scale=Math.min(30,Math.max(.03,old*k));cx+=(x-w/2)*(1/old-1/scale);cz+=(y-h/2)*(1/old-1/scale);redraw();}
 zoomIn.onclick=()=>zoom(1.3);zoomOut.onclick=()=>zoom(1/1.3);el('reset').onclick=fit;new ResizeObserver(redraw).observe(map);
 const touches=new Map(),distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
 canvas.addEventListener('pointerdown',e=>{canvas.setPointerCapture(e.pointerId);touches.set(e.pointerId,[e.offsetX,e.offsetY]);});
 canvas.addEventListener('pointermove',e=>{const before=touches.get(e.pointerId);if(!before)return;const other=[...touches].find(([id])=>id!==e.pointerId)?.[1];const after=[e.offsetX,e.offsetY];touches.set(e.pointerId,after);
  if(other){const a=distance(before,other),b=distance(after,other);if(a>6&&b>6)zoom(b/a,(after[0]+other[0])/2,(after[1]+other[1])/2);}
  else{cx+=(before[0]-after[0])/scale;cz+=(before[1]-after[1])/scale;redraw();}});
 for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,e=>touches.delete(e.pointerId));
 canvas.addEventListener('wheel',e=>{e.preventDefault();zoom(e.deltaY<0?1.12:1/1.12,e.offsetX,e.offsetY);},{passive:false});
 canvas.addEventListener('keydown',e=>{const k=e.key;if(k==='+'||k==='=')zoom(1.25);else if(k==='-')zoom(.8);else if(k==='ArrowLeft')cx-=35/scale;else if(k==='ArrowRight')cx+=35/scale;else if(k==='ArrowUp')cz-=35/scale;else if(k==='ArrowDown')cz+=35/scale;else return;e.preventDefault();redraw();});
 const states={base:'底模，尚未逐棟驗收',partial:'局部完成，整區未驗收',building:'調整中',reviewed:'按下列範圍驗收'};
 async function show(c){const ticket=++epoch;triangles=[];limits=null;redraw();el('title').textContent=c?.name||'八校區地理總覽';el('state').textContent=c?(c.integrated?'Blender 同場景模型｜俯視、不含步行':(states[c.status]||'未驗收')):'共用地理底圖，非實景完工。';
  el('notes').replaceChildren();for(const t of c?.notes||manifest.notes||[]){const li=document.createElement('li');li.textContent=t;el('notes').append(li);}
  el('version').textContent=manifest.version+' · 簡化俯視備援。';
  if(c?.slug==='chengkung'){el('state').textContent='成功校區新版需要 WebGL';say('瀏覽器目前未啟用 WebGL，不顯示舊成功校區模型或俯視替代圖。');return;}
  const src=c?.url||(!c&&(typeof manifest.overview==='string'?manifest.overview:manifest.overview?.url));if(!src){say('這區目前沒有可開啟的模型檔。');return;}say('載入模型的俯視資料…');
  const loader=new GLTFLoader();try{const asset=await loader.loadAsync(path(src));if(ticket!==epoch)return;const b=new THREE.Box3().setFromObject(asset.scene);
    triangles=project(asset.scene);if(!triangles.length)throw Error('No projected triangles');limits=c?.bounds?.length===4?c.bounds:[b.min.x,b.min.z,b.max.x,b.max.z];fit();say('瀏覽器未啟用 WebGL，顯示模型簡化俯視圖。');
  }catch(e){if(ticket===epoch){say('俯視資料未能載入，請稍後重試。');console.warn(e);}}}
 (async()=>{try{const r=await fetch('./data/campuses.json?v=nativeR3');if(!r.ok)throw Error(r.status);manifest=await r.json();for(const c of manifest.campuses){select.add(new Option(c.name+'｜'+({base:'底模',partial:'局部完成',building:'調整中',reviewed:'已驗收'}[c.status]||'未驗收'),c.slug));}select.onchange=()=>{const c=manifest.campuses.find(x=>x.slug===select.value),u=new URL(location.href);if(c)u.searchParams.set('campus',c.slug);else u.searchParams.set('campus','overview');history.replaceState(null,'',u);show(c);};const initial=manifest.campuses.find(c=>c.slug===(new URLSearchParams(location.search).get('campus')||manifest.defaultCampus));if(initial)select.value=initial.slug;await show(initial);}catch(e){say('校園清單未能載入。');console.warn(e);}})();
}

