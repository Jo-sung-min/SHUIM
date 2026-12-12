import * as THREE from "three";

type Brush = CanvasRenderingContext2D;
const size = 512, turn = Math.PI * 2;

// Half-drop repeats. Draw the split motifs at both edges with identical rotation and size.
function repeat(c: Brush, count: number, draw: (index: number) => void) {
  const step = size / count;
  for (let j = 0; j < count; j++) for (let i = 0; i <= count; i++) {
    const index = j * count + i % count;
    c.save();
    c.translate((i + (j % 2) * .5) * step, (j + .5) * step);
    c.rotate(.68 * Math.sin(index * 17));
    const scale = .88 + .12 * Math.cos(index * 7);
    c.scale(scale, scale);
    draw(index);
    c.restore();
  }
}

function oval(c: Brush, color: string, x: number, y: number, w: number, h: number, tilt = 0) {
  c.fillStyle = color;
  c.beginPath(); c.ellipse(x, y, w, h, tilt, 0, turn); c.fill();
}

function sprigs(c: Brush, lace: boolean) {
  if (lace) {
    // Trailing vines between the embroidered bouquets show through against the sea.
    c.strokeStyle = "#fffeebac"; c.lineWidth = 2;
    for (let j = -1; j < 4; j++) for (let i = -1; i <= 4; i++) {
      const x = i * 128 + (j % 2) * 64, y = j * 128 + 64;
      for (const s of [-1, 1]) {
        c.beginPath(); c.moveTo(x, y);
        c.bezierCurveTo(x - s*9, y + 84, x + s*70, y + 37, x + s*64, y + 128);
        c.stroke();
        oval(c, "#fff9e8b0", x + s*21, y + 52, 4, 13, -s * .3);
        oval(c, "#fff9e8cd", x + s*38, y + 76, 4, 12, -s * .56);
        oval(c, "#fff9e8ca", x + s*34, y + 48, 3, 3);
      }
    }
  }
  // A curling stem, two buds and a cabbage rose. The lace leaves the eyelets open.
  repeat(c, 4, i => {
    c.scale(i % 2 ? -1 : 1, 1);
    c.strokeStyle = lace ? "#fff8eece" : "#738060";
    c.lineWidth = lace ? 3 : 2;
    c.beginPath(); c.moveTo(-10, 49); c.bezierCurveTo(18, 12, -29, 19, -38, -21);
    c.moveTo(-4, 32); c.quadraticCurveTo(8, -1, 32, -16); c.stroke();
    for (const [x, y, a] of [[-13, 19, 2.8], [-21, 4, 3.5], [8, 13, -.2],
      [19, -6, -1.4], [-6, 35, -.3], [-13, -17, -2.2], [7, -20, -1.1]]) {
      c.save(); c.translate(x, y); c.rotate(a);
      c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(9, -14, 24, -3);
      c.quadraticCurveTo(11, 10, 0, 0);
      c.fillStyle = lace ? "#fff8eec7" : y > 5 ? "#798360" : "#a3a578"; c.fill();
      c.strokeStyle = lace ? "#fff9e9" : "#f0e3ad99"; c.lineWidth = 1.4;
      c.beginPath(); c.moveTo(0, 0); c.lineTo(19, -3); c.stroke(); c.restore();
    }
    for (const [x, y, radius] of [[-37, -20, 8], [31, -17, 10], [0, -5, 22]]) {
      c.save(); c.translate(x, y); c.scale(radius, radius);
      oval(c, lace ? "#fff6ef6a" : "#aa5066", 0, 0, .92, .92);
      for (let k = 0; k < 12; k++) {
        c.rotate(2.39);
        const r = 1 - .061 * k;
        oval(c, lace ? "#fff6ed9a" : ["#eea09a", "#d37b84", "#edb1ac"][k % 3], 0, -.74*r, .55*r, .35*r, .23);
        c.beginPath(); c.arc(0, -.34*r, .6*r, -2.43, -.68);
        c.strokeStyle = lace ? "#fffdf2" : "#ffe1bdad"; c.lineWidth = .085; c.stroke();
      }
      if (lace) { c.globalCompositeOperation = "destination-out"; oval(c, "#fff", 0, 0, .19, .19); }
      c.restore();
    }
  });
}

function daisies(c: Brush) {
  repeat(c, 8, i => {
    oval(c, "#dfaa9a", -11, 10, 7, 3, -.68);
    oval(c, "#c88d8c", 1, 15, 7, 3, 1.25);
    oval(c, "#fcd3ab", 15, -10, 2.6, 2.6);
    c.rotate(i * 1.37);
    for (let k = 0; k < 5; k++) {
      c.rotate(turn / 5);
      oval(c, i % 3 ? "#ffe1c4" : "#f4b4aa", 0, -6, 3.5, 5.5, -.1);
    }
    oval(c, "#d79568", 0, 0, 3.5, 3.5);
  });
}

