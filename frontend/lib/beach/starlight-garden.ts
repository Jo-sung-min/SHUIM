import * as THREE from "three";
import { captureScenePhoto } from "./photo";
import { BambooFestivalToys } from "./bamboo-festival-toys";
import type { BambooFestivalState } from "./net";
import type { BeachAvatar, BeachAvatarModels } from "./rigged-avatar";
import { buildStarlightLandscape } from "./starlight-landscape";
import { buildStarlightPond, bridgeHeight, inStarlightWater } from "./starlight-pond";
import { buildStarlightWillow } from "./starlight-willow";
import { buildStarlightWishes } from "./starlight-wishes";
import { attachStarlightLamps } from "./starlight-props";

type GardenSurface = {
  canvas: HTMLCanvasElement;
  renderer: THREE.WebGLRenderer;
  avatars: BeachAvatarModels;
  low: boolean;
};
type GardenEvents = {
  onError(): void;
  onNearTree(near: boolean): void;
  onFlight(active: boolean): void;
};
type Viewpoint = "entrance" | "tree";
export type StarlightEngine = ReturnType<typeof createStarlightGarden>;

const treeZ = -10;
export function createStarlightGarden({canvas, renderer, avatars, low}: GardenSurface, events: GardenEvents) {
  const mobile = low || matchMedia("(pointer:coarse)").matches || canvas.clientWidth < 650;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(53,1,.055,145);
  scene.background = new THREE.Color(0x0d1c36);
  scene.fog = new THREE.FogExp2(0x11213c,.008);
  const clock = {value:0};
  const landscape = buildStarlightLandscape(scene, clock, mobile);
  const pond = buildStarlightPond(scene, clock, mobile);
  const willow = buildStarlightWillow(scene, clock, mobile);
  const wishes = buildStarlightWishes(scene, mobile);
  const detachLamps = attachStarlightLamps(scene, landscape);
  willow.root.position.z = treeZ;
  willow.root.scale.y = .94;
  const floor = (x:number,z:number) => Math.abs(x)<=1.54 ? bridgeHeight(z) : 0;
  const canWalk = (x:number,z:number) => Math.hypot(x/20.6,(z+1)/22.75)<1 && !inStarlightWater(x,z)
    && Math.hypot(x,z-treeZ)>2.28
    && !landscape.obstacles.some(p=>(p.x-x)**2+(p.z-z)**2<p.radius*p.radius);
  const previousError = renderer.debug.onShaderError;
  const exposure = renderer.toneMappingExposure;
  renderer.toneMappingExposure = 1.1;
  const moon=new THREE.DirectionalLight(0xbccfff,1.4);
  moon.position.set(8,13,-12);
  const near=new THREE.PointLight(0xffbd79,24,10,2);
  near.position.set(0,3.6,1.4);
  const rim=new THREE.PointLight(0xffc782,14,6.4,2);
  scene.add(moon,near,rim,new THREE.HemisphereLight(0xc5d6ff,0x915a73,1.5));
  const shadow=new THREE.Mesh(new THREE.PlaneGeometry(1.4,1.15),new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`varying vec2 v;void main(){v=uv-.5; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 v;void main(){gl_FragColor=vec4(.015,.011,.034,.78*(1.-smoothstep(.0,.5,length(v))));}`,
  }));
  shadow.rotation.x=-Math.PI/2;
  scene.add(shadow);
  let actor: BeachAvatar | null = null;
  let disposed=false, first=false, failed=false, paused=false, nearTree=false;
  let flight: number | null = null;
  function endFlight() {
    if (flight === null) return;
    flight = null;
    events.onFlight(false);
  }
  let activePool: BeachAvatarModels | null = null;
  let loading: { pool: BeachAvatarModels } | null = null;
  function setAvatars(pool: BeachAvatarModels) {
    if (disposed || loading?.pool === pool) return;
    // Keep the current actor until the latest selection is ready. The forest owns the pools.
    if (activePool === pool) { loading = null; return; }
    const request = { pool };
    loading = request;
    void pool.load().then(() => {
      if (disposed || loading !== request) return;
      loading = null;
      const next = pool.create();
      if (!next) return;
      actor?.dispose();
      actor = next;
      activePool = pool;
      scene.add(next.root);
    });
  }
  setAvatars(avatars);
  const keySet=new Set<string>();
  const player={x:0,z:0,yaw:0};
  let yaw=0, pitch=0, stickX=0, stickY=0;
  let toys: BambooFestivalToys | undefined;
  let festival: BambooFestivalState | undefined;
  let festivalPid = "", festivalOffset = 0;
  const grip = new THREE.Vector3();
  function setFestival(state: BambooFestivalState | undefined, serverTime: number, pid: string) {
    if (disposed) return;
    festival = state;
    festivalPid = pid;
    festivalOffset = serverTime - performance.now();
    if (!state?.held && !state?.flight) return;
    toys ??= new BambooFestivalToys(scene, floor);
    // The room only knows the forest coordinates. Launch from the local garden pose.
    if (state.flight) toys.launch({
      ...state.flight, ...player, yaw: first ? yaw : player.yaw, y: floor(player.x, player.z) + .85,
    }, serverTime);
  }
  function drawFestival(now: number, y: number) {
    if (!toys) return;
    const serverTime = now + festivalOffset;
    toys.beginFrame(clock.value);
    const airborne = festival?.held === "propeller" && festival.flight
      && serverTime < festival.flight.startedAt + festival.flight.durationMs;
    if (festival?.held && !airborne && flight === null) {
      if (!first && !actor?.getSparklerGrip(grip)) {
        grip.set(player.x + Math.cos(player.yaw)*.24, y + .78, player.z - Math.sin(player.yaw)*.24);
      }
      toys.hold(festival.held, grip, player.yaw, festivalPid, first ? camera : undefined, festival.balloonHue ?? undefined);
    }
    toys.endFrame(serverTime);
  }
  let drag:{id:number;x:number;y:number}|null=null;
  function release(){
    keySet.clear(); stickX=stickY=0; drag=null;
  }
  function jump(view:Viewpoint) {
    release();
    endFlight();
    const point = view==="tree" ? {x:0,z:-6.95,yaw:0,pitch:.092}
      : {x:-1.76,z:16.4,yaw:-.067,pitch:.012};
    yaw=player.yaw=point.yaw;pitch=point.pitch;player.x=point.x;player.z=point.z;
  }
  jump("entrance");
  function resize() {
    const w=Math.max(1,canvas.clientWidth),h=Math.max(1,canvas.clientHeight);
    camera.aspect=w/h;
    camera.fov=THREE.MathUtils.clamp(53/Math.pow(camera.aspect/1.46,.29),48,83);
    camera.updateProjectionMatrix();
    renderer.setDrawingBufferSize(w,h,Math.min(devicePixelRatio||1,mobile?1.35:1.7,Math.sqrt((mobile?1250000:2400000)/w/h)));
    landscape.resize(canvas.height);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  const controller = new AbortController();
  const options = {signal:controller.signal};
  window.addEventListener("keydown",e=>{
    const target = e.target as HTMLElement | null;
    if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
    if(paused || e.isComposing || e.ctrlKey||e.metaKey||e.altKey||!["KeyW","KeyS","KeyD","KeyA","ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.code))return;
    endFlight(); keySet.add(e.code);e.preventDefault();
  },options);
  window.addEventListener("keyup",e=>keySet.delete(e.code),options);
  window.addEventListener("blur",release,options);
  document.addEventListener("visibilitychange",release,options);
  canvas.addEventListener("pointerdown",e=>{
    if(paused || drag || e.button!==0)return;
    endFlight();
    canvas.setPointerCapture(e.pointerId);
    drag={x:e.clientX,y:e.clientY,id:e.pointerId};
  },options);
  canvas.addEventListener("pointermove",e=>{
    if(e.pointerId!==drag?.id)return;
    const k=e.pointerType==="mouse" ? .0042 : .0072;
    yaw-=(e.clientX-drag.x)*k;
    pitch=THREE.MathUtils.clamp(pitch-(e.clientY-drag.y)*k*.75,-.8,1.15);
    drag.x=e.clientX;drag.y=e.clientY;
  },options);
  canvas.addEventListener("lostpointercapture",e=>{if(drag?.id===e.pointerId)drag=null;},options);
  function fail(){if(!failed && !disposed){failed=true;events.onError();}}
  canvas.addEventListener("webglcontextlost",fail,options);
  renderer.debug.onShaderError=fail;
  const held=(letter:string,arrow:string)=>Number(keySet.has(letter)||keySet.has(arrow));
  const returnEye = new THREE.Vector3(), returnAngle = new THREE.Euler(0,0,0,"YXZ");
  const returnRotation = new THREE.Quaternion();
  let last=0;
  function draw(now:number) {
    if(disposed||failed)return;
    if(document.hidden || (mobile && now-last<30))return;
    const dt=Math.min(.065,(now-last)/1000);
    last=now;clock.value+=dt;
    const forward=stickY+held("KeyW","ArrowUp")-held("KeyS","ArrowDown");
    const right=stickX+held("KeyD","ArrowRight")-held("KeyA","ArrowLeft");
    const k=dt*4.3/Math.max(1,Math.hypot(forward,right)), sin=Math.sin(yaw),cos=Math.cos(yaw);
    const px=player.x,pz=player.z;
    const x=px+(right*cos-forward*sin)*k, z=pz-(forward*cos+right*sin)*k;
    if(canWalk(x,pz))player.x=x;
    if(canWalk(player.x,z))player.z=z;
    const moving=player.x!==px||player.z!==pz;
    if(moving) {
      const delta=Math.atan2(px-player.x,pz-player.z)-player.yaw;
      player.yaw+=Math.atan2(Math.sin(delta),Math.cos(delta))*Math.min(1,dt*14);
    }
    const y = floor(player.x, player.z);
    const inReach = player.z >= treeZ && Math.hypot(player.x,player.z-treeZ) <= (nearTree ? 4 : 3.75);
    if (inReach !== nearTree) { nearTree=inReach; events.onNearTree(inReach); }
    wishes.update(dt);
    if (flight !== null && !wishes.target) endFlight();
    const lantern = wishes.target;
    const reach = first ? 0 : 7.15*Math.cos(pitch);
    const eye = first ? 1.53 : Math.max(1.1, 2.75-Math.sin(pitch)*3.6);
    returnEye.set(player.x+sin*reach,y+eye,player.z+cos*reach);
    returnRotation.setFromEuler(returnAngle.set(pitch,yaw,0));
    if (flight !== null && lantern) {
      flight += dt;
      // Read the ink at eye level first, then let the lantern sail above the canopy.
      const reveal = THREE.MathUtils.smoothstep(flight,2.25,8.4);
      const wide = THREE.MathUtils.smoothstep(flight,7,14);
      const halfView = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
      const close = Math.max(1.72, .86 / halfView, .69 / (halfView * camera.aspect)) + .30;
      camera.position.set(lantern.x - 2.8*reveal, THREE.MathUtils.lerp(lantern.y+.08,2.7+wide*2,reveal),
        lantern.z + close + 7*reveal + 4*wide);
      camera.lookAt(lantern.x - .8*reveal,lantern.y - 3.5*wide,lantern.z);
      const settle = THREE.MathUtils.smoothstep(flight,14.55,16.98);
      camera.position.lerp(returnEye, settle);
      camera.quaternion.slerp(returnRotation, settle);
    } else {
      camera.position.copy(returnEye);
      camera.quaternion.copy(returnRotation);
    }
    const visible = flight===null ? !first : flight>3.6 && (!first || flight<15.85);
    actor?.update(dt,{...player,y,moving,visible});
    drawFestival(now, y);
    shadow.visible=visible && !!actor;
    shadow.position.set(player.x,y+.11,player.z);
    rim.position.set(player.x+.8,y+2.8,player.z-1.3);
    try { renderer.render(scene,camera); } catch { fail(); }
  }
  return {
    draw,
    jump,
    setAvatars,
    setFestival,
    setView(view: "first" | "third") {
      if (disposed || first === (view === "first")) return;
      first = view === "first";
      endFlight();
    },
    async capturePhoto(): Promise<Blob> {
      if (disposed || failed || !last || renderer.getContext().isContextLost()) {
        throw new Error("화면이 다시 준비되면 사진을 찍어 주세요.");
      }
      return captureScenePhoto(renderer, scene, camera);
    },
    move(x:number,y:number) {
      if (paused) return;
      if (x || y) endFlight();
      stickX=x; stickY=y;
    },
    setPaused(value:boolean){paused=value;release();},
    releaseWish(text:string){
      if(!nearTree || !text.trim() || disposed || flight!==null) return;
      release();
      wishes.release(text, {...player,y:floor(player.x,player.z)}, 0);
      flight=0;
      events.onFlight(true);
    },
    endFlight,
    dispose(){
      if(disposed)return;
      disposed=true;
      controller.abort();observer.disconnect();
      renderer.debug.onShaderError=previousError;
      renderer.toneMappingExposure=exposure;
      toys?.dispose();actor?.dispose();shadow.geometry.dispose();shadow.material.dispose();
      wishes.dispose();detachLamps();willow.dispose();pond.dispose();landscape.dispose();scene.clear();
    },
  };
}
