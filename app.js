import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
const $=id=>document.getElementById(id), map=$('map'), msg=$('message'), choose=$('choose');
const note=t=>{msg.textContent=t||'';msg.hidden=!t;};
const scene=new THREE.Scene();scene.background=new THREE.Color(0x8da9bb);
const camera=new THREE.PerspectiveCamera(57,1,.12,12000);
let renderer;
try {renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'default'});}
catch {note('這個瀏覽器目前無法啟用 WebGL。可換 Safari、Chrome 或 Edge 再試。');}
scene.add(new THREE.HemisphereLight(0xecf6ff,0x687468,2.2));
const sun=new THREE.DirectionalLight(0xffeccd,2.1);sun.position.set(-160,420,-230);scene.add(sun);
const loader=new GLTFLoader();let orbit,manifest,campus,model,request=0,mode='orbit',yaw=0,pitch=0,drag,walkPos,rect,ready=false;
const keys=new Set(), pressed=new Set(), UP=new THREE.Vector3(0,1,0);let guide=null,routeLine=null;
const posOk=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
const boxOk=v=>Array.isArray(v)&&v.length===4&&v.every(Number.isFinite)&&v[2]>v[0]&&v[3]>v[1];
const inBox=(p,b)=>p.x>=b[0]&&p.x<=b[2]&&p.z>=b[1]&&p.z<=b[3];
const canWalk=c=>!!c&&(!c.integrated||posOk(c.spawn));
const labels={base:'已有底模｜尚未逐棟驗收',partial:'局部完成｜整區尚未驗收',building:'調整中｜不是已驗收成果',reviewed:'已驗收（依下方列明範圍）'};
function showScope(c){
  $('title').textContent=c?.name||'八校區地理總覽';
  $('state').textContent=c?(c.integrated?'Blender 精模與原本道路在同一場景｜部分區域':(labels[c.status]||'未驗收')):'八校區地理底模｜非逐棟精建版。';
  $('notes').replaceChildren();
  for(const v of c?.notes||manifest?.notes||[]){const li=document.createElement('li');li.textContent=v;$('notes').append(li);}
  if(manifest?.version)$('version').textContent=manifest.version+' · 同校區連續移動；模型視角不代表真實通行。';buildStops(c);
}
function buildStops(c){const bar=$('stops');if(!bar)return;bar.replaceChildren();for(const stop of c?.stops||[]){if(!stop?.name||!posOk(stop.position))continue;const b=document.createElement('button');b.type='button';b.textContent=stop.name;b.onclick=()=>{stopGuide(); if(stop.orbitTarget){focusDetail(stop.orbitTarget);}else {startWalk(stop);renderer?.domElement.focus({preventScroll:true});}};bar.append(b);}const rs=c?.routes||[];
 if(rs.length){
   const long=rs.flatMap((r,i)=>i?r.points.slice(1):r.points);
   const short=[...rs[rs.length-1].points].reverse();
   for(const [label,points,target] of [['沿線走四處',long,'已抵達圖書館後側警衛室。'],['警衛室走到總圖',short,'已抵達總圖後側。']]){
     const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=()=>{if(!ready||!model)return;if(guide?.button===b){stopGuide();return;}
     startWalk({position:points[0],headingY:headingTo(points[0],points[1])});
     if(mode==='walk'){guide={points,next:1,button:b,label,target};b.textContent='停止沿路走';}};bar.prepend(b);
   }
 }
 bar.hidden=!bar.childElementCount;}
