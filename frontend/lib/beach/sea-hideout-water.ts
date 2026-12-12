import * as THREE from "three";
import type { Daylight } from "./daylight";

// Compress the celestial arcs into the opening. The sky and the water must use
// the same directions and the same colour just beyond the finite ocean mesh.
const COAST_LIGHT = `
vec3 windowMoon(vec3 m) { return normalize(vec3(.06 + m.x*.025, .15 + m.y*.022, -1.)); }
vec3 windowSun(vec3 s) { return normalize(vec3(s.x*.139, s.y*.64 + .078, -1.)); }

// Value noise and both of its derivatives in a single lattice lookup. The
// slopes provide wind texture on the sea and relief on the cloud banks.
vec3 coastNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f*f*(3.-2.*f);
  vec4 x = fract((i.x + vec4(0,1,0,1)) * .1031);
  vec4 y = fract((i.y + vec4(0,0,1,1)) * .11369);
  vec4 h = (x + y + 19.19) * (x * 1.7 + y * .9);
  vec4 v = fract((h + x) * (h + y));
  vec2 rows = mix(v.xz, v.yw, u.x);
  vec2 slope = vec2(mix(v.y-v.x, v.w-v.z, u.y), rows.y-rows.x)*6.*f*(1.-f);
  return vec3(mix(rows.x, rows.y, u.y), slope);
}

// Beyond the last row of vertices continue the glints in angular space,
// fading into sea mist instead of leaving a solid strip below the sky.
vec3 seaLine(vec3 d, vec3 horizon, vec3 lunar, vec3 solar, vec3 sunlight, float night, float t) {
  if (d.y > .006 || d.y < -.068) return vec3(0.);
  float depth = max(.0,-d.y);
  vec2 uv = vec2(d.x+d.z*.81,depth*8.+d.x*.035)*57.;
  float ridges = coastNoise(uv+vec2(t*.054,-t*.25)).x-.5;
  float flicker = .54+ridges*1.15;
  float silver = length(d.xz-lunar.xz), gold = length(d.xz-solar.xz);
  vec3 sea = mix(horizon*vec3(.50,.63,.76),vec3(.039,.132,.240),night);
  sea += vec3(.11,.24,.28)*night*exp(-silver*7.5);
  sea += sunlight*.26*exp(-gold*8.-abs(solar.y)*6.)*(1.-night);
  float line = smoothstep(.0,.02,depth);
  vec3 tint = mix(horizon,vec3(.131,.306,.48),night);
  sea = mix(tint,sea,.6+.38*line)+.185*line*ridges*tint;
  sea += vec3(.55,.91,1.)*night*exp(-silver*16.)*.38*flicker;
  sea += sunlight*(1.-night)*exp(-gold*23.-abs(solar.y)*6.)*.38*flicker;
  return sea;
}`;

