import * as THREE from "three";

const TAU = Math.PI * 2;
const { sin, cos } = Math;
const polar = (a: number, r: number, y: number) => new THREE.Vector3(r * cos(a), y, r * sin(a));

// The same bend is applied to each hanging wire and its individual lights.
const wind = `
  uniform float uTime;
  vec3 sway(vec3 p, float weight) {
    float t = uTime * .73 + p.x * .48 + p.z * .29;
    return p + weight * vec3(.14 * sin(t) + .045 * sin(1.9*t), .02*cos(t), .09*cos(.83*t));
  }
`;

/** An illuminated willow, in island-local metres. The three tiers share four
 * draw calls. All movement after construction happens in the vertex shaders. */
export function buildStarlightWillow(parent: THREE.Object3D, time: { value: number }, mobile: boolean) {
  const root = new THREE.Group();
  root.name = "starlight-willow";
  parent.add(root);
  let seed = 34711;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const gold = new THREE.Color(0xffb454), pearl = new THREE.Color(0xffedc5);
  const petals = [0xff4383, 0xff8442, 0xbd54ff, 0xff67a1, 0x9954ff].map(c => new THREE.Color(c));
  const bark: number[] = [], normals: number[] = [], uv: number[] = [], barkIndex: number[] = [];
  const lights: number[] = [], tints: number[] = [], bulbs: number[] = [];
  const wires: number[] = [], wireColors: number[] = [], wireBend: number[] = [];
  const haze: number[] = [], hazeColors: number[] = [], corners: number[] = [], hazeIndex: number[] = [];
  const addLight = (p: THREE.Vector3, color: THREE.Color, size: number, weight = 0) => {
    lights.push(p.x, p.y, p.z);
    tints.push(color.r, color.g, color.b);
    bulbs.push(size, weight, random() * TAU);
  };
  // Feathered light in the air around clusters, without a full-screen bloom pass.
  const glow = (p: THREE.Vector3, color: THREE.Color, radius: number, strength: number) => {
    const start = haze.length / 3;
    for (const sign of [-1, 1]) for (const side of [-1, 1]) {
      haze.push(p.x, p.y, p.z);
      hazeColors.push(color.r, color.g, color.b);
      corners.push(side, sign, radius, strength);
    }
    hazeIndex.push(start, start + 1, start + 2, start + 2, start + 1, start + 3);
  };

  // Taper the limbs along their centre lines. Transport the local ring frame so
  // thin gilded flutes and strings of bulbs wind continuously around each fork.
  function limb(knots: THREE.Vector3[], base: number, tip: number) {
    const curve = new THREE.CatmullRomCurve3(knots);
    const length = curve.getLength(), major = base > .2;
    const rows = Math.ceil(length * (mobile ? 2 : 3));
    const sides = major ? (mobile ? 8 : 11) : (mobile ? 5 : 7);
    const frame = curve.computeFrenetFrames(rows);
    const center = new THREE.Vector3(), out = new THREE.Vector3();
    const phase = random() * TAU;
    const taper = (u: number) => tip + (base - tip) * Math.pow(1 - u, major ? .78 : 1.2);
    for (let i = 0; i <= rows; i++) {
      const u = i / rows, r = taper(u);
      curve.getPointAt(u, center);
      for (let j = 0; j <= sides; j++) {
        const angle = j / sides * TAU;
        out.copy(frame.normals[i]).multiplyScalar(cos(angle)).addScaledVector(frame.binormals[i], sin(angle));
        const k = bark.length / 3;
        bark.push(center.x + r*out.x, center.y + r*out.y, center.z + r*out.z);
        normals.push(out.x, out.y, out.z);
        uv.push(angle, u * length + phase);
        if (i && j) barkIndex.push(k - sides - 2, k - sides - 1, k, k - sides - 2, k, k - 1);
      }
    }
    const count = Math.ceil(length / (mobile ? .145 : .104));
    for (let i = 0; i < count; i++) {
      const u = i / count, k = Math.round(u * rows);
      curve.getPointAt(u, center);
      for (let j = 0; j < (major ? 3 : 1); j++) {
        const angle = j * TAU/3 + phase + u * length * .95;
        const r = taper(u) + .013;
        out.copy(center).addScaledVector(frame.normals[k], r*cos(angle)).addScaledVector(frame.binormals[k], r*sin(angle));
        addLight(out, random() < .65 ? pearl : gold, .14 + random()*.09);
      }
    }
  }

  // The front curtain is shorter at the centre so the bridge and twisting trunk
  // remain visible through the willow. Outer ends sweep down toward the pond.
  function curtain(anchor: THREE.Vector3, angle: number, tier: number) {
    const band = petals[Math.floor(random() * petals.length)];
    const count = mobile ? 5 : 8;
    const span = tier === 0 ? 2.7 : tier === 1 ? 2.25 : 1.55;
    const tail = 1.1 + random() * 1.8 + tier * 2.5;
    glow(anchor.clone().add(polar(angle, span * .77, .3)), band, 3.1, .093);
    for (let i = 0; i < count; i++) {
      const a = angle + ((i + random()) / count - .5) * 1.95;
      const end = anchor.clone().add(polar(a, span * (.65 + .48 * random()), 0));
      const gap = Math.max(0, 1 - Math.abs(end.x) / 5.4);
      const bottom = tail + random() * 2.55 + (end.z > 0 ? 4.2 : 1.3) * gap;
      const drop = Math.max(.9, anchor.y - bottom);
      const arch = 1.45 + random() * 1.3;
      const n = Math.ceil((drop + 3.4) / (mobile ? .145 : .108));
      const color = band.clone().lerp(petals[Math.floor(random() * petals.length)], .45);
      const phase = random() * TAU, p = new THREE.Vector3(), tint = new THREE.Color();
      const last = new THREE.Vector3();
      let lastWeight = 0;
      for (let k = 0; k <= n; k++) {
        // Subdivide more finely down the long, near-vertical part of the fall.
        const t = 1.4 * (k / n) - .4 * (k / n) ** 2;
        const weight = t * t;
        p.lerpVectors(anchor, end, 1 - (1 - t) ** 3.6);
        p.y += arch * sin(Math.min(t / .4, 1) * Math.PI/2) - (drop + arch) * weight;
        p.x += .115 * sin(8*t + phase) * t;
        p.z += .16 * sin(6*t + phase) * t;
        tint.copy(color).lerp(pearl, .095 * (1-t) + (k === n ? .47 : 0));
        if (k === n || k % 4 === 0) {
          if (k) {
            wires.push(last.x, last.y, last.z, p.x, p.y, p.z);
            wireColors.push(tint.r,tint.g,tint.b, tint.r,tint.g,tint.b);
            wireBend.push(lastWeight, weight);
          }
          last.copy(p); lastWeight = weight;
        }
        const jitter = .044 * random();
        p.x += jitter * cos(phase + k * 2.4);
        p.y += jitter * sin(phase + k * 2.4);
        const size = k === n ? .31 : .114 + random()*.105 + (random() < .045 ? .14 : 0);
        addLight(p, tint, size, weight);
      }
    }
  }

  // Each of the eight root flares is also a strand of the main trunk. The
  // second tier grows out of these same curves, not from detached treetops.
  const spine = (y: number) => new THREE.Vector3(.46 * sin(1.2*y - .65) + .15, y, .21 * sin(.91*y));
  function crown(start: THREE.Vector3, angle: number, tier: number) {
    const radius = [7.35, 4.85, 1.7][tier] + .72 * random();
    const y = [8.35, 10.32, 12.25][tier] + random() * .94;
    const fork = polar(angle + .08, radius * .64, y - 1.7);
    const a = angle + .2 * (random() - .5);
    const knot = polar(a, radius * .88, y - .63);
    const spread = [.21, .32, .78][tier];
    const branches = tier === 1 ? 2 : 3;
    for (let i = 0; i < branches; i++) {
      const azimuth = a + (i - (branches - 1) / 2) * spread;
      const tip = polar(azimuth, radius + random() * .73, y + .8 * random() - .44);
      const shoulder = polar(azimuth, radius * .88, tip.y - .81);
      limb([i === 0 ? knot : fork, shoulder, tip], .105, .014);
      curtain(tip, azimuth, tier);
    }
    return [start.clone().lerp(fork, .44).add(polar(angle - 1.5, .42, .26)), fork, knot];
  }
  for (let i = 0; i < 8; i++) {
    const a = i * TAU/8 + .18 * (random() - .5);
    const trunk = [polar(a - 3.96, 2.05 + random()*.25, -.38), polar(a - 3.77, 1.12, .13)];
    for (let j = 1; j <= 7; j++) {
      const y = j * .63;
      trunk.push(spine(y).add(polar(a + (y - 4.41) * .84, .52 + .016 * (y - 2) ** 2, 0)));
    }
    limb([...trunk, ...crown(trunk[8], a, 0)], .49, .06);
    const shoulder = polar(a + .37, 1.26, 5.9 + random());
    limb([trunk[6], trunk[8], shoulder, ...crown(shoulder, a + .37, 1)], .28, .04);
  }
  for (let i = 0; i < 3; i++) {
    const a = i * TAU/3;
    const shoulder = polar(a, .89, 8.1);
    limb([spine(1), spine(3), spine(5), polar(a + .66, .48, 6.6), shoulder, ...crown(shoulder, a, 2)], .35, .03);
  }
  for (let i = 0; i < 7; i++) glow(spine(1 + i * 1.2), gold, 4.4 + i*.21, .22 - i*.018);
  for (let i = 0; i < (mobile ? 130 : 280); i++) {
    const p = polar(random()*TAU, 1.6 + random()*8.9, .3 + random()*8);
    addLight(p, random() < .7 ? gold : pearl, .16 + random()*.27, -1);
  }

  const attribute = (data: number[], size = 3) => new THREE.Float32BufferAttribute(data, size);
  const wood = new THREE.BufferGeometry();
  wood.setAttribute("position", attribute(bark));
  wood.setAttribute("normal", attribute(normals));
  wood.setAttribute("uv", attribute(uv, 2));
  wood.setIndex(barkIndex);
  const trunk = new THREE.Mesh(wood, new THREE.ShaderMaterial({
    toneMapped: false,
    vertexShader: `varying vec3 vN; varying vec2 vBark;
      void main(){
        vN = normalMatrix * normal;
        vBark = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `varying vec3 vN; varying vec2 vBark;
      void main(){
        vec3 n = normalize(vN);
        float grain = vBark.x * 5. - 3.2*vBark.y + .75*sin(vBark.y*2.1 + vBark.x);
        float filigree = pow(.5 + .5*cos(grain), 6.);
        filigree = mix(filigree, .22, smoothstep(1., 4., fwidth(grain)));
        float edge = pow(1.-clamp(n.z,0.,1.), 2.);
        float light = .5+.5*dot(n,vec3(-.54,.75,.37));
        vec3 bronze = mix(vec3(.26,.064,.014), vec3(1.,.46,.13), light*light);
        vec3 gold = mix(bronze, vec3(1.,.85,.54), clamp(filigree+.7*edge,0.,1.));
        gl_FragColor = vec4(gold,1.);
        #include <colorspace_fragment>
      }`,
  }));
  trunk.name = "willow-gilded-limbs";

  const additive = {
    vertexColors: true, transparent: true, depthWrite: false, toneMapped: false,
    blending: THREE.AdditiveBlending,
  };
  const strings = new THREE.BufferGeometry();
  strings.setAttribute("position", attribute(wires));
  strings.setAttribute("color", attribute(wireColors));
  strings.setAttribute("aBend", attribute(wireBend, 1));
  const tails = new THREE.LineSegments(strings, new THREE.ShaderMaterial({
    ...additive, uniforms: { uTime: time },
    vertexShader: wind + `
      attribute float aBend;
      varying vec3 vColor;
      void main() {
        vColor = color;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(sway(position, aBend),1.);
      }`,
    fragmentShader: `varying vec3 vColor;
      void main(){
        gl_FragColor = vec4(vColor,.095);
        #include <colorspace_fragment>
      }`,
  }));
  tails.name = "willow-silk";
  const pixels = { value: 720 }, viewport = new THREE.Vector4();
  const beads = new THREE.BufferGeometry();
  beads.setAttribute("position", attribute(lights));
  beads.setAttribute("color", attribute(tints));
  beads.setAttribute("aBulb", attribute(bulbs));
  const sparks = new THREE.Points(beads, new THREE.ShaderMaterial({
    ...additive, uniforms: { uTime: time, uPixels: pixels, uMax: { value: mobile ? 22 : 32 } },
    vertexShader: wind + `
      uniform float uPixels, uMax;
      attribute vec3 aBulb;
      varying vec3 vColor;
      varying float vPower;
      void main() {
        float t = uTime * .59 + aBulb.z;
        bool fly = aBulb.y < 0.;
        vec3 p = fly ? position + .52*vec3(cos(t),sin(1.25*t),sin(t)) : sway(position,aBulb.y);
        vec4 view = modelViewMatrix * vec4(p,1.);
        float size = aBulb.x * .5 * uPixels * projectionMatrix[1][1] / max(.1,-view.z);
        gl_PointSize = clamp(size, 2.4, uMax);
        float blink = .5 + .5*sin(t*2.7 + position.y*.9);
        vPower = (fly ? .26 : .55) + .48*blink*blink;
        vPower *= smoothstep(.32,1.7,-view.z) * min(1.,size/2.);
        vColor = color;
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      varying vec3 vColor;
      varying float vPower;
      void main() {
        vec2 d = gl_PointCoord * 2. - 1.;
        float r = dot(d,d);
        float core = 1.-smoothstep(.009,.12,r);
        float aura = .55*exp(-5.*r);
        gl_FragColor = vec4(mix(vColor,vec3(1.),core*.058), (core*.42 + aura*.47)*vPower);
        #include <colorspace_fragment>
      }`,
  }));
  sparks.name = "willow-buds";
  sparks.onBeforeRender = renderer => { pixels.value = renderer.getCurrentViewport(viewport).w; };
  const clouds = new THREE.BufferGeometry();
  clouds.setAttribute("position", attribute(haze));
  clouds.setAttribute("color", attribute(hazeColors));
  clouds.setAttribute("aCorner", attribute(corners, 4));
  clouds.setIndex(hazeIndex);
  const mist = new THREE.Mesh(clouds, new THREE.ShaderMaterial({
    ...additive,
    vertexShader: `
      attribute vec4 aCorner;
      varying vec2 vCorner;
      varying vec4 vTint;
      void main(){
        vec4 center = modelViewMatrix * vec4(position,1.);
        vTint = vec4(color,aCorner.w*smoothstep(1.,7.,-center.z));
        vCorner = aCorner.xy;
        center.xy += aCorner.xy * aCorner.z;
        gl_Position = projectionMatrix * center;
      }`,
    fragmentShader: `varying vec2 vCorner; varying vec4 vTint;
      void main(){
        float a = max(0.,1.-dot(vCorner,vCorner));
        gl_FragColor = vec4(vTint.rgb, vTint.a*a*a*a*a);
        #include <colorspace_fragment>
      }`,
  }));
  mist.name = "willow-bloom";
  clouds.computeBoundingSphere();
  clouds.boundingSphere!.radius += 6;
  root.add(trunk, tails, sparks, mist);
  let disposed = false;
  return { root, dispose() {
    if (disposed) return;
    disposed = true;
    root.removeFromParent();
    root.clear();
    for (const item of [trunk, tails, sparks, mist]) {
      item.geometry.dispose();
      item.material.dispose();
    }
  } };
}
