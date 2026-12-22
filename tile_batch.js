import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
const layouts=g=>Object.keys(g.attributes).sort().map(k=>{
 const a=g.attributes[k];if(a.isInterleavedBufferAttribute||a.isGLBufferAttribute)return null;
 return `${k}:${a.array.constructor.name}:${a.itemSize}:${+a.normalized}:${a.gpuType??0}`;
});
function eligible(o){
 if(!o.isMesh||o.isSkinnedMesh||o.isInstancedMesh||o.isBatchedMesh||o.children.length||!o.visible||Array.isArray(o.material)||!o.material?.isMeshStandardMaterial)return false;
 const m=o.material,g=o.geometry;if(m.transparent||m.opacity<1||m.alphaTest>0||m.alphaHash||(m.transmission||0)>0||m.wireframe||!m.depthWrite||m.depthTest===false||(m.clippingPlanes||[]).length||m.polygonOffset)return false;
 if(!g?.attributes.position||Object.keys(g.morphAttributes).length||g.drawRange.start!==0)return false;
 const cap=g.index?.count??g.attributes.position.count;if(cap%3||g.drawRange.count<cap||g.groups.length&&!(g.groups.length===1&&g.groups[0].start===0&&g.groups[0].count===cap)||!layouts(g).every(Boolean))return false;
 for(let p=o.parent;p;p=p.parent)if(!p.visible)return false;return true;
}
export function batchNativeTile(tile){
 tile.updateWorldMatrix(true,true);const rootInverse=tile.matrixWorld.clone().invert(),buckets=new Map(),old=new Map(),removedGeometry=new Set();
 const count=x=>{let a=0;x.traverse(o=>{if(o.isMesh)a+=Array.isArray(o.material)?Math.max(1,o.geometry.groups.length):1;});return a;};
 const before=count(tile);let mergedParts=0;
 tile.traverse(o=>{
  if(!eligible(o))return;const trans=new THREE.Matrix4().multiplyMatrices(rootInverse,o.matrixWorld),det=trans.determinant();if(!Number.isFinite(det)||det<=0)return;
  const g=o.geometry,key=[o.material.uuid,+!!g.index,...layouts(g),o.layers.mask,+o.castShadow,+o.receiveShadow,o.renderOrder,+o.frustumCulled].join('|');if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push({o,trans});
 });
 function batch(bucket){
  if(bucket.length<2)return;const parts=bucket.map(({o,trans})=>o.geometry.clone().applyMatrix4(trans));let out;
  try{out=mergeGeometries(parts,false);}catch(e){console.warn('native batching skipped',e);}finally{for(const p of parts)p.dispose();}if(!out)return;
  const oldCount=bucket.reduce((n,{o})=>n+(o.geometry.index?.count??o.geometry.attributes.position.count),0);
  if((out.index?.count??out.attributes.position.count)!==oldCount){out.dispose();throw Error('Native batch index count changed');}
  out.computeBoundingBox();out.computeBoundingSphere();const src=bucket[0].o,m=new THREE.Mesh(out,src.material);m.name='native-tile-opaque-merged';m.layers.mask=src.layers.mask;m.castShadow=src.castShadow;m.receiveShadow=src.receiveShadow;m.renderOrder=src.renderOrder;m.frustumCulled=src.frustumCulled;tile.add(m);
  for(const {o} of bucket){if(o.parent)old.set(o,o.parent);o.removeFromParent();removedGeometry.add(o.geometry);mergedParts++;}
 }
 for(const items of buckets.values()){let list=[],n=0;for(const item of items){const size=item.o.geometry.attributes.position.count;if(list.length&&n+size>250000){batch(list);list=[];n=0;}list.push(item);n+=size;}batch(list);}
 const keep=new Set();tile.traverse(o=>{if(o.geometry)keep.add(o.geometry);});for(const g of removedGeometry)if(!keep.has(g))g.dispose();
 for(let p of old.values())while(p!==tile&&p.parent&&(p.isGroup||p.type==='Object3D')&&!p.children.length){const up=p.parent;p.removeFromParent();p=up;}
 return {before,after:count(tile),mergedParts};
}