function stars(c: Brush) {
  repeat(c, 6, i => {
    oval(c, "#ffe9c6", -20, -15, 2, 2);
    oval(c, "#eabfa2", 24, 3, 2.6, 2.6);
    oval(c, "#fff5cd", 17, -13, 1.4, 1.4);
    c.rotate(i * .76);
    const n = i % 3 ? 5 : 4;
    c.beginPath();
    for (let k = 0; k < n * 2; k++) {
      const r = k % 2 ? 4.4 : 14;
      c.lineTo(r * Math.cos(k * Math.PI / n), r * Math.sin(k * Math.PI / n));
    }
    c.closePath(); c.fillStyle = "#eac184"; c.fill();
    c.lineWidth = 1.5; c.strokeStyle = "#ffeabb"; c.stroke();
  });
}

function gingham(c: Brush) {
  for (let axis = 0; axis < 2; axis++) {
    for (let x = 0; x < size; x += 128) {
      c.fillStyle = "#850e30a3"; c.fillRect(x, 0, 64, size);
      c.fillStyle = "#71172db3";
      for (const dx of [3, 58, 72, 118]) c.fillRect(x + dx, 0, 2, size);
      c.fillStyle = "#fff0cc99"; c.fillRect(x + 8, 0, 2, size); c.fillRect(x + 54, 0, 2, size);
    }
    c.setTransform(0, 1, 1, 0, 0, 0);
  }
}

function cableKnit(c: Brush) {
  c.lineCap = "round";
  for (let x = 0; x < size; x += 64) {
    // Fine stocking stitches run beside the alternating crossings of heavier yarn.
    for (let y = -8; y < size; y += 8) {
      for (const dx of [7, 57]) for (const side of [-1, 1]) {
        oval(c, "#f9eacf", x + dx + side * 2.5, y + 3, 2.5, 5.2, side * .56);
      }
    }
    for (let y = -32; y <= size; y += 32) for (const side of [-1, 1]) {
      const start = x + 32 - side * 10, end = x + 32 + side * 10;
      c.beginPath(); c.moveTo(start, y); c.bezierCurveTo(start, y + 15, end, y + 17, end, y + 32);
      c.lineWidth = 18; c.strokeStyle = "#b1987d"; c.stroke();
      c.lineWidth = 14; c.strokeStyle = "#ead2ad"; c.stroke();
      c.lineWidth = 9; c.strokeStyle = "#ffeed1"; c.stroke();
      c.setLineDash([1.4, 3]); c.lineWidth = 12; c.strokeStyle = "#ab85654a"; c.stroke(); c.setLineDash([]);
    }
  }
}

/** One square metre per repeat. Each material is shared by all the folds of its fabric. */
export function hideoutFabrics() {
  function textile(base: string, paint: (c: Brush) => void, sheer = false) {
    const material = new THREE.MeshStandardMaterial({
      color: base, vertexColors: true, side: THREE.DoubleSide, roughness: .98,
      transparent: sheer, opacity: sheer ? .85 : 1, depthWrite: !sheer,
    });
    if (typeof document === "undefined") return material;
    const tile = document.createElement("canvas");
    tile.width = tile.height = size;
    const c = tile.getContext("2d");
    if (!c) return material;
    c.fillStyle = sheer ? "#fff3d948" : base; c.fillRect(0, 0, size, size);
    c.save(); paint(c); c.restore();
    // Crossed cotton threads fade into the printed colour in the lower mip levels.
    for (let i = 0; i < size; i += 4) {
      c.fillStyle = sheer ? "#fff9f238" : "#4d1e2216"; c.fillRect(i, 0, 1, size);
      c.fillStyle = "#fff5e016"; c.fillRect(0, i, size, 1);
    }
    const map = new THREE.CanvasTexture(tile);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = 4;
    material.color.setHex(0xffffff); material.map = map;
    if (paint === cableKnit) { material.bumpMap = map; material.bumpScale = .005; }
    return material;
  }
  return {
    rose: textile("#a06178", daisies),
    gingham: textile("#f5d8b9", gingham),
    stars: textile("#46507d", stars),
    floral: textile("#f1e6cb", c => sprigs(c, false)),
    knit: textile("#d1b89b", cableKnit),
    lace: textile("#fff4dc", c => sprigs(c, true), true),
  };
}
