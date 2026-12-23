import * as THREE from 'three';
// Builds a scene from the compact file made from the Blender campus: surfaces with printed-out
// procedural textures and Cycles light, plus trees, scooters and glass that are lit in the page.
export async function buildBlender(buffer,lights){
  const n=new DataView(buffer).getUint32(0,true),head=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,4,n))),at=4+n,view=(T,[o,len])=>new T(buffer,at+o,len);
  const root=new THREE.Group(),baked=[],glass=[];
  const textures=await Promise.all(head.textures.map(async t=>{const bmp=await createImageBitmap(new Blob([view(Uint8Array,t.b)],{type:'image/webp'}),{imageOrientation:'flipY'}),x=new THREE.Texture(bmp);x.flipY=false;x.wrapS=x.wrapT=THREE.RepeatWrapping;x.colorSpace=THREE.SRGBColorSpace;x.anisotropy=8;x.needsUpdate=true;x.userData={w:t.w,h:t.h};return x;}));
  const geometry=d=>{const g=new THREE.BufferGeometry(),add=(name,T,ref,size,item)=>g.setAttribute(name,new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(view(T,ref),size),item,0,true));
    add('position',Uint16Array,d.p,4,3);add('normal',Int8Array,d.n,4,3);add('color',Uint16Array,d.c,4,3);if(d.u)g.setAttribute('uv1',new THREE.BufferAttribute(view(Uint16Array,d.u),2,true));g.setIndex(new THREE.BufferAttribute(view(Uint32Array,d.i),1));return g;};
  const place=(o,d)=>{o.position.fromArray(d.o);o.scale.setScalar(d.s);root.add(o);return o;};
  for(const group of head.baked){
    const light=lights[group.light];light.flipY=false;light.channel=1;light.colorSpace=THREE.SRGBColorSpace;light.anisotropy=8;
    for(const d of group.parts){
      const map=d.t<0?null:textures[d.t],m=new THREE.MeshBasicMaterial({vertexColors:true,lightMap:light,lightMapIntensity:head.scale*Math.PI,map,side:THREE.DoubleSide});
      // The repeating texture is laid along each surface in metres, so no second set of coordinates is stored.
      if(map){m.onBeforeCompile=s=>{s.uniforms.tile={value:new THREE.Vector2(map.userData.w,map.userData.h)};s.vertexShader='uniform vec2 tile;\n'+s.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\nvec3 wp=(modelMatrix*vec4(position,1.)).xyz;vec2 across=abs(normal.y)>.7?vec2(1.,0.):normalize(vec2(normal.z,-normal.x));vMapUv=(abs(normal.y)>.7?wp.xz:vec2(dot(wp.xz,across),wp.y))/tile;');};m.customProgramCacheKey=()=>'tile';}
      baked.push({material:m,color:new THREE.Color(1,1,1)});place(new THREE.Mesh(geometry(d),m),d).castShadow=true;
    }
  }
  for(const d of head.glass){const m=new THREE.MeshStandardMaterial({name:'glass',vertexColors:true,roughness:.12,metalness:.25,side:THREE.DoubleSide});m.userData.lit=.45;glass.push(m);place(new THREE.Mesh(geometry(d),m),d);}
  const leaf=new THREE.MeshStandardMaterial({name:'foliage',vertexColors:true,roughness:.85,side:THREE.DoubleSide}),thing=new THREE.MeshStandardMaterial({name:'object',vertexColors:true,roughness:.75,side:THREE.DoubleSide}),q=new THREE.Matrix4(),m4=new THREE.Matrix4();
  for(const d of head.live){
    const a=view(Float32Array,d.m),count=a.length/16,o=new THREE.InstancedMesh(geometry(d),d.leaf?leaf:thing,count);q.makeScale(d.s,d.s,d.s).setPosition(...d.o);
    for(let i=0;i<count;i++)o.setMatrixAt(i,m4.fromArray(a,i*16).multiply(q));o.castShadow=o.receiveShadow=true;o.userData.leaf=d.leaf;o.computeBoundingSphere();root.add(o);
  }
  return {root,baked,glass};
}
