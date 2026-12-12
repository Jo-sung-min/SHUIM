import * as THREE from "three";

type Origin = { x: number; y: number; z: number };
const FLIGHT = 17;
const { sin, cos, PI } = Math;

/** The left 80% wraps the broad front panel. All other folds share the narrow strip. */
function writeWish(text: string, mobile: boolean) {
  if (typeof document === "undefined") return null;
  const paper = document.createElement("canvas");
  paper.width = paper.height = mobile ? 768 : 1024;
  const ink = paper.getContext("2d");
  if (!ink) return null;
  ink.scale(paper.width / 1000, paper.height / 1000);
  const wash = ink.createLinearGradient(0, 0, 0, 1000);
  for (const [stop, color] of [[0, "#ae4220"], [.16, "#ffab45"], [.56, "#ffcd71"],
    [.83, "#ffae37"], [1, "#e26119"]] as const) wash.addColorStop(stop, color);
  ink.fillStyle = wash;
  ink.fillRect(0, 0, 1000, 1000);
  const flame = ink.createRadialGradient(400, 650, 60, 400, 605, 530);
  flame.addColorStop(0, "#fffbe0");
  flame.addColorStop(.54, "#ffeaad");
  flame.addColorStop(1, "#ffe1a200");
  ink.fillStyle = flame;
  ink.fillRect(0, 0, 800, 1000);

  // Short, irregular fibres and a few translucent paper overlaps catch the light.
  let seed = 715;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 3200; i++) {
    ink.fillStyle = i % 2 ? "#fff6c52e" : "#9d411016";
    ink.fillRect(random() * 1000, random() * 1000, 3 + random() * 24, .5 + random());
  }
  for (const x of [12, 780, 810, 980]) {
    ink.fillStyle = "#a8541a77"; ink.fillRect(x, 0, 6, 1000);
    ink.fillStyle = "#fff4b7ae"; ink.fillRect(x + 6, 0, 3, 1000);
  }
  for (const y of [12, 941]) {
    ink.fillStyle = "#9a3419"; ink.fillRect(0, y, 1000, 47);
    ink.fillStyle = "#ec9437"; ink.fillRect(0, y + 6, 1000, 31);
    ink.fillStyle = "#ffdf86"; ink.fillRect(0, y + 10, 1000, 6);
    ink.fillStyle = "#853610"; ink.fillRect(0, y + 27, 1000, 5);
  }
  // A small plum blossom and curling cloud lines frame the handwriting.
  ink.save();
  ink.translate(400, 132);
  ink.fillStyle = "#bd531e";
  for (let i = 0; i < 5; i++) {
    ink.rotate(PI * .4);
    ink.beginPath(); ink.ellipse(0, -17, 12, 17, 0, 0, PI * 2); ink.fill();
  }
  ink.fillStyle = "#fff0ae"; ink.beginPath(); ink.arc(0, 0, 7, 0, PI * 2); ink.fill();
  ink.restore();
  ink.lineWidth = 5; ink.strokeStyle = "#fff1bba6";
  for (const direction of [-1, 1]) {
    ink.save(); ink.translate(400, 896); ink.scale(direction, 1);
    ink.beginPath();
    ink.moveTo(10, 0); ink.lineTo(130, 0);
    ink.bezierCurveTo(144, -44, 201, -52, 230, -18);
    ink.bezierCurveTo(248, -78, 342, -63, 330, -13);
    ink.bezierCurveTo(319, 26, 259, 8, 282, -15);
    ink.stroke(); ink.restore();
  }

  // Measure actual glyphs so short messages can be large and Korean needs no
  // spaces to wrap. Never put the wish into a URL, scene name or persistent store.
  const glyphs = typeof Intl.Segmenter === "function"
    ? Array.from(new Intl.Segmenter("ko", { granularity: "grapheme" }).segment(text), item => item.segment)
    : Array.from(text);
  glyphs.length = Math.min(glyphs.length, 60);
  const words = glyphs.join("").split(" ");
  let rows: string[] = [], size = 108;
  for (; size >= 36; size -= 4) {
    ink.font = `700 ${size}px "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif`;
    rows = [];
    let line = "";
    if (words.every(word => ink.measureText(word).width <= 674)) {
      for (const word of words) {
        const candidate = line ? line + " " + word : word;
        if (ink.measureText(candidate).width <= 674) line = candidate;
        else { rows.push(line); line = word; }
      }
    } else {
      // Long unspaced Korean wishes still wrap on a whole grapheme.
      for (const glyph of glyphs) {
        if (line && ink.measureText(line + glyph).width > 674) {
          rows.push(line.trimEnd());
          line = "";
        }
        if (line || glyph !== " ") line += glyph;
      }
    }
    if (line) rows.push(line);
    if (rows.length * size * 1.25 <= 636) break;
  }
  ink.fillStyle = "#532210";
  ink.textBaseline = "middle"; ink.textAlign = "center";
  rows.forEach((row, i) => ink.fillText(row, 400, 510 + (i - (rows.length - 1) / 2) * size * 1.25, 674));
  const texture = new THREE.CanvasTexture(paper);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Tapered folded hanji, with a slightly bowed face and darker bevels. */
