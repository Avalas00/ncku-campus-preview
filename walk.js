import * as THREE from 'three';
const CELL=4,EYE=2.15,STEP=.55,BODY=.38;
// Solid triangles of one campus, sorted into 4 m cells so walking only tests what is close by.
export function buildCollider(root,bounds){
  const pad=60,x0=bounds[0]-pad,z0=bounds[1]-pad,nx=Math.ceil((bounds[2]-bounds[0]+2*pad)/CELL),nz=Math.ceil((bounds[3]-bounds[1]+2*pad)/CELL),meshes=[];let total=0;
  // Leaves are the non-indexed or see-through meshes; people can walk under and through those.
  root.traverse(o=>{if(!o.isMesh||o.isInstancedMesh||o.userData.leaf||!o.geometry.index||o.material.alphaTest>0||(o.material.transparent&&o.material.name!=='glass'))return;meshes.push(o);total+=o.geometry.index.count/3;});
  // Repeated street objects (scooters, bicycles, bollards) count as plain boxes.
  const boxes=[],box=new THREE.Box3(),m4=new THREE.Matrix4();root.traverse(o=>{if(!o.isInstancedMesh||!o.geometry.index||o.userData.leaf)return;o.geometry.computeBoundingBox();
    for(let i=0;i<o.count;i++){o.getMatrixAt(i,m4);box.copy(o.geometry.boundingBox).applyMatrix4(m4.premultiply(o.matrixWorld));if(box.min.y<.9&&box.max.y>.75&&box.max.x-box.min.x<3&&box.max.z-box.min.z<3)boxes.push(box.clone());}});
  total+=boxes.length*10;
  const T=new Float32Array(total*9),v=new THREE.Vector3(),count=new Uint32Array(nx*nz+1);let n=0;
  for(const o of meshes){const p=o.geometry.attributes.position,ix=o.geometry.index;for(let i=0;i<ix.count;i++){v.fromBufferAttribute(p,ix.getX(i)).applyMatrix4(o.matrixWorld);T[n++]=v.x;T[n++]=v.y;T[n++]=v.z;}}
  for(const {min:a,max:b} of boxes){const q=(...c)=>{for(const i of [0,1,2,0,2,3]){T[n++]=c[i][0];T[n++]=c[i][1];T[n++]=c[i][2];}},c=[[a.x,a.z],[b.x,a.z],[b.x,b.z],[a.x,b.z]];
    c.forEach((p,i)=>{const r=c[(i+1)%4];q([p[0],a.y,p[1]],[r[0],a.y,r[1]],[r[0],b.y,r[1]],[p[0],b.y,p[1]]);});q(...c.map(p=>[p[0],b.y,p[1]]));}
  const cells=(t,fn)=>{const k=t*9,cx=a=>Math.floor((a-x0)/CELL),cz=a=>Math.floor((a-z0)/CELL);
    const a0=Math.max(0,cx(Math.min(T[k],T[k+3],T[k+6]))),a1=Math.min(nx-1,cx(Math.max(T[k],T[k+3],T[k+6]))),b0=Math.max(0,cz(Math.min(T[k+2],T[k+5],T[k+8]))),b1=Math.min(nz-1,cz(Math.max(T[k+2],T[k+5],T[k+8])));
    for(let b=b0;b<=b1;b++)for(let a=a0;a<=a1;a++)fn(b*nx+a);};
  for(let t=0;t<total;t++)cells(t,c=>count[c+1]++);for(let i=0;i<nx*nz;i++)count[i+1]+=count[i];
  const list=new Uint32Array(count[nx*nz]),fill=count.slice();for(let t=0;t<total;t++)cells(t,c=>{list[fill[c]++]=t;});
  const near=(x,z)=>{const a=Math.floor((x-x0)/CELL),b=Math.floor((z-z0)/CELL);return a<0||b<0||a>=nx||b>=nz?null:list.subarray(count[b*nx+a],count[b*nx+a+1]);};
  // Highest surface under (x,z) that is not above `top`; -Infinity when there is none.
  function floor(x,z,top){
    let best=-Infinity;for(const t of near(x,z)||[]){const k=t*9,ax=T[k],az=T[k+2],bx=T[k+3]-ax,bz=T[k+5]-az,cx=T[k+6]-ax,cz=T[k+8]-az,d=bx*cz-cx*bz;if(Math.abs(d)<1e-7)continue;
      const px=x-ax,pz=z-az,u=(px*cz-cx*pz)/d,w=(bx*pz-px*bz)/d;if(u<-1e-4||w<-1e-4||u+w>1.0001)continue;const y=T[k+1]+u*(T[k+4]-T[k+1])+w*(T[k+7]-T[k+1]);if(y<=top&&y>best)best=y;}
    return best;
  }
  const A=new THREE.Vector3(),B=new THREE.Vector3(),C=new THREE.Vector3(),hit=new THREE.Vector3(),ray=new THREE.Ray();
  function blocked(x,y,z,dx,dz,len){
    ray.origin.set(x,y,z);ray.direction.set(dx,0,dz);const seen=new Set();
    for(const s of [0,len])for(const t of near(x+dx*s,z+dz*s)||[]){if(seen.has(t))continue;seen.add(t);const k=t*9;if((T[k+1]<y&&T[k+4]<y&&T[k+7]<y)||(T[k+1]>y&&T[k+4]>y&&T[k+7]>y))continue;
      if(ray.intersectTriangle(A.fromArray(T,k),B.fromArray(T,k+3),C.fromArray(T,k+6),false,hit)&&hit.distanceTo(ray.origin)<len)return true;}
    return false;
  }
  return {floor,blocked};
}
// Standing and moving on one collider, or on several joined ones.
export function buildWalker({floor,blocked}){
  function free(x,z,feet,dx,dz,len){return !blocked(x,feet+.7,z,dx,dz,len)&&!blocked(x,feet+1.5,z,dx,dz,len);}
  return {
    // Outdoor standing place nearest to (x,z), at least `gap` metres away from it.
    start(x,z,gap){
      for(let r=gap;r<gap+140;r+=3)for(let i=0;i<20;i++){const a=i/20*Math.PI*2+.7,px=x+Math.cos(a)*r,pz=z+Math.sin(a)*r,y=floor(px,pz,1e4);if(y<-1.5||y>2.2)continue;
        let ok=true;for(let q=0;q<8&&ok;q++){const e=q*Math.PI/4,dx=Math.cos(e),dz=Math.sin(e);ok=free(px,pz,y,dx,dz,2.5)&&Math.abs(floor(px+dx*1.5,pz+dz*1.5,y+STEP)-y)<STEP;}if(ok)return new THREE.Vector3(px,y,pz);}
      return null;
    },
    // Moves feet position `p` by (mx,mz), sliding along walls. Returns whether it moved.
    move(p,mx,mz){
      for(const [dx,dz] of [[mx,mz],[mx,0],[0,mz]]){const l=Math.hypot(dx,dz);if(l<1e-5||!free(p.x,p.z,p.y,dx/l,dz/l,l+BODY))continue;
        const y=floor(p.x+dx,p.z+dz,p.y+STEP);if(y<p.y-1.2)continue;p.set(p.x+dx,y,p.z+dz);return true;}
      return false;
    }};
}
export {EYE};
