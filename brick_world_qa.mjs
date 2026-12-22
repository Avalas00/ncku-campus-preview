export function v16gBrickNoAtlas(g,t){
 if(t.url.split('/').at(-1)!=='t2_1--native--00.glb')return false;
 const m=g.getObjectByName('t2_1--native--00-part-0076');
 if(!m?.isMesh || !m.material?.isMeshStandardMaterial || m.material.map || Array.isArray(m.material))throw Error('V16G brick original flat primitive mismatch');
 const M=m.material.clone();m.material=M;
 M.customProgramCacheKey=()=> 'V16G-brick-world-nonatlas-v1';
 M.onBeforeCompile=S=>{
  const pos='#include <project_vertex>',col='#include <map_fragment>';
  if(!S.vertexShader.includes(pos)||!S.fragmentShader.includes(col))throw Error('V16G-brick shader chunks mismatch');
  S.vertexShader='varying vec3 vNckuBrickW;\n'+S.vertexShader.replace(pos,pos+'\n vNckuBrickW=(modelMatrix*vec4(transformed,1.0)).xyz;');
  S.fragmentShader=`varying vec3 vNckuBrickW;
 float nckuHash(vec3 p){vec3 q=fract(p*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
 float nckuNoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(mix(nckuHash(i),nckuHash(i+vec3(1,0,0)),f.x),mix(nckuHash(i+vec3(0,1,0)),nckuHash(i+vec3(1,1,0)),f.x),f.y),mix(mix(nckuHash(i+vec3(0,0,1)),nckuHash(i+vec3(1,0,1)),f.x),mix(nckuHash(i+vec3(0,1,1)),nckuHash(i+vec3(1,1,1)),f.x),f.y),f.z);}
 `+S.fragmentShader.replace(col,col+`
 vec3 w=vNckuBrickW, b=vec3(w.x,-w.z,w.y);
 vec3 n=abs(cross(dFdx(w),dFdy(w)));
 vec2 q=vec2(n.x>n.z ? b.y:b.x,b.z)/.102;
 vec2 f=fract(q), edge=min(f,1.0-f);
 float dc=min(edge.x,edge.y), px=max(fwidth(q.x),fwidth(q.y));
 float t=smoothstep(.13,.88,nckuNoise(b*2.9));
 vec3 low=vec3(.2618,.12705,.0924), hi=vec3(.4182,.20295,.1476), brick2=vec3(.323,.15675,.114), mortar=vec3(.15,.138,.119);
 vec3 brick1=mix(low,hi,t);float coarse=smoothstep(.12,.85,px);
 float wBrick=mix(nckuHash(vec3(floor(q),0.0)),.5,coarse);
 float aa=max(px*.5,.001);
 float grout=mix(1.0-smoothstep(.017647-aa,.017647+aa,dc),.06934,coarse);
 diffuseColor.rgb=mix(mix(brick1,brick2,wBrick),mortar,grout);`);
 };
 M.needsUpdate=true;
 return true;
}
