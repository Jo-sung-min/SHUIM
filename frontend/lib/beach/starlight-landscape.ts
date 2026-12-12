import * as THREE from "three";
import { seededRandom } from "./bamboo-trail";
import { starlightSky } from "./starlight-sky";

const TAU = Math.PI * 2;
const amber = 0xffae47, peach = 0xff8198, cream = 0xffe8b5, lilac = 0xb873ff, ice = 0x36edee;
const hues = [amber, cream, peach, 0xff50b4, lilac, ice, 0x608dff];
const V = THREE.Vector3;
type Site = { x: number; z: number; radius: number };

// Leave a bed of bare ground below every light. These sites are independent of
// the mobile particle budget, so the same paths and clearances work on both.
const globes: Site[] = [
  {x:-6.75,z:14.5,radius:.81}, {x:-5.54,z:13.43,radius:.44},
  {x:3.18,z:15.25,radius:.68}, {x:3.88,z:16.55,radius:.4},
  ...[-1,1].flatMap(side=>[
    [4.75,6.35,.61], [6.7,3.6,.53], [9.94,1.7,.7], [11.74,1.05,.48],
    [17.2,-1.45,.79], [13.95,-8.8,.84], [9.4,-14.2,.75], [7.2,-15.75,.51], [5,-16.15,.92],
  ].map(([x,z,radius])=>({x:side*x,z,radius}))),
];
function nearGlobe(x:number,z:number,padding:number) {
  return globes.some(site=>(x-site.x)**2+(z-site.z)**2<(site.radius+padding)**2);
}

/** Only points on the outer shell. A slow shared lift and rotation preserve the
 * spherical silhouette while the individual lights glint at different times. */
function fairyGlobes(time:{value:number},viewportHeight:{value:number},mobile:boolean,
  pool:(x:number,z:number,color:number,r:number,strength:number)=>void) {
  const rand=seededRandom(53287);
  const positions:number[]=[], centers:number[]=[], colors:number[]=[], params:number[]=[];
  const palette=[0xffcb76,0xff92c0,0x65edee,0xffdb94,0xd9a3ff,0xffac84,0x91cbff];
  const tint=new THREE.Color(), ivory=new THREE.Color(0xfff1ce);
  globes.forEach(({x,z,radius:r},index)=>{
    const y=r+.21, phase=rand()*TAU, color=palette[index%palette.length];
    const count=Math.round((mobile?235:389)*r*r+(mobile?33:50));
    for(let i=0;i<count;i++) {
      // Equal-area bands keep the poles as transparent as the equator.
      const h=(i+.5)*2/count-1, d=r*Math.sqrt(1-h*h), a=2.399963*i+phase+.18*rand();
      positions.push(x+d*Math.cos(a),y+r*h,z+d*Math.sin(a));
      centers.push(x,y,z);
      tint.setHex(color).lerp(ivory,i%11===0?.86:.22*(1+h)*rand());
      colors.push(tint.r,tint.g,tint.b);
      const star=i%29===0;
      params.push(phase,TAU*rand(),star?.33+rand()*.11:.095+rand()*.092);
    }
    pool(x,z,color,2.45*r,.4);
    pool(x,z,color,1.05*r,.19);
  });
  const geometry=new THREE.BufferGeometry();
  for(const [key,values] of Object.entries({position:positions,center:centers,color:colors,detail:params}))
    geometry.setAttribute(key,new THREE.Float32BufferAttribute(values,3));
  geometry.computeBoundingSphere();
  geometry.boundingSphere!.radius+=.16;
  const lights=new THREE.Points(geometry,new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,depthTest:true,toneMapped:false,vertexColors:true,
    blending:THREE.AdditiveBlending,uniforms:{time,viewportHeight},
    vertexShader:`uniform float time,viewportHeight; attribute vec3 center,detail;
      varying vec3 tint; varying float strength,star;
      void main(){
        vec3 offset=position-center;
        float a=.075*time+detail.x;
        offset.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*offset.xz;
        vec3 p=center+offset+vec3(0.,.054*sin(time*1.14+detail.x),0.);
        vec4 view=modelViewMatrix*vec4(p,1.);
        float facing=dot(normalize(mat3(modelViewMatrix)*offset),normalize(-view.xyz));
        star=step(.3,detail.z);
        float size=detail.z*viewportHeight*.5*projectionMatrix[1][1]/max(.4,-view.z);
        gl_PointSize=clamp(size,2.3,25.+star*19.);
        float blink=.5+.5*sin(time*(1.3+.23*detail.y)+detail.y*11.);
        strength=(.54+.46*blink)*(.38+.62*smoothstep(-.6,.36,facing));
        strength*=smoothstep(.6,2.75,-view.z)*min(1.,size*.54);
        tint=color;
        gl_Position=projectionMatrix*view;
      }`,
    fragmentShader:`varying vec3 tint; varying float strength,star;
      void main(){
        vec2 p=abs(gl_PointCoord*2.-1.);
        float r=length(p);
        if(r>1.)discard;
        float core=1.-smoothstep(.028,.28-.145*star,r);
        float halo=.54*exp(-6.5*r*r);
        float rays=star*exp(-42.*min(p.x,p.y)-2.4*r);
        gl_FragColor=vec4(mix(tint,vec3(1.),.51*core),min(1.,strength*(.9*core+halo+rays)));
        #include <colorspace_fragment>
      }`
  }));
  lights.name="starlight-fairy-globes";
  lights.renderOrder=5;
  return lights;
}

