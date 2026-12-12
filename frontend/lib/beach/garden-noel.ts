import * as THREE from "three";
import { seededRandom } from "./bamboo-trail";
import type { GardenFurniture } from "./garden-furniture";
import { GARDEN_NOEL_PROPS, GARDEN_PHOTO_FIRS, GROUND_Y, HALL, HALL_FIRS, LAKE } from "./garden-layout";
import { buildWinterGrove } from "./garden-winter-grove";
import { buildGardenIlluminations, lightCells } from "./garden-illuminations";

type Kind = "grand-fir" | "chalet" | "sleigh" | "stag";
type Display = { kind: Kind; x: number; z: number; size: number; yaw: number; y?: number };
const tau = Math.PI * 2;
const ring = (angle: number, radius: number) => ({
  x: LAKE.x + Math.sin(angle) * radius, z: LAKE.z + Math.cos(angle) * radius, yaw: angle + Math.PI,
});

/** Leave the posing platforms and the bright lake axis free. Stagger the rooflines
 * in twos and threes, leaving some clearings for the distant moonlit forest. */
export function villageDisplays() {
  const rand = seededRandom(2412);
  const sites: Display[] = [...GARDEN_NOEL_PROPS, ...GARDEN_PHOTO_FIRS];
  for (const [index, degrees] of [23, 33, 56, 70, 96, 106, 125, 147, 166, 189, 203, 215, 242, 257, 277, 295, 305, 328].entries()) {
    const a = degrees * Math.PI / 180;
    const site = ring(a, 59.5 + rand() * 3.2);
    sites.push({ ...site, kind: "chalet", yaw: site.yaw + (rand() - .5) * .7, size: 6.6 + rand()*3.3 });
    const tree = ring(a + .078, 54.9 + rand() * .65);
    sites.push({ ...tree, kind: "grand-fir", size: 4.1 + rand() * 4.2 });
    if ([3, 6, 8, 12, 15].includes(index)) {
      const s = ring(a - .045,54);
      sites.push({ ...s, kind: "sleigh", size: 2.8, yaw: s.yaw + 1.17 });
      sites.push({ ...ring(a - .103,54), kind: "stag", size:2.25, yaw: s.yaw + .15 });
    }
  }
  return sites;
}

type Glow = (x:number,y:number,z:number,color:number,radius:number) => void;
const gold = 0xffb54e, pearl = 0xffefb8, red = 0xff4541;

function treeLights(tree: Display, glow: Glow, mobile: boolean) {
  const {x,z,size,y=GROUND_Y} = tree;
  const n = Math.round((mobile ? 16 : 23)*size);
  for (let i=0; i<n; i++) {
    const t = i/n, a = t*tau*5.6 + tree.yaw;
    const r = size*(.26-.202*t);
    glow(x+Math.sin(a)*r, y+size*(.12+.715*t+.016*Math.sin(a*3)), z+Math.cos(a)*r,
      i%11 === 0 ? red : i%3 === 0 ? pearl : gold, .29 + .02 * size);
  }
  glow(x, y+size*.935, z, gold, size*.32);
}

// A low-poly brass star keeps the five points readable on the simplified fir.
function makeStars(trees: Display[]) {
  const vertices: number[] = [], colors: number[] = [];
  const edge = (i: number) => {
    const radius = i % 2 ? .036 : .082;
    return [Math.sin(i*tau/10)*radius, Math.cos(i*tau/10)*radius, 0];
  };
  for (let i=0; i<10; i++) {
    const tint = new THREE.Color(i%2 ? 0xffca56 : 0xffefaf);
    for (const side of [-1,1]) {
      vertices.push(0,0,side*.027,...edge(i),...edge(i+1));
      colors.push(1,.94,.54, tint.r,tint.g,tint.b, tint.r,tint.g,tint.b);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices,3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors,3));
  const material = new THREE.MeshBasicMaterial({ vertexColors:true, toneMapped:false, side:THREE.DoubleSide });
  const stars = new THREE.InstancedMesh(geometry,material,trees.length);
  stars.name="garden-noel-stars";
  const pose = new THREE.Object3D();
  trees.forEach(({x,z,size,yaw,y=GROUND_Y},i)=>{
    pose.position.set(x,y+size*.934-.012,z);
    pose.rotation.y=yaw;
    pose.scale.setScalar(size);
    pose.updateMatrix();
    stars.setMatrixAt(i,pose.matrix);
  });
  return stars;
}

