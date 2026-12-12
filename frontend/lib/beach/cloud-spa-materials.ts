import * as THREE from "three";

/** Lighting every cotton surface shares: sky and ground ambience, the moon or sun, and the handful of lanterns nearest the walker. */
export interface CloudSpaCottonUniforms {
  uTime: THREE.IUniform<number>;
  uSky: THREE.IUniform<THREE.Color>;
  uGround: THREE.IUniform<THREE.Color>;
  uLightDir: THREE.IUniform<THREE.Vector3>;
  uLightColor: THREE.IUniform<THREE.Color>;
  uNight: THREE.IUniform<number>;
  uLamps: THREE.IUniform<THREE.Vector4[]>;
  uLampColor: THREE.IUniform<THREE.Color>;
}
export const CLOUD_SPA_LAMP_COUNT = 6;
export function createCloudSpaCottonUniforms(): CloudSpaCottonUniforms {
  return {
    uTime: { value: 0 }, uSky: { value: new THREE.Color(0xa7bfeb) }, uGround: { value: new THREE.Color(0x8d9bad) },
    uLightDir: { value: new THREE.Vector3(-.35, .8, -.35).normalize() }, uLightColor: { value: new THREE.Color(0xc3d9ff) }, uNight: { value: 1 },
    uLamps: { value: Array.from({ length: CLOUD_SPA_LAMP_COUNT }, () => new THREE.Vector4(0, -1000, 0, 0)) }, uLampColor: { value: new THREE.Color(0xffc78c) },
  };
}

