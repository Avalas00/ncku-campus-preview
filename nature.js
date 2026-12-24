import * as THREE from 'three';
// Trees and street-lamp light. Trees come in three shapes (assets/world/trees.bin.gz): cards with leaf
// sprays around a dark core, on real limbs. The same trees threw the shadows in the baked light.
let shapes;
async function load(){
  const [buf,map]=await Promise.all([fetch('./assets/world/trees.bin.gz').then(r=>{if(!r.ok)throw Error('trees '+r.status);return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();}),new THREE.TextureLoader().loadAsync('./assets/world/leaf.webp')]);
  map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;
  const n=new DataView(buf).getUint32(0,true),head=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,4,n))),scale={p:1000,n:120,c:120,u:255},name={p:['position',3],n:['normal',3],c:['color',3],u:['uv',2]};
  return {map,kinds:head.map(kind=>Object.fromEntries(Object.entries(kind).map(([part,d])=>{const g=new THREE.BufferGeometry();
    for(const [k,[at,len]] of Object.entries(d)){const q=new Int16Array(buf,4+n+at,len),a=new Float32Array(len);for(let i=0;i<len;i++)a[i]=q[i]/scale[k];g.setAttribute(name[k][0],new THREE.BufferAttribute(a,name[k][1]));}
    return [part,g];})))};
}
export async function plant(root,list){
  const {map,kinds}=await (shapes??=load().catch(e=>{shapes=null;throw e;})),m=new THREE.Matrix4(),q=new THREE.Quaternion(),up=new THREE.Vector3(0,1,0),tint=new THREE.Color();
  const mats={leaf:new THREE.MeshStandardMaterial({name:'leaves',map:map.clone(),alphaTest:.42,side:THREE.DoubleSide,vertexColors:true,roughness:.8}),core:new THREE.MeshStandardMaterial({name:'leaves',color:0x5f7a38,vertexColors:true,roughness:1}),limb:new THREE.MeshStandardMaterial({name:'bark',color:0x65533f,roughness:1})};
  // Leaves are lit as one round crown from both sides, otherwise half of the cards would turn black.
  mats.leaf.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_begin>','vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;float faceDirection=1.;');};mats.leaf.customProgramCacheKey=()=>'crown';mats.trunk=mats.limb;
  kinds.forEach((kind,k)=>{const mine=list.filter(t=>t[4]===k);if(!mine.length)return;
    for(const [part,g] of Object.entries(kind)){const own=g.clone();if(part==='trunk')own.setIndex([...Array(own.attributes.position.count).keys()]);const o=new THREE.InstancedMesh(own,mats[part],mine.length);
      mine.forEach(([x,z,y,s,,a,red],i)=>{const r=Math.sin(x*12.9+z*78.2)*43758.5,h=r-Math.floor(r);o.setMatrixAt(i,m.compose(new THREE.Vector3(x,y,z),q.setFromAxisAngle(up,a),new THREE.Vector3(s,s*(.92+.2*h),s)));if(part==='leaf')o.setColorAt(i,red?tint.setRGB(1.7+.5*h,.42,.55):tint.setRGB(.88+.26*h,.9+.16*h,.8+.2*h));});
      o.castShadow=o.receiveShadow=true;o.userData.leaf=part!=='trunk';o.computeBoundingSphere();root.add(o);}});
}
// A glowing ball with a soft halo at every lamp head; shown at dusk and night.
export function lampGlow(list){
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(list.flatMap(l=>l.slice(0,3))),3));
  const m=new THREE.ShaderMaterial({name:'lamps',transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,uniforms:{power:{value:0},view:{value:800}},
    vertexShader:'#include <common>\n#include <logdepthbuf_pars_vertex>\nuniform float view;varying float far;void main(){vec4 p=modelViewMatrix*vec4(position,1.);p.xyz*=1.-.35/max(1.,-p.z);far=-p.z;gl_Position=projectionMatrix*p;gl_PointSize=clamp(view*2.6/max(1.,-p.z),2.,420.);\n#include <logdepthbuf_vertex>\n}',
    fragmentShader:'#include <common>\n#include <logdepthbuf_pars_fragment>\nuniform float power;varying float far;void main(){\n#include <logdepthbuf_fragment>\nfloat r=length(gl_PointCoord-.5)*2.;float core=smoothstep(.17,.1,r),halo=pow(max(0.,1.-r),3.)*.32;gl_FragColor=vec4(vec3(1.,.74,.42)*(halo+core*1.5)*power*smoothstep(900.,200.,far),1.);}'});
  const o=new THREE.Points(g,m);o.frustumCulled=false;o.visible=false;o.userData.lamps=true;return o;
}