/** Lit strings hang in catenary-like curves from the lantern posts, behind the photo courts. */
function buildGarlands(root: THREE.Group, glow: Glow) {
  const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(.045,.085,1,7), new THREE.MeshStandardMaterial({
    color:0x553727,roughness:.72,metalness:.19,emissive:0x251916,
  }), 36);
  poles.name = "garden-noel-posts";
  const wires:number[] = [];
  const post = new THREE.Object3D();
  function strand(a:THREE.Vector3,b:THREE.Vector3,dip:number,spacing:number,icicles=false) {
    const n = Math.ceil(a.distanceTo(b)/spacing);
    const p = a.clone(), last = a.clone();
    for(let i=0;i<=n;i++){
      const t=i/n;
      p.lerpVectors(a,b,t);
      p.y-=4*t*(1-t)*dip;
      if(i) wires.push(last.x,last.y,last.z,p.x,p.y,p.z);
      last.copy(p);
      glow(p.x,p.y-.04,p.z,i%5 ? pearl : gold,.41);
      if(icicles && !(i%3)) {
        for(let j=1;j<=2+(i%4);j++) glow(p.x,p.y-.12*j,p.z,pearl,.22);
      }
    }
  }
  const tops:THREE.Vector3[]=[];
  for(let i=0;i<poles.count;i++){
    const a=(i+.32)*tau/poles.count + (i===2 ? .07 : 0);
    const {x,z}=ring(a, Math.cos(a) > .9 ? 56.5 : 52.82);
    const h=4.6+.33*Math.sin(3*a)+.17*Math.sin(7*a);
    post.position.set(x,GROUND_Y+h*.5,z);post.scale.y=h;post.updateMatrix();poles.setMatrixAt(i,post.matrix);
    tops.push(new THREE.Vector3(x,GROUND_Y+h,z));
    glow(x,GROUND_Y+h+.075,z,gold,1.2);
    for(let j=0;j<18;j++) glow(x+.086*Math.cos(j*1.5),GROUND_Y+.18*j+.16,z+.086*Math.sin(j*1.5),gold,.24);
  }
  for (const [i,p] of tops.entries()) strand(p,tops[(i+1)%tops.length],.67,.275,true);
  // Drape two fine strands between the entrance firs. Keep their lowest
  // bulb above the follow camera and the centre of the lake view open.
  const left = new THREE.Vector3(-6.9,6.16,-3.9);
  const right = new THREE.Vector3(6.8,5.99,-4.2);
  strand(left,right,1.06,.205,true);
  left.y += .72;
  right.y += .26;
  strand(left,right,.75,.15);
  // Pick out the rose window and gable on the far bank.
  const gableZ = HALL.glassZ - .85;
  for (const side of [-1,1]) {
    strand(new THREE.Vector3(side*4.45,16.77,gableZ),new THREE.Vector3(0,24.44,gableZ),0,.17);
    strand(new THREE.Vector3(side*4.45,16.77,gableZ),new THREE.Vector3(side*15.49,16.77,gableZ),.14,.17,true);
  }
  for(let i=0;i<48;i++) {
    const angle = tau*i/48;
    glow(1.28*Math.cos(angle),19.3+1.28*Math.sin(angle),gableZ,i%4 ? gold : pearl,.72);
  }
  glow(0,19.3,gableZ,pearl,3.8);
  // Two wings of the glass hall and the reading room rafters.
  for(const z of [HALL.glassZ-.55,HALL.glassZ+.6,HALL.backZ-.6]) {
    for(let i=-3;i<3;i++) {
      const y = z < HALL.glassZ ? 15.3 : z > 75 ? 8.3 : 10.5;
      strand(new THREE.Vector3(i*4.8,y,z),new THREE.Vector3((i+1)*4.8,y,z),.72,.16,true);
    }
  }
  const line=new THREE.BufferGeometry();
  line.setAttribute("position",new THREE.Float32BufferAttribute(wires,3));
  const cable=new THREE.LineSegments(line,new THREE.LineBasicMaterial({color:0x584130,transparent:true,opacity:.64,depthWrite:false}));
  root.add(poles,cable);
  return () => { poles.dispose(); poles.geometry.dispose(); poles.material.dispose(); line.dispose(); cable.material.dispose(); };
}