export const HIDEOUT_SKY = `
varying vec3 vDir;
uniform vec3 uSkyTop, uSkyHorizon, uSun, uSunColor, uCloudColor, uMoon;
uniform float uTime, uStars, uCloudAmount;
${COAST_LIGHT}

float stars(vec3 d) {
  vec2 grid = d.xz*(83./(1.+max(d.y,0.)));
  vec2 cell = floor(grid);
  vec3 seed = fract(cell.xyx*vec3(.1031,.1030,.0973));
  seed += dot(seed, seed.yzx + 33.33);
  seed = fract((seed.xxy + seed.yzz)*seed.zyx);
  float r = length(fract(grid)-.5-(seed.xy-.5)*.60);
  float size = .070+.10*smoothstep(.995,1.,seed.z);
  float width = size+.35*length(fwidth(grid));
  float pulse = .91+.09*sin(uTime*.72+seed.y*120.);
  return smoothstep(.942,.983,seed.z)*(1.-smoothstep(0.,width,r))*size/width*pulse;
}

void main() {
  vec3 d = normalize(vDir);
  vec3 lunar = windowMoon(uMoon), solar = windowSun(uSun);
  vec3 farSea = seaLine(d, uSkyHorizon, lunar, solar, uSunColor, uStars, uTime);
  float up = max(d.y,0.), moonDist = length(d-lunar), sunDist = length(d-solar);
  float moonAA = max(.0006,fwidth(moonDist)*.60);
  float sunAA = max(.0006,fwidth(sunDist)*.60);
  float starlight = stars(d)*uStars*smoothstep(.012,.15,up);
  if (d.y < -.002) { gl_FragColor = vec4(farSea,1.); return; }

  vec3 horizon = mix(uSkyHorizon, vec3(.083,.22,.365), uStars);
  vec3 zenith = mix(uSkyTop, vec3(.012,.031,.099), uStars);
  vec3 sky = mix(zenith, horizon, exp(-up*4.2));
  float halo = exp(-moonDist*6.);
  sky += vec3(.10,.245,.34)*halo*uStars;
  sky += vec3(.28,.33,.28)*exp(-moonDist*25.)*uStars;
  sky += vec3(.84,.94,1.)*starlight*smoothstep(.04,.12,moonDist);
  if (moonDist < .043) {
    vec2 uv = (d.xy-lunar.xy)/.036;
    float sea = .67*coastNoise(uv*2.4+1.8).x + .33*coastNoise(uv*6.7).x;
    vec3 moon = vec3(.95,.984,1.)*(1.05-.20*smoothstep(.32,.76,sea));
    moon += .10*smoothstep(.029,.036,moonDist);
    sky = mix(sky,moon,uStars*(1.-smoothstep(.036-moonAA,.036+moonAA,moonDist)));
  }
  float sunUp = smoothstep(-.09,.01,solar.y)*(1.-uStars);
  float daylight = .37*exp(-sunDist*4.)+.32*exp(-sunDist*22.);
  sky += uSunColor*sunUp*(daylight+1.-smoothstep(.026-sunAA,.026+sunAA,sunDist));

  // Project a curved cloud deck into the low sky. A thin silver lining
  // catches the light along the bank, leaving clear sky over the moon.
  vec2 p = d.xz*(1.72/(up+.122))+vec2(7.4,1.5)+uTime*vec2(.005,-.0013);
  mat2 turn = mat2(1.67,1.27,-1.27,1.67);
  vec3 broad = coastNoise(p);
  vec2 q = turn*p+broad.x*.57;
  vec3 fold = coastNoise(q);
  vec2 r = turn*q+4.1;
  float fringe = coastNoise(r).x*.54+coastNoise(turn*r+fold.x*.53).x*.31+coastNoise(turn*turn*r).x*.15;
  float density = broad.x*.48+fold.x*.26+fringe*.26;
  float cover = .50 + .115*smoothstep(.065,.29,up) - (uCloudAmount-.45)*.19;
  float bank = smoothstep(cover-.055,cover+.096,density);
  float gap = mix(sunDist,moonDist,uStars);
  float opacity = bank*smoothstep(.002,.054,up)*mix(.13,.92,smoothstep(.044,.16,gap));
  vec2 litDir = mix(solar.xz,lunar.xz,uStars)-d.xz*.70;
  float relief = dot(broad.yz,litDir)+.31*dot(fold.yz,turn*litDir);
  float lit = smoothstep(-.29,.28,.32*(fringe-.5)-relief+.15-.154*bank);
  vec3 shade = mix(uCloudColor*vec3(.58,.65,.77),vec3(.037,.112,.211),uStars);
  vec3 edge = mix(uCloudColor,vec3(.126,.29,.44)+vec3(.10,.25,.29)*halo,uStars);
  vec3 cloud = mix(shade,edge,lit);
  cloud += (1.-bank)*mix(uSunColor,vec3(.42,.81,1.),uStars)*(.11+.36*exp(-gap*5.));
  sky = mix(sky,cloud,opacity);
  gl_FragColor = vec4(mix(farSea,sky,smoothstep(-.002,.006,d.y)),1.);
}`;

