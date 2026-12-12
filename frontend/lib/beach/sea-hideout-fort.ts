import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { HEARTH_CUSHIONS } from "./sea-hideout-layout";
import { hideoutFabrics } from "./sea-hideout-fabrics";

type XYZ = [number, number, number];
type Cloth = THREE.MeshStandardMaterial;
type Sample = (u: number, v: number) => [x: number, y: number, z: number, light: number];
const { sin, cos, PI } = Math;
const arc = (t: number) => 4 * t * (1 - t);

// Each patch is a folded, double-sided sheet. Bake the occlusion in creases and
// at the hems into its vertices so the fort needs no shadow map or cloth solver.
export function buildPillowFort(scene: THREE.Scene) {
  const fabrics = hideoutFabrics();
  const { rose, gingham, stars, floral, knit, lace } = fabrics;
  const batches = new Map<Cloth, THREE.BufferGeometry[]>();
  function collect(mat: Cloth, g: THREE.BufferGeometry) {
    const parts = batches.get(mat);
    if (parts) parts.push(g); else batches.set(mat, [g]);
  }
  // Cull the far bank of bedding as a group while looking out over the sea.
  function flush() {
    for (const [mat, parts] of batches) {
      const mesh = new THREE.Mesh(mergeGeometries(parts),mat);
      mesh.name = mat === lace ? "window-lace" : "pillow-fort";
      scene.add(mesh);
      for (const g of parts) g.dispose();
    }
    batches.clear();
  }
  function drape(mat: Cloth, nx: number, ny: number, width: number, height: number, sample: Sample) {
    const g = new THREE.PlaneGeometry(1, 1, nx, ny), { position, uv } = g.attributes;
    const tint = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      const u = uv.getX(i), v = uv.getY(i);
      const [x, y, z, light] = sample(u, v);
      position.setXYZ(i, x, y, z);
      uv.setXY(i, u * width, v * height);
      tint.fill(light, 3 * i, 3 * i + 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(tint, 3));
    g.computeVertexNormals();
    collect(mat, g);
    return g;
  }

  // Square corners, a pinched perimeter, and small puckers radiating out from the stuffing.
  function pillow(mat: Cloth, at: XYZ, w: number, h: number, tilt: XYZ) {
    for (const sign of [1, -1]) {
      const p = drape(mat, 12, 10, w, h, (u, v) => {
        const a = u * 2 - 1, b = v * 2 - 1, fill = Math.pow(arc(u) * arc(v), .39);
        const tuck = (.027 * sin(a*15+b*3) + .018 * cos(b*16-a*4)) * (1-fill);
        return [
          w * (.47*a + .023*a*b*b + .012*sin(b*5+a)),
          h * (.46*b + .036*b*a*a + .016*cos(a*5-b)),
          .048 * sin(a*3+b*2) + sign * fill * (.255*h + tuck),
          (.46+.54*fill) * (.72+.28*v),
        ];
      });
      p.rotateX(tilt[0]); p.rotateY(tilt[1]); p.rotateZ(tilt[2]); p.translate(...at);
    }
  }

  // The canopy runs all the way to the back of the room. Adjacent blankets
  // overlap where they are tied to the beams, leaving room to walk underneath.
  const roof = [gingham, floral, stars, rose, knit, gingham, floral];
  for (let i = 0; i < roof.length; i++) {
    const left = -6.47 + i * 1.53;
    drape(roof[i], 18, 42, 1.91, 9.72, (u, v) => {
      const z = -3.13 + v*9.65;
      const fold = sin(u*24 + sin(z*2+i)) + .42*cos(u*42+z);
      const sag = .5 + .5*cos(z*2.05 + .4*sin(u*PI+i));
      return [left+1.79*u+.065*sin(z*2+i), 2.99-.28*arc(u)-.285*sag+.058*fold, z,
        (.44+.28*arc(u)+.15*fold)*(.72+.28*sag)];
    });
  }
  function hanging(at: XYZ, span: number, angle: number, cloth: Cloth) {
    drape(cloth, 28, 11, span, 3, (u,v) => {
      const fold = sin(u*29+1.4*sin(v*3+at[0]))+.37*cos(u*52-v*5);
      const depth = .081*fold+.12*arc(v)+.105*sin(6*u+3*v);
      const along = u*span;
      return [at[0]+along*cos(angle)+depth*sin(angle), at[1]+v*3,
        at[2]-along*sin(angle)+depth*cos(angle), (.53+.13*fold)*(.46+.54*arc(v))];
    });
  }
  for (let i = 0; i < 5; i++) {
    hanging([-6.22,-.06,-.92+i*1.85], 2.27, PI/2, roof[i+1]);
    hanging([4.20-i*2.03,-.06,6.18], 2.44, PI, roof[5-i]);
  }
  hanging([3.97,-.06,.98], 2.57, -PI/2, floral);
  hanging([3.97,-.06,-1.52], 2.67, -PI/2, stars);
  hanging([-6.4,-.06,-2.85], 1.88, 0, rose);
  hanging([-.72,-.06,-2.88], 1.38, 0, gingham);

  // A wide view at eye height. The two layers share a tie but the translucent
  // lace fans farther into the light than the heavy outer cotton.
  for (const side of [-1,1]) {
    const tie = -2.7+side*1.81;
    for (const sheer of [false,true]) {
      drape(sheer ? lace : floral, 38, 28, 1.38, 2.73, (u,v) => {
        const t = v - .32, high = Math.max(0,t/.68), low = Math.max(0,-t/.32);
        const flutter = sin(30*u+2*t)+.32*sin(48*u-4*t);
        const fan = Math.pow(high,1.52) + .34*low;
        const width = .21 + fan*(sheer ? 1.68 : 1.21);
        const x = tie + side*((u-.5)*width + (sheer ? -.11-.59*fan : .14+.09*fan))
          + (sheer && side === 1 ? .17*sin(PI*high) : 0);
        const y = .38 + v*2.63 - .24*(1-u)*sin(high*PI) + .04*low*cos(19*u);
        const z = -2.48 + (sheer ? -.14 : .04) + (.043+.071*fan)*flutter - .28*high + .095*low;
        return [x, y, z, .76+.19*flutter-.18*high];
      });
    }
    const tieBand = new THREE.TorusGeometry(.21,.036,7,24);
    tieBand.rotateX(PI*.5); tieBand.scale(1.06,1,.81); tieBand.rotateZ(side*.17);
    tieBand.translate(tie,1.22,-2.49);
    tieBand.setAttribute("color", new THREE.BufferAttribute(new Float32Array(tieBand.attributes.position.count*3).fill(.82),3));
    collect(gingham,tieBand);

    // Layered swags gathered at the crown above the water.
    for (let layer=0; layer<3; layer++) {
      drape([stars, rose, gingham][layer], 32, 14, 3.08, .87, (u,v) => {
        const fold = sin(v*19-1.7*sin(PI*u)+3*u);
        const curve = Math.pow(arc(u),.8);
        return [-2.7+side*(u*3.05-.09), 2.76+.135*layer-.49*curve+.73*v+.049*fold,
          -2.39+.16*layer+.12*curve+.067*fold, .55+.22*fold+.15*curve];
      });
    }
    pillow(side<0 ? rose : stars, [-2.7+side*1.59,.67,-2.14], .94,.76, [-.28,-side*.52,side*.27]);
    pillow(side<0 ? floral : gingham, [-2.7+side*1.24,.54,-1.90], .85,.61, [-.49,-side*.38,-side*.21]);
    pillow(floral, [-2.7+side*1.56,.79,-.86], .80,.74, [-.31,-side*1.33,-side*.24]);
  }

  // A throw draped over the edge of each mattress. Turn the surface at the
  // rolled lip, then let the vertical folds gather and pool along the floor.
  function cover(mat: Cloth, cx: number, cz: number, w: number, top: number, depth: number, side: boolean) {
    drape(mat, 72, 20, w, depth+top, (u,v) => {
      const a = u*w + (side ? cz : cx) - w/2;
      const t = Math.min(1,v*2), flat = Math.max(0,2*v-1);
      const fold = sin(a*14+1.7*v)+.48*sin(a*26+2*v)+.29*cos(a*38-v);
      const lip = sin(PI*v)**8;
      const forward = .061*fold*(1-flat)+.078*(1-t)+.068*lip-flat*depth;
      const y = .034+t*top+.019*fold+.04*cos(a*3)*(1-t)+.055*lip;
      const shade = (.68+fold*.14+.12*flat)*(.55+.45*t);
      return side ? [cx+forward,y,a,shade] : [a,y,cz+forward,shade];
    });
  }
  cover(gingham,-2.7,-.24,3.56,.505,1.49,false);
  cover(knit,-2.38,-.174,1.28,.536,1.55,false);
  cover(rose,-4.67,2.31,4.04,.69,1.23,true);
  flush();

  // Quilt the whole floor. The walking surface stays level to within a few cm.
  drape(rose, 64, 56, 10.74, 9.48, (u,v) => {
    const tuft = Math.abs(sin(PI*u*16)*sin(PI*v*14));
    const crease = sin(51*u+3*cos(11*v))*cos(26*v);
    return [-6.34+u*10.64, .009+.036*tuft+.008*crease, 6.39-v*9.48,
      (.39+.25*tuft+.08*crease)*(.58+.42*arc(v))];
  });
  drape(knit, 36, 30, 4.6, 3.32, (u,v) => {
    const r = sin(29*u+sin(v*11))+.45*sin(49*u-v*6)+.44*sin(26*v+u*6);
    return [-3.62+u*4.6+.15*sin(5*v), .087+.026*r+.03*(1-arc(u)), 4.36-v*3.32+.085*sin(12*u),
      .83+.12*r];
  });
  // Two low floor cushions with a folded underlay, facing the fire. The
  // pressed top sits just below the pelvis and the corners curl upward.
  for (const { x, z, yaw, slot, avatarY } of HEARTH_CUSHIONS) {
    pillow(slot ? gingham : stars, [x,avatarY-.25,z], 1.23,.86, [-PI/2,yaw-.12,0]);
    pillow(slot ? floral : knit, [x,avatarY-.212,z], 1.13,.85, [-PI/2,yaw+.08,0]);
  }
  // Head pillows on the daybed and a bank of cushions along the far wall.
  const covers = [stars,floral,gingham,knit,rose];
  for (let i=0;i<5;i++) {
    pillow(covers[i],[-5.8,1+.14*sin(i*3),.78+i*.75],1.07,.94,[-.41,1.50,.21*sin(i*2)]);
  }
  for (let i=0;i<9;i++) {
    pillow(covers[i%5],[-5.58+i*.99,.64+.12*sin(i),5.79],1.30,1.05,[-.37,PI+.17*sin(i*5),.30*cos(i*2)]);
    pillow(covers[(i+2)%5],[-5.19+i*.96,.35,5.47],1.06,.84,[-.75,PI+.36*cos(i),.29*sin(i*2)]);
  }
  flush();
  return fabrics;
}