// The baked albedo carries the coloured glass. Illuminate just the amber panes
// and tree stars; no extra point light or postprocessing pass per cottage.
function displayMaterial(kind:Kind, map:THREE.Texture, night:THREE.IUniform<number>) {
  return new THREE.ShaderMaterial({
    uniforms:{uMap:{value:map}, uNight:night, ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog)},
    defines:{CHALET: Number(kind==="chalet"), FIR: Number(kind==="grand-fir")},
    fog:true, toneMapped:false,
    vertexShader:`
      #include <fog_pars_vertex>
      varying vec2 vUv;
      varying vec3 vShade;
      void main() {
        vUv = uv;
        vec4 world = modelMatrix * instanceMatrix * vec4(position,1.);
        vec3 n = normalize(mat3(instanceMatrix)*normal);
        float side = dot(n,normalize(vec3(-.45,.72,.5)));
        float rim = 1.-abs(dot(n,normalize(cameraPosition-world.xyz)));
        vShade = vec3(.66+.31*side, rim*rim, position.y);
        vec4 mvPosition=viewMatrix*world;
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader:`
      uniform sampler2D uMap;
      uniform float uNight;
      varying vec2 vUv;
      varying vec3 vShade;
      #include <fog_pars_fragment>
      void main() {
        vec3 paint=texture2D(uMap,vUv).rgb;
        vec3 light=mix(vec3(1.29,1.23,1.21),vec3(.52,.54,.75),uNight);
        vec3 c=paint*(light*vShade.x+vec3(.36,.32,.32)*vShade.y);
        #if CHALET
          float glass=smoothstep(.36,.82,paint.r)*smoothstep(.075,.29,paint.r-paint.b);
          c+=uNight*glass*vec3(2.,.89,.24)*(.56+paint.g);
        #elif FIR
          c+=uNight*(smoothstep(.862,.91,vShade.z)*vec3(1.5,.77,.15)+paint*vec3(.26,.08,.02));
        #else
          c+=uNight*paint*vec3(.49,.21,.08);
        #endif
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

function makeFairyLights(points:number[],colors:number[],sizes:number[],night:THREE.IUniform<number>,clock:THREE.IUniform<number>) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position",new THREE.Float32BufferAttribute(points,3));
  geometry.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  geometry.setAttribute("aSize",new THREE.Float32BufferAttribute(sizes,1));
  const material = new THREE.ShaderMaterial({
    uniforms:{uNight:night, uTime:clock,uPixels:{value:872},uLimit:{value:82}},transparent:true, vertexColors:true,
    depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false,
    vertexShader:`
      attribute float aSize;
      varying vec3 vTint;
      varying float vLight;
      uniform float uTime;
      uniform float uNight;
      uniform float uPixels,uLimit;
      void main(){
        vec4 mv = modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*mv;
        float d = max(1.,-mv.z);
        gl_PointSize=clamp(aSize*.5*uPixels*projectionMatrix[1][1]/d,2.,uLimit);
        float pulse=sin(dot(position,vec3(3.,1.08,1.5))+uTime*1.45);
        vLight=(.24+.76*uNight)*(.89+.11*pulse)*(1.-.83*smoothstep(34.,114.,d));
        vTint = color;
      }`,
    fragmentShader:`
      varying vec3 vTint;
      varying float vLight;
      void main(){
        vec2 p=abs(gl_PointCoord-.5)*2.;
        float r=length(p);
        if(r>1.) discard;
        float core=1.-smoothstep(.085,.245,r);
        float ray=(1.-smoothstep(0.,.066,min(p.x,p.y)))*(1.-r);
        float glow=pow(1.-r,2.9);
        gl_FragColor=vec4(mix(vTint,vec3(1.,.955,.78),core),vLight*(core+.55*glow+.22*ray));
      }`,
  });
  const lights=new THREE.Points(geometry,material);
  const viewport = new THREE.Vector4();
  lights.onBeforeRender = renderer => {
    material.uniforms.uPixels.value = Math.min(1100,renderer.getCurrentViewport(viewport).w);
  };
  lights.name="garden-noel-fairy-lights";
  lights.layers.enable(2);
  lights.renderOrder=5;
  return lights;
}

function makePools(sites:Display[], night:THREE.IUniform<number>) {
  const material = new THREE.ShaderMaterial({
    uniforms:{uNight:night},transparent:true, depthWrite:false,toneMapped:false,
    vertexShader:`
      varying vec2 vUv;
      void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}
    `,
    fragmentShader:`
      varying vec2 vUv;
      uniform float uNight;
      void main(){
        float r=length(vUv-.5)*2.;
        if(r>1.) discard;
        float shadow=1.-smoothstep(.07,.34,r);
        float pool=pow(1.-r,1.65);
        gl_FragColor=vec4(mix(vec3(1.,.59,.26),vec3(.034,.045,.088),shadow),pool*(.57*uNight+.64*shadow));
      }
    `,
  });
  const mesh=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2),material,sites.length);
  mesh.name="garden-noel-light-pools";
  const pose=new THREE.Object3D();
  sites.forEach(({kind,x,z,size,yaw},i)=>{
    const facade=kind==="chalet";
    const radius = size*(facade ? 2.12 : kind==="grand-fir" ? 1.42 : 1.62);
    pose.position.set(x,GROUND_Y+.014,z);
    pose.scale.set(radius,1,radius*(kind==="sleigh"?1.35:1));
    pose.rotation.y=yaw;
    pose.updateMatrix();
    mesh.setMatrixAt(i,pose.matrix);
  });
  return mesh;
}