// A finite sea plane below the playable ledge. Moving swell, broken crests and distance haze share the room clock.
export class HideoutWater {
  readonly material = new THREE.ShaderMaterial({
    // Sky and sea both compose display-referred colors, sharing the same horizon palette.
    toneMapped: false,
    uniforms: {
      time: { value: 0 }, night: { value: 0 }, haze: { value: new THREE.Color() },
      skyTop: { value: new THREE.Color() }, sun: { value: new THREE.Vector3(0, 1, 0) },
      moon: { value: new THREE.Vector3(0, 1, 0) }, sunColor: { value: new THREE.Color(0xffffff) },
    },
    vertexShader: `
      varying vec3 surface;
      uniform float time;
      void main() {
        vec4 p=modelMatrix*vec4(position,1.);
        p.y+=.23*sin(p.z*.46+time*1.3+.9*sin(p.x*.15))+.11*sin(p.x*.68-p.z*.27-time*.92);
        surface=p.xyz; gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader: `
      varying vec3 surface;
      uniform float time,night; uniform vec3 haze,skyTop,sun,moon,sunColor;
      ${COAST_LIGHT}
      float hideoutWaterGlint(float alignment, float sharpness) {
        float filtered = sharpness / (1.0 + sharpness * fwidth(alignment) * 2.0);
        return pow(clamp(alignment, 0.0, 1.0), filtered) * filtered / sharpness;
      }
      float reef(vec2 p, vec2 center, vec2 radius) {
        vec2 s=(p-center)/radius;
        return dot(s,s);
      }
      void main() {
        vec2 p=surface.xz;
        float swell=p.y*.46+time*1.3+.9*sin(p.x*.15);
        float second=p.x*.68-p.y*.27-time*.92;
        float footprint=max(length(dFdx(p)),length(dFdy(p)));
        float fine=1.-smoothstep(.09,.42,footprint);
        float middle=1.-smoothstep(.38,1.30,footprint);
        float broad=1.-smoothstep(1.45,5.6,footprint);

        // Layer cross-wind capillaries over the exact derivatives of the two
        // displaced swells. Remove each octave before it becomes subpixel.
        vec2 slope=vec2(.23*cos(swell)*.135*cos(p.x*.15)+.11*cos(second)*.68,
          .23*cos(swell)*.46-.11*cos(second)*.27);
        vec2 wind=p+vec2(.09,.36)*time;
        vec3 chop=coastNoise(wind*vec2(.56,.96)+.29*sin(second));
        vec3 ripple=coastNoise(p*vec2(1.36,2.18)+vec2(-.14,.57)*time+chop.x*.75);
        vec3 grain=coastNoise(wind*vec2(3.4,5.9)+ripple.x*.56);
        slope=(slope+chop.yz*vec2(.097,.15))*broad;
        slope+=ripple.yz*vec2(.085,.13)*middle+grain.yz*vec2(.071,.087)*fine;
        vec3 normal=normalize(vec3(-slope.x,1.,-slope.y));
        vec3 incoming=normalize(surface-cameraPosition);
        vec3 reflected=reflect(incoming,normal);
        float facing=clamp(dot(-incoming,normal),0.,1.);
        float fresnel=.045+.955*pow(1.-facing,4.);
        float wave=sin(swell)+.33*sin(second)+.43*(chop.x-.5);
        float lift=.18+.19*wave*broad+.30*smoothstep(.15,.57,-incoming.y);
        vec3 deep=mix(vec3(.017,.26,.43),vec3(.004,.041,.109),night);
        vec3 shallows=mix(vec3(.085,.74,.79),vec3(.012,.236,.355),night);
        float warm=smoothstep(.03,.39,haze.r-haze.b);
        vec3 water=mix(deep,shallows,clamp(lift,0.,1.));
        water=mix(water,vec3(.2,.16,.34)+vec3(.28,.36,.30)*lift,warm);
        vec3 sky=mix(mix(haze,vec3(.11,.27,.45),night),skyTop,smoothstep(.0,.49,reflected.y));
        water=mix(water,sky,.12+fresnel*.58);

        // Warm and silver paths share the same moving facets. The narrow
        // highlight rides above a softer reflection of the light's aureole.
        vec3 lunar=windowMoon(moon), solar=windowSun(sun);
        float sunAmount=smoothstep(-.09,.01,solar.y)*(1.-night);
        float silver=dot(reflected,lunar), gold=dot(reflected,solar);
        float moonLight=1.38*hideoutWaterGlint(silver,430.)+.54*hideoutWaterGlint(silver,60.);
        float sunLight=1.15*hideoutWaterGlint(gold,540.)+.47*hideoutWaterGlint(gold,72.);
        float path=exp(-abs(incoming.x*lunar.z-incoming.z*lunar.x)*9.);
        moonLight+=path*max(0.,.34+incoming.y*.57)*smoothstep(.0,.75,dot(incoming,lunar));
        water+=vec3(.52,.914,1.)*moonLight*night+sunColor*sunLight*sunAmount;

        // Breaking waves wrap the two near skerries, headland and lighthouse.
        // Work in their elliptical footprints, independent of the camera.
        float rocks=min(reef(p,vec2(-7.8,-15.),vec2(2.7,2.1)),reef(p,vec2(5.3,-19.),vec2(3.2,2.7)));
        rocks=min(rocks,min(reef(p,vec2(-15.,-33.),vec2(5.8,5.)),reef(p,vec2(15.,-61.),vec2(8.,6.))));
        float breakers=(1.-smoothstep(.76,1.65,sqrt(rocks)+.18*sin(swell)+.34*(chop.x-.5)))*broad;
        float lace=chop.x*.38+ripple.x*.38+grain.x*.24+.09*sin(swell);
        float foam=smoothstep(.42,.72,lace)*breakers;
        float crest=wave+.41*(ripple.x-.5)+.32*(grain.x-.5);
        foam+=.32*smoothstep(1.27,1.62,crest)*middle;
        vec3 daylightSpray=mix(vec3(.94,1.,1.),sunColor,warm);
        vec3 surf=mix(vec3(.10,.29,.25),vec3(.19,.12,.12),warm);
        water+=mix(surf,vec3(.0,.16,.24),night)*breakers;
        water=mix(water,mix(daylightSpray,vec3(.37,.76,.90),night),foam);

        vec3 farSea=seaLine(incoming,haze,lunar,solar,sunColor,night,time);
        gl_FragColor=vec4(mix(farSea,water,smoothstep(.026,.068,-incoming.y)),1.);
      }`,
  });
  constructor(scene: THREE.Scene) {
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(620,620,175,175),this.material);
    mesh.rotation.x=-Math.PI/2; mesh.position.y=-4.7; scene.add(mesh);
  }
  applyDaylight(day: Daylight) {
    this.material.uniforms.night.value=day.stars;
    this.material.uniforms.haze.value.setRGB(...day.skyHorizon);
    this.material.uniforms.skyTop.value.setRGB(...day.skyTop);
    this.material.uniforms.sun.value.set(...day.sun);
    this.material.uniforms.moon.value.set(...day.moon);
    this.material.uniforms.sunColor.value.setRGB(...day.sunColor);
  }
}