function headingTo(a,b){return THREE.MathUtils.radToDeg(Math.atan2(-(b[0]-a[0]),-(b[2]-a[2])));}
function stopGuide(){if(guide?.button)guide.button.textContent=guide.label;guide=null;}
function advanceGuide(dt){
 if(!guide)return;const v=guide.points[guide.next];if(!v){const target=guide.target;stopGuide();note(target);return;}
 const q=new THREE.Vector3().fromArray(v),dx=q.x-walkPos.x,dz=q.z-walkPos.z,d=Math.hypot(dx,dz),step=Math.max(0,dt*2.6);
 if(d<.0001||d<=step){walkPos.copy(q);guide.next++;}
 else {const h=step/d;walkPos.lerp(q,h);}
 if(d>.03&&(!drag)){const a=Math.atan2(-dx,-dz);yaw+=Math.atan2(Math.sin(a-yaw),Math.cos(a-yaw))*Math.min(1,dt*6);turn();}
 camera.position.copy(walkPos);
}
function focusDetail(id){
 if(!model||!ready)return;
 const obj=model.getObjectByName(id);if(!obj)return;
 setMode('orbit');const b=new THREE.Box3().setFromObject(obj),ctr=b.getCenter(new THREE.Vector3()),sz=b.getSize(new THREE.Vector3()),d=Math.max(sz.x,sz.y,sz.z,7);
 orbit.target.copy(ctr);camera.position.copy(ctr).add(new THREE.Vector3(.98*d,.59*d,.91*d));orbit.update();
}
function routeOverlay(c){
 const r=c?.routes?.flatMap((r,i)=>i?r.points.slice(1):r.points);if(!r?.length)return;
 const p=r.map(a=>new THREE.Vector3(a[0],a[1]-1.57,a[2]));
 routeLine=new THREE.Line(new THREE.BufferGeometry().setFromPoints(p),new THREE.LineDashedMaterial({color:0x3a9f88,dashSize:1.2,gapSize:.5,transparent:true,opacity:.85}));routeLine.computeLineDistances();scene.add(routeLine);
}
function floorFor(p,c){
 const routes=c?.routes||[];if(!routes.length)return null;
 let best=Infinity, y=null;
 for(const route of routes){
   const radius=route.radiusM;if(!Number.isFinite(radius)||radius<=0||!Array.isArray(route.points))continue;
   for(let i=1;i<route.points.length;i++){
      const a=route.points[i-1],b=route.points[i];if(!posOk(a)||!posOk(b))continue;
      const x=b[0]-a[0],z=b[2]-a[2],den=x*x+z*z;if(!den)continue;
      const t=THREE.MathUtils.clamp(((p.x-a[0])*x+(p.z-a[2])*z)/den,0,1),d2=(p.x-a[0]-t*x)**2+(p.z-a[2]-t*z)**2;
      if(d2<=radius*radius&&d2<best){best=d2;y=THREE.MathUtils.lerp(a[1],b[1],t);}
   }
 }
 return y;
}
function resetInput(){keys.clear();pressed.clear();drag=null;}
function setMode(next){
  stopGuide();mode=next==='walk'&&canWalk(campus)&&ready?'walk':'orbit';
  if(orbit)orbit.enabled=mode==='orbit';
  $('walk').setAttribute('aria-pressed',String(mode==='walk'));
  $('orbit').setAttribute('aria-pressed',String(mode==='orbit'));
  $('pad').hidden=mode!=='walk';resetInput();
  $('hint').textContent=mode==='walk'?'拖曳看四周 · 鍵盤 WASD／方向鍵或螢幕方向鍵':'拖曳旋轉 · 雙指捏合／滾輪縮放 · 雙指拖曳／右鍵平移';
}
function turn(){camera.rotation.set(pitch,yaw,0,'YXZ');}
function resize(){if(!renderer)return;const x=map.clientWidth,y=map.clientHeight;if(x&&y){camera.aspect=x/y;camera.updateProjectionMatrix();renderer.setSize(x,y,false);}}
function fit(){
  if(!model)return;
  const b=new THREE.Box3().setFromObject(model);if(b.isEmpty())return;
  const center=b.getCenter(new THREE.Vector3()),size=b.getSize(new THREE.Vector3());
  if(campus?.center){center.x=campus.center[0];center.z=campus.center[2];}
  const extent=campus?.bounds;const horizontal=extent?Math.max(extent[2]-extent[0],extent[3]-extent[1],12):Math.max(size.x,size.z,12),d=horizontal*Math.max(1.04,.75/camera.aspect);
  orbit.target.copy(center);camera.position.copy(center).add(new THREE.Vector3(.68*d,.78*d,.72*d));
  orbit.maxDistance=Math.max(100,d*3.2);orbit.minDistance=3;orbit.update();
}
function startWalk(stop){
  if(!canWalk(campus)||!ready)return;
  const b=new THREE.Box3().setFromObject(model), auto=b.getCenter(new THREE.Vector3());
  const s=stop?.position||campus.spawn||campus.center||[auto.x,1.65,auto.z];
  const candidate=new THREE.Vector3().fromArray(s);const nextRect=boxOk(campus.bounds)?campus.bounds:[b.min.x,b.min.z,b.max.x,b.max.z];const zones=(campus.walkZones||[]).filter(boxOk);const floor=floorFor(candidate,campus);if(!inBox(candidate,nextRect)||(zones.length&&!zones.some(z=>inBox(candidate,z)))||(campus.routes?.length&&floor===null)){note('這個步行起點不在已驗證的路線上。');return;} if(floor!==null)candidate.y=floor;walkPos=candidate;rect=nextRect;note('');
  camera.position.copy(walkPos);yaw=THREE.MathUtils.degToRad(stop?.headingY??campus.headingY??0);pitch=-.05;turn();setMode('walk');
}
function dispose(root){
  if(!root)return;const geo=new Set(),mat=new Set(),tex=new Set();
  root.traverse(o=>{if(o.geometry)geo.add(o.geometry);for(const m of [].concat(o.material||[])){mat.add(m);for(const v of Object.values(m))if(v?.isTexture)tex.add(v);}});
  geo.forEach(g=>g.dispose());mat.forEach(m=>m.dispose());tex.forEach(t=>t.dispose());
}
function safeAsset(value){const p=new URL(value,location.href),prefix=new URL('./assets/',location.href);if(p.origin!==prefix.origin||!p.pathname.startsWith(prefix.pathname)||!p.pathname.endsWith('.glb'))throw Error('Unexpected asset URL');return p.href;}
async function openCampus(c){
  const token=++request,path=c?.url||(!c&&(typeof manifest?.overview==='string'?manifest.overview:manifest?.overview?.url));
  campus=c;ready=false;setMode('orbit');showScope(c);$('walk').disabled=true;
  if(routeLine){scene.remove(routeLine);routeLine.geometry.dispose();routeLine.material.dispose();routeLine=null;}if(model){scene.remove(model);dispose(model);model=null;}
  if(!path){note('這區目前沒有可開啟的模型檔。');return;}
  note('正在載入'+(c?.name||'八校區底圖')+'…');
  try{
    const result=await loader.loadAsync(safeAsset(path),evt=>{if(token===request&&evt.lengthComputable)note('正在載入'+(c?.name||'八校區底圖')+' '+Math.round(evt.loaded/evt.total*100)+'%…');});
    if(token!==request){dispose(result.scene);return;}
    model=result.scene;scene.add(model);routeOverlay(c);ready=true;$('walk').disabled=!canWalk(c);fit();if(c?.integrated)focusDetail('ciis');note('');
  }catch(err){if(token===request){note('模型未能載入。請重新選擇校區或稍後再試。');console.warn(err);}}
}
async function index(){
 const r=await fetch('./data/campuses.json?v=walk02');if(!r.ok)throw Error(r.status);manifest=await r.json();if(!Array.isArray(manifest.campuses))throw Error('Invalid campuses');
 for(const c of manifest.campuses){choose.add(new Option(c.name+'｜'+({base:'底模',partial:'局部完成',building:'調整中',reviewed:'已驗收'}[c.status]||'未驗收'),c.slug));}
 const requested=new URLSearchParams(location.search).get('campus');const initial=manifest.campuses.find(c=>c.slug===(requested||manifest.defaultCampus));if(initial)choose.value=initial.slug;
 return initial;
}
if(renderer){
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.03;
  const canvas=renderer.domElement;canvas.setAttribute('aria-label','拖曳瀏覽校園模型');canvas.tabIndex=0;map.prepend(canvas);
  orbit=new OrbitControls(camera,canvas);orbit.enableDamping=true;orbit.maxPolarAngle=Math.PI*.49;camera.position.set(42,55,42);orbit.update();resize();new ResizeObserver(resize).observe(map);
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();note('裝置暫停了 3D 畫面，請重新整理。');});
  canvas.addEventListener('pointerdown',e=>{if(mode==='walk'&&!drag){canvas.setPointerCapture(e.pointerId);drag={id:e.pointerId,x:e.clientX,y:e.clientY};}});
  canvas.addEventListener('pointermove',e=>{if(mode==='walk'&&drag?.id===e.pointerId){yaw-=(e.clientX-drag.x)*.006;pitch=THREE.MathUtils.clamp(pitch-(e.clientY-drag.y)*.006,-1.32,1.32);drag.x=e.clientX;drag.y=e.clientY;turn();}});
  for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,e=>{if(drag?.id===e.pointerId)drag=null;});
  const keymap={arrowup:'w',arrowleft:'a',arrowdown:'s',arrowright:'d',w:'w',a:'a',s:'s',d:'d'};
  window.addEventListener('keydown',e=>{const k=keymap[e.key.toLowerCase()];if(mode==='walk'&&k&&!['SELECT','INPUT','BUTTON','TEXTAREA'].includes(e.target.tagName)){stopGuide();keys.add(k);e.preventDefault();}});
  window.addEventListener('keyup',e=>keys.delete(keymap[e.key.toLowerCase()]));window.addEventListener('blur',resetInput);document.addEventListener('visibilitychange',()=>{if(document.hidden)resetInput();});
  for(const b of $('pad').querySelectorAll('button')){
    b.addEventListener('pointerdown',e=>{b.setPointerCapture(e.pointerId);stopGuide();pressed.add(b.dataset.key);e.preventDefault();});
    for(const event of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(event,()=>pressed.delete(b.dataset.key));
  }
  $('orbit').onclick=()=>{setMode('orbit');fit();};$('walk').onclick=()=>{startWalk();canvas.focus({preventScroll:true});};
  $('reset').onclick=()=>{if(mode==='walk'){startWalk();canvas.focus({preventScroll:true});}else fit();};
  choose.addEventListener('change',()=>{const c=manifest?.campuses.find(v=>v.slug===choose.value),u=new URL(location.href);if(c)u.searchParams.set('campus',c.slug);else u.searchParams.set('campus','overview');history.replaceState(null,'',u);openCampus(c);});
  const front=new THREE.Vector3(),right=new THREE.Vector3(),move=new THREE.Vector3(),candidate=new THREE.Vector3();let last=performance.now();
  renderer.setAnimationLoop(now=>{const dt=Math.min(.05,(now-last)/1000);last=now;if(mode==='walk'&&walkPos){if(guide){advanceGuide(dt);renderer.render(scene,camera);return;}const on=k=>+(keys.has(k)||pressed.has(k)),f=on('w')-on('s'),s=on('d')-on('a');if(f||s){camera.getWorldDirection(front);front.y=0;front.normalize();right.crossVectors(front,UP).normalize();move.copy(front).multiplyScalar(f).addScaledVector(right,s).normalize();candidate.copy(walkPos).addScaledVector(move,dt*(campus.integrated?3:5));if(rect?.length===4){candidate.x=THREE.MathUtils.clamp(candidate.x,rect[0],rect[2]);candidate.z=THREE.MathUtils.clamp(candidate.z,rect[1],rect[3]);}const safe=(campus.walkZones||[]).filter(boxOk),floor=floorFor(candidate,campus);if((!safe.length||safe.some(z=>inBox(candidate,z)))&&(!campus.routes?.length||floor!==null)){if(floor!==null)candidate.y=floor;walkPos.copy(candidate);}camera.position.copy(walkPos);}}else orbit.update();renderer.render(scene,camera);});
  index().then(openCampus).catch(e=>{note('校園清單未能載入。請重新整理，並確認你是從網頁網址開啟。');console.warn(e);});
} else {
  import('./fallback2d.js?v=walk02').then(m=>m.startFallback()).catch(console.warn);
}