function makeSnow(mobile:boolean, clock:THREE.IUniform<number>) {
  const rand=seededRandom(1225);
  const geometry=new THREE.BufferGeometry();
  const count=mobile?365:710;
  geometry.setAttribute("position",new THREE.Float32BufferAttribute(Array.from({length:count*3},()=>rand()),3));
  const material=new THREE.ShaderMaterial({
    uniforms:{uTime:clock,uSnow:{value:1}},transparent:true,depthWrite:false,toneMapped:false,
    vertexShader:`
      uniform float uTime, uSnow;
      varying float vFade;
      void main(){
        vec3 cell = vec3(32.,13.,32.);
        vec3 world = position*cell;
        world.x+=sin(position.y*22.+uTime*.55)*.85;
        world.z+=cos(position.x*19.+uTime*.37)*1.1;
        world.y-=uTime*(.45+position.x*.66);
        vec3 diff=mod(world-cameraPosition+.5*cell,cell)-.5*cell;
        vec3 p=diff+cameraPosition;
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        float d=length(diff);
        gl_PointSize=clamp((11.+position.z*19.)/max(2.,-mv.z),1.,7.);
        float edge=smoothstep(31.,40.,length(p.xz-vec2(0.,34.)));
        vFade=uSnow*edge*smoothstep(.8,2.,d)*(1.-smoothstep(9.,16.,d))*(1.-smoothstep(4.,6.5,abs(diff.y)));
        if(abs(p.x)<15.3 && p.z>59.8 && p.z<80.2) vFade=0.;
      }
    `,
    fragmentShader:`
      varying float vFade;
      void main(){gl_FragColor=vec4(.84,.93,1.,.73*vFade*(1.-smoothstep(.1,.5,length(gl_PointCoord-.5))));}
    `,
  });
  const snow = new THREE.Points(geometry,material);
  snow.name="garden-noel-snow";
  snow.frustumCulled=false;
  return snow;
}

