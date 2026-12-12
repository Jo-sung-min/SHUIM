import * as THREE from "three";

const SOUTH = 1.6, NORTH = -7, SPAN = SOUTH - NORTH, RISE = .83, RAIL = 1.54;
const RX = 13, RZ = 7.2, POND_Z = -6, WATER_Y = -.035;
const ISLAND_Z = -10, ISLAND_R = 3.4;

/** Shared by the planks and the walking surface. Heights are in garden coordinates. */
export function bridgeHeight(z: number) {
  if (z <= NORTH || z >= SOUTH) return 0;
  const u = (z - NORTH) / SPAN;
  return 4 * RISE * u * (1 - u);
}

/** Leave a little room for the walker's feet beside the rocks and handrails.
 * At the northern tip the island touches the far shore; only the bridge is an entrance. */
export function inStarlightWater(x: number, z: number) {
  if (z >= NORTH - .22 && z <= SOUTH && Math.abs(x) <= RAIL - .2) return false;
  if (Math.hypot(x, z - ISLAND_Z) <= ISLAND_R - .26) return false;
  return (x / (RX + .28)) ** 2 + ((z - POND_Z) / (RZ + .28)) ** 2 < 1;
}

// A single surface pass. Instead of a second camera, trace the reflected
// sightline through the willow, bridge lanterns and the far elliptical bank.
function pondMaterial(time: { value: number }) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: time },
    vertexShader: `
      varying vec3 vSurface;
      void main() {
        vSurface = (modelMatrix * vec4(position,1.)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(vSurface,1.);
      }`,
    fragmentShader: `
      varying vec3 vSurface;
      uniform float uTime;
      const vec3 gold = vec3(1.,.46,.115);
      const vec2 radii = vec2(${RX.toFixed(1)}, ${RZ});
      float glow(float dx) { return 1. / (1. + dx*dx); }
      float deck(float z) {
        float t = clamp((z - (${NORTH.toFixed(1)})) / ${SPAN}, 0., 1.);
        return ${4*RISE} * t * (1. - t);
      }
      void main() {
        vec2 p = vSurface.xz;
        vec2 ray = p - cameraPosition.xz;
        float distanceXZ = max(.001, length(ray));
        vec2 dir = ray / distanceXZ;
        vec2 side = vec2(-dir.y, dir.x);
        float slope = max(.02, cameraPosition.y - vSurface.y) / distanceXZ;
        float fresnel = .24 + .76 / (1. + 4.5 * slope);
        float t = uTime;
        // Long, low ripples interrupt otherwise vertical shafts of light.
        float fine = 1. - smoothstep(.04, .3, length(fwidth(p)));
        float ripple = .53 * sin(dot(p,vec2(4.,14.)) + t * 1.36 + sin(p.x*3. - t))
                     + .31 * sin(dot(p,vec2(-2.,23.)) - t*1.75)
                     + fine * .16 * sin(dot(p,vec2(7.,47.)) + t*2.25);
        float drift = sin(1.65*p.x + .9*p.y - t*.53);
        float shift = (.4 * ripple + .09 * drift) * fresnel;
        float streak = .32 + 1.04 * smoothstep(-.42,.64,ripple);
        // Solve for the bank in the reflected direction, so the colors travel
        // naturally when seen from the bridge or from either bank.
        vec2 q = (p - vec2(0.,${POND_Z.toFixed(1)})) / radii;
        vec2 d = dir / radii;
        float a = max(.0001,dot(d,d)), b = dot(q,d);
        float farEdge = (sqrt(max(0.,b*b + a*(1.-dot(q,q)))) - b) / a;
        vec2 bank = p + dir*farEdge + side*shift;
        float azimuth = dot(bank,vec2(1.6,.87));
        float lights = glow(5.7 * sin(azimuth + .86*sin(azimuth*.7)));
        vec3 bankLight = mix(vec3(.09,.53,.7), vec3(.96,.42,.19), .5+.5*sin(azimuth*.39));
        vec3 col = vec3(.006,.018,.04) + vec3(.015,.025,.061) * (1. + ripple);
        col += bankLight * lights * (.035 + .72 * glow(farEdge*slope*1.2)) * streak;
        // Pink drooping strands and a gold trunk. Height is measured on the
        // vertical plane through the trunk perpendicular to the viewing ray.
        vec2 delta = vec2(0.,${ISLAND_Z.toFixed(1)}) - p;
        float along = dot(delta,dir);
        float h = max(0.,along*slope + .44*ripple);
        float x = dot(delta,side) + shift*1.6;
        float canopy = smoothstep(-6.,1.,along) * (1. - smoothstep(8.,12.8,abs(x)))
                     * (1. - smoothstep(10.,14.5,h));
        float fringe = .5 + .5*sin(x*2.1 + .22*h + 1.7*sin(x*.73));
        float threads = glow(3.3*sin(x*8.1+.13*h+fringe*2.));
        vec3 blossom = mix(vec3(.28,.18,.64), vec3(.98,.28,.53), fringe);
        col += canopy * streak * blossom * (.12 + .44*threads) * (.5+.5*smoothstep(.2,3.,h));
        col += canopy * gold * streak * (1.55*glow(x*1.35) + .27*glow(x*.31));
        // Reflections of the paired lanterns. A broad second lobe smears
        // their silhouettes vertically in the disturbed water.
        vec2 lamp = p + ray * ((1.2 + deck(p.y)) / max(.1,cameraPosition.y-vSurface.y));
        float edge = abs(lamp.x + shift) - ${RAIL};
        float band = 1. - smoothstep(4.3,5.8,abs(lamp.y+2.7));
        float lantern = glow(2.8 * sin((lamp.y + 7. + ripple*.4) * 1.4612));
        col += gold * band * streak * (.15*glow(edge*1.5) + 1.65*glow(edge*5.)*lantern);
        float shadow = (1. - smoothstep(1.25,1.98,abs(p.x))) * (1. - smoothstep(4.1,4.7,abs(p.y+2.7)));
        col *= (1.-.68*shadow) * (.38+.62*fresnel);
        col += vec3(.11,.18,.24) * fine * smoothstep(.73,.98,ripple) * fresnel;
        gl_FragColor = vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

type Part = { matrix: THREE.Matrix4; color: number };
type Halo = { x: number; y: number; z: number; width: number; tint: number };

export function buildStarlightPond(parent: THREE.Object3D, time: { value: number }, mobile: boolean) {
  const root = new THREE.Group();
  root.name = "starlight-pond";
  parent.add(root);
  const meshes: THREE.Mesh<THREE.BufferGeometry, THREE.Material>[] = [];
  function add(name: string, mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>) {
    mesh.name = name;
    root.add(mesh);
    meshes.push(mesh);
  }
  const water = new THREE.Mesh(new THREE.CircleGeometry(1, 128), pondMaterial(time));
  water.rotation.x = -Math.PI / 2;
  water.scale.set(RX, RZ, 1);
  water.position.set(0, WATER_Y, POND_Z);
  add("starlight-water", water);
  const island = new THREE.Mesh(new THREE.CylinderGeometry(ISLAND_R, ISLAND_R+.08, .3, 64),
    new THREE.MeshStandardMaterial({ color: 0x43422b, roughness: .94 }));
  island.position.set(0, -.15, ISLAND_Z);
  add("willow-island", island);

  let seed = 102451;
  const rand = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
  const timber: Part[] = [], gold: Part[] = [], rock: Part[] = [], leaves: Part[] = [], petals: Part[] = [];
  const halos: Halo[] = [];
  const item = new THREE.Object3D();
  function part(list: Part[], x: number, y: number, z: number, sx: number, sy: number, sz: number,
    color: number, pitch = 0, yaw = 0, roll = 0) {
    item.position.set(x, y, z);
    item.rotation.set(pitch, yaw, roll, "YXZ");
    item.scale.set(sx, sy, sz);
    item.updateMatrix();
    list.push({ matrix: item.matrix.clone(), color });
  }
  function batch(name: string, list: Part[], geometry: THREE.BufferGeometry, material: THREE.Material) {
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    const tint = new THREE.Color();
    list.forEach(({ matrix, color }, i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, tint.setHex(color));
    });
    mesh.computeBoundingSphere();
    add(name, mesh);
  }

  // Tangent-aligned boards and curved rails use the very same arc as the player.
  const count = 32;
  for (let i = 0; i < count; i++) {
    const z0 = NORTH + i*SPAN/count, z1 = NORTH + (i+1)*SPAN/count;
    const y0 = bridgeHeight(z0), y1 = bridgeHeight(z1);
    const length = Math.hypot(z1-z0,y1-y0), pitch = Math.atan2(y0-y1,z1-z0);
    const y = (y0+y1)*.5, z = (z0+z1)*.5;
    part(timber, 0,y-.066,z, 3.32,.13,length-.004, [0xa06340,0x965e41,0x875237,0x965839][Math.floor(rand()*4)], pitch);
    for (const side of [-1,1]) {
      const x = RAIL*side;
      part(timber, x,y-.19,z, .28,.29,length+.012, 0x522e24, pitch);
      part(timber, x,y+.35,z, .072,.084,length+.005, 0x8d5230, pitch);
      part(timber, x,y+.79,z, .14,.1,length+.012, 0x973f23, pitch);
      part(gold, x,y+.75,z, .146,.02,length+.005, 0xffbc63, pitch);
      part(gold, x,y-.015,z, .3,.028,length+.005, 0xffd483, pitch);
    }
  }
  const walnut = 0x613724;
  for (let i = 0; i <= 8; i++) {
    const z = NORTH + SPAN*i/8, y = bridgeHeight(z);
    for (const side of [-1,1]) {
      const x = RAIL*side;
      part(timber, x,y+.375,z,.145,.95,.145,walnut);
      part(timber, x,y+.86,z,.204,.055,.204,0xb87d3c);
      if (i % 2) continue;
      part(timber, x,y+.94,z,.32,.11,.32,walnut);
      part(gold, x,y+1.16,z,.227,.34,.227,0xffe4a1);
      for (const dx of [-.111,.111]) for (const dz of [-.111,.111]) {
        part(timber, x+dx,y+1.16,z+dz,.018,.35,.018,0x6a4021);
      }
      part(timber, x,y+1.35,z,.36,.053,.36,walnut);
      part(timber, x,y+1.394,z,.23,.042,.23,0x986032);
      part(gold, x,y+1.43,z,.068,.044,.068,0xffc36a);
      halos.push({ x, y:y+1.16, z, width:1.85, tint:0xffaa52 });
    }
  }
  // Warm pools of reflected lantern light without adding ten dynamic lights.
  const cedar = new THREE.MeshStandardMaterial({ roughness: .64 });
  cedar.onBeforeCompile = program => {
    program.vertexShader = "varying vec3 vDeck;\n" + program.vertexShader.replace("#include <project_vertex>",
      "#include <project_vertex>\nvDeck=(instanceMatrix*vec4(transformed,1.)).xyz;");
    program.fragmentShader = "varying vec3 vDeck;\n" + program.fragmentShader.replace("#include <opaque_fragment>", `
      float grain = sin(vDeck.z*98. + vDeck.y*37. + sin(vDeck.x*5.) + sin(vDeck.z*63.));
      vec2 lampDelta = vec2(abs(vDeck.x)-1.54, mod(vDeck.z+8.075,2.15)-1.075);
      float warmth = 1.0 / (1. + 3.*dot(lampDelta,lampDelta));
      outgoingLight *= 1. + .1*grain;
      outgoingLight += diffuseColor.rgb*vec3(1.,.66,.36)*(.28+1.7*warmth);
      #include <opaque_fragment>`);
  };
  batch("arched-cedar-bridge", timber, new THREE.BoxGeometry(), cedar);
  batch("lantern-paper-and-inlay", gold, new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ toneMapped:false }));

  // Two broken rings of river stones, with gaps for the path. The upper edges
  // are greened by moss and flowers; lilies float just inside the outer bank.
  const colors = [0xffc7e6,0xf598ff,0xaceaff,0xffe7ab];
  function bloom(x: number, y: number, z: number, size: number, tint: number) {
    const n = mobile ? 5 : 7;
    for (let k = 0; k < n; k++) {
      const a = k*2*Math.PI/n;
      part(petals, x+Math.sin(a)*size*.53,y,z+Math.cos(a)*size*.53,
        size*.37,size*.18,size*.78,tint,-.48,a);
    }
    part(petals,x,y+.18*size,z,size*.42,size*.44,size*.42,0xffedac);
    halos.push({ x, y:y+.025, z, width:size*5.7, tint });
  }
  for (const inner of [false,true]) {
    const n = inner ? 47 : 140;
    for (let i = 0; i < n; i++) {
      const a = (i+.32*rand())*Math.PI*2/n, c = Math.cos(a), s = Math.sin(a);
      const x = c * (inner ? ISLAND_R : RX), z = (inner ? ISLAND_Z : POND_Z) + s*(inner ? ISLAND_R : RZ);
      if (Math.abs(x)<1.96 && s>.1) continue;
      const size = .24+.31*rand();
      part(rock,x,-.028,z,size,.12+rand()*.21,.22+rand()*.16,
        [0x535166,0x666171,0x4d5463,0x666979][i%4],(rand()-.5)*.38,-a+rand(),(rand()-.5)*.4);
      const offset = inner ? -.38 : .37;
      const bx = x+c*offset, bz = z+s*offset;
      if (rand()>.42 || inner) {
        part(leaves,bx,.073,bz,size*.86,.16+rand()*.135,size*.85, i%2 ? 0x39583b : 0x315040);
        if (i%3===1) bloom(bx,.345,bz,.08+rand()*.045,colors[i%4]);
      }
      if (!inner && i%7===1 && Math.abs(x)>3) {
        const gap = .8+rand()*1.52, lx = x-c*gap, lz = z-s*gap;
        if (Math.hypot(lx,lz-ISLAND_Z) < 4.05) continue;
        for (let k = 0; k < 3; k++) {
          part(leaves,lx+Math.cos(2.1*k)*.15,WATER_Y+.009+k*.004,lz+Math.sin(2.1*k)*.15,
            .265,.016,.21,0x307868,0,rand()*2);
        }
        bloom(lx,.042,lz,.17+rand()*.052,colors[i%4]);
      }
    }
  }
  batch("pond-rocks",rock,new THREE.DodecahedronGeometry(1),new THREE.MeshStandardMaterial({ roughness:.72,flatShading:true }));
  batch("moss-and-lily-pads",leaves,new THREE.IcosahedronGeometry(1),new THREE.MeshLambertMaterial());
  batch("floating-lotus",petals,new THREE.OctahedronGeometry(1),new THREE.MeshBasicMaterial({ toneMapped:false }));

  // Camera-facing additive glows all share a single instanced draw.
  const glows = new THREE.InstancedMesh(new THREE.PlaneGeometry(), new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, blending:THREE.AdditiveBlending, toneMapped:false,
    uniforms:{ uTime:time },
    vertexShader:`
      varying vec2 vUV;
      varying vec3 vTint;
      varying float vStrength;
      uniform float uTime;
      void main(){
        vec4 pos = modelViewMatrix * instanceMatrix[3];
        float size = instanceMatrix[0].x;
        vUV=uv*2.-1.;
        vTint=instanceColor;
        vStrength = smoothstep(.48,1.7,-pos.z) * (.89+.09*sin(1.75*uTime + instanceMatrix[3].z));
        pos.xy += position.xy * size;
        pos.z += size*.1;
        gl_Position=projectionMatrix*pos;
      }`,
    fragmentShader:`
      varying vec2 vUV;
      varying vec3 vTint;
      varying float vStrength;
      void main(){
        float r2=dot(vUV,vUV);
        float alpha=(.63*exp(-25.*r2)+.22*exp(-4.7*r2))*(1.-smoothstep(.57,1.,r2));
        gl_FragColor=vec4(vTint,vStrength*alpha);
        #include <colorspace_fragment>
      }`,
  }), halos.length);
  halos.forEach(({x,y,z,width,tint}, i) => {
    glows.setMatrixAt(i, new THREE.Matrix4().makeScale(width,width,width).setPosition(x,y,z));
    glows.setColorAt(i,new THREE.Color(tint));
  });
  glows.renderOrder = 3;
  add("pond-halos",glows);

  return { root, dispose() {
    root.removeFromParent();
    for (const mesh of meshes) {
      if (mesh instanceof THREE.InstancedMesh) mesh.dispose();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    meshes.length = 0;
    root.clear();
  } };
}