const COTTON_VERT = `
#ifdef DEPTH
attribute float aDepth;
varying float vDepth;
#endif
varying vec3 vWorld;
varying vec3 vNormal;
// Cofactors are the inverse transpose up to scale. They preserve the shape of
// flattened cloud shells, including non-uniform scale inherited from a parent.
vec3 cottonWorldNormal(mat4 transform, vec3 localNormal){
  vec3 a=transform[0].xyz, b=transform[1].xyz, c=transform[2].xyz;
  vec3 cofactor=mat3(cross(b,c),cross(c,a),cross(a,b))*localNormal;
  cofactor*=dot(a,cross(b,c))<0.0?-1.0:1.0;
  return cofactor*inversesqrt(max(dot(cofactor,cofactor),1e-12));
}
void main(){
  mat4 transform=modelMatrix;
  #ifdef USE_INSTANCING
  transform=transform*instanceMatrix;
  #endif
  vec4 world=transform*vec4(position,1.0);
  vWorld=world.xyz; vNormal=cottonWorldNormal(transform,normal);
  #ifdef DEPTH
  vDepth=aDepth;
  #endif
  gl_Position=projectionMatrix*viewMatrix*world;
}`;
const COTTON_FRAG = `
uniform sampler2D uCloudSurface;
uniform float uTime;
uniform vec3 uSky;
uniform vec3 uGround;
uniform vec3 uLightDir;
uniform vec3 uLightColor;
uniform float uNight;
uniform vec4 uLamps[${CLOUD_SPA_LAMP_COUNT}];
uniform vec3 uLampColor;
uniform vec3 uTint;
uniform float uErode;
varying vec3 vWorld;
varying vec3 vNormal;
#ifdef DEPTH
varying float vDepth;
#endif
float cottonHash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float cottonNoise(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(cottonHash(i),cottonHash(i+vec2(1.0,0.0)),f.x),mix(cottonHash(i+vec2(0.0,1.0)),cottonHash(i+vec2(1.0,1.0)),f.x),f.y);
}
void main(){
  vec3 n=normalize(vNormal);
  if(!gl_FrontFacing) n=-n;
  vec3 toCamera=cameraPosition-vWorld;
  float distanceToCamera=max(length(toCamera),.001);
  vec3 v=toCamera/distanceToCamera;
  vec3 L=normalize(uLightDir);
  float footprint=max(length(dFdx(vWorld)),length(dFdy(vWorld)));
  vec3 blend=pow(abs(n),vec3(4.0)); blend/=max(.001,blend.x+blend.y+blend.z);
  vec3 p=vWorld*.095;
  vec3 detail=texture2D(uCloudSurface,p.yz).rgb*blend.x+texture2D(uCloudSurface,p.xz).rgb*blend.y+texture2D(uCloudSurface,p.xy).rgb*blend.z;
  float lum=dot(detail,vec3(.299,.587,.114));
  // Slow, low-frequency mottling is what reads as smoke: it drifts, and it never has a hard edge.
  float fineDetail=1.0-smoothstep(.4,1.8,footprint);
  float mottle=cottonNoise(vWorld.xz*.06+vec2(uTime*.012,uTime*.007))*.6;
  mottle+=mix(.5,cottonNoise(vWorld.xz*.19+vWorld.y*.11),fineDetail)*.4;
  float facing=max(0.0,dot(n,v));
  // Broad light follows the rounded banks; the underside retains a little depth
  // while only the edge facing a light source lets a soft silver lining through.
  float wrap=clamp((dot(n,L)+.55)/1.55,0.0,1.0);
  float skyExposure=smoothstep(-.7,.8,n.y);
  float density=clamp(.48+(lum-.5)*.28+(mottle-.5)*.2,.3,.7);
  float backlight=pow(max(0.0,dot(-L,v)),3.0);
  float rim=pow(1.0-facing,2.6)*(.12+.2*backlight)*mix(1.0,.8,uNight);
  vec3 ambient=mix(uGround,uSky,n.y*.5+.5);
  vec3 light=ambient*(.56+.22*mottle)*mix(.87,1.0,skyExposure)+uLightColor*(.12+.3*wrap);
  light+=uSky*rim+uLightColor*backlight*(1.0-density)*.12;
  // The open cloud is backlit at night. Keep nearby pools of lantern light
  // warm instead of lifting the whole terrace to the same white level.
  light*=mix(vec3(1.0),vec3(.32,.41,.64),uNight);
  vec3 localLight=vec3(0.0);
  for(int i=0;i<${CLOUD_SPA_LAMP_COUNT};i++){
    vec3 d=uLamps[i].xyz-vWorld; float dist=max(.4,length(d));
    localLight+=uLampColor*(uLamps[i].w/(1.0+dist*dist*.085))*(dot(n,d/dist)*.5+.5);
  }
  light+=localLight/(vec3(1.0)+localLight*.35);
  float billow=smoothstep(.37,.94,lum*.76+.24*mottle);
  vec3 color=uTint*mix(.46,1.09,billow)*light;
  #ifdef DEPTH
  // The actual floor remains visible through thin water at the rim.
  // Focused sunlight is evaluated once, at the refracted point in the water shader.
  float wet=smoothstep(0.0,.3,vDepth);
  color=mix(color,color*vec3(.78,.89,.79),wet);
  // Terrace walls weep: faint sheets slide down every near-vertical face.
  float wall=1.0-smoothstep(.3,.6,abs(n.y));
  float streak=cottonNoise(vec2(atan(n.x,n.z)*7.0+(vWorld.x+vWorld.z)*.6,vWorld.y*1.3-uTime*1.1));
  color+=vec3(.3,.46,.5)*wall*smoothstep(.52,.9,streak)*.3;
  color+=uSky*wall*pow(1.0-facing,3.0)*.16;
  #endif
  // Distance haze lets far terraces melt into the sky the way the photographed banks do.
  float haze=smoothstep(45.0,170.0,distanceToCamera);
  color=mix(color,uSky*.85,haze*.55);
  float alpha=1.0;
  if(uErode>.5){
    // Silhouettes dissolve: grazing faces thin out through the mottle so no hard contour remains.
    float silhouette=facing+(mottle-.5)*.4;
    float edgeAA=min(fwidth(silhouette),.12);
    alpha=smoothstep(.12-edgeAA,.6+edgeAA,silhouette);
    if(alpha<.02) discard;
  }
  gl_FragColor=vec4(color,alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Walkable cotton: unlit-style wrapped shading with photographic detail; shells and storm clouds also erode at their silhouettes. */
export function createCloudSpaCottonMaterial(kind: "floor" | "cloud" | "storm", texture: THREE.Texture, shared: CloudSpaCottonUniforms): THREE.ShaderMaterial {
  const erode = kind !== "floor";
  const material = new THREE.ShaderMaterial({
    uniforms: { ...shared, uCloudSurface: { value: texture }, uErode: { value: erode ? 1 : 0 },
      uTint: { value: new THREE.Color(kind === "storm" ? 0x4c546c : kind === "floor" ? 0xf3f1ec : 0xf2f1f5) } },
    vertexShader: COTTON_VERT, fragmentShader: COTTON_FRAG, defines: kind === "floor" ? { DEPTH: 1 } : {},
    transparent: erode, depthWrite: true, side: erode ? THREE.DoubleSide : THREE.FrontSide, fog: false,
  });
  material.name = `cloud-spa-cotton-${kind}`;
  return material;
}