// Keep one draw per GLB. A phone doesn't render the reflected village, so
// compact just the visible poses into the instance buffer when the view changes.
function displayBatch(geometry: THREE.BufferGeometry, mat: THREE.ShaderMaterial, group: Display[], name: string) {
  const mesh = new THREE.InstancedMesh(geometry,mat,group.length);
  mesh.name = name;
  const pose = new THREE.Object3D();
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  const entries = group.map(({x,z,size,yaw,y=GROUND_Y},i) => {
    pose.position.set(x,y-.012,z);
    pose.scale.setScalar(size);
    pose.rotation.y=yaw;
    pose.updateMatrix();
    mesh.setMatrixAt(i,pose.matrix);
    const bounds = geometry.boundingSphere!.clone().applyMatrix4(pose.matrix);
    bounds.radius += .5;
    return { matrix:pose.matrix.clone(), bounds, visible:true };
  });
  mesh.computeBoundingSphere();
  return {
    mesh,
    cull(frustum: THREE.Frustum | null) {
      let changed = false;
      for (const entry of entries) {
        const visible = !frustum || frustum.intersectsSphere(entry.bounds);
        if (entry.visible !== visible) {
          entry.visible = visible;
          changed = true;
        }
      }
      if (!changed) return;
      mesh.count = 0;
      for (const entry of entries) if (entry.visible) mesh.setMatrixAt(mesh.count++,entry.matrix);
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

export function buildGardenNoel(parent: THREE.Object3D, mobile:boolean, furniture:GardenFurniture) {
  const root = new THREE.Group();
  root.name="garden-noel";
  parent.add(root);
  const grove = buildWinterGrove(root,mobile);
  const sites=villageDisplays();
  const clock={value:0}, night={value:0};
  let disposed=false, low=false;
  const illuminations = buildGardenIlluminations(root,mobile,clock,night);
  const sparkles: ReturnType<typeof makeFairyLights>[]=[];
  const lightCulling: ReturnType<typeof lightCells>[]=[];
  const collect=(paint:(glow:Glow)=>void)=>{
    const positions:number[]=[],colors:number[]=[],sizes:number[]=[];
    const tint=new THREE.Color();
    paint((x,y,z,hex,size)=>{
      positions.push(x,y,z);
      tint.setHex(hex);
      colors.push(tint.r,tint.g,tint.b);
      sizes.push(size);
    });
    const group=makeFairyLights(positions,colors,sizes,night,clock);
    if (mobile || low) {
      group.layers.disable(2);
      group.material.uniforms.uLimit.value=low ? 32 : 48;
    }
    lightCulling.push(lightCells(group.geometry));
    root.add(group);
    sparkles.push(group);
  };
  let removeGarlands:()=>void;
  collect(glow=>{removeGarlands=buildGarlands(root,glow);});
  const pools=makePools(sites,night),snow=makeSnow(mobile,clock);
  root.add(pools,snow);
  const batches: ReturnType<typeof displayBatch>[]=[];
  const frustum = new THREE.Frustum(), projection = new THREE.Matrix4();
  let stars: ReturnType<typeof makeStars> | undefined;
  const kinds:Kind[]=["grand-fir","chalet","sleigh","stag"];
  for(const kind of kinds){
    const group=sites.filter(site=>site.kind===kind);
    furniture.queueDisplay("noel-"+kind,group,(geometry,source)=>{
      if(disposed || !source.map)return;
      const mat=displayMaterial(kind,source.map,night);
      const addBatch=(poses:Display[],name:string)=>{
        const batch=displayBatch(geometry,mat,poses,name);
        if(!low && !mobile) batch.mesh.layers.enable(2);
        batches.push(batch);
        root.add(batch.mesh);
      };
      addBatch(group,"garden-noel-"+kind);
      if(kind==="grand-fir") {
        addBatch(HALL_FIRS,"garden-noel-window-firs");
        const trees=[...group,...HALL_FIRS];
        stars=makeStars(trees);
        root.add(stars);
        collect(glow=>trees.forEach(site=>treeLights(site,glow,mobile)));
      }
    });
  }

  return {
    lights:GARDEN_NOEL_PROPS.filter(p=>p.kind==="grand-fir").map(p=>({
      x:p.x + Math.sin(p.yaw)*1.55,y:GROUND_Y+2.1,z:p.z+Math.cos(p.yaw)*1.55,color:0xffcd85,
    })),
    setNight(value:number){
      night.value=value;
      grove.setNight(value);
    },
    setQuality(value:boolean){
      low=value;
      grove.setQuality(value);
      for (const [i,group] of sparkles.entries()) {
        group.material.uniforms.uLimit.value=low ? 32 : mobile ? 48 : 82;
        if(value || mobile) group.layers.disable(2);
        else { group.layers.enable(2); lightCulling[i](null); }
      }
      const n=snow.geometry.getAttribute("position").count;
      snow.geometry.setDrawRange(0,value?Math.floor(n*.48):n);
      for(const {mesh,cull} of batches) {
        if(value || mobile) mesh.layers.disable(2);
        else { cull(null); mesh.layers.enable(2); }
      }
    },
    update(time:number,eye:THREE.Vector3,rain:number,camera?:THREE.Camera){
      clock.value=time;
      if (camera) {
        camera.updateWorldMatrix(true,false);
        frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
        illuminations.update(frustum,eye,low);
        if (mobile || low) {
          for (const batch of batches) batch.cull(frustum);
          for (const cull of lightCulling) cull(frustum,eye,115,low?2:1);
          grove.cull(frustum);
        }
      }
      snow.visible=rain<.45 && Math.hypot(eye.x,eye.z-LAKE.z)>20
        && !(Math.abs(eye.x)<15 && eye.z>HALL.glassZ && eye.z<HALL.backZ);
      snow.material.uniforms.uSnow.value=1-THREE.MathUtils.smoothstep(rain,0,.45);
    },
    dispose(){
      if(disposed)return;
      disposed=true;
      root.removeFromParent();
      grove.dispose();
      illuminations.dispose();
      removeGarlands();
      for(const {mesh} of batches) mesh.dispose();
      for(const mat of new Set(batches.map(({mesh})=>mesh.material))) mat.dispose();
      if (stars) { stars.dispose(); stars.geometry.dispose(); stars.material.dispose(); }
      for(const mesh of [pools,snow,...sparkles]){mesh.geometry.dispose();mesh.material.dispose();}
      pools.dispose();
      root.clear();
    },
  };
}
