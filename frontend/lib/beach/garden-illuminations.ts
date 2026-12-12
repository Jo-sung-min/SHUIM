import * as THREE from "three";
import { seededRandom } from "./bamboo-trail";
import {
  GARDEN_LOOP_POINTS, GARDEN_NOEL_PROPS, GARDEN_PHOTO_FIRS, GARDEN_PHOTO_SITES,
  GARDEN_POLYLINES, GARDEN_POND_BENCHES, GARDEN_WILLOWS, GROUND_Y, LAKE,
  insideGardenPhotoZone, insideHall, lakeSigned, onBridge, onPier,
} from "./garden-layout";

/**
 * Store static bulbs in eight-metre cells. Only the compact index buffer
 * changes on a cell boundary. No material, object or real light per flower.
 */
export function lightCells(geometry: THREE.BufferGeometry) {
  const p = geometry.getAttribute("position");
  const cells = new Map<number, { bounds: THREE.Sphere; indices: number[]; visible: boolean }>();
  for (let i=0; i<p.count; i++) {
    const x = Math.floor(p.getX(i)/8), y = Math.floor(p.getY(i)/8), z = Math.floor(p.getZ(i)/8);
    const key = (x*64+y)*64+z;
    let cell = cells.get(key);
    if (!cell) {
      const center = new THREE.Vector3(x*8+4, y*8+4, z*8+4);
      cell = { bounds:new THREE.Sphere(center, 8), indices:[], visible:true };
      cells.set(key,cell);
    }
    cell.indices.push(i);
  }
  const regions = Array.from(cells.values());
  const array = p.count < 65536 ? new Uint16Array(p.count) : new Uint32Array(p.count);
  const index = new THREE.BufferAttribute(array,1).setUsage(THREE.DynamicDrawUsage);
  geometry.setIndex(index);
  let previousStride = 0;
  function update(frustum: THREE.Frustum | null, eye?: THREE.Vector3, range=Infinity, stride=1) {
    let changed = previousStride !== stride;
    for (const cell of regions) {
      const near = !eye || cell.bounds.center.distanceToSquared(eye) < (range+8)**2;
      const visible = near && (!frustum || frustum.intersectsSphere(cell.bounds));
      if (visible !== cell.visible) {
        cell.visible = visible;
        changed = true;
      }
    }
    if (!changed) return;
    previousStride = stride;
    let n = 0;
    for (const cell of regions) if (cell.visible) {
      for (let j=0; j<cell.indices.length; j+=stride) array[n++] = cell.indices[j];
    }
    geometry.setDrawRange(0,n);
    index.clearUpdateRanges();
    if (n) index.addUpdateRange(0,n);
    index.needsUpdate = true;
  }
  update(null);
  return update;
}

const TAU = Math.PI*2;
const pearl = 0xffe5ac, apricot = 0xff9c43, rose = 0xff538d, violet = 0xb97aff, mint = 0x49ffda, blue = 0x54baff;
const palette = [rose,apricot,pearl,mint,blue,violet,0xff6dd9];

