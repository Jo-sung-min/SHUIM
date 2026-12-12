import * as THREE from "three";
import type { PavilionSeat } from "./bamboo-trail";
import type { hideoutFabrics } from "./sea-hideout-fabrics";
import { HIDEOUT_SEATS } from "./sea-hideout-layout";

type Fabrics = ReturnType<typeof hideoutFabrics>;
const { sin, cos, PI } = Math;

// The local origin is the seated pelvis. Each ring runs from the nape around
// both shoulders and out over the knees, facing local -Z. Keeping the rolled
// edge separate lets it use the same cable-knit material as the mattresses.
function wrapGeometry(trim: boolean, drop = 0) {
  // Width, front depth, rear depth, height, lift over the knees.
  const rings = trim ? [
    [.19,.15,.20,.49,.00], [.25,.22,.27,.54,.00], [.34,.27,.32,.52,.00],
    [.38,.30,.36,.47,.00], [.397,.32,.37,.41,.00], [.35,.26,.31,.385,.00],
  ] : [
    [.25,.20,.26,.48,.00], [.33,.26,.31,.44,.00], [.37,.29,.35,.39,.00],
    [.39,.32,.37,.34,.01], [.41,.39,.38,.28,.06], [.43,.49,.39,.20,.12],
    [.44,.62,.40,.13,.16], [.46,.68,.42,.06,.19], [.46,.72,.43,.01,.17],
    [.46,.74,.43,-.06,.15], [.48,.76,.44,-.12,.11], [.50,.78,.46,-.19,.05],
    [.51,.80,.47,-.22,.03], [.48,.78,.44,-.24,.03],
  ];
  const mesh = new THREE.PlaneGeometry(1,1,56,rings.length-1);
  const { position, uv } = mesh.attributes;
  const colors = new Float32Array(position.count*3);
  for (let i=0; i<position.count; i++) {
    const u=uv.getX(i), v=uv.getY(i), angle=(u-.5)*PI*2;
    const [width,front,rear,height,lift] = rings[Math.round((1-v)*(rings.length-1))];
    const f=cos(angle), side=sin(angle), knee=Math.max(0,f);
    const t = trim ? 1 : Math.min(1,v*1.2);
    const roll=sin(angle*8+t*4+.7*sin(angle*3))+.46*cos(angle*13-t*7);
    const crease=sin(angle*4-t*7)*.018 + (.009+.026*(1-t))*roll;
    const dip=t**4*(.105*knee**4-.036*side);
    const gather=(1-t)**2*(drop+.052*sin(angle*3-.8)+.019*cos(angle*5));
    const y=height+lift*knee**2-dip-gather+.015*sin(angle*3+t*5)+.012*roll;
    const x=side*(width+crease+.064*(1-t)**2);
    const z=-f*((f>0 ? front : rear)+crease+.028*sin(PI*v)**2);
    position.setXYZ(i,x,y,z);
    uv.setXY(i,u*2.5,v*(trim ? .21 : 1.15));
    const shade=(.60+.36*v+.12*roll) * (trim ? 1.05 : 1-.27*v**9);
    colors.fill(shade,3*i,3*i+3);
  }
  mesh.setAttribute("color",new THREE.BufferAttribute(colors,3));
  mesh.computeVertexNormals();
  return mesh;
}

// From inside the blanket, only the top of the lap should enter the frame.
// Close the neck opening here so looking down never exposes a hollow shell.
function lapGeometry() {
  const mesh=new THREE.PlaneGeometry(1,1,52,34);
  const { position, uv }=mesh.attributes;
  const colors=new Float32Array(position.count*3);
  for (let i=0; i<position.count; i++) {
    const u=uv.getX(i), v=uv.getY(i), a=u*2-1;
    const folds=sin(a*10+v*4)+.46*sin(a*19-v*5)+.47*cos(v*20+a*3);
    const roll=sin(PI*v)**2;
    position.setXYZ(i,.58*a, .22-.20*a*a+.062*roll+.026*folds-.24*v**9, .25-v*(1.05-.15*a*a));
    uv.setXY(i,1.13*u,1.2*v);
    colors.fill(.83+.13*folds-.28*v**8,3*i,3*i+3);
  }
  mesh.setAttribute("color",new THREE.BufferAttribute(colors,3));
  mesh.computeVertexNormals();
  return mesh;
}

export class HideoutBlankets {
  private readonly wraps: { seat: PavilionSeat; outer: THREE.Group; lap: THREE.Mesh }[];

  constructor(scene: THREE.Scene, fabrics: Fabrics) {
    const cloth=wrapGeometry(false,.105), overhang=wrapGeometry(false,.265), hem=wrapGeometry(true), knees=lapGeometry();
    const { rose, gingham, stars, floral, knit }=fabrics;
    const patterns: Record<string, THREE.MeshStandardMaterial[]> = {
      window: [rose,stars], daybed: [gingham,floral], quilt: [stars,rose], hearth: [rose,stars],
    };
    this.wraps=HIDEOUT_SEATS.map(seat=>{
      const fabric=patterns[seat.pavilionId][seat.slot];
      const outer=new THREE.Group();
      const long=seat.pavilionId==="daybed" || seat.avatarY>.46;
      outer.add(new THREE.Mesh(long ? overhang : cloth,fabric), new THREE.Mesh(hem,knit));
      const lap=new THREE.Mesh(knees,fabric);
      for (const part of [outer,lap]) {
        part.name=(part===lap ? "lap-" : "wrap-")+seat.id;
        part.position.set(seat.x,seat.avatarY,seat.z);
        part.rotation.y=seat.yaw;
        part.visible=false;
        scene.add(part);
      }
      return {seat,outer,lap};
    });
  }

  update(time: number, seated: readonly PavilionSeat[], inside: PavilionSeat | null) {
    for (const { seat, outer, lap } of this.wraps) {
      const occupied=seated.includes(seat);
      outer.visible=occupied && seat!==inside;
      lap.visible=occupied && seat===inside;
      if (!occupied) continue;
      const blanket=lap.visible ? lap : outer;
      blanket.scale.y=1+.014*sin(time*1.82+seat.x+seat.z);
    }
  }
}
