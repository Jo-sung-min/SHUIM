import * as THREE from "three";

/** A fixed celestial sphere. All coordinates are directional, so a walk never moves the moon. */
export function starlightSky(time: { value: number }) {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, toneMapped: false, uniforms: { time },
    vertexShader: `
      varying vec3 ray;
      void main(){
        ray=position;
        gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+position,1.);
      }`,
    fragmentShader: `
      uniform float time;
      varying vec3 ray;
      float hash(vec2 p) {
        vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float mist(vec2 p) {
        vec2 f=fract(p), i=floor(p); f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                   mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      float stars(vec2 uv, float scale) {
        vec2 p=uv*scale, cell=floor(p);
        float s=hash(cell);
        vec2 offset=vec2(hash(cell+.232),hash(cell+.785))*.72+.14;
        float d=length(fract(p)-offset);
        float r=max(.024, scale*.00112);
        return step(.88,s)*(.05+.7*pow(s,32.))*(.82+.18*sin(time*1.4+s*747.))
          * (1.-smoothstep(.0,r*1.55,d));
      }
      void main(){
        vec3 v=normalize(ray);
        vec2 sky=vec2(atan(v.x,-v.z),asin(v.y));
        float h=max(v.y,0.);
        vec3 c=mix(vec3(.016,.049,.123),vec3(.0008,.0016,.009),smoothstep(.015,.5,h));
        vec2 p=sky*vec2(3.,5.);
        float cloud=.5*mist(p)+.28*mist(p*2.4)+.16*mist(p*6.3)+.06*mist(p*18.);
        float band=exp(-9.*abs(sky.y-.58+.22*sin(sky.x*1.8)-.24*cloud));
        c+=vec3(.16,.06,.36)*band*cloud*cloud + vec3(.006,.018,.063)*cloud*cloud;
        c+=vec3(.82,.87,1.)*(stars(sky,44.)+.66*stars(sky,98.))*(.89+band*1.2);
        vec2 cres=sky-vec2(-.175,.31);
        cres.x*=.947;
        float r=length(cres);
        float moon=(1.-smoothstep(.023,.0246,r))*smoothstep(.021,.023,length(cres-vec2(.008,.009)));
        c+=vec3(.73,.8,1.)*(moon*1.6+.18*exp(-r*28.)+.05*exp(-r*6.));
        for(int i=0;i<3;i++){
          float n=float(i);
          float ridge=.066-.037*n+.11*mist(vec2(sky.x*5.,12.*n))+.027*mist(vec2(sky.x*25.,7.*n));
          c=mix(c,vec3(.011,.024,.059)*(1.35-.37*n),1.-smoothstep(ridge-.002,ridge+.002,h));
        }
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(95, 40, 24), material);
  sky.name = "starlight-night";
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  return sky;
}
