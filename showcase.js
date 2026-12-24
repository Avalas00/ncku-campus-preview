import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {buildCollider,buildWalker,EYE} from './walk.js';
import {loadWorld,split} from './world.js';
import {buildBlender,dressLight} from './blender.js';
const CAMPUSES=[['cheng-kung','成功校區','總圖書館'],['kuang-fu','光復校區','雲平大樓'],['tzu-chiang','自強校區','電機工程系館'],['li-hsing','力行校區','綠色魔法學校'],['cheng-hsing','成杏校區','成大醫院'],['ching-yeh','敬業校區','敬業三舍南棟'],['sheng-li','勝利校區','成功創新中心 旺宏館'],['dong-ning','東寧校區','東寧學生宿舍']];
// Campuses with buildings drawn from a per-building survey (assets/survey), which replace the plain blocks.
const SURVEY=['kuang-fu','ching-yeh','sheng-li','cheng-hsing','dong-ning','li-hsing'];
// Pieces made from the owner's Blender file. `lights` is the number of light-map images. Without `cut` the
// file is the whole campus; with it, original meshes lying inside these boxes [x0,z0,x1,z1] are replaced.
const BLENDER={
  'cheng-kung':{lights:7,moods:true},
  'kuang-fu':{lights:2,cut:[[-205,-272,-128,-204],[-306,-260,-268,-220],[-335,-255,-306,-224]]},
  'tzu-chiang':{lights:2,cut:[[316,95,396,172],[332,63,386,105]]}};
const MOODS={
  day:{top:0x3f7fb8,horizon:0xd5e6ea,land:0xb9c9b4,glow:0xfff3d6,sun:0xfff0d6,sunPower:3.3,env:.75,fill:1.5,bake:0xcfcac4,gain:1.25,at:[-.50,.72,.48],exposure:.95,lamp:0},
  dusk:{top:0x3b5a80,horizon:0xeebd98,land:0xb08f78,glow:0xffc07a,sun:0xffc898,sunPower:3.3,env:.7,fill:1.25,bake:0xdcb394,gain:1.15,at:[-.84,.24,.49],exposure:1,lamp:.35},
  night:{top:0x0a1630,horizon:0x2c4464,land:0x172637,glow:0x4a6288,sun:0x9db8ff,sunPower:.7,env:.6,fill:.75,bake:0x55688f,gain:3.2,at:[.45,.70,-.55],exposure:1.1,lamp:1.5}};