// A single cup and stem are repeated only for the visible bulbs. Petal
// colour stays opaque at the centre, so overlapping flowers keep their hue.
function flowerCups(source: THREE.BufferGeometry, night: THREE.IUniform<number>,range: THREE.IUniform<number>) {
  const pos = source.getAttribute("position"), detail = source.getAttribute("detail");
  const color = source.getAttribute("color");
  const vertices:number[]=[], shades:number[]=[];
  const v = (x:number,y:number,z:number,l:number) => {
    vertices.push(x,y,z);
    shades.push(l);
  };
  for(let i=0;i<5;i++) {
    const a=i*TAU/5;
    const dx=Math.cos(a), dz=Math.sin(a);
    const petal=(u:number,w:number,h:number,l:number)=>v(u*dx-w*dz,h,u*dz+w*dx,l);
    const profile=[[.56,-.37,.19,.76],[.94,-.26,.38,1],[1,0,.42,1],[.94,.26,.38,1],[.56,.37,.19,.76]];
    for(let j=1;j<profile.length;j++) {
      petal(0,0,0,1.65);
      const p=profile[j-1], q=profile[j];
      petal(p[0],p[1],p[2],p[3]);
      petal(q[0],q[1],q[2],q[3]);
    }
  }
  for (const side of [-1,1]) {
    v(-.046,side<0?-1:0,0,-1); v(.046,side<0?-1:0,0,-1); v(side*.046,side<0?0:-1,0,-1);
    v(0,-.62,0,-.85); v(.55*side,-.52,.17,-.75); v(.88*side,-.26,0,-.45);
    v(0,-.62,0,-.85); v(.55*side,-.4,-.17,-.65); v(.88*side,-.26,0,-.45);
  }
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute("position",new THREE.Float32BufferAttribute(vertices,3));
  geo.setAttribute("shade",new THREE.Float32BufferAttribute(shades,1));
  let count=0;
  for(let i=0;i<pos.count;i++) if(detail.getY(i)===1) count++;
  const anchor = new THREE.InstancedBufferAttribute(new Float32Array(4*count),4).setUsage(THREE.DynamicDrawUsage);
  const paint = new THREE.InstancedBufferAttribute(new Float32Array(3*count),3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute("anchor",anchor);
  geo.setAttribute("paint",paint);
  const mat = new THREE.ShaderMaterial({
    side:THREE.DoubleSide, toneMapped:false, uniforms:{uGround:{value:GROUND_Y},uNight:night,uRange:range},
    vertexShader:`
      attribute float shade;
      attribute vec4 anchor;
      attribute vec3 paint;
      uniform float uGround,uNight,uRange;
      varying vec3 vColor;
      void main(){
        float a=anchor.x*2.46+anchor.z*6.3;
        vec3 p=position*anchor.w;
        if(shade<0.) {
          p.y=position.y*(anchor.y-uGround);
          vColor=mix(vec3(.014,.046,.041),vec3(.095,.34,.23),1.+shade);
        } else {
          p.y+=p.x*.27;
          vColor=mix(paint*min(shade,1.),vec3(1.,.79,.32),smoothstep(1.02,1.63,shade));
          vColor*=.61+.33*uNight;
        }
        p.xz*=1.-smoothstep(uRange*.72,uRange,distance(anchor.xyz,cameraPosition));
        p.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*p.xz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p+anchor.xyz,1.);
      }`,
    fragmentShader:`
      varying vec3 vColor;
      void main(){
        gl_FragColor=vec4(vColor,1.);
        #include <colorspace_fragment>
      }`,
  });
  const mesh=new THREE.Mesh(geo,mat);
  mesh.name="garden-light-flowers";
  mesh.frustumCulled=false;
  let version=-1;
  function update() {
    const index=source.getIndex()!;
    if (version===index.version) return;
    version=index.version;
    let n=0;
    for(let j=0;j<source.drawRange.count;j++) {
      const i=index.getX(j);
      if(detail.getY(i)!==1) continue;
      anchor.setXYZW(n,pos.getX(i),pos.getY(i),pos.getZ(i),detail.getX(i)*.235);
      paint.setXYZ(n,color.getX(i),color.getY(i),color.getZ(i));
      n++;
    }
    geo.instanceCount=n;
    for(const a of [anchor,paint]){
      a.clearUpdateRanges();
      if (n) a.addUpdateRange(0,n*a.itemSize);
      a.needsUpdate=true;
    }
  }
  update();
  return {mesh,update};
}

/** Draped lights, snow globes and flowers in two main-camera draws. */
export function buildGardenIlluminations(
  parent: THREE.Object3D, mobile: boolean, clock: THREE.IUniform<number>, night: THREE.IUniform<number>,
) {
  const random = seededRandom(261221);
  const points:number[] = [], colors:number[] = [], detail:number[] = [];
  const tint = new THREE.Color();
  const bead=0, blossom=1, pool=2, tear=3;
  function add(x:number,y:number,z:number,hex:number,size:number,kind=bead,phase=0) {
    points.push(x,GROUND_Y+y,z);
    tint.setHex(hex);
    colors.push(tint.r,tint.g,tint.b);
    detail.push(size,kind,phase || random()*TAU);
  }

  // Thread warm lights up each real lakeside trunk and suspend coloured
  // strands from its crown. The inner tips stay clear of the walking camera.
  GARDEN_WILLOWS.forEach(({x,z,scale:s},i)=>{
    const phase = i*2.4;
    const strands = mobile ? 26 : 39;
    for(let j=0;j<strands;j++) {
      const a = TAU*(j+random()*.6)/strands;
      const dx = Math.cos(a)*s, dz = Math.sin(a)*s;
      const r = 2.25+random()*.94, height = 5.55+random()*1.35;
      const length = 2.1+random()*2.16;
      const n = Math.ceil(length/(mobile ? .2:.155));
      const color = [violet,0xf685ff,0xff7fae,0x948aff,0xffbcde][(i+Math.floor(j/4))%5];
      for(let k=0;k<=n;k++) {
        const t = k/n, arc = r*(.77+.28*Math.sin(t*2.3));
        add(x+dx*arc, s*(height-length*t), z+dz*arc, k<2 ? pearl : color,
          k===n ? .43 : .205+random()*.1, tear, a+phase);
      }
      if (j%3===0) for(let k=0;k<13;k++){
        const t=k/13;
        add(x+dx*r*.77*t,s*(2.55+(height-2.55)*t),z+dz*r*.77*t,k%3?apricot:pearl,.265);
      }
    }
    for (let j=0;j<58;j++) {
      const a = phase+j*.435;
      add(x+s*.35*Math.cos(a),s*(.13+j*.048),z+s*.35*Math.sin(a),j%4 ? apricot : pearl,.32);
    }
  });

  const reserved = [...GARDEN_PHOTO_SITES,...GARDEN_POND_BENCHES];
  // Reject distant segments before projecting a candidate onto the path.
  // Placement needs only a clearance test, not the full nearest-point result.
  const paths = GARDEN_POLYLINES.flatMap(({points,closed}) =>
    points.slice(0,closed ? points.length : -1).map(([x,z],i)=>{
      const [tx,tz] = points[(i+1)%points.length];
      const dx=tx-x, dz=tz-z;
      return { x,z,dx,dz,inv:1/(dx*dx+dz*dz || 1),
        x0:Math.min(x,tx)-3,x1:Math.max(x,tx)+3,z0:Math.min(z,tz)-3,z1:Math.max(z,tz)+3 };
    })
  );
  const props = [...GARDEN_NOEL_PROPS,...GARDEN_PHOTO_FIRS];
  function clear(x:number,z:number,r:number) {
    if (insideHall(x,z,1.15+r) || insideGardenPhotoZone(x,z) || lakeSigned(x,z)<.48+r) return false;
    if (onPier(x,z,1+r) || onBridge(x,z,.7+r)) return false;
    if (reserved.some(p=>(p.x-x)**2+(p.z-z)**2 < (2.45+r)**2)) return false;
    if (props.some(p=>(p.x-x)**2+(p.z-z)**2 < (p.r+r+.18)**2)) return false;
    for(const line of paths) {
      if(x<line.x0 || x>line.x1 || z<line.z0 || z>line.z1) continue;
      const ex=x-line.x, ez=z-line.z;
      const t=Math.min(1,Math.max(0,(line.dx*ex+line.dz*ez)*line.inv));
      if((ex-line.dx*t)**2+(ez-line.dz*t)**2 < (1.46+r)**2) return false;
    }
    return true;
  }
  function flower(x:number,z:number,hex:number,scale:number) {
    const h = (.14+random()*.22)*scale;
    add(x,h,z,hex,(.41+random()*.21)*scale,blossom);
    if (random()<.19) add(x,.055,z,hex,.94*scale,pool);
  }
  // The entrance opens like a fan, with a continuous border in portrait view.
  for(const side of [-1,1]) {
    const n = mobile ? 62 : 78;
    for(let j=0;j<n;j++) {
      const t = j/n;
      const z = -9.96+t*10.38;
      const x = side*(1.74+.26*Math.cos(t*TAU*1.3)+random()*1.04);
      if (clear(x,z,.08)) flower(x,z,palette[Math.floor(random()*palette.length)],1.12);
    }
  }
  // Clusters, rather than a solid line, let the stone lanterns mark the path.
  const loop = GARDEN_LOOP_POINTS;
  for (let i=0; i<loop.length; i++) {
    const [x,z] = loop[i], [x1,z1] = loop[(i+1)%loop.length];
    const dx = x1-x, dz = z1-z, len = Math.hypot(dx,dz) || 1;
    for(const side of [-1,1]) {
      const count = Math.ceil(len*(mobile?2.15:3.45));
      for(let j=0; j<count; j++) {
        const t = (j+random())/count, u = i+t;
        if (Math.sin(.78*u+side*2.4)<-.42) continue;
        const margin = side*(1.73+random()*.89+.27*Math.sin(u*1.7));
        const px = x+t*dx+dz*margin/len, pz = z+t*dz-dx*margin/len;
        if(clear(px,pz,.08)) flower(px,pz,palette[(Math.floor(u*.66)+Math.floor(3*random()))%7],.87);
      }
    }
  }
  // Loose groups of light-only globes sit between the photo bays. Fibonacci
  // spacing keeps each sphere hollow and avoids clumps at the poles.
  for(let i=0;i<38;i++) {
    const angle=TAU*(i+.27)/38;
    const dx=Math.cos(angle), dz=Math.sin(angle);
    const radius = 46.4+1.28*Math.sin(i*1.81);
    const x=LAKE.x+dx*radius, z=LAKE.z+dz*radius;
    if (Math.abs(x)<12.9 && z<-6) continue;
    const color = palette[i%7], accent = palette[(i+2)%7];
    for(let j=0;j<(i%3===0?2:1);j++){
      const r = j ? .47 : .67+random()*.49;
      const cx=x-dz*j*1.82, cz=z+dx*j*1.82;
      if (!clear(cx,cz,r)) continue;
      const n = Math.ceil((mobile?112:179)*r*r+39);
      const hue=j?accent:color;
      for(let k=0;k<n;k++) {
        const y=(k+.5)*2/n-1, width=Math.sqrt(1-y*y)*r, a=k*2.399963;
        add(cx+Math.cos(a)*width,r*(y+1)+.13,cz+Math.sin(a)*width,k%8?hue:pearl,k%13 ? .19:.37);
      }
      add(cx,.09,cz,hue,r*3.85,pool);
    }
    const n = mobile?44:74;
    for(let j=0;j<n;j++) {
      const along=(random()-.5)*7.2, width=Math.sin(along*1.35)*.54+random()*1.36-.28;
      const px=x-dz*along-dx*width, pz=z+dx*along-dz*width;
      if (!clear(px,pz,.08)) continue;
      if(j%3===0) add(px,.18+random()**2*1.6,pz,j%2?pearl:accent,.22+random()*.25);
      else flower(px,pz,j%4?color:accent,.92);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position",new THREE.Float32BufferAttribute(points,3));
  geometry.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  geometry.setAttribute("detail",new THREE.Float32BufferAttribute(detail,3));
  const pixels = {value:720}, range={value:mobile ? 46 : 71};
  const material = new THREE.ShaderMaterial({
    uniforms:{uTime:clock,uNight:night,uPixels:pixels,uRange:range,uLimit:{value:mobile ? 38 : 58}},
    transparent:true, depthWrite:false, vertexColors:true, toneMapped:false, blending:THREE.AdditiveBlending,
    vertexShader:`
      attribute vec3 detail;
      uniform float uTime,uNight,uPixels,uRange,uLimit;
      varying vec3 tint;
      varying float power,kind;
      void main(){
        kind=detail.y;
        vec3 p=position;
        float phase=detail.z+uTime*.83;
        if(kind>2.5){
          p.x+=.095*sin(phase+.46*p.y);
          p.z+=.056*cos(phase+.59*p.y);
        }
        vec4 eye=modelViewMatrix*vec4(p,1.);
        float d=max(.5,-eye.z);
        gl_Position=projectionMatrix*eye;
        float size=.5*detail.x*uPixels*projectionMatrix[1][1]/d;
        float limit=kind<.5 || kind>2.5 ? uLimit*.58 : uLimit;
        gl_PointSize=clamp(size,2.,limit);
        float pulse=.8+.2*sin(phase*1.93+p.y*2.17);
        power=pulse*smoothstep(.54,1.74,d)*(1.-smoothstep(uRange*.66,uRange,length(eye.xyz)));
        power*=min(1.,size*.57)*(.075+.925*uNight);
        tint=color;
      }`,
    fragmentShader:`
      varying vec3 tint;
      varying float power,kind;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        float r2=dot(p,p);
        if (r2>1.) discard;
        vec3 light=tint;
        float alpha;
        if(kind>1.5 && kind<2.5) {
          // A low elliptical pool anchors each cluster in the snow.
          float falloff=max(0.,1.-r2-p.y*p.y*5.);
          alpha=.27*falloff*falloff;
        } else if(kind>.5 && kind<1.5) {
          float core=1.-smoothstep(.003,.056,r2);
          light=mix(tint,vec3(1.,.87,.44),core);
          alpha=.86*core+.32*exp(-6.4*r2);
        } else {
          float core=1.-smoothstep(.004,.082,r2);
          float ray=max(0.,1.-min(abs(p.x),abs(p.y))*14.)*(1.-r2);
          light=mix(tint,vec3(1.,.91,.76),core*.105);
          alpha=.7*core+.51*exp(-5.9*r2)+.24*ray;
        }
        gl_FragColor=vec4(light,alpha*power);
        #include <colorspace_fragment>
      }`,
  });
  const lights = new THREE.Points(geometry,material);
  lights.name="garden-illuminations";
  lights.renderOrder=5;
  const viewport=new THREE.Vector4();
  lights.onBeforeRender=renderer=>{pixels.value=renderer.getCurrentViewport(viewport).w;};
  parent.add(lights);
  const cull = lightCells(geometry);
  const cups = flowerCups(geometry,night,range);
  parent.add(cups.mesh);
  return {
    update(frustum: THREE.Frustum,eye: THREE.Vector3,low:boolean) {
      range.value = low ? 34 : mobile ? 46 : 71;
      material.uniforms.uLimit.value = low ? 27 : mobile ? 38 : 58;
      lights.visible = night.value > .025;
      if(lights.visible) {
        cull(frustum,eye,range.value,low?2:1);
        cups.update();
      }
      cups.mesh.visible=lights.visible && cups.mesh.geometry.instanceCount>0;
    },
    dispose() {
      lights.removeFromParent();
      cups.mesh.removeFromParent();
      cups.mesh.geometry.dispose();
      cups.mesh.material.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
