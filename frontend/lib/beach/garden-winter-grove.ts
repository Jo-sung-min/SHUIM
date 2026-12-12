import * as THREE from "three";
import { seededRandom } from "./bamboo-trail";
import { GROUND_Y, LAKE, WATER_Y } from "./garden-layout";

const TAU = Math.PI * 2;

/** Two wind-swept ridges with lower saddles so the mountains show through.
 * Both ends of the snow field disappear beneath the existing ground skirt. */
function snowBanks(mobile: boolean) {
  const sectors = mobile ? 160 : 224;
  const radii = [68, 70, 73, 76, 79, 82, 86, 90, 94, 98, 102, 106, 110, 114, 117, 120];
  const positions: number[] = [], indices: number[] = [], frost: number[] = [];
  for (const [row, r] of radii.entries()) {
    for (let i = 0; i < sectors; i++) {
      const a = i * TAU / sectors;
      const folds = Math.sin(6 * a + r * .09) + .48 * Math.cos(13 * a - r * .17) + .23 * Math.sin(24 * a);
      const near = Math.exp(-(((r - 82 - 3 * Math.cos(7 * a)) / 8) ** 2));
      const far = Math.exp(-(((r - 109 - 3 * Math.sin(4 * a)) / 13) ** 2));
      const height = 1 + near * (2.1 + .92 * folds) + far * (5.6 + 2 * folds) + .19 * Math.sin(17 * a + .4 * r);
      const y = row === 0 || row === radii.length - 1 ? GROUND_Y - .36 : height;
      positions.push(r * Math.cos(a), y, r * Math.sin(a));
      frost.push(.57 + .16 * folds + .15 * Math.sin(a * 31 - r * .3));
      if (row) {
        const b = row * sectors + i, c = row * sectors + (i + 1) % sectors;
        indices.push(b - sectors, c - sectors, b, b, c - sectors, c);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("frost", new THREE.Float32BufferAttribute(frost, 1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  // Interpolate the same triangles that get drawn, including the chord between
  // adjacent spokes. Trunks stay planted even on the steepest part of a bank.
  function plant(turn: number, row: number, target: THREE.Vector3) {
    const a = turn * sectors, x = a % 1, y = row % 1;
    const i = Math.floor(a), j = Math.floor(row) * sectors;
    const left = j + i, right = j + (i + 1) % sectors;
    const upper = x + y > 1;
    const base = upper ? right + sectors : left;
    const sample = (axis: number) => positions[3 * base + axis] * Math.abs(1 - x - y)
      + positions[3 * right + axis] * (upper ? 1 - y : x)
      + positions[3 * (left + sectors) + axis] * (upper ? 1 - x : y);
    target.set(sample(0), sample(1) - .14, sample(2));
  }
  return { geometry, plant };
}

/** Overlapping sprays with drooping tips, recesses and a dark underside.
 * The small irregular gaps between whorls survive the low-resolution mirror. */
function firShape(mobile: boolean) {
  const rand = seededRandom(2713);
  const positions: number[] = [], indices: number[] = [], frost: number[] = [];
  const vertex = (x: number, y: number, z: number, snow: number) => {
    positions.push(x, y, z);
    return frost.push(snow) - 1;
  };
  const layers = mobile ? 5 : 6, sides = mobile ? 12 : 14;
  for (let i = 0; i < layers; i++) {
    const t = i / (layers - 1), y = .094 + .646 * t;
    const radius = (1 - .746 * t) ** .82;
    const crown = vertex(.065 * t, y + .43 - .17 * t, 0, i === layers - 1 ? 1 : .12);
    const underside = vertex(.065 * t, y + .035, 0, -.8);
    const edge = frost.length;
    for (let j = 0; j < sides; j++) {
      const a = TAU * j / sides + 1.28 * i + .13 * rand();
      const tip = j % 2 === 0;
      const r = radius * (tip ? .88 + .22 * rand() : .56 + .23 * rand());
      const h = y + radius * (tip ? -.045 * rand() : .028 + .048 * rand());
      vertex(.065 * t + Math.cos(a) * r, h, Math.sin(a) * r, tip ? .92 + rand() * .23 : .48 + rand() * .29);
      const b = edge + j, c = edge + (j + 1) % sides;
      indices.push(crown, c, b, underside, b, c);
    }
  }
  const trunk = frost.length;
  for (let i = 0; i < 5; i++) {
    const a = TAU * i / 5;
    vertex(.065 * Math.cos(a), -.04, .065 * Math.sin(a), -1);
    vertex(.043 * Math.cos(a), .38, .043 * Math.sin(a), -1);
    const b = trunk + 2 * i, c = trunk + 2 * ((i + 1) % 5);
    indices.push(b, b + 1, c, c, b + 1, c + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("frost", new THREE.Float32BufferAttribute(frost, 1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** The same moonlit palette on both surfaces. No light, texture or animation
 * pass is necessary. The mirror receives linear colour from the same shader. */
function groveMaterial() {
  return new THREE.ShaderMaterial({
    toneMapped: false, fog: true,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uNight: { value: 0 } },
    vertexShader: `
      attribute float frost;
      varying vec3 vWorld;
      varying vec4 vLight;
      #include <fog_pars_vertex>
      void main(){
        vec4 p = vec4(position, 1.);
        vec3 n = normal;
        float fir = 0.;
        #ifdef USE_INSTANCING
          fir = 1.;
          p = instanceMatrix * p;
          n = normalize(mat3(instanceMatrix) * vec3(n.x, n.y * .06, n.z));
        #endif
        vec4 world = modelMatrix * p;
        vWorld = world.xyz;
        vec3 eye = normalize(cameraPosition - world.xyz);
        float rim = 1. - abs(dot(n, eye));
        vLight = vec4(frost, dot(n, vec3(-.41,.63,.66)), rim*rim, fir);
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      varying vec3 vWorld;
      varying vec4 vLight;
      uniform float uNight;
      #include <fog_pars_fragment>
      float hash(vec2 p){
        vec3 q = fract(p.xyx * .1031);
        q += dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float dapple(vec2 p){
        vec2 i=floor(p), f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      void main(){
        float dist = distance(cameraPosition, vWorld);
        float haze = smoothstep(12.,158.,dist);
        float moon = smoothstep(-.42,.95,vLight.y);
        vec2 p = vWorld.xz + vec2(.72,-.49)*vWorld.y;
        float ice = dapple(p*1.9);
        float grain = (dapple(p*6.1)-.5)*(1.-haze);
        vec3 shadow = mix(vec3(.46,.61,.69), vec3(.125,.215,.33), uNight);
        vec3 bright = mix(vec3(.94,.98,1.), vec3(.49,.70,.88), uNight);
        vec3 tint;
        if (vLight.w > .5) {
          float snow = smoothstep(.52,.98,vLight.x + (ice-.5)*.59 + grain*.41);
          vec3 pine = mix(vec3(.09,.22,.24),vec3(.034,.103,.155),uNight);
          pine += vec3(.074,.13,.12)*moon + vec3(.04,.088,.1)*vLight.z;
          tint = mix(pine,mix(shadow,bright,.18+.51*moon+.28*vLight.z), snow);
        } else {
          float drifts = dapple(p*.32) + .14*ice + .08*grain;
          tint = mix(shadow,bright,clamp(.13 + moon*.46 + vLight.x*.29 + (drifts-.6)*.22, 0.,1.));
        }
        vec3 air = mix(vec3(.71,.83,.86),vec3(.145,.23,.353),uNight);
        tint = mix(tint, air, .68*haze);
        gl_FragColor = vec4(pow(tint,vec3(2.2)), 1.);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
}

/** A tree above the frame can still be visible in the lake. Reflect its bounds
 * across the water plane so both views can use the same compacted draw. */
function groveCuller(firs: THREE.InstancedMesh) {
  firs.updateWorldMatrix(true, false);
  firs.geometry.computeBoundingBox();
  const box = new THREE.Box3();
  const trees = Array.from({ length: firs.instanceMatrix.count }, (_, index) => {
    const pose = new THREE.Matrix4();
    firs.getMatrixAt(index, pose);
    box.copy(firs.geometry.boundingBox!).applyMatrix4(pose).applyMatrix4(firs.matrixWorld);
    const bounds = box.getBoundingSphere(new THREE.Sphere()), mirror = bounds.clone();
    mirror.center.y = 2 * WATER_Y - bounds.center.y;
    return { pose, bounds, mirror, visible: index < firs.count };
  });
  return (frustum: THREE.Frustum | null, limit: number) => {
    let changed = false;
    for (let i = 0; i < trees.length; i++) {
      const tree = trees[i];
      const visible = i < limit && (!frustum || frustum.intersectsSphere(tree.bounds) || frustum.intersectsSphere(tree.mirror));
      if (visible !== tree.visible) { tree.visible = visible; changed = true; }
    }
    if (!changed) return;
    firs.count = 0;
    for (const tree of trees) if (tree.visible) firs.setMatrixAt(firs.count++, tree.pose);
    firs.instanceMatrix.needsUpdate = true;
  };
}

export function buildWinterGrove(parent: THREE.Object3D, mobile: boolean) {
  const root = new THREE.Group();
  root.name = "garden-winter-grove";
  root.position.set(LAKE.x, 0, LAKE.z);
  const material = groveMaterial();
  const banks = snowBanks(mobile);
  const snow = new THREE.Mesh(banks.geometry, material);
  snow.name = "garden-snow-drifts";
  const count = mobile ? 306 : 396;
  const firs = new THREE.InstancedMesh(firShape(mobile), material, count);
  firs.name = "garden-frost-firs";
  const rand = seededRandom(14921), tree = new THREE.Object3D();
  // Interleave the three ridges and advance by the golden angle. Truncating
  // the final third on slower devices preserves the whole skyline.
  for (let i = 0; i < count; i++) {
    const belt = i % 3, turn = (i * .61803398875 + .004 * rand()) % 1;
    const row = 2.15 + belt * 4.48 + rand() * 2.57;
    banks.plant(turn, row, tree.position);
    const glade = .5 + .5 * Math.sin(turn * TAU * 9 + belt * .93);
    const height = (4.3 + belt * 2.2 + 5.8 * rand()) * (.76 + .24 * glade);
    const radius = height * (.182 + .093 * rand());
    tree.scale.set(radius, height, radius * (.85 + .28 * rand()));
    tree.rotation.y = rand() * TAU;
    tree.updateMatrix();
    firs.setMatrixAt(i, tree.matrix);
  }
  firs.computeBoundingSphere();
  snow.layers.enable(2);
  firs.layers.enable(2);
  root.add(snow, firs);
  parent.add(root);
  let disposed = false;
  let limit = count, compact: ReturnType<typeof groveCuller> | undefined;
  return {
    setNight(value: number) {
      material.uniforms.uNight.value = Number.isFinite(value) ? THREE.MathUtils.clamp(value, 0, 1) : 0;
    },
    setQuality(low: boolean) {
      limit = low ? count * 2 / 3 : count;
      if (compact) compact(null, limit);
      else firs.count = limit;
    },
    cull(frustum: THREE.Frustum) {
      if (!mobile && limit === count) return;
      (compact ??= groveCuller(firs))(frustum, limit);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      root.removeFromParent();
      firs.dispose();
      firs.geometry.dispose();
      snow.geometry.dispose();
      material.dispose();
    },
  };
}
