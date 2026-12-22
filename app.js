import {v16gBrickNoAtlas} from './brick_world_qa.mjs';
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {openNativeWorld} from './native_stream.js';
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
const query=new URLSearchParams(location.search);

const q=query.get('quality'),quality=q==='desktop'||q==='area'?q:(matchMedia('(pointer: coarse) and (max-width: 850px)').matches?'area':'desktop');
const nativeOn=c=>c?.slug==='chengkung';

const lightDir=new THREE.Vector3(.371468544,.711981297,.595897496).normalize();
const shadowSpec={ 't2_1--native--00':[[72,76,79,80],[73,77,78,81]], 't1_1--native--00':[[],[0,1,2,3,4,5,6]] };
let shadowActive=false, privateSkyRT=null;
async function loadPrivateSky(){
 const res=await fetch('./assets/ncku-nishita-256x128-rgba16le.bin');if(!res.ok)throw Error('QA sky file absent');const buf=await res.arrayBuffer();if(buf.byteLength!==262144)throw Error('QA sky probe len');
 const q=new THREE.DataTexture(new Uint16Array(buf),256,128,THREE.RGBAFormat,THREE.HalfFloatType);
 q.mapping=THREE.EquirectangularReflectionMapping;q.colorSpace=THREE.LinearSRGBColorSpace;q.magFilter=q.minFilter=THREE.LinearFilter;q.flipY=false;q.needsUpdate=true;
 const pre=new THREE.PMREMGenerator(renderer);try{return pre.fromEquirectangular(q);}finally{q.dispose();pre.dispose();}
}
function glassOnlySky(tile,t,rt){
 if(t.url.split('/').at(-1)!=='t2_1--native--00.glb')return false;
 const m=tile.getObjectByName('t2_1--native--00-part-0078');if(!m?.isMesh||!m.material?.isMeshPhysicalMaterial||+m.material.transmission!==0)throw Error('QA source glass invariant');
 const M=m.material.clone();M.envMap=rt.texture;
 M.envMapIntensity=.65;
 {
  M.customProgramCacheKey=()=> 'ncku-library-specular-sky-only-v1';
  M.onBeforeCompile=shader=>{
   const anchor='#include <lights_fragment_maps>',old='iblIrradiance += getIBLIrradiance( geometryNormal );';
   const maps=THREE.ShaderChunk.lights_fragment_maps; if(!maps.includes(old)||!shader.fragmentShader.includes(anchor))throw Error('QA glass shader layout changed');
   shader.fragmentShader=shader.fragmentShader.replace(anchor,maps.replace(old,'/* Diffuse hemisphere lighting is already supplied. */'));
  };
 }
 m.material=M;return true;
}

function beforeLibraryBatch(g,t,stats){
 const tag=t.url.split('/').at(-1)?.replace(/\.glb$/,'');const modes=shadowSpec[tag];if(!modes)return;
 for(let pass=0;pass<2;pass++)for(const i of modes[pass]){
  const id=tag+'-part-'+String(i).padStart(4,'0');const node=g.getObjectByName(id);if(!node){stats.missing.push(id);continue;}let n=0;
  node.traverse(m=>{if(!m.isMesh)return;n++;m.receiveShadow=true;if(pass===0){m.castShadow=true;stats.casters++;stats.castTris+=(m.geometry.index?.count??m.geometry.attributes.position.count)/3;}stats.receivers++;});if(!n)stats.missing.push(id);
 }
}
function stopLibraryShadow(){
 if(!shadowActive)return;shadowActive=false;sun.castShadow=false;renderer.shadowMap.enabled=false;renderer.shadowMap.autoUpdate=true;
 sun.shadow.dispose();sun.shadow.map=null;sun.shadow.autoUpdate=true;sun.shadow.needsUpdate=false;
 sun.target.position.set(0,0,0);sun.target.removeFromParent();sun.position.copy(lightDir).multiplyScalar(1000);delete map.dataset.shadowQA;delete map.dataset.shadowMap;
}
function startLibraryShadow(stats){
 if(!renderer||renderer.getContext().isContextLost()||renderer.capabilities.maxTextureSize<2048||stats.missing.length||!stats.casters||!stats.receivers){map.dataset.shadowQA=JSON.stringify({state:'blocked',...stats});return;}
 shadowActive=true;const center=new THREE.Vector3(172,10,124);sun.target.position.copy(center);scene.add(sun.target);sun.position.copy(center).addScaledVector(lightDir,120);
 renderer.shadowMap.type=THREE.PCFShadowMap;renderer.shadowMap.enabled=true;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
 sun.castShadow=true;const st=sun.shadow;st.mapSize.set(2048,2048);st.bias=-.00012;st.normalBias=.018;st.radius=1.5;st.autoUpdate=false;st.needsUpdate=true;
 Object.assign(st.camera,{left:-73,right:73,top:63,bottom:-63,near:52,far:190});st.camera.updateProjectionMatrix();
 map.dataset.shadowQA=JSON.stringify({state:'one-depth-pass-pending',...stats});
}

