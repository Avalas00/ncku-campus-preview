import * as THREE from 'three';
// One map for all eight campuses: which campus draws each square metre, how far away each campus is,
// and a walker that crosses from one to the next. Made by assets/world/owner.png and data/world.json.
export async function loadWorld(){
  const [info,bmp]=await Promise.all([fetch('./data/world.json').then(r=>{if(!r.ok)throw Error('world '+r.status);return r.json();}),
    fetch('./assets/world/owner.png').then(r=>{if(!r.ok)throw Error('owner '+r.status);return r.blob();}).then(b=>createImageBitmap(b,{colorSpaceConversion:'none',premultiplyAlpha:'none'}))]);
  const w=bmp.width,h=bmp.height,c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(bmp,0,0);bmp.close();
  const px=g.getImageData(0,0,w,h).data,own=new Uint8Array(w*h);for(let i=0;i<own.length;i++)own[i]=Math.round(px[i*4]/28);
  const [x0,z0,x1,z1]=info.bounds,map=new THREE.DataTexture(own,w,h,THREE.RedFormat);map.unpackAlignment=1;map.needsUpdate=true;
  const on={value:0},shared={ownMap:{value:map},ownOn:on,ownBox:{value:new THREE.Vector4(x0,z0,x1-x0,z1-z0)}};
  const at=(x,z)=>{const i=Math.floor((x-x0)/(x1-x0)*w),j=Math.floor((z-z0)/(z1-z0)*h);return i<0||j<0||i>=w||j>=h?null:info.ids[own[j*w+i]-1]||null;};
  function patch(m,id){
    const before=m.onBeforeCompile,key=m.customProgramCacheKey();
    m.onBeforeCompile=(s,r)=>{before.call(m,s,r);Object.assign(s.uniforms,shared,{ownId:{value:id}});
      // Repeated objects belong to the campus they stand in, so a tree on the border is never sliced.
      s.vertexShader='varying vec2 ownAt;\n'+s.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\n#ifdef USE_INSTANCING\nownAt=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xz;\n#else\nownAt=(modelMatrix*vec4(transformed,1.)).xz;\n#endif');
      s.fragmentShader='varying vec2 ownAt;uniform sampler2D ownMap;uniform float ownOn,ownId;uniform vec4 ownBox;\n'+s.fragmentShader.replace('void main() {','void main() {\nif(ownOn>.5&&abs(texture2D(ownMap,(ownAt-ownBox.xy)/ownBox.zw).r*255.-ownId)>.5)discard;');};
    m.customProgramCacheKey=()=>key+'own';
  }
  return {info,at,on,
    // Makes a campus draw (and shade) only its own ground while the campuses are joined.
    share(root,id){
      const n=info.ids.indexOf(id)+1,seen=new Set(),depth=new Map();
      root.traverse(o=>{if(!o.isMesh)return;const m=o.material;if(!seen.has(m)){seen.add(m);patch(m,n);}
        const k=m.alphaTest>0?m:null;if(!depth.has(k)){const d=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking});patch(d,n);depth.set(k,d);}o.customDepthMaterial=depth.get(k);});
    },
    // Metres from (x,z) to the ground of each campus, nearest first.
    around(x,z){
      return info.ids.map((id,i)=>{const p=info.rings[i];let inside=false,best=1e9;
        for(let a=0,b=p.length-1;a<p.length;b=a++){const [ax,az]=p[a],[bx,bz]=p[b];if((az>z)!==(bz>z)&&x<(bx-ax)*(z-az)/(bz-az)+ax)inside=!inside;const dx=bx-ax,dz=bz-az,t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz||1)));best=Math.min(best,Math.hypot(x-ax-t*dx,z-az-t*dz));}
        return {id,d:inside||at(x,z)===id?0:best};}).sort((a,b)=>a.d-b.d);
    }};
}
// Cuts campus-wide pieces into 90 m squares, so whatever is behind the visitor or beyond the haze is not drawn.
export function split(root,size=90){
  const todo=[],box=new THREE.Box3(),m=new THREE.Matrix4(),v=new THREE.Vector3(),s=new THREE.Vector3();
  root.traverse(o=>{if(!o.isMesh||Array.isArray(o.material))return;const g=o.geometry,n=(g.index||g.attributes.position).count/3*(o.isInstancedMesh?o.count:1);if(n<6000)return;
    if(o.isInstancedMesh)o.computeBoundingBox();else g.computeBoundingBox();box.copy(o.isInstancedMesh?o.boundingBox:g.boundingBox).applyMatrix4(o.matrixWorld).getSize(s);if(Math.max(s.x,s.z)>size*1.6)todo.push(o);});
  for(const o of todo){
    const g=o.geometry,cells=new Map(),put=(x,z,i)=>{const k=Math.floor(x/size)+','+Math.floor(z/size);let c=cells.get(k);if(!c)cells.set(k,c=[]);c.push(i);},parts=[];
    if(o.isInstancedMesh){
      for(let i=0;i<o.count;i++){o.getMatrixAt(i,m);m.premultiply(o.matrixWorld);put(m.elements[12],m.elements[14],i);}
      for(const list of cells.values()){const q=new THREE.InstancedMesh(g,o.material,list.length);list.forEach((i,j)=>{o.getMatrixAt(i,m);q.setMatrixAt(j,m);if(o.instanceColor){o.getColorAt(i,color);q.setColorAt(j,color);}});q.computeBoundingSphere();parts.push(q);}
    }else{
      const p=g.attributes.position,ix=g.index,count=(ix||p).count,at=i=>ix?ix.getX(i):i;
      for(let i=0;i<count;i+=3){v.fromBufferAttribute(p,at(i)).applyMatrix4(o.matrixWorld);put(v.x,v.z,i);}
      for(const list of cells.values()){
        const a=new (p.count>65535?Uint32Array:Uint16Array)(list.length*3),q=new THREE.BufferGeometry();box.makeEmpty();list.forEach((i,j)=>{for(let k=0;k<3;k++){a[j*3+k]=at(i+k);box.expandByPoint(v.fromBufferAttribute(p,a[j*3+k]));}});
        for(const [n,t] of Object.entries(g.attributes))q.setAttribute(n,t);q.setIndex(new THREE.BufferAttribute(a,1));q.boundingBox=box.clone();q.boundingSphere=box.getBoundingSphere(new THREE.Sphere());const x=new THREE.Mesh(q,o.material);if(!ix)x.userData.leaf=true;parts.push(x);
      }
    }
    for(const q of parts){q.name=o.name;q.castShadow=o.castShadow;q.receiveShadow=o.receiveShadow;q.renderOrder=o.renderOrder;Object.assign(q.userData,o.userData);q.position.copy(o.position);q.quaternion.copy(o.quaternion);q.scale.copy(o.scale);o.parent.add(q);}
    o.removeFromParent();if(o.isInstancedMesh)o.dispose();
  }
  root.updateMatrixWorld(true);
}
const color=new THREE.Color();
