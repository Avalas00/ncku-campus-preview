import * as THREE from 'three';
import {plant,lampGlow} from './nature.js';
// At night about half of the rooms are lit: each 3.3 m of a facade and each floor is switched on or off by chance.
function litWindows(m){
  m.onBeforeCompile=s=>{s.vertexShader='varying vec3 room;varying vec3 side;\n'+s.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\nroom=(modelMatrix*vec4(position,1.)).xyz;side=normal;');
    s.fragmentShader='varying vec3 room;varying vec3 side;\n'+s.fragmentShader.replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\nvec2 al=abs(side.y)>.7?vec2(1.,0.):normalize(vec2(side.z,-side.x)+1e-4);vec2 cell=floor(vec2(dot(room.xz,al)/3.3,room.y/3.6));float chance=fract(sin(dot(cell+floor(room.xz/40.).x,vec2(127.1,311.7)))*43758.5);totalEmissiveRadiance*=smoothstep(.48,.52,chance)*(.35+.9*fract(chance*17.3))*(abs(side.y)>.7?.0:1.);');};
  m.customProgramCacheKey=()=>'rooms';
}
export const dressLight=t=>{t.flipY=false;t.channel=1;t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;return t;};
// Builds a scene from the compact file made from the Blender campus: surfaces with printed-out
// procedural textures and Cycles light, plus trees, scooters and glass that are lit in the page.
export async function buildBlender(buffer,lights,small){
  const n=new DataView(buffer).getUint32(0,true),head=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,4,n))),at=4+n,view=(T,[o,len])=>new T(buffer,at+o,len);
  const root=new THREE.Group(),baked=[],glass=[];
  const textures=await Promise.all(head.textures.map(async t=>{const bmp=await createImageBitmap(new Blob([view(Uint8Array,t.b)],{type:'image/webp'}),{imageOrientation:'flipY',...(small?{resizeWidth:512,resizeHeight:512}:{})}),x=new THREE.Texture(bmp);x.flipY=false;x.wrapS=x.wrapT=THREE.RepeatWrapping;x.colorSpace=THREE.SRGBColorSpace;x.anisotropy=8;x.needsUpdate=true;x.userData={w:t.w,h:t.h};return x;}));
  const geometry=d=>{const g=new THREE.BufferGeometry(),add=(name,T,ref,size,item)=>g.setAttribute(name,new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(view(T,ref),size),item,0,true));
    
    if(d.k){const q=view(Uint16Array,d.p),n=q.length/4,p=new Float32Array(n*3);d.k.forEach(([from,x,y,z,s],c)=>{const to=d.k[c+1]?.[0]??n;s/=65535;for(let i=from;i<to;i++){p[i*3]=x+q[i*4]*s;p[i*3+1]=y+q[i*4+1]*s;p[i*3+2]=z+q[i*4+2]*s;}});g.setAttribute('position',new THREE.BufferAttribute(p,3));}
    else add('position',Uint16Array,d.p,4,3);
    add('normal',Int8Array,d.n,4,3);add('color',Uint16Array,d.c,4,3);if(d.u)g.setAttribute('uv1',new THREE.BufferAttribute(view(Uint16Array,d.u),2,true));g.setIndex(new THREE.BufferAttribute(view(Uint32Array,d.i),1));return g;};
  const place=(o,d)=>{o.position.fromArray(d.o);o.scale.setScalar(d.s);root.add(o);return o;};
  for(const group of head.baked){
    const light=lights[group.light];dressLight(light);
    for(const d of group.parts){
      const map=d.t<0?null:textures[d.t],m=new THREE.MeshBasicMaterial({vertexColors:true,lightMap:light,lightMapIntensity:(head.scale||1)*Math.PI,map,side:THREE.DoubleSide});
      // The repeating texture is laid along each surface in metres, so no second set of coordinates is stored.
      if(map){m.onBeforeCompile=s=>{s.uniforms.tile={value:new THREE.Vector2(map.userData.w,map.userData.h)};s.vertexShader='uniform vec2 tile;\n'+s.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\nvec3 wp=(modelMatrix*vec4(position,1.)).xyz;vec2 across=abs(normal.y)>.7?vec2(1.,0.):normalize(vec2(normal.z,-normal.x));vMapUv=(abs(normal.y)>.7?wp.xz:vec2(dot(wp.xz,across),wp.y))/tile;');};m.customProgramCacheKey=()=>'tile';}
      baked.push({material:m,color:new THREE.Color(1,1,1),slot:group.light});place(new THREE.Mesh(geometry(d),m),d).castShadow=true;
    }
  }
  for(const d of head.glass){const m=new THREE.MeshStandardMaterial({name:'glass',vertexColors:true,roughness:.12,metalness:.25,side:THREE.DoubleSide});m.userData.lit=.8;litWindows(m);glass.push(m);place(new THREE.Mesh(geometry(d),m),d);}
  const leaf=new THREE.MeshStandardMaterial({name:'foliage',vertexColors:true,roughness:.85,side:THREE.DoubleSide}),thing=new THREE.MeshStandardMaterial({name:'object',vertexColors:true,roughness:.75,side:THREE.DoubleSide}),q=new THREE.Matrix4(),m4=new THREE.Matrix4();
  for(const d of head.live){
    const a=view(Float32Array,d.m),count=a.length/16,o=new THREE.InstancedMesh(geometry(d),d.leaf?leaf:thing,count);q.makeScale(d.s,d.s,d.s).setPosition(...d.o);
    for(let i=0;i<count;i++)o.setMatrixAt(i,m4.fromArray(a,i*16).multiply(q));if(d.tint){const c=new THREE.Color(),set=[0xffffff,0xf2f2f2,0x2b2d30,0xb8322a,0x2f5fa8,0xd9c9a3,0x8fb7a5,0x55585c];for(let i=0;i<count;i++)o.setColorAt(i,c.set(set[(i*7+(i>>3)*3)%8]).multiply(new THREE.Color(6.1,4.4,4.4)));}o.castShadow=o.receiveShadow=true;o.userData.leaf=d.leaf;o.computeBoundingSphere();root.add(o);
  }
  if(head.trees)await plant(root,head.trees);if(head.lamps)root.add(lampGlow(head.lamps));
  return {root,baked,glass,scales:head.scales};
}