const canWalk=c=>!!c&&(!nativeOn(c)||c.nativeWalkQA===true)&&(!c.integrated||posOk(c.spawn));
const labels={base:'已有底模｜尚未逐棟驗收',partial:'局部完成｜整區尚未驗收',building:'調整中｜不是已驗收成果',reviewed:'已驗收（依下方列明範圍）'};
function showScope(c){
  $('title').textContent=c?.name||'八校區地理總覽';
  $('state').textContent=c?(c.integrated?'Blender 精模與原本道路在同一場景｜部分區域':(labels[c.status]||'未驗收')):'八校區地理底模｜非逐棟精建版。';
  $('notes').replaceChildren();
  const modes=$('native-quality');modes.hidden=!nativeOn(c);modes.value=quality;
  if(nativeOn(c)){
   $('state').textContent=quality==='desktop'?'桌機｜完整原模型':'依視野分區載入同一套原模型';
   const li=document.createElement('li');li.textContent='成功校區使用 Blender 原模型。可自由查看、沿已驗路線步行；手機依視野載入。網頁即時光影不等同 Cycles 離線渲染。';$('notes').append(li);
  }
  for(const v of c?.notes||manifest?.notes||[]){const li=document.createElement('li');li.textContent=v;$('notes').append(li);}
  if(manifest?.version)$('version').textContent=manifest.version+' · 同校區連續移動；模型視角不代表真實通行。';buildStops(c);
}
const nativeHighlights=[
 {id:'ciis-eye',label:'計網中心｜外梯眼高',eye:[20.2,2.02,20.9],look:[1.03636,2.44701,6.96470]},
 {id:'library-wide',label:'總圖｜外觀寬斜角',eye:[90,11,94],look:[171.637,8.456,124.705]},
 {id:'survey-rain-tree',label:'測量館｜雨豆樹',eye:[13,2.3,119],look:[30.8,8.2,139.5]}
];
function buildNativeHighlights(c){
 const shell=$('native-highlights');if(!shell)return;const bar=$('native-view-choices');bar.replaceChildren();shell.hidden=!nativeOn(c);
 if(shell.hidden)return;
 for(const h of nativeHighlights){const b=document.createElement('button');b.type='button';b.dataset.nativeView=h.id;b.textContent=h.label;b.title='同場景攝影視角，不是步行起點';b.onclick=()=>showNativeHighlight(h);bar.append(b);}
}
function showNativeHighlight(h){
 if(!nativeOn(campus)||!ready||!model)return;
 setMode('orbit');orbit.maxPolarAngle=Math.PI*.58;
 camera.up.set(0,1,0);camera.position.fromArray(h.eye);orbit.target.fromArray(h.look);orbit.update();
 model.userData.nativeUpdate?.(orbit.target);
}
function buildStops(c){buildNativeHighlights(c);const bar=$('stops');if(!bar)return;bar.replaceChildren();for(const stop of c?.stops||[]){if(!stop?.name||!posOk(stop.position))continue;const b=document.createElement('button');b.type='button';b.textContent=stop.name;b.onclick=()=>{stopGuide(); if(stop.orbitTarget){focusDetail(stop.orbitTarget);}else {startWalk(stop);renderer?.domElement.focus({preventScroll:true});}};bar.append(b);}const rs=canWalk(c)?(c?.routes||[]):[];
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
function advanceGuide(elapsed){
 if(!guide)return;
 // Use real elapsed time and consume the original polyline's edges in order.
 let budget=Math.max(0,elapsed)*2.6, aim=null;const reached=()=>{guide.next++;};
 while(guide&&guide.next<guide.points.length){
  const q=new THREE.Vector3().fromArray(guide.points[guide.next]);
  const dx=q.x-walkPos.x,dz=q.z-walkPos.z,d=Math.hypot(dx,dz);
  if(d<.000001){walkPos.copy(q);reached();continue;}
  if(budget<=0)break;
  aim=Math.atan2(-dx,-dz);
  if(d<=budget){walkPos.copy(q);reached();budget-=d;}
  else {walkPos.lerp(q,budget/d);budget=0;break;}
 }
 if(aim!==null&&!drag){yaw+=Math.atan2(Math.sin(aim-yaw),Math.cos(aim-yaw))*Math.min(1,elapsed*6);turn();}
 camera.position.copy(walkPos);
 if(guide&&guide.next>=guide.points.length){const target=guide.target;stopGuide();note(target);}
}
function focusDetail(id){
 if(!model||!ready)return;
 const obj=model.getObjectByName(id);const anchors={ciis:[-3,3,10,53],'main-library':[172,4,125,95],guardhouse:[258,2,190,12],daxinyuan:[111,2,31,28]};const a=nativeOn(campus)?anchors[id]:null;if(!obj&&!a)return;
 setMode('orbit');const b=obj?new THREE.Box3().setFromObject(obj):null,ctr=b?b.getCenter(new THREE.Vector3()):new THREE.Vector3(...a.slice(0,3)),sz=b?b.getSize(new THREE.Vector3()):null,d=sz?Math.max(sz.x,sz.y,sz.z,7):a[3];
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
  if(!root)return;if(root.userData.nativeDispose){root.userData.nativeDispose();return;}const geo=new Set(),mat=new Set(),tex=new Set();
  root.traverse(o=>{if(o.geometry)geo.add(o.geometry);for(const m of [].concat(o.material||[])){mat.add(m);for(const v of Object.values(m))if(v?.isTexture)tex.add(v);}});
  geo.forEach(g=>g.dispose());mat.forEach(m=>m.dispose());tex.forEach(t=>t.dispose());
}
function safeAsset(value){const p=new URL(value,location.href),prefix=new URL('./assets/',location.href);if(p.origin!==prefix.origin||!p.pathname.startsWith(prefix.pathname)||!p.pathname.endsWith('.glb'))throw Error('Unexpected asset URL');return p.href;}
async function openCampus(c){
  const token=++request,path=c?.url||(!c&&(typeof manifest?.overview==='string'?manifest.overview:manifest?.overview?.url));
  stopLibraryShadow();const success=nativeOn(c),br=success,sh=success&&quality==='desktop',shadowStats={casters:0,receivers:0,castTris:0,missing:[]};campus=c;ready=false;orbit.maxPolarAngle=Math.PI*.49;camera.up.set(0,1,0);scene.background.setHex(success?0xc9d6e3:0x8da9bb);
  if(success){sun.position.copy(lightDir).multiplyScalar(1000);sun.color.setRGB(1,.938,.835,THREE.LinearSRGBColorSpace);sun.intensity=1.9;}
  else{sun.position.set(-160,420,-230);sun.color.setHex(0xffeccd);sun.intensity=2.1;}
  setMode('orbit');showScope(c);$('walk').disabled=true;
  if(routeLine){scene.remove(routeLine);routeLine.geometry.dispose();routeLine.material.dispose();routeLine=null;}if(model){scene.remove(model);dispose(model);model=null;}if(privateSkyRT){privateSkyRT.dispose();privateSkyRT=null;}
  if(nativeOn(c)?!c.nativeManifest:!path){note(nativeOn(c)?'新版成功校區尚未可開啟，不顯示舊模型。':'這區目前沒有可開啟的模型檔。');return;}
  note('正在載入'+(c?.name||'八校區底圖')+'…');
  try{
    const gl=success&&quality==='desktop';
    const sky=gl?await loadPrivateSky().catch(()=>null):null;if(token!==request){sky?.dispose();return;}privateSkyRT=sky;
    const result=nativeOn(c)?await openNativeWorld({loader,manifestURL:c.nativeManifest,quality,start:c.spawn,beforeBatch:(sh||br||sky)?(g,t)=>{if(sh)beforeLibraryBatch(g,t,shadowStats);if(br)v16gBrickNoAtlas(g,t);if(sky)glassOnlySky(g,t,sky);}:undefined,abort:()=>token!==request,progress:({loaded,total})=>{if(token===request&&!ready)note(quality==='desktop'?`正在載入原模型 ${loaded} / ${total} 組…`:`目前已載 ${loaded} 組原模型（依視野載入）`);},failed:e=>{if(token===request){note('部分區塊未能載入，請稍後重試。');console.warn(e);}}}):await loader.loadAsync(safeAsset(path),evt=>{if(token===request&&evt.lengthComputable)note('正在載入'+(c?.name||'八校區底圖')+' '+Math.round(evt.loaded/evt.total*100)+'%…');});
    if(token!==request){dispose(result.scene);return;}
    model=result.scene;scene.add(model);if(sh)startLibraryShadow(shadowStats);if(canWalk(c))routeOverlay(c);ready=true;$('walk').disabled=!canWalk(c);fit();if(c?.integrated)focusDetail('ciis');note('');
  }catch(err){if(token===request){note('模型未能載入。請重新選擇校區或稍後再試。');console.warn(err);}}
}
async function index(){
 const r=await fetch('./data/campuses.json?v=native12');if(!r.ok)throw Error(r.status);manifest=await r.json();if(!Array.isArray(manifest.campuses))throw Error('Invalid campuses');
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

  const front=new THREE.Vector3(),right=new THREE.Vector3(),move=new THREE.Vector3(),candidate=new THREE.Vector3();let last=performance.now(),nextTileUpdate=0;
  const resetGuideClock=()=>{last=performance.now();};for(const q of ['visibilitychange','freeze','resume'])document.addEventListener(q,resetGuideClock);for(const q of ['pagehide','pageshow'])window.addEventListener(q,resetGuideClock);
  const qm=$('native-quality');qm.onchange=()=>{const u=new URL(location.href);u.searchParams.set('quality',qm.value);location.assign(u);};
  const viewLast=new THREE.Matrix4(),projLast=new THREE.Matrix4();let lastModel=undefined,lastRev=-1,lastSize='';
  function drawIfChanged(){
    camera.updateMatrixWorld();const size=renderer.domElement.width+'x'+renderer.domElement.height,rev=model?.userData.nativeRevision||0;
    if(lastModel===model&&lastRev===rev&&lastSize===size&&viewLast.equals(camera.matrixWorld)&&projLast.equals(camera.projectionMatrix))return;
    renderer.render(scene,camera);map.dataset.rendered='1';if(shadowActive&&sun.shadow.map&&!sun.shadow.needsUpdate){map.dataset.shadowMap=sun.shadow.map.width+'x'+sun.shadow.map.height;}
    if(model?.userData.batchedTiles)map.dataset.tileDraws=JSON.stringify(model.userData.batchedTiles.reduce((a,x)=>[a[0]+x.before,a[1]+x.after], [0,0]));lastModel=model;lastRev=rev;lastSize=size;viewLast.copy(camera.matrixWorld);projLast.copy(camera.projectionMatrix);
  }
  renderer.setAnimationLoop(now=>{const elapsed=document.hidden?0:Math.max(0,(now-last)/1000),dt=Math.min(.05,elapsed);last=now;if(now>=nextTileUpdate&&model?.userData.nativeUpdate){nextTileUpdate=now+320;model.userData.nativeUpdate(mode==='walk'?camera.position:orbit.target);}if(mode==='walk'&&walkPos){if(guide){advanceGuide(elapsed);drawIfChanged();return;}const on=k=>+(keys.has(k)||pressed.has(k)),f=on('w')-on('s'),s=on('d')-on('a');if(f||s){camera.getWorldDirection(front);front.y=0;front.normalize();right.crossVectors(front,UP).normalize();move.copy(front).multiplyScalar(f).addScaledVector(right,s).normalize();candidate.copy(walkPos).addScaledVector(move,dt*(campus.integrated?3:5));if(rect?.length===4){candidate.x=THREE.MathUtils.clamp(candidate.x,rect[0],rect[2]);candidate.z=THREE.MathUtils.clamp(candidate.z,rect[1],rect[3]);}const safe=(campus.walkZones||[]).filter(boxOk),floor=floorFor(candidate,campus);if((!safe.length||safe.some(z=>inBox(candidate,z)))&&(!campus.routes?.length||floor!==null)){if(floor!==null)candidate.y=floor;walkPos.copy(candidate);}camera.position.copy(walkPos);}}else orbit.update();drawIfChanged();});
  index().then(openCampus).catch(e=>{note('校園清單未能載入。請重新整理，並確認你是從網頁網址開啟。');console.warn(e);});
} else {
  import('./fallback2d.js?v=native12').then(m=>m.startFallback()).catch(console.warn);
}
