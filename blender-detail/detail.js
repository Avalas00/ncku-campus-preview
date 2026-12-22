const $=id=>document.getElementById(id);
const localUrl=(file,extension)=>{if(typeof file!=='string'||!/^[a-z0-9.-]+$/i.test(file)||!extension.test(file))throw Error('Invalid preview asset');return new URL(file,location.href).href;};
const setStatus=t=>{$('status').textContent=t||''};
const setImage=(a)=>{const i=$('poster');i.alt=a.name+'｜Blender 渲染參考圖';i.src=localUrl(a.poster,/\.(jpg|png|webp)$/);i.hidden=false;};
let three, orbit, scene, camera, renderer, loader, model, active, ticket=0;
async function setup(){try{three=await import('three');const {OrbitControls}=await import('three/addons/controls/OrbitControls.js');const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');loader=new GLTFLoader();renderer=new three.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(1.5,devicePixelRatio||1));renderer.outputColorSpace=three.SRGBColorSpace;renderer.toneMapping=three.ACESFilmicToneMapping;renderer.domElement.setAttribute('aria-label','拖曳旋轉 Blender 建物');renderer.domElement.hidden=true;$('display').prepend(renderer.domElement);scene=new three.Scene();scene.background=new three.Color('#92aab6');camera=new three.PerspectiveCamera(50,1,.05,10000);orbit=new OrbitControls(camera,renderer.domElement);orbit.enableDamping=true;scene.add(new three.HemisphereLight(0xffffff,0x56656b,2.12));const sun=new three.DirectionalLight(0xffedd9,2.05);sun.position.set(-22,36,-32);scene.add(sun);resize();new ResizeObserver(resize).observe($('display'));renderer.setAnimationLoop(()=>{if(active&&!renderer.domElement.hidden){orbit.update();renderer.render(scene,camera);}});return true;}catch{return false;}}
function resize(){const e=$('display');const x=e.clientWidth,y=e.clientHeight;if(x&&y){renderer.setSize(x,y,false);camera.aspect=x/y;camera.updateProjectionMatrix();}}
function dispose(o){o?.traverse(p=>{p.geometry?.dispose();for(const a of [].concat(p.material||[]))a.dispose?.();});}
async function show(a,nav){active=a;const t=++ticket;$('name').textContent=a.name;$('scope').textContent=a.scope;
 for(const l of nav.querySelectorAll('a'))l.setAttribute('aria-current',String(l.dataset.slug===a.slug));
 setImage(a);setStatus('Blender 渲染參考｜'+a.posterLabel);
 const has3D=await graphics;if(t!==ticket)return;
 if(!has3D){setStatus('顯示 Blender 渲染參考｜'+a.posterLabel);$('display').dataset.mode='poster';return;}
 renderer.domElement.hidden=true;
 if(model){scene.remove(model);dispose(model);model=null;}
 try{const gltf=await loader.loadAsync(localUrl(a.file,/\.glb$/));if(t!==ticket){dispose(gltf.scene);return;}model=gltf.scene;scene.add(model);const box=new three.Box3().setFromObject(model),size=box.getSize(new three.Vector3()),center=box.getCenter(new three.Vector3());const x=Math.max(size.x,size.y,size.z)*Math.max(.9,.9/camera.aspect);orbit.target.copy(center);camera.position.copy(center).add(new three.Vector3(.72*x,.65*x,.79*x));orbit.minDistance=x*.07;orbit.maxDistance=x*4;orbit.update();$('poster').hidden=true;renderer.domElement.hidden=false;$('display').dataset.mode='3d';setStatus('拖曳旋轉｜雙指或滾輪縮放');}catch{if(t===ticket){$('display').dataset.mode='poster';setStatus('即時模型未載入，顯示 Blender 渲染參考｜'+a.posterLabel);}}
}
const graphics=setup();
fetch('./details.json').then(r=>{if(!r.ok)throw Error(r.status);return r.json()}).then(d=>{
 const nav=$('list');
 for(const a of d.details){const p=document.createElement('a'),u=new URL(location.href);u.searchParams.set('detail',a.slug);p.href=u.href;p.dataset.slug=a.slug;p.textContent=a.name;p.onclick=e=>{if(e.ctrlKey||e.metaKey||e.altKey||e.shiftKey)return;e.preventDefault();history.replaceState(null,'',u);show(a,nav);};nav.append(p);}
 $('revision').textContent=d.version+' · Web GLB 不等同原 Blender 的材質和打光。';const slug=new URLSearchParams(location.search).get('detail');show(d.details.find(a=>a.slug===slug)||d.details[0],nav);
}).catch(()=>setStatus('建物清單未能載入，請重新整理。'));