function lanternShell() {
  const contour = [[-.4, .33], [0, .36], [.4, .33], [.49, .22], [.49, -.22], [.4, -.33],
    [-.4, -.33], [-.49, -.22], [-.49, .22]];
  const rings = [[-.56, .69, .54], [-.50, .73, .96], [-.30, .91, 1], [.18, 1, 1],
    [.44, .98, .98], [.52, .89, .88], [.57, .85, .81]];
  const positions: number[] = [], colors: number[] = [], uv: number[] = [], indices: number[] = [];
  function vertex(edge: number, row: number, u: number, shade: number) {
    const [x, z] = contour[edge % contour.length], [y, scale, light] = rings[row];
    positions.push(x * scale, y, z * scale);
    colors.push(light * shade, light * shade, light * shade);
    uv.push(u, (y + .56) / 1.13);
  }
  for (let e = 0; e < contour.length; e++) {
    const shade = [1, 1, .76, .86, .67, .85, .74, .9, .79][e];
    for (let row = 0; row < rings.length; row++) {
      const k = positions.length / 3;
      vertex(e, row, e < 2 ? e * .4 : .802, shade);
      vertex(e + 1, row, e < 2 ? (e + 1) * .4 - .001 : .998, shade);
      if (row) indices.push(k - 2, k - 1, k, k, k - 1, k + 1);
    }
  }
  // The camera can follow the lantern from underneath, looking up into its light.
  for (const top of [false, true]) {
    const center = positions.length / 3;
    positions.push(0, top ? .57 : -.56, 0);
    // Both caps use the blank strip, never a stretched slice of the writing.
    colors.push(1, top ? 1 : 1.4, top ? 1 : 2); uv.push(.9, top ? .93 : .40);
    for (let i = 0; i <= contour.length; i++) {
      const k = positions.length / 3;
      vertex(i, top ? rings.length - 1 : 0, .9, 1);
      if (i) indices.push(center, top ? k - 1 : k, top ? k : k - 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  return geometry;
}

function positionAt(out: THREE.Vector3, start: THREE.Vector3, side: number, t: number) {
  const drift = THREE.MathUtils.smoothstep(t, .8, 6);
  // From behind the trunk, clear it sideways before drifting toward the bridge.
  const across = start.z < -10 ? THREE.MathUtils.smoothstep(t, .65, 3.4) : drift;
  return out.set(
    THREE.MathUtils.lerp(start.x, side * 2.6, across) + side * drift * (.22 * sin(t * 1.13) + .16 * (t - 6)),
    start.y + .17 * t + .105 * t * t + .045 * sin(t * 2.4),
    THREE.MathUtils.lerp(start.z, -6, drift) + drift * .24 * sin(t * .93),
  );
}

function makeFlight(text: string, player: Origin, yaw: number, mobile: boolean) {
  const side = player.x < 0 ? -1 : 1;
  const start = new THREE.Vector3(player.x + side * .48, player.y + 1.8, player.z + .12);
  const group = new THREE.Group(), light = new THREE.Group();
  group.name = "starlight-wish";
  group.add(light);
  const texture = writeWish(text, mobile);
  const silk = new THREE.MeshBasicMaterial({ map: texture, color: texture ? 0xffffff : 0xffbe58,
    vertexColors: true, toneMapped: false, fog: false, transparent: true });
  const shell = new THREE.Mesh(lanternShell(), silk);
  shell.renderOrder = 7;
  light.add(shell);
  const profile = [[.047, -.29], [.041, -.26], [.018, -.13], [.036, -.105],
    [.019, -.08], [.007, -.07], [.007, 0]];
  const threads = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 14);
  const colors: number[] = [];
  for (let i = 0; i < threads.attributes.position.count; i++) {
    const j = i % profile.length, gold = j === 2 || j === 3 || j > 4;
    const sheen = i % (profile.length * 2) < profile.length ? 1 : .62;
    colors.push(sheen, gold ? .51 : .074, gold ? .084 : .023);
  }
  threads.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  const tassel = new THREE.Mesh(threads, new THREE.MeshBasicMaterial({ vertexColors: true,
    transparent: true, toneMapped: false, fog: false }));
  tassel.position.set(0, -.56, .19); tassel.renderOrder = 7;
  light.add(tassel);

  // The sparks start on the actual flight path, so turns leave a curved wake.
  const count = mobile ? 36 : 64;
  const dust = new THREE.BufferGeometry();
  const points = new THREE.BufferAttribute(new Float32Array((count + 1) * 3), 3);
  const sizes = new THREE.BufferAttribute(new Float32Array((count + 1) * 2), 2);
  dust.setAttribute("position", points); dust.setAttribute("aGlow", sizes);
  const glow = new THREE.ShaderMaterial({
    transparent: true, toneMapped: false, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec2 aGlow;
      varying float power;
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.);
        gl_Position = projectionMatrix * p;
        gl_PointSize = clamp(aGlow.x * projectionMatrix[1][1] / max(.1, -p.z), 2., 35.);
        power = aGlow.y;
      }`,
    fragmentShader: `
      varying float power;
      void main() {
        vec2 v = gl_PointCoord * 2. - 1.;
        float r = dot(v, v);
        float core = exp(-23. * r);
        gl_FragColor = vec4(1., .39 + .51 * core, .06 + .53 * core,
          power * (core + .38 * exp(-4.6 * r)));
      }`,
  });
  const sparks = new THREE.Points(dust, glow);
  sparks.renderOrder = 6; sparks.frustumCulled = false;
  group.add(sparks);
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(3.75, 3.75), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending,
    uniforms: { strength: { value: 0 } },
    vertexShader: `
      varying vec2 v;
      void main() {
        v = uv * 2. - 1.;
        vec4 p = modelViewMatrix * vec4(0.,0.,0.,1.);
        p.xy += position.xy;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      varying vec2 v;
      uniform float strength;
      void main() {
        float r = max(0., 1. - dot(v,v));
        gl_FragColor = vec4(1., .43, .09, strength * pow(r, 5.));
      }`,
  }));
  halo.renderOrder = 6; light.add(halo);

  let t = 0;
  const p = new THREE.Vector3();
  function advance(dt: number) {
    t += dt;
    if (t >= FLIGHT) return false;
    const fade = 1 - THREE.MathUtils.smoothstep(t, 14.5, FLIGHT);
    const sway = sin(t * 1.9) * .053;
    positionAt(light.position, start, side, t);
    light.rotation.set(.034 * sin(t * 2.4), yaw + side * (.12 * sin(t) + .23 * Math.max(0, t - 3)), sway, "YXZ");
    tassel.rotation.z = -.13 * sin(t * 2.6 - .42);
    silk.opacity = tassel.material.opacity = fade;
    halo.material.uniforms.strength.value = fade * (.55 + .046 * sin(t * 5.2) + .02 * sin(t * 9.4));
    points.setXYZ(0, light.position.x, light.position.y - .55, light.position.z);
    sizes.setXY(0, 130, fade);
    for (let i = 1; i <= count; i++) {
      const lifetime = 1.8 + .8 * sin(i * 37.4);
      const age = (t + i * .736) % lifetime;
      const phase = age / lifetime, angle = i * 2.399 + t * .57;
      positionAt(p, start, side, Math.max(0, t - age));
      const spread = .09 + phase * .59;
      points.setXYZ(i, p.x + spread * cos(angle), p.y - .56 + .14 * age, p.z + spread * sin(angle));
      const sparkle = .7 + .3 * cos(7 * t + i);
      sizes.setXY(i, 36 + 23 * sin(i * 4.25), age > t ? 0 : fade * sparkle * (1 - phase) ** 2);
    }
    points.needsUpdate = sizes.needsUpdate = true;
    return true;
  }
  advance(0);
  return {
    group, target: light.position, advance,
    dispose() {
      group.removeFromParent();
      shell.geometry.dispose(); silk.dispose();
      if (texture) { texture.dispose(); texture.image.width = texture.image.height = 1; }
      threads.dispose(); tassel.material.dispose();
      dust.dispose(); glow.dispose();
      halo.geometry.dispose(); halo.material.dispose();
    },
  };
}

export function buildStarlightWishes(scene: THREE.Scene, mobile: boolean) {
  const flights: ReturnType<typeof makeFlight>[] = [];
  let disposed = false;
  return {
    get target(): THREE.Vector3 | null { return flights[flights.length - 1]?.target ?? null; },
    release(text: string, player: Origin, yaw: number) {
      const message = text.trim().replace(/\s+/gu, " ");
      if (disposed || !message || ![player.x, player.y, player.z, yaw].every(Number.isFinite)) return;
      if (flights.length >= (mobile ? 2 : 3)) flights.shift()?.dispose();
      const flight = makeFlight(message, player, yaw, mobile);
      flights.push(flight);
      scene.add(flight.group);
    },
    update(dt: number) {
      if (!Number.isFinite(dt) || dt <= 0) return;
      for (let i = flights.length - 1; i >= 0; i--) {
        if (!flights[i].advance(dt)) flights.splice(i, 1)[0].dispose();
      }
    },
    dispose() {
      disposed = true;
      for (const flight of flights) flight.dispose();
      flights.length = 0;
    },
  };
}