const $=id=>document.getElementById(id),body=document.body,view=$('view'),label=$('label');
const still=matchMedia('(prefers-reduced-motion: reduce)').matches,phone=matchMedia('(pointer: coarse) and (max-width: 900px)').matches;
const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(38,1,1,9000),SUN=new THREE.Vector3(-.55,.62,.56).normalize();
// How far (metres) neighbouring campuses are loaded and dropped while walking, and where the haze hides the rest.
const NEAR=phone?{load:90,drop:190,fog:230}:{load:230,drop:360,fog:420};
let renderer,controls,model,data,current,job,selected,flight,tour,walk,collider,envRT,world,trip,mood='dusk',dirty=true;
const tiles=new Map();
const pressed=(box,test)=>{for(const b of box.querySelectorAll('button'))b.setAttribute('aria-pressed',String(test(b)));};
const progress=(text,v)=>{$('load-text').textContent=text;$('load').firstChild.style.width=v*100+'%';};
const fail=text=>{$('status').hidden=!text;$('status-text').textContent=text||'';};
try{renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance',logarithmicDepthBuffer:true});}catch{fail('這個瀏覽器無法顯示 3D，請改用新版 Chrome、Edge 或 Safari。');$('retry').hidden=true;}

const sky=new THREE.Mesh(new THREE.SphereGeometry(6000,32,20),new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,depthTest:false,fog:false,uniforms:{top:{value:new THREE.Color()},horizon:{value:new THREE.Color()},glow:{value:new THREE.Color()},sun:{value:SUN}},
  vertexShader:'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:'varying vec3 d;uniform vec3 top,horizon,glow,sun;void main(){vec3 n=normalize(d);float h=max(n.y,0.);vec3 c=mix(horizon,top,1.-exp(-h*3.6));float s=max(dot(n,normalize(vec3(sun.x,.12,sun.z))),0.);c=mix(c,glow,.6*pow(s,5.)*exp(-h*3.));gl_FragColor=vec4(c,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}'}));
sky.material.toneMapped=false;sky.renderOrder=-1;sky.frustumCulled=false;scene.add(sky);
const ground=new THREE.Mesh(new THREE.CircleGeometry(5800,48).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial());ground.position.y=-6;scene.add(ground);
const fill=new THREE.HemisphereLight(0xe9f2ff,0x8a7f62,1),sun=new THREE.DirectionalLight(0xffffff,1);scene.add(fill,sun,sun.target);scene.fog=new THREE.Fog(0,1,2);

function setMood(id){
  mood=id;const m=MOODS[id],u=sky.material.uniforms;u.top.value.set(m.top);u.horizon.value.set(m.horizon);u.glow.value.set(m.glow);scene.fog.color.set(m.horizon);ground.material.color.set(m.land);
  SUN.fromArray(m.at).normalize();if(trip)trip.stale=true;else if(data&&tiles.size)castSun(null,true);
  sun.color.set(m.sun);sun.intensity=m.sunPower;fill.intensity=m.fill;renderer.toneMappingExposure=m.exposure;scene.environmentIntensity=m.env;
  const only=new THREE.Scene(),copy=sky.clone();only.add(copy);const pm=new THREE.PMREMGenerator(renderer),rt=pm.fromScene(only,0,1,9000);pm.dispose();envRT?.dispose();envRT=rt;scene.environment=rt.texture;
  applyMood();pressed($('moods'),b=>b.dataset.mood===id);dirty=true;
}
function applyMood(){
  const m=MOODS[mood],tint=new THREE.Color(m.bake);
  for(const t of tiles.values()){
    // Campuses with one set of light images are tinted; those with a set for each time of day swap images.
    if(!t.scales)for(const b of t.baked)b.material.color.copy(b.color).multiply(tint);else if(t.lights[mood])relight(t);else fetchLight(t,mood);
    for(const g of t.glass){g.emissive.set(0xffb866);g.emissiveIntensity=m.lamp*g.userData.lit;}
    for(const o of t.lamps){o.visible=m.lamp>0;o.material.uniforms.power.value=mood==='night'?1:.7;}
  }
}
// Window panes mirror a picture of the campus itself, taken once from the middle of the lawn for each time of day.
let mirrorRT;
function mirror(t){
  if(!t.scales||!t.glass.length)return;const pm=new THREE.PMREMGenerator(renderer),old=mirrorRT,fog=scene.fog;scene.fog=null;for(const g of t.glass)g.envMap=null;
  mirrorRT=pm.fromScene(scene,0,1,3000,{size:phone?128:256,position:new THREE.Vector3(108,9,-100)});pm.dispose();old?.dispose();scene.fog=fog;
  for(const g of t.glass){g.envMap=mirrorRT.texture;g.roughness=.06;g.metalness=.55;g.envMapIntensity=1.25;g.needsUpdate=true;}dirty=true;
}
function relight(t){for(const b of t.baked){b.material.lightMap=t.lights[mood][b.slot];b.material.lightMapIntensity=t.scales[mood]*Math.PI;b.material.color.copy(b.color).multiplyScalar(MOODS[mood].gain);}clearTimeout(t.later);t.later=setTimeout(()=>{if(tiles.get(t.id)===t)mirror(t);},80);dirty=true;}
async function fetchLight(t,id){
  if(t.busy===id)return;t.busy=id;
  try{const maps=await Promise.all(t.lights[Object.keys(t.lights)[0]].map((_,i)=>new THREE.TextureLoader().loadAsync(`./assets/blender/${t.id}-${id}${i}${t.small}.webp`)));maps.forEach(dressLight);
    if(!tiles.has(t.id)||tiles.get(t.id)!==t){maps.forEach(x=>x.dispose());return;}
    t.lights[id]=maps;if(mood===id){const old=t.lights;relight(t);if(phone)for(const k of Object.keys(old))if(k!==id){old[k].forEach(x=>x.dispose());delete old[k];}}
  }catch(e){console.warn('light',e);}finally{if(t.busy===id)t.busy=null;}
}
// Models are gzip-compressed (about a quarter of the size) and unpacked in the browser.
async function fetchModel(url,signal,step){
  const res=await fetch(url,{signal});if(!res.ok)throw Error(url+' '+res.status);
  const total=+res.headers.get('content-length')||0;let got=0;
  const counted=res.body.pipeThrough(new TransformStream({transform(c,out){got+=c.byteLength;step(total?Math.min(1,got/total):0);out.enqueue(c);}}));
  return new Response(counted.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
function dispose(root){
  root?.traverse(o=>{o.geometry?.dispose();if(o.isInstancedMesh)o.dispose();for(const m of [].concat(o.material||[])){for(const v of Object.values(m))if(v?.isTexture){v.dispose();v.source?.data?.close?.();}m.dispose();}});
}
function prepare(root,glass){
  const seen=new Set();root.traverse(o=>{if(!o.isMesh)return;o.castShadow=!o.material.transparent;o.receiveShadow=true;const m=o.material;if(seen.has(m))return;seen.add(m);
    // Tiled roofs multiply three dark colours (base, texture, vertex) and come out black; lift them to dark grey tile.
    if(m.map&&m.vertexColors&&m.color.getHexString()==='737a70')m.color.setScalar(4);
    if(m.isMeshStandardMaterial){if(m.metalness>.5)m.metalness=.3;if(/glass/i.test(m.name)&&!m.emissiveMap){m.userData.lit=.25+.75*(seen.size*.618%1);glass.push(m);}}
    for(const t of [m.map])if(t)t.anisotropy=4;});
}
// Takes away the simple version of each replaced building. Areas are ground outlines [[x,z],...] in metres.
function cut(root,areas){
  const REACH=2,b=new THREE.Box3(),v=new THREE.Vector3(),old=[];
  const list=areas.map(p=>({p,x0:Math.min(...p.map(q=>q[0]))-REACH,x1:Math.max(...p.map(q=>q[0]))+REACH,z0:Math.min(...p.map(q=>q[1]))-REACH,z1:Math.max(...p.map(q=>q[1]))+REACH}));
  const on=(a,x,z)=>{
    if(x<a.x0||x>a.x1||z<a.z0||z>a.z1)return false;let inside=false;
    for(let i=0,j=a.p.length-1;i<a.p.length;j=i++){
      const [ax,az]=a.p[i],[bx,bz]=a.p[j];if((az>z)!==(bz>z)&&x<(bx-ax)*(z-az)/(bz-az)+ax)inside=!inside;
      const dx=bx-ax,dz=bz-az,t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz||1)));if(Math.hypot(x-ax-t*dx,z-az-t*dz)<REACH)return true;
    }
    return inside;
  };
  root.traverse(o=>{
    if(!o.isMesh||o.isInstancedMesh)return;b.setFromObject(o);
    const near=list.filter(a=>(a.p.box||b.max.y>=1.5)&&b.min.x<a.x1&&b.max.x>a.x0&&b.min.z<a.z1&&b.max.z>a.z0);if(!near.length)return;
    const g=o.geometry,p=g.attributes.position,count=(g.index||p).count;
    const whole=near.find(a=>b.min.x>=a.x0&&b.max.x<=a.x1&&b.min.z>=a.z0&&b.max.z<=a.z1);
    if(whole){let all=true;for(let i=0;i<p.count&&all;i++){v.fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld);all=on(whole,v.x,v.z);}if(all){old.push(o);return;}}
    // Rims, roof edges and window bands are merged campus-wide: drop only their triangles over a replaced building.
    if(count>3000)return;
    const at=[],top=near.map(()=>0);
    for(let i=0;i<count;i+=3){
      let x=0,y=0,z=0;for(let k=0;k<3;k++){v.fromBufferAttribute(p,g.index?g.index.getX(i+k):i+k).applyMatrix4(o.matrixWorld);x+=v.x/3;y+=v.y/3;z+=v.z/3;}
      const n=near.findIndex(a=>on(a,x,z));at.push(n);if(n>=0)top[n]=Math.max(top[n],y);
    }
    if(!top.some(y=>y>3))return;
    const keep=[];at.forEach((n,i)=>{if(n<0||top[n]<=3)for(let k=0;k<3;k++)keep.push(g.index?g.index.getX(i*3+k):i*3+k);});
    if(keep.length)g.setIndex(keep);else old.push(o);
  });
  for(const o of old){o.removeFromParent();o.geometry.dispose();}
}
function castSun(at,stay){
  const [x0,z0,x1,z1]=data.bounds,c=at?at.clone().setY(0):new THREE.Vector3((x0+x1)/2,0,(z0+z1)/2),r=at?(phone?130:210):Math.hypot(x1-x0,z1-z0)/2*1.02;
  sun.target.position.copy(c);sun.position.copy(c).addScaledVector(SUN,r+400);sun.castShadow=true;sun.shadow.mapSize.setScalar(phone?2048:4096);sun.shadow.bias=-.0006;sun.shadow.normalBias=.35;sun.shadow.radius=2;
  Object.assign(sun.shadow.camera,{left:-r,right:r,top:r,bottom:-r,near:10,far:2*r+800});sun.shadow.camera.updateProjectionMatrix();renderer.shadowMap.needsUpdate=true;if(!at&&!stay)wide();
}
function fly(eye,target,seconds=1.8){
  if(!seconds||still){camera.position.copy(eye);controls.target.copy(target);flight=null;controls.update();}
  else flight={t:0,seconds,e0:camera.position.clone(),t0:controls.target.clone(),e1:eye,t1:target};
  dirty=true;
}
function wide(k=1){
  const [x0,z0,x1,z1]=data.bounds,c=new THREE.Vector3((x0+x1)/2,0,(z0+z1)/2),r=Math.hypot(x1-x0,z1-z0)/2;
  const d=r/Math.tan(THREE.MathUtils.degToRad(camera.fov/2))/Math.min(1,Math.max(.62,camera.aspect))*.72;
  // Haze starts behind the campus whatever the screen shape.
  scene.fog.near=d+r*.5;scene.fog.far=d+r*3.6;
  return [c.clone().add(new THREE.Vector3(-.5,.46,.72).normalize().multiplyScalar(d*k)),c];
}
const ray=new THREE.Raycaster();
// Camera position for one building: try angles around it until no other building blocks the view.
function shot(p,turn=0,close=1){
  const target=new THREE.Vector3(p.x,Math.max(3,p.y-p.h*.55),p.z),top=new THREE.Vector3(p.x,p.y,p.z),d=Math.max(p.r*1.35,p.h*2.4,48)*close/Math.min(1,Math.max(.62,camera.aspect));
  const solid=[];model.traverse(o=>{if(o.isMesh&&!o.isInstancedMesh)solid.push(o);});let eye;
  for(const lift of [.36,.62,.95])for(const swing of [0,.7,-.7,1.4,-1.4,2.2,-2.2,3.1]){
    const a=-.62+turn+swing;eye=target.clone().add(new THREE.Vector3(Math.sin(a)*d,d*lift,Math.cos(a)*d));
    const reach=eye.distanceTo(top);ray.set(eye,top.clone().sub(eye).normalize());ray.far=Math.max(5,reach-p.r*.62);
    if(ray.intersectObjects(solid,false).length)continue;
    ray.set(eye,new THREE.Vector3(0,1,0));ray.far=200;if(!ray.intersectObjects(solid,false).length)return [eye,target];
  }
  return [eye,target];
}
function select(p,seconds){
  selected=p;pressed($('places'),b=>b.textContent===p?.name);label.textContent=p?.name||'';if(!p)label.hidden=true;else fly(...shot(p),seconds);dirty=true;
}
function stopTour(){if(!tour)return;tour=null;body.classList.remove('touring');$('caption').hidden=true;$('tour').setAttribute('aria-pressed','false');dirty=true;}
function startTour(){
  const hero=CAMPUSES.find(c=>c[0]===current)[2],[x0,z0,x1,z1]=data.bounds,inside=data.places.filter(p=>p.x>x0&&p.x<x1&&p.z>z0&&p.z<z1&&p.h>6&&!/surroundings/i.test(p.name));
  const first=inside.find(p=>p.name===hero)||inside[0];if(!first)return;select(null);$('drawer').hidden=true;$('list').setAttribute('aria-expanded','false');
  const stops=[first],rest=inside.filter(p=>p!==first);while(rest.length&&stops.length<8){const l=stops.at(-1);rest.sort((a,b)=>Math.hypot(a.x-l.x,a.z-l.z)-Math.hypot(b.x-l.x,b.z-l.z));const i=rest.findIndex(p=>Math.hypot(p.x-l.x,p.z-l.z)>45);stops.push(rest.splice(Math.max(0,i),1)[0]);}
  tour={stops,i:-1,left:0};body.classList.add('touring');$('tour').setAttribute('aria-pressed','true');
}
function stepTour(dt){
  if(flight)return;tour.left-=dt;if(tour.left>0){orbitBy(dt*.07);return;}
  if(++tour.i>=tour.stops.length){stopTour();fly(...wide(),3);return;}
  const p=tour.stops[tour.i];$('caption').textContent=p.name;$('caption').hidden=false;tour.left=3;fly(...shot(p,tour.i*.7,.9),2.2);
}
function orbitBy(a){const v=camera.position.clone().sub(controls.target).applyAxisAngle(THREE.Object3D.DEFAULT_UP,a);camera.position.copy(controls.target).add(v);dirty=true;}

// Walking: the visitor stands on the model itself, stopped by walls and carried up and down steps.
const held=new Set(),KEYS={KeyW:'w',KeyA:'a',KeyS:'s',KeyD:'d',ArrowUp:'w',ArrowDown:'s',ArrowLeft:'left',ArrowRight:'right',KeyQ:'left',KeyE:'right',ShiftLeft:'shift',ShiftRight:'shift'},stick={x:0,y:0,id:null};
// `at` is an optional ground point to start from; otherwise start in front of the selected or best-known building.
function startWalk(at){
  if(!data||walk)return;stopTour();const hero=CAMPUSES.find(c=>c[0]===current)[2],p=selected||data.places.find(q=>q.name===hero)||data.places[0];
  joinWorld();const feet=at?collider.start(at.x,at.z,0):collider.start(p.x,p.z,Math.max(14,p.r*.55));if(!feet){splitWorld();castSun();fail('這裡找不到可以站的空地，請先選另一棟建築再步行。');$('retry').hidden=true;setTimeout(()=>{fail('');$('retry').hidden=false;},3500);return;}
  select(null);flight=null;controls.enabled=false;walk={feet,yaw:at?Math.atan2(camera.position.x-feet.x,camera.position.z-feet.z):Math.atan2(feet.x-p.x,feet.z-p.z),pitch:.06,drag:null,vx:0,vz:0,y:feet.y};body.classList.add('walking');$('walkbar').hidden=false;$('walkbar').firstElementChild.textContent=phone?'搖桿走動，滑動畫面轉頭':'WASD 走動，Shift 跑步，點一下畫面用滑鼠轉頭';$('stick').hidden=!phone;
  camera.fov=62;camera.near=.15;camera.far=NEAR.fog+60;sky.scale.setScalar(NEAR.fog/6000);camera.updateProjectionMatrix();scene.fog.near=NEAR.fog*.3;scene.fog.far=NEAR.fog;ground.visible=false;$('mini').hidden=!world;renderer.domElement.focus({preventScroll:true});placeWalker();stepWorld();
}
function stopWalk(back=true){
  if(!walk)return;const {feet}=walk;walk=null;held.clear();setStick(0,0);if(document.pointerLockElement)document.exitPointerLock();body.classList.remove('walking');$('walkbar').hidden=$('stick').hidden=$('mini').hidden=true;$('caption').hidden=true;camera.fov=38;camera.near=1;camera.far=9000;sky.scale.setScalar(1);camera.updateProjectionMatrix();ground.visible=true;splitWorld();controls.enabled=true;
  controls.target.copy(feet).setY(feet.y+2);if(back&&data){castSun();fly(...wide(),2.4);}
}
function placeWalker(){camera.position.copy(walk.feet).setY(walk.y+EYE);camera.rotation.set(walk.pitch,walk.yaw,0,'YXZ');dirty=true;}
function look(dx,dy,k){walk.yaw-=dx*k;walk.pitch=THREE.MathUtils.clamp(walk.pitch-dy*k,-1.3,1.3);placeWalker();}
function setStick(x,y){const l=Math.hypot(x,y),k=l>1?1/l:1;stick.x=x*k;stick.y=y*k;$('stick').firstElementChild.style.transform=`translate(${stick.x*38}px,${stick.y*38}px)`;$('stick').classList.toggle('run',l>.92);}
function stepWalk(dt){
  const turn=held.has('right')-held.has('left');if(turn)look(turn*dt,0,1.9);
  let f=held.has('w')-held.has('s')-stick.y,s=held.has('d')-held.has('a')+stick.x;const l=Math.hypot(f,s);if(l>1){f/=l;s/=l;}
  const v=held.has('shift')||Math.hypot(stick.x,stick.y)>.92?11:5,sin=Math.sin(walk.yaw),cos=Math.cos(walk.yaw),ease=1-Math.exp(-dt*11);
  walk.vx+=((-sin*f+cos*s)*v-walk.vx)*ease;walk.vz+=((-cos*f-sin*s)*v-walk.vz)*ease;const go=Math.hypot(walk.vx,walk.vz)*dt;
  // Short steps, so running at a low frame rate cannot jump over a stair or through a thin wall.
  if(go>1e-4)for(let i=0,n=Math.ceil(go/.15);i<n;i++)if(!collider.move(walk.feet,walk.vx*dt/n,walk.vz*dt/n)){walk.vx=walk.vz=0;break;}
  const rise=walk.feet.y-walk.y;walk.y=Math.abs(rise)<.002?walk.feet.y:walk.y+rise*(1-Math.exp(-dt*14));if(go>1e-4||rise)placeWalker();
}
// Joined campuses: only those close to the visitor are loaded; each draws only its own ground.
function joinWorld(){
  if(world)world.on.value=1;const own=(x,z)=>world?tiles.get(world.at(x,z)):tiles.get(current);
  collider=buildWalker({floor:(x,z,top)=>{const t=own(x,z);return t?solid(t).floor(x,z,top):-Infinity;},
    blocked:(x,y,z,dx,dz,l)=>{const a=own(x,z),b=own(x+dx*l,z+dz*l);return !a||!b||solid(a).blocked(x,y,z,dx,dz,l)||a!==b&&solid(b).blocked(x,y,z,dx,dz,l);}});
}
function splitWorld(){
  trip?.job.abort();trip=null;collider=null;if(world)world.on.value=0;for(const k of [...tiles.keys()])if(k!==current)drop(k);const t=tiles.get(current);if(t&&data!==t.info){announce(current);settle(t);}
}
function stepWorld(){
  if(!world||!walk)return;const {feet}=walk,here=world.at(feet.x,feet.z),list=world.around(feet.x,feet.z);trip??={job:new AbortController(),sun:null,busy:null,left:0};
  if(here&&here!==trip.here){const first=!trip.here;trip.here=current=here;if(!first){$('caption').textContent=CAMPUSES.find(c=>c[0]===here)[1];$('caption').hidden=false;const mine=trip.said=setTimeout(()=>{if(trip?.said===mine)$('caption').hidden=true;},2600);}}
  for(const {id,d} of list)if(d>NEAR.drop&&id!==here)drop(id);
  if(!trip.sun||trip.sun.distanceTo(feet)>70||trip.stale){trip.sun=feet.clone();trip.stale=false;castSun(feet);dirty=true;}
  const next=list.find(({id,d})=>d<NEAR.load&&!tiles.has(id));
  if(next&&!trip.busy){const mine=trip;mine.busy=next.id;loadTile(next.id,mine.job.signal).then(t=>{if(trip!==mine){dispose(t.root);return;}show(t);mine.stale=true;dirty=true;setTimeout(()=>{if(trip===mine){solid(t);mine.busy=null;}},60);},e=>{if(trip===mine){console.warn(e);setTimeout(()=>{mine.busy=null;},8000);}});}
  drawMini();
}
// The map: a picture of all campuses from above. Clicking it walks there.
const toMap=(x,z)=>{const [x0,z0,x1,z1]=world.info.bounds;return [(x-x0)/(x1-x0),(z-z0)/(z1-z0)];};
function drawMini(){
  const pic=$('atlas-pic');if(!walk||!pic.complete||!pic.naturalWidth)return;const c=$('mini'),g=c.getContext('2d'),R=c.width/2,[x0,,x1]=world.info.bounds,k=pic.naturalWidth/(x1-x0),span=150,[u,v]=toMap(walk.feet.x,walk.feet.z);
  g.fillStyle='#22332f';g.fillRect(0,0,2*R,2*R);g.drawImage(pic,u*pic.naturalWidth-span*k,v*pic.naturalHeight-span*k,2*span*k,2*span*k,0,0,2*R,2*R);
  g.save();g.translate(R,R);g.rotate(-walk.yaw);g.beginPath();g.moveTo(0,-17);g.lineTo(11,13);g.lineTo(0,6);g.lineTo(-11,13);g.closePath();g.fillStyle='#e8502c';g.strokeStyle='#fff5e4';g.lineWidth=4;g.stroke();g.fill();g.restore();
}
function openAtlas(){
  if(!world)return;stopTour();if(document.pointerLockElement)document.exitPointerLock();held.clear();const box=$('atlas-names');
  if(!box.childElementCount)world.info.ids.forEach((id,i)=>{const r=world.info.rings[i],s=document.createElement('span'),n=r.length,[u,v]=toMap(r.reduce((a,p)=>a+p[0],0)/n,r.reduce((a,p)=>a+p[1],0)/n);s.textContent=CAMPUSES.find(c=>c[0]===id)[1];s.style.left=u*100+'%';s.style.top=v*100+'%';box.append(s);});
  const me=$('atlas-me');me.hidden=!walk;if(walk){const [u,v]=toMap(walk.feet.x,walk.feet.z);me.style.left=u*100+'%';me.style.top=v*100+'%';me.style.rotate=-walk.yaw+'rad';}
  $('atlas').hidden=false;$('atlas-close').focus();
}
function closeAtlas(){$('atlas').hidden=true;}
function travel(x,z){
  const id=world.at(x,z)||world.around(x,z)[0].id;closeAtlas();body.classList.remove('intro');$('load').hidden=false;const p=new THREE.Vector3(x,0,z);
  if(walk&&tiles.has(id)){const feet=collider.start(x,z,0);if(feet){walk.feet.copy(feet);walk.y=feet.y;walk.vx=walk.vz=0;placeWalker();stepWorld();return;}}
  open(id,false,p);
}

// Downloads and builds one campus. Nothing is shown until show() adds it to the scene.
async function loadTile(id,signal,step=()=>{},building=()=>{}){
  const bornIn=mood,extra=BLENDER[id],small=phone||renderer.capabilities.maxTextureSize<4096?'-s':'',detailed=SURVEY.includes(id),files=[...(!extra||extra.cut?[`./assets/founoun/${id}.glb.gz`]:[]),...(detailed?[`./assets/survey/${id}.glb.gz`]:[]),...(extra?[`./assets/blender/${id}.bin.gz`]:[])],part=files.map(()=>0);
  const [info,maps,,...bytes]=await Promise.all([fetch(`./data/founoun/${id}.json`,{signal}).then(r=>{if(!r.ok)throw Error('data '+r.status);return r.json();}),
    Promise.all(Array.from({length:extra?.lights||0},(_,i)=>new THREE.TextureLoader().loadAsync(`./assets/blender/${id}-${extra.moods?mood:'light'}${i}${small}.webp`))),
    loadWorld.job??=loadWorld().then(w=>world=w,e=>{console.warn('joined map unavailable',e);loadWorld.job=undefined;}),
    ...files.map((f,i)=>fetchModel(f,signal,v=>{part[i]=v;step(part.reduce((a,b)=>a+b)/files.length);}))]);
  signal.throwIfAborted();building();await new Promise(r=>setTimeout(r,30));
  const made=extra?await buildBlender(bytes.pop(),maps,phone):null,glass=[];let root=made?.root;
  if(bytes.length){root=(await new GLTFLoader().parseAsync(bytes[0],'')).scene;root.updateMatrixWorld(true);
    const add=detailed?(await new GLTFLoader().parseAsync(bytes[1],'')).scene:null,areas=(extra?.cut||[]).map(([x0,z0,x1,z1])=>Object.assign([[x0,z0],[x1,z0],[x1,z1],[x0,z1]],{box:true}));
    add?.traverse(o=>{if(o.userData.cut)areas.push(...o.userData.cut);});if(areas.length)cut(root,areas);if(add)root.add(add);prepare(root,glass);
  }
  if(made){glass.push(...made.glass);if(root!==made.root)root.add(made.root);}
  if(signal.aborted){dispose(root);signal.throwIfAborted();}
  root.updateMatrixWorld(true);split(root);root.traverse(o=>{o.matrixAutoUpdate=false;});world?.share(root,id);
  const lamps=[];root.traverse(o=>{if(o.userData.lamps)lamps.push(o);});
  return {id,root,info,baked:made?.baked||[],glass,lamps,scales:made?.scales,lights:{[bornIn]:maps},small};
}
function show(t){tiles.set(t.id,t);scene.add(t.root);applyMood();}
function drop(id){const t=tiles.get(id);if(!t)return;if(t.scales)for(const l of Object.values(t.lights))l.forEach(x=>x.dispose());tiles.delete(id);scene.remove(t.root);dispose(t.root);dirty=true;}
const solid=t=>t.solid??=buildCollider(t.root,t.info.bounds);
// Puts the name, list and address of a campus on screen.
function announce(id){
  const [,name]=CAMPUSES.find(c=>c[0]===id);current=id;pressed($('campuses'),b=>b.dataset.id===id);if(!walk)$('campuses').querySelector(`[data-id=${id}]`).scrollIntoView({block:'nearest',inline:'center'});
  const url=new URL(location.href);url.searchParams.set('campus',id);history.replaceState(null,'',url);document.title=name+'｜成大 3D 校園';$('name').textContent=name;$('info').textContent='';$('places').replaceChildren();return name;
}
function settle(t){
  model=t.root;data=t.info;$('info').textContent=`${data.places.length} 個地點，拖曳旋轉、滾輪或雙指縮放，連點地面走進去`;$('places').replaceChildren();
  for(const p of data.places){const b=document.createElement('button');b.type='button';b.textContent=p.name;b.setAttribute('aria-pressed','false');b.onclick=()=>{select(p);if(innerWidth<=760)$('list').click();};$('places').append(b);}
}
// `go` is a ground point to start walking from as soon as the campus is there.
async function open(id,intro,go){
  stopTour();stopWalk(false);job?.abort();const mine=job=new AbortController(),hero=CAMPUSES.find(c=>c[0]===id)[2],name=announce(id);fail('');select(null);flight=null;
  let t=tiles.get(id);for(const k of [...tiles.keys()])if(k!==id)drop(k);model=data=null;dirty=true;
  try{
    if(!t){body.classList.add('loading');progress('正在載入'+name,0);t=await loadTile(id,mine.signal,v=>{if(job===mine)progress('正在載入'+name,v*.9);},()=>progress('正在蓋房子',.93));if(job!==mine){dispose(t.root);return;}show(t);}
    settle(t);castSun();progress('完成',1);body.classList.remove('loading');
    if(go){body.classList.remove('intro');$('load').hidden=false;startWalk(go);if(walk)return;}
    if(intro&&body.classList.contains('intro')){fly(...shot(data.places.find(p=>p.name===hero)||data.places[0],-.25,1.25),0);$('enter').disabled=false;$('load-text').textContent='';$('load').hidden=true;}
    else arrive();
  }catch(e){if(job!==mine)return;console.error(e);body.classList.remove('loading');fail(name+'沒有載入成功，請檢查網路後再試。');}
}
function arrive(){$('load').hidden=false;fly(...wide(1.7),0);fly(...wide(),2.6);}

if(renderer){
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,phone?1.25:1.5));renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;
  const canvas=renderer.domElement;canvas.tabIndex=0;canvas.setAttribute('aria-label','3D 校園模型，拖曳可旋轉');view.append(canvas);
  controls=new OrbitControls(camera,canvas);controls.enableDamping=true;controls.dampingFactor=.09;controls.zoomToCursor=true;controls.zoomSpeed=1.4;controls.screenSpacePanning=false;controls.maxPolarAngle=Math.PI*.49;controls.minDistance=12;controls.maxDistance=2600;
  controls.addEventListener('start',()=>{flight=null;stopTour();});controls.addEventListener('change',()=>{dirty=true;});
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();fail('裝置暫停了 3D 畫面，請重新整理頁面。');});
  new ResizeObserver(()=>{const w=innerWidth,h=innerHeight;camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h,false);dirty=true;}).observe(view);
  for(const [id,name] of CAMPUSES){const b=document.createElement('button'),s=document.createElement('span');b.type='button';b.dataset.id=id;s.textContent=name;b.append(s);b.style.backgroundImage=`url(./assets/founoun/thumb-${id}.webp)`;b.onclick=()=>open(id);$('campuses').append(b);}
  for(const b of $('moods').children)b.onclick=()=>setMood(b.dataset.mood);
  $('enter').onclick=()=>{body.classList.remove('intro');$('load').hidden=false;fly(...wide(),3.4);canvas.focus({preventScroll:true});};
  $('home').onclick=()=>{select(null);fly(...wide());};$('tour').onclick=()=>data&&startTour();$('retry').onclick=()=>open(current,body.classList.contains('intro'));
  $('list').onclick=()=>{const open=$('drawer').hidden;$('drawer').hidden=!open;$('list').setAttribute('aria-expanded',String(open));};
  $('walk').onclick=()=>startWalk();$('map').onclick=$('mini').onclick=openAtlas;$('atlas-close').onclick=closeAtlas;$('atlas-pic').onclick=e=>{const r=e.currentTarget.getBoundingClientRect(),[x0,z0,x1,z1]=world.info.bounds;travel(x0+(e.clientX-r.left)/r.width*(x1-x0),z0+(e.clientY-r.top)/r.height*(z1-z0));};$('atlas-pic').onload=()=>{drawMini();};$('leave').onclick=()=>stopWalk();
  // Key positions (e.code), so walking also works while a Chinese input method is on.
  addEventListener('keydown',e=>{if(e.code==='Escape'){if(!$('atlas').hidden){closeAtlas();return;}stopTour();stopWalk();}if(e.code==='KeyM'&&data&&!body.classList.contains('intro')){if($('atlas').hidden)openAtlas();else closeAtlas();return;}if(!$('atlas').hidden)return;const k=KEYS[e.code];if(walk&&k&&!e.ctrlKey&&!e.metaKey&&!e.altKey){held.add(k);e.preventDefault();}});
  addEventListener('keyup',e=>held.delete(KEYS[e.code]));addEventListener('blur',()=>held.clear());
  const pad=$('stick'),push=e=>{const r=pad.getBoundingClientRect();setStick((e.clientX-r.left-r.width/2)/46,(e.clientY-r.top-r.height/2)/46);};
  pad.addEventListener('pointerdown',e=>{if(stick.id!==null)return;stick.id=e.pointerId;pad.setPointerCapture(e.pointerId);push(e);e.preventDefault();});pad.addEventListener('pointermove',e=>{if(e.pointerId===stick.id)push(e);});
  for(const n of ['pointerup','pointercancel','lostpointercapture'])pad.addEventListener(n,e=>{if(e.pointerId===stick.id){stick.id=null;setStick(0,0);}});
  canvas.addEventListener('pointerdown',e=>{if(!walk||walk.drag)return;if(e.pointerType==='mouse')canvas.requestPointerLock?.()?.catch?.(()=>{});walk.drag={id:e.pointerId,x:e.clientX,y:e.clientY};if(e.pointerType!=='mouse')canvas.setPointerCapture(e.pointerId);});
  canvas.addEventListener('pointermove',e=>{if(!walk)return;if(document.pointerLockElement===canvas){look(e.movementX,e.movementY,.0022);return;}const d=walk.drag;if(d?.id!==e.pointerId)return;look(e.clientX-d.x,e.clientY-d.y,.005);d.x=e.clientX;d.y=e.clientY;});
  for(const n of ['pointerup','pointercancel'])canvas.addEventListener(n,e=>{if(walk?.drag?.id===e.pointerId)walk.drag=null;});
  // Double-click (or double-tap) the ground in the overview to stand there.
  canvas.addEventListener('dblclick',e=>{if(walk||!data||body.classList.contains('intro'))return;const ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2(e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2),camera);const h=ray.intersectObject(model,true)[0];if(h)startWalk(h.point);});
  if(document.fullscreenEnabled)$('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();else $('full').hidden=true;
  let last=performance.now();const v=new THREE.Vector3();
  renderer.setAnimationLoop(now=>{const dt=Math.min(.1,(now-last)/1000);last=now;
    if(flight){flight.t=Math.min(1,flight.t+dt/flight.seconds);const k=flight.t**3*(flight.t*(flight.t*6-15)+10);camera.position.lerpVectors(flight.e0,flight.e1,k);controls.target.lerpVectors(flight.t0,flight.t1,k);if(flight.t===1)flight=null;dirty=true;}
    else if(data&&body.classList.contains('intro')&&!still)orbitBy(dt*.035);
    if(tour)stepTour(dt);if(walk){stepWalk(dt);if(trip&&(trip.left-=dt)<0){trip.left=.25;stepWorld();}}else controls.update(dt);if(!dirty)return;dirty=false;sky.position.copy(camera.position);renderer.render(scene,camera);
    if(selected){v.set(selected.x,selected.y+3,selected.z).project(camera);label.hidden=v.z>1;label.style.transform=`translate(${(v.x+1)/2*innerWidth}px,${(1-v.y)/2*innerHeight}px) translate(-50%,calc(-100% - 26px))`;}
  });
  setMood('dusk');const wanted=new URLSearchParams(location.search).get('campus');open(CAMPUSES.some(c=>c[0]===wanted)?wanted:'cheng-kung',true);
  if(location.hostname==='127.0.0.1')window.showcase={scene,camera,controls,renderer,THREE,fly,wide,shot,setMood,sun,fill,get walk(){return walk},get collider(){return collider},held,tiles,loadTile,solid,travel,get world(){return world},get trip(){return trip},stepWorld,castSun,get model(){return model},get data(){return data}};
}