function gardenFloor() {
  const plane = new THREE.PlaneGeometry(132,132);
  plane.rotateX(-Math.PI/2);
  return new THREE.Mesh(plane, new THREE.ShaderMaterial({
    toneMapped:false,
    vertexShader:`
      varying vec2 v;
      void main(){v=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
    fragmentShader:`
      varying vec2 v;
      float noise(vec2 p) {
        vec3 a=fract(p.xyx*.1031);
        a+=dot(a,a.yzx+33.33);
        return fract((a.x+a.y)*a.z);
      }
      void main(){
        float pond=length((v+vec2(0.,6.))/vec2(13.,7.2));
        if(pond<1.)discard;
        float tufts=sin(1.6*v.x+sin(2.8*v.y))+cos(1.2*v.y+sin(2.2*v.x));
        float foot=abs(v.x+v.y*.095-1.16*sin(v.y*.39));
        float grain=noise(floor(v*54.))+.38*noise(floor(v*18.));
        vec3 grass=mix(vec3(.006,.014,.019),vec3(.038,.064,.038),clamp(.36+.2*tufts+.21*grain,0.,1.));
        vec3 path=vec3(.066,.051,.043);
        vec3 c=mix(grass,path,(1.-smoothstep(.68,1.85,foot))*step(0.,v.y));
        c+=vec3(.16,.064,.025)*exp(-7.*(pond-1.));
        c+=vec3(.084,.025,.023)*exp(-.12*pow(abs(v.x+8.7),2.)-.18*pow(abs(v.y-7.2),2.));
        c*=.52+.53*grain;
        c*=1.-.8*smoothstep(15.,28.,length(v));
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`
  }));
}

/** The paths, uplights, bamboo vaults and flower beds are shared by every viewing angle. */
export function buildStarlightLandscape(parent: THREE.Object3D, time: {value:number}, mobile: boolean) {
  const root = new THREE.Group();
  root.name = "starlight-landscape";
  parent.add(root);
  root.add(starlightSky(time),gardenFloor());
  const rand = seededRandom(390288);
  const choose = (palette = hues) => palette[Math.floor(rand()*palette.length)];
  const width = {value:800};
  const obstacles: Site[] = [];
  const lampSites: Array<{x:number;z:number}> = [];
  const lampBodies = new THREE.Group();
  lampBodies.name = "starlight-lamp-bodies";
  root.add(lampBodies);
  const p: number[] = [], c: number[] = [], params: number[] = [];
  const rgb = new THREE.Color();
  function bulb(x: number, y: number, z: number, color: number, size: number, firefly = 0) {
    p.push(x,y,z);
    rgb.setHex(color);
    c.push(rgb.r, rgb.g, rgb.b);
    params.push(size,rand()*TAU,firefly);
  }

  type Batch = { name:string; geo:THREE.BufferGeometry; mat:THREE.Material; matrices:THREE.Matrix4[]; colors:THREE.Color[] };
  const groups: Batch[] = [];
  const batch = (name:string, geo:THREE.BufferGeometry, mat:THREE.Material) => {
    const group: Batch = {name,geo,mat,matrices:[],colors:[]};
    groups.push(group);
    return group;
  };
  const solid = new THREE.MeshStandardMaterial({roughness:.78});
  const warm = new THREE.MeshBasicMaterial({toneMapped:false});
  const stalk = batch("canes",new THREE.CylinderGeometry(.84,1,1,8),solid);
  const wood = batch("frames",new THREE.CylinderGeometry(1,1,1,6),solid);
  const paving = new THREE.SphereGeometry(1,12,5);
  const pos = paving.getAttribute("position");
  for(let i=0;i<pos.count;i++) {
    const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i);
    const taper=1+.064*Math.sin(x*4+z*3);
    pos.setXYZ(i,x*taper,Math.sign(y)*Math.sqrt(Math.abs(y)),z*taper);
  }
  paving.computeVertexNormals();
  const stone = batch("paving",paving,new THREE.MeshStandardMaterial({roughness:.43,metalness:.07}));
  const lantern = batch("lanterns",new THREE.BoxGeometry(),warm);
  const trim = batch("posts",new THREE.BoxGeometry(),solid);
  const lightWire = batch("filament",new THREE.CylinderGeometry(1,1,1,5),warm);
  const dummy = new THREE.Object3D(), up = new V(0,1,0);
  function put(g: Batch,x:number,y:number,z:number,sx:number,sy:number,sz:number,color:number,yaw=0) {
    dummy.position.set(x,y,z); dummy.scale.set(sx,sy,sz); dummy.rotation.set(0,yaw,0); dummy.updateMatrix();
    g.matrices.push(dummy.matrix.clone()); g.colors.push(new THREE.Color(color));
  }
  function rod(g: Batch,a: THREE.Vector3,b: THREE.Vector3,r:number,color:number) {
    const dir = b.clone().sub(a);
    dummy.position.copy(a).lerp(b,.5); dummy.scale.set(r,dir.length()+r*.08,r);
    dummy.quaternion.setFromUnitVectors(up,dir.normalize()); dummy.updateMatrix();
    g.matrices.push(dummy.matrix.clone()); g.colors.push(new THREE.Color(color));
  }
  // Flat tapered blades, in clusters around the culm joints and flower beds.
  const blades:number[] = [], greens:number[] = [];
  function blade(x:number,y:number,z:number,a:number,len:number,dy:number,w:number,color:number) {
    const dx=Math.cos(a)*len, dz=Math.sin(a)*len, wx=-Math.sin(a)*w, wz=Math.cos(a)*w;
    blades.push(x,y,z, x+dx*.47+wx,y+dy*.55+w,z+dz*.47+wz, x+dx,y+dy,z+dz,
      x,y,z, x+dx,y+dy,z+dz,x+dx*.47-wx,y+dy*.55+w,z+dz*.47-wz);
    rgb.setHex(color);
    for(const f of [.4,1,.68,.42,.6,.8]) greens.push(rgb.r*f,rgb.g*f,rgb.b*f);
  }
  function leaves(x:number,y:number,z:number,n:number,clr:number){
    const a=rand()*TAU;
    for(let j=0;j<n;j++) blade(x,y,z,a+j*.63,.25+rand()*.57,.14-rand()*.65,.048+rand()*.056,clr);
  }

  // Staggered rows conceal the bounds; the most distant grove stays blue in the moonlight.
  for(let i=0;i<(mobile?295:475);i++){
    const a=i*2.39996,r=1+rand()*.46;
    const x=Math.sin(a)*23*r,z=Math.cos(a)*26*r-2.5;
    const clearing=z<0 ? THREE.MathUtils.smoothstep(Math.abs(x),9,22) : 1;
    const h=3.6+clearing*5.4+rand()*(3.4+clearing*10.6), radius=.057+rand()*.14;
    const tip=new V(x+(rand()-.5)*3,h,z+(rand()-.5)*3), base=new V(x,0,z);
    rod(stalk,base,tip,radius,choose([0x194549,0x304d39,0x1a3645,0x234f41]));
    for(let j=0;j<6;j++){
      const v=base.clone().lerp(tip,j===0?1:.16+rand()*.84);
      const color=choose([0x417662,0x497447,0x245166]);
      leaves(v.x,v.y,v.z,6,color);
      if(j<2)for(let k=0;k<7;k++){
        blade(v.x,v.y,v.z,k*.96+i,.57+rand()*.85,.32-rand()*1.15,.092+rand()*.08,color);
      }
      if(j%2===0)bulb(v.x,v.y,v.z,choose([ice,0x38bdff,cream]),.43+rand()*.44);
    }
    for(let j=0;j<9;j++)blade(x,0,z,a+j*2.4,.5+rand()*.92,.4+rand()*.88,.13,0x254c49);
  }

  // Curved bamboo arches are built in joints, lit from low brass lanterns.
  function arch(side:number, z:number, span:number, top:number, offset:number) {
    const center=z>13 ? -2.15 : 0;
    const last=new V(center+side*span,0,z);
    obstacles.push({x:last.x,z,radius:.42});
    const count=12;
    for(let i=1;i<=count;i++){
      const a=i/count*Math.PI*.5;
      const v=new V(center+side*span*Math.cos(a),top*Math.sin(a),z+offset*Math.sin(a*.88));
      const r=.128-.06*i/count;
      rod(stalk,last,v,r,0x727332);
      const base=v.clone().lerp(last,.035);
      rod(wood,base,v,r*1.11,0xc5a35c);
      if(i>3)leaves(v.x,v.y,v.z,10, i%2?0xb0b655:0x698137);
      if(i>0)bulb(v.x,v.y,v.z+.12,amber,.55);
      last.copy(v);
    }
  }
  for(const side of [-1,1]){
    for(const [z,span,height] of [[15.2,6.8,7.6],[14.5,7.6,7.9],[8,12.2,13.7],[2.5,18,17.4]]) {
      arch(side,z,span,height,-.55);
    }
  }

  function pendant(x:number,y:number,z:number,r:number,col:number) {
    const pts: THREE.Vector3[]=[];
    for(let i=0;i<10;i++){
      const a=i*Math.PI*.2, d=i%2?r*.44:r;
      pts.push(new V(x+Math.sin(a)*d,y+Math.cos(a)*d,z));
    }
    for(let i=0;i<10;i++){
      rod(lightWire,pts[i],pts[(i+1)%10],r*.035,col);
      if(i%2===0)bulb(pts[i].x,pts[i].y,z,col,.34);
    }
    bulb(x,y,z,col,r*3.4);
  }
  for(const [z,span,height,sag,phase] of [[10.6,9,9.65,2.04,1],[6.8,13,11.1,1.9,3],[1,17,14.4,3.65,5]]){
    const at=(u:number) => {
      const lift=THREE.MathUtils.smoothstep(-u,0,.37);
      return new V(span*u,height+lift-sag*Math.abs(Math.sin(u*3.18))+.7*Math.sin(u*4+phase),z+u*1.65);
    };
    for(let k=-24;k<24;k++)rod(wood,at(k/24),at((k+1)/24),.007,0x66577c);
    for(let k=-46;k<=46;k++){
      const v=at(k/46);
      bulb(v.x,v.y,v.z,choose(),.42+rand()*.2);
      if((k+phase*4)%23===0 && !(phase===5 && k===-20)){
        const bottom=v.clone();bottom.y-=.56+rand()*.65;
        rod(wood,v,bottom,.008,0xa68d62);
        pendant(v.x,bottom.y-.245,v.z,.245,0xffc165);
      }
    }
  }

  const spine=(z:number)=>-.095*z+1.16*Math.sin(.39*z);
  const sidePath=(z:number)=>8.65+(7.2-z)*.83;
  const paths = [
    Array.from({length:29},(_,i)=>{const z=1.97+i*.686;return [spine(z),z]}),
    ...[-1,1].map(sign=>Array.from({length:44},(_,i)=>{
      const z=16-i*.762;
      const x=z>0?sidePath(z):14.63+Math.sin(-z*.18)*1.27;
      return [sign*(x+.23*Math.sin(z*.9)),z];
    })),
  ];
  paths.forEach((points,pathIndex)=>{
    for(const [x,z] of points) {
      const dx=(rand()-.5)*.38;
      if (pathIndex && (Math.abs(x-spine(z))<.9 || z>14.5)) continue;
      if(nearGlobe(x+dx,z,.94))continue;
      put(stone,x+dx,.014,z,.63+rand()*.27,.052+rand()*.05,.39+rand()*.16,
        choose([0x87848b,0x9d8b82,0x948e90,0xa7a3ad,0x746f74]),(rand()-.5)*1.45);
    }
  });

  const lightPools:number[]=[], tints:number[]=[];
  function pool(x:number,z:number,color:number,r:number,strength:number) {
    lightPools.push(x,z,r); rgb.setHex(color).multiplyScalar(strength);
    tints.push(rgb.r,rgb.g,rgb.b);
  }
  function lamp(x:number,z:number) {
    lampSites.push({x,z});
    put(trim,x,.105,z,.46,.21,.46,0x705042);
    put(lantern,x,.46,z,.32,.52,.32,0xffdf98);
    put(trim,x,.75,z,.46,.09,.46,0x59312c);
    put(trim,x,.83,z,.25,.09,.25,0x775036);
    for (const a of [-.16,.16])for(const b of [-.16,.16])put(trim,x+a,.46,z+b,.03,.56,.03,0x462322);
    bulb(x,.47,z+.21,amber,1.32);
    pool(x,z,amber,2.45,.39);
    obstacles.push({x,z,radius:.5});
  }
  for(const side of [-1,1]){
    for(const z of [3,10,17])lamp(spine(z)+side*(z>15?3.65:2.5),z);
    for(const z of [-15,-10,-4,2,8.6]) lamp((z<0?17.6:sidePath(z)+1.75)*side,z);
  }
  root.add(fairyGlobes(time,width,mobile,pool));
  for(const {x,z,radius} of globes)obstacles.push({x,z,radius:radius+.13});

  // Cupped petals with a pale throat, wider shoulders and a luminous edge.
  const petal = [[.47,-.37,.09],[.88,-.30,.27],[1,0,.33],[.88,.30,.27],[.47,.37,.09]];
  const flower = (x:number,y:number,z:number,col:number,r:number,upright=false)=>{
    const start=rand()*TAU;
    const tilt=upright?1.37:.23+rand()*.32;
    const ct=Math.cos(tilt),st=Math.sin(tilt);
    rgb.setHex(col);
    for(let i=0;i<5;i++){
      const a=start+i*TAU/5;
      const dx=Math.cos(a)*r, dz=Math.sin(a)*r;
      let prevX=0,prevY=0,prevZ=0,light=0;
      for(let j=0;j<petal.length;j++) {
        const [u,v,lift]=petal[j], depth=dz*u+dx*v;
        const px=x+dx*u-dz*v,py=y+lift*r*ct-depth*st,pz=z+lift*r*st+depth*ct;
        const tip=.24+lift*1.7;
        if(j){
          blades.push(x,y,z, prevX,prevY,prevZ, px,py,pz);
          greens.push(rgb.r+.42,rgb.g+.3,rgb.b+.15,
            rgb.r*light,rgb.g*light,rgb.b*light, rgb.r*tip,rgb.g*tip,rgb.b*tip);
        }
        prevX=px;prevY=py;prevZ=pz;light=tip;
      }
    }
    bulb(x,y+ct*r*.24,z+st*r*.24,cream,r*1.68);
  };
  // The heart arch hugs the western fork. Leave an opening to walk through it.
  for(const side of [-1,1]) {
    const curve=new THREE.CatmullRomCurve3([[.97,0],[1.51,1.28],[2.03,2.92],[1.32,3.74],[.61,3.68],[0,3.24]]
      .map(([offset,y])=>new V(-8.65+offset*side,y,7.2-offset*side*.42)));
    const path=curve.getPoints(32);
    for(let k=1;k<path.length;k++) rod(wood,path[k-1],path[k],.104,0x46512a);
    for(let i=0;i<330;i++){
      const at=curve.getPoint(rand()), angle=rand()*TAU;
      const x=at.x+Math.cos(angle)*.17,z=at.z+Math.sin(angle)*.17;
      const col=choose([cream,peach,0xff71cc,lilac]);
      if(i%6===0)flower(x,at.y,z+.105,col,.125,true);
      else bulb(x,at.y,z,col,.13+rand()*.26);
    }
    pool(-8.65+side*1.2,7.2,peach,2.3,.3);
    obstacles.push({x:-8.65+side*1.24,z:7.2-.52*side,radius:.48});
  }
  for(const [x,y,z,r] of [[9,3,6,.91],[12,4.8,4.2,.72],[7,2,7.1,.49],[-16,3.8,2,.76],[-17,3.3,-10,.56],[14,4,-12,.91],[1,3,21,.9]]){
    pendant(x,y,z,r,0xffce76);
    rod(wood,new V(x,0,z),new V(x,y-r*.45,z),.025,0xb88d66);
  }

  // Colour drifts among the flowers, with individually shaped petals by the path.
  for(let j=0;j<(mobile?1800:3350);j++){
    const x=(rand()-.5)*37, z=(rand()-.5)*39;
    if (nearGlobe(x,z,.74) || Math.hypot(x/13.25,(z+6)/7.4)<1 || (z>1 && (Math.abs(x-spine(z))<1.35 || Math.abs(Math.abs(x)-sidePath(z))<1.3))
      || (z<=1 && Math.abs(Math.abs(x)-(14.63+Math.sin(-z*.18)*1.27))<1.18))continue;
    const bright=.5+.5*Math.sin(x*1.34+Math.cos(z*1.71));
    const col=hues[Math.floor((1+Math.cos(.7*x-.51*z+Math.sin(x+z)+rand()*.9))*.499*hues.length)];
    const h=.13+rand()*.37;
    for(let b=0;b<4;b++)blade(x,.015,z,b*1.58+rand()*.7,.1+rand()*.19,h*(.32+rand()*.43),.032,0x285449);
    if(bright<.19)continue;
    if (z>2 && (z>10 || j%3===0)){
      rod(wood,new V(x,0,z),new V(x,h,z),.009,0x3f6f34);
      flower(x,h,z,col,.082+rand()*.086);
    }
    bulb(x,h,z,col,.25+bright*.36);
    if (j%5===0)pool(x,z,col,.36+rand()*.75,.16);
  }
  // A low ribbon of flowers defines the walking path even on the reduced mobile budget.
  for(const side of [-1,1]){
    for(let i=0;i<(mobile?85:145);i++){
      const z=3+rand()*16.7, x=spine(z)+side*(1.59+rand()*1.18);
      if(nearGlobe(x,z,.74) || Math.abs(Math.abs(x)-sidePath(z))<1.08)continue;
      const h=.17+rand()*.29, col=choose(z>12?[peach,lilac,ice,amber]:hues);
      for(let b=0;b<3;b++)blade(x,.015,z,b*2.09+rand()*.6,.12+rand()*.11,h*.58,.034,0x376548);
      rod(wood,new V(x,0,z),new V(x,h,z),.01,0x476139);
      flower(x,h,z,col,.09+rand()*.073);
    }
  }
  for(let i=0;i<(mobile?415:850);i++){
    const x=rand()*36-18,z=rand()*40-21;
    bulb(x,.19+rand()**2*6,z,choose([cream,amber,ice,peach]),.12+rand()*.27,1);
  }
  for(const group of groups) {
    const {name,geo,mat,matrices,colors}=group;
    const mesh=new THREE.InstancedMesh(geo,mat,matrices.length);
    mesh.name='starlight-'+name;
    matrices.forEach((m,i)=>{mesh.setMatrixAt(i,m);mesh.setColorAt(i,colors[i]);});
    (group===lantern || group===trim ? lampBodies : root).add(mesh);
  }
  const leavesGeo=new THREE.BufferGeometry();
  leavesGeo.setAttribute('position',new THREE.Float32BufferAttribute(blades,3));
  leavesGeo.setAttribute('color',new THREE.Float32BufferAttribute(greens,3));
  const greenery=new THREE.Mesh(leavesGeo,new THREE.MeshBasicMaterial({side:THREE.DoubleSide,vertexColors:true,toneMapped:false}));
  greenery.name="starlight-flowers-and-leaves";
  root.add(greenery);

  const poolGeometry=new THREE.InstancedBufferGeometry();
  poolGeometry.setAttribute("position",new THREE.Float32BufferAttribute([-1,0,-1,1,0,-1,-1,0,1,1,0,1],3));
  poolGeometry.setIndex([0,2,1,1,2,3]);
  poolGeometry.setAttribute("site",new THREE.InstancedBufferAttribute(new Float32Array(lightPools),3));
  poolGeometry.setAttribute("tint",new THREE.InstancedBufferAttribute(new Float32Array(tints),3));
  poolGeometry.instanceCount=lightPools.length/3;
  const cast=new THREE.Mesh(poolGeometry,new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false,
    vertexShader:`attribute vec3 site,tint; varying vec3 paint; varying vec2 uvp;
      void main(){paint=tint;uvp=position.xz;vec2 pos=site.xy+uvp*site.z;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(pos.x,.019,pos.y,1.);}`,
    fragmentShader:`varying vec3 paint;varying vec2 uvp;
      void main(){float a=max(0.,1.-length(uvp));gl_FragColor=vec4(paint,.64*a*a);
      #include <colorspace_fragment>
      }`
  }));
  cast.name="starlight-ground-pools";
  cast.frustumCulled=false;
  root.add(cast);
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(c,3));
  geometry.setAttribute('spark',new THREE.Float32BufferAttribute(params,3));
  const lights=new THREE.Points(geometry,new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false,vertexColors:true,
    uniforms:{time,viewportHeight:width},
    vertexShader:`uniform float time,viewportHeight; attribute vec3 spark; varying vec3 tint; varying float glow;
      void main(){
        float t=time*.85+spark.y; vec3 v=position+spark.z*vec3(.33*cos(t),.26*sin(t),.23*sin(t*.7));
        vec4 mv=modelViewMatrix*vec4(v,1.);
        float size=spark.x*viewportHeight*.53*projectionMatrix[1][1]/max(.5,-mv.z);
        gl_PointSize=clamp(size,2.4,55.);
        glow=(.83+.17*cos(t*1.6))*mix(1.,.52+.44*sin(t*2.3),spark.z)*smoothstep(.25,1.55,-mv.z);
        tint=color;
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`varying vec3 tint;varying float glow;
      void main(){
        float r=length(gl_PointCoord-.5)*2.;if(r>1.)discard;
        float core=1.-smoothstep(.012,.24,r);
        float a=core+pow(1.-r,3.)*.64;
        gl_FragColor=vec4(tint*(.92+core*.45)+.032*core,min(1.,a*glow));
        #include <colorspace_fragment>
      }`
  }));
  lights.name="starlight-festival-lights";
  lights.renderOrder=5;
  root.add(lights);
  return {root,obstacles,lampSites, hideLampBodies(){lampBodies.visible=false;}, resize(height:number){width.value=height;}, dispose(){
    root.removeFromParent();
    const mats=new Set<THREE.Material>();
    root.traverse(obj=>{
      if(obj instanceof THREE.InstancedMesh)obj.dispose();
      if(obj instanceof THREE.Mesh || obj instanceof THREE.Points){obj.geometry.dispose();mats.add(obj.material);}
    });
    mats.forEach(m=>m.dispose());
    root.clear();
  }};
}
