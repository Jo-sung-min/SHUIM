import * as THREE from "three";

/** Four continuous slopes. Each course starts at the eaves and narrows
 * to the ridge. The hip corners share the same curve on adjacent faces. */
export function buildLoungeRoof(mobile: boolean, add: (kind: "tile" | "wood" | "brass" | "light", part: THREE.BufferGeometry) => void) {
  const tiles = mobile ? 3 : 5;
  for (const side of [-1, 1]) for (const end of [false, true]) {
    const count = end ? 44 : 62;
    const surface = (s: number, t: number) => {
      const w = 22 - 14 * t, d = 15.45 * (1 - t);
      const lift = (1.95 - t * 1.23) * (end ? t + (1 - t) * s ** 4 : s ** 4);
      const y = .8 + 5.35 * t * t + lift;
      return new THREE.Vector3(end ? side * w : s * w, y, end ? s * d : side * d);
    };
    // Sweep a subdivided strip along the roof or vertically under its rim.
    const strip = (kind: Parameters<typeof add>[0], cols: number, rows: number,
      point: (u: number, v: number) => THREE.Vector3, underside = false) => {
      const geo = new THREE.PlaneGeometry(1, 1, cols, rows);
      const uv = geo.getAttribute("uv"), position = geo.getAttribute("position");
      for (let i = 0; i < position.count; i++) {
        const u = uv.getX(i), v = uv.getY(i);
        const p = point((u * 2 - 1) * side * (end ? -1 : 1) * (underside ? -1 : 1), v);
        position.setXYZ(i, p.x, p.y, p.z);
        uv.setXY(i, u * count / 6, v);
      }
      geo.computeVertexNormals();
      add(kind, geo);
    };
    strip("tile", count * tiles, mobile ? 8 : 14, (s, t) => {
      const p = surface(s, t);
      p.y += (.5 + .5 * Math.cos(Math.PI * (s + 1) * count)) ** 2 * .115 * (1 - t);
      return p;
    });
    strip("wood", count, 4, (s, v) => {
      const p = surface(s, .28 * v);
      p.y = (p.y - .9) * (1 - v);
      return p;
    }, true);
    const fascia = (kind: Parameters<typeof add>[0], top: number, bottom: number) =>
      strip(kind, count, 1, (s, v) => {
        const p = surface(s, 0);
        p.y += bottom + (top - bottom) * v;
        return p;
      });
    fascia("tile", .12, -.22);
    fascia("brass", -.22, -.29);
    fascia("wood", -.29, -.75);
    fascia("light", -.75, -.83);
    fascia("wood", -.83, -.9);
    // A dark ceramic roll seals each hip. The gold-ended ridge runs across the crown.
    const roll = (path: THREE.Vector3[], radius: number) =>
      add("tile", new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 18, radius, 8));
    const samples = Array.from({ length: 13 }, (_, i) => i / 12);
    if (!end) for (const sign of [-1, 1]) roll(samples.map(t => surface(sign, t)), .23);
    if (!end && side === 1) roll(samples.map(t => surface(2 * t - 1, 1)), .33);
  }
}

/** A shallow recessed firebox. Animate just the inset using the world's
 * shared clock, with upward advection and a slower red bed of coals. */
export function createLoungeHearth(time: THREE.IUniform<number>) {
  return new THREE.ShaderMaterial({
    name: "cloud-spa-hearth",
    uniforms: { uTime: time },
    vertexShader: `
      varying vec2 vUv;
      void main(){
        vUv=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uTime;
      float hash(vec2 p){
        vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float noise(vec2 p){
        vec2 i=floor(p), f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                   mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      void main(){
        vec2 p=vec2(vUv.x*12.,vUv.y*2.);
        float y=vUv.y, t=uTime*1.7;
        float edge=smoothstep(0.,.09,min(vUv.x,1.-vUv.x));
        p.x+=y*(noise(p-vec2(0,t))-.5)*1.6;
        float flame=.54*noise(p-vec2(0,t))+.3*noise(p*2.1-vec2(0,t*1.9))
                  +.16*noise(p*4.2-vec2(0,t*3.1));
        float heat=max(0.,flame*edge-y*.89);
        vec3 color=vec3(.017,.004,.002)+vec3(.56,.068,.004)*edge*exp(-y*3.);
        color+=vec3(3.3,.47,.026)*smoothstep(.035,.36,heat)
              +vec3(3.2,1.75,.22)*smoothstep(.31,.63,heat);
        float coals=noise(vUv*vec2(38.,10.)+vec2(.0,t*.08));
        color*=mix(.06+coals*coals,smoothstep(.0,.07,edge),smoothstep(.04,.19,y));
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
