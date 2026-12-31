// The moving lanes of choices 3 and 4. Metres and seconds; the aircraft's nose wheel is the origin, x points to its nose, z to the right.
const { THREE } = MockThree;
const SUN = new THREE.Vector3(0.192, 0.669, 0.718);
const GROUND = new THREE.Color("#8f938f");
const SHADE = new THREE.Color("#545b63");
const BUMPER = 5.47;
const TUG_MIDDLE = BUMPER + 2.25;
const PUSH_SPEED = 1.39;
const PUSH_ACCELERATION = 0.25;

const clamp01 = (v) => Math.min(1, Math.max(0, v));

/** Metres pushed after s seconds, picking up speed to 2.7 kt. */
function pushed(s) {
  if (s <= 0) return 0;
  const ramp = PUSH_SPEED / PUSH_ACCELERATION;
  return s < ramp ? (PUSH_ACCELERATION * s * s) / 2 : (PUSH_SPEED * ramp) / 2 + PUSH_SPEED * (s - ramp);
}

/** A body and its flat shadow, both fading together. */
function actor(scene, parts) {
  const body = new THREE.Group();
  const shadow = new THREE.Group();
  shadow.matrixAutoUpdate = false;
  const shade = new THREE.MeshBasicMaterial({ color: SHADE, depthWrite: false });
  const materials = [];
  for (const part of parts) {
    const copy = part.clone();
    copy.traverse((o) => {
      if (!o.isMesh) return;
      o.material = o.material.clone();
      o.renderOrder = 10;
      materials.push(o.material);
    });
    body.add(copy);
    const flat = part.clone();
    flat.traverse((o) => {
      if (!o.isMesh) return;
      o.material = shade;
      o.renderOrder = 5;
    });
    shadow.add(flat);
  }
  scene.add(body, shadow);
  const flatten = new THREE.Matrix4().set(1, -SUN.x / SUN.y, 0, 0, 0, 0, 0, 0.03, 0, -SUN.z / SUN.y, 1, 0, 0, 0, 0, 1);
  return {
    /** Puts the actor at x, z, turned by yaw radians to the left, at an opacity of 0 to 1. */
    place(x, z, yaw, opacity = 1) {
      body.visible = shadow.visible = opacity > 0;
      body.position.set(x, 0, z);
      body.rotation.y = yaw;
      body.updateMatrixWorld(true);
      shadow.matrix.multiplyMatrices(flatten, body.matrixWorld);
      shadow.matrixWorldNeedsUpdate = true;
      shade.color.lerpColors(GROUND, SHADE, opacity);
      for (const m of materials) {
        m.transparent = opacity < 1;
        m.opacity = opacity;
      }
    },
  };
}

function flat(scene, x0, x1, z0, z1, color, order) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), new THREE.MeshBasicMaterial({ color, depthWrite: false }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2);
  mesh.renderOrder = order;
  scene.add(mesh);
}

/** Light, ground and a camera 600 m off and 60 m up, zoomed in until `width` metres fill the lane. */
function stage(ctx, middle, width) {
  const { scene, camera, model } = ctx;
  scene.remove(model);
  for (const o of [...scene.children]) if (o.isLight) scene.remove(o);
  scene.add(new THREE.HemisphereLight("#dfe9f5", "#8b8f8c", 1.5));
  const sun = new THREE.DirectionalLight("#fff3e2", 2.1);
  sun.position.copy(SUN).multiplyScalar(100);
  scene.add(sun);
  flat(scene, -900, 900, -900, 900, GROUND, 0);
  for (let i = -20; i <= 20; i++) {
    flat(scene, i * 7.5 - 0.06, i * 7.5 + 0.06, -200, 200, "#868a87", 1);
    flat(scene, -200, 200, i * 7.5 - 0.06, i * 7.5 + 0.06, "#868a87", 1);
  }
  const side = (-55 * Math.PI) / 180;
  const reach = Math.sqrt(600 ** 2 - 60 ** 2);
  camera.position.set(middle[0] + reach * Math.cos(side), 60, middle[1] - reach * Math.sin(side));
  camera.near = 300;
  camera.far = 1200;
  camera.fov = (2 * Math.atan((width * 9) / 16 / 2 / 600) * 180) / Math.PI;
  camera.lookAt(middle[0], 5, middle[1]);
  camera.updateProjectionMatrix();
  const get = (name) => model.getObjectByName(name);
  return { aircraft: () => actor(scene, [get("aircraft")]), rig: () => actor(scene, [get("tug"), get("bar")]) };
}

const STANDS = [0, -42];
const PUSH_AT = 3;
const REALTRAFFIC_AT = 16;
const ARRIVE_LOOP = 40;

/** Seconds since the push began, and the seconds the feed needs to show it. */
function arriveClock(t) {
  return t < REALTRAFFIC_AT
    ? { feed: "vNAS", since: t - PUSH_AT, delay: 2 }
    : { feed: "RealTraffic", since: t - REALTRAFFIC_AT - PUSH_AT, delay: 10 };
}

function arriveLane(label, caption, worst, fadeOf) {
  return {
    label, caption, worst,
    setup(ctx) {
      const make = stage(ctx, [-10, -3], 84);
      for (const z of STANDS) flat(ctx.scene, -60, 9, z - 0.15, z + 0.15, "#d2aa36", 2);
      flat(ctx.scene, 17, 26, -200, 200, "#6f7371", 2);
      ctx.planes = STANDS.map(() => make.aircraft());
      ctx.rigs = STANDS.map(() => make.rig());
    },
    update(ctx, t) {
      const { since, delay } = arriveClock(t);
      STANDS.forEach((z, i) => {
        const x = i === 0 ? -pushed(since) : 0;
        ctx.planes[i].place(x, z, 0);
        ctx.rigs[i].place(x, z, 0, fadeOf(i === 0, since - delay));
      });
    },
  };
}

const STOP_AT = 3;
const TAXI_AT = 57;
const LEAVE_LOOP = 65;
const TURN_RADIUS = 7.7;

/** The tug's drive after the stop: 25 s hitched, 6 m straight back in 6 s, a quarter turn back, 30 m across to the stand side. */
function driveOff(s) {
  const straight = 6 * clamp01((s - 25) / 6);
  const turn = (Math.PI / 2) * clamp01((s - 31) / 7);
  const run = clamp01((s - 38) / 13);
  const across = 30 * run * run * (1.6 - 0.6 * run);
  const x = TUG_MIDDLE + straight + TURN_RADIUS * Math.sin(turn);
  const z = TURN_RADIUS * (1 - Math.cos(turn)) - across;
  return { x: x - TUG_MIDDLE * Math.cos(turn), z: z - TUG_MIDDLE * Math.sin(turn), yaw: -turn, opacity: 1 - clamp01((s - 49.5) / 1.5) };
}

function leaveLane(label, caption, worst, tugAt) {
  return {
    label, caption, worst,
    setup(ctx) {
      const make = stage(ctx, [1, -4], 78);
      flat(ctx.scene, -200, 200, -0.15, 0.15, "#d2aa36", 2);
      for (const x of [-19, 23, 65]) flat(ctx.scene, x - 0.15, x + 0.15, -75, 0, "#d2aa36", 2);
      ctx.plane = make.aircraft();
      ctx.rig = make.rig();
      for (const x of [-19, 65]) make.aircraft().place(x, -66, Math.PI / 2);
    },
    update(ctx, t) {
      const left = Math.max(0, STOP_AT - t);
      const taxi = Math.max(0, t - TAXI_AT);
      const x = 0.23 * left * left + 0.3 * taxi * taxi;
      ctx.plane.place(x, 0, 0);
      const tug = tugAt(t - STOP_AT, x, taxi);
      ctx.rig.place(tug.x, tug.z, tug.yaw, tug.opacity);
    },
  };
}

/** Draws one set of lanes inside a section, its clock line first. */
function show(sectionId, duration, lanes, clockText) {
  const line = document.createElement("p");
  line.className = "clock";
  const [first] = lanes;
  const update = first.update;
  first.update = (ctx, t) => {
    update(ctx, t);
    line.textContent = clockText(t);
  };
  MockThree.lanes({ duration, lanes });
  const grid = document.body.lastElementChild;
  const bar = grid.previousElementSibling;
  document.getElementById(sectionId).append(line, bar, grid);
  grid.querySelectorAll(".mt-lane").forEach((el, i) => {
    el.dataset.lane = sectionId.slice(1) + "ABC"[i];
    const worst = document.createElement("p");
    worst.className = "worst";
    worst.textContent = lanes[i].worst;
    el.querySelector("p").after(worst);
  });
}

show("s3", ARRIVE_LOOP, [
  arriveLane("A. Fades in", "After 2 s on vNAS, 10 on RealTraffic.", "Slides alone for 10 s.", (mine, s) => (mine ? clamp01(s) : 0)),
  arriveLane("B. Waits at every gate", "Always hitched.", "60 tugs, three times the cost.", () => 1),
  arriveLane("C. Pops in", "Same times, no fade.", "In plain sight.", (mine, s) => (mine && s >= 0 ? 1 : 0)),
], (t) => {
  const { feed, since } = arriveClock(t);
  return feed + (since < 0 ? ": parked" : ": pushed for " + Math.floor(since) + " s");
});

show("s4", LEAVE_LOOP, [
  leaveLane("A. Drives off", "Waits 25 s, drives 30 m, fades: 50 s.", "Drives through parked neighbours.", (s, x) => (s < 25 ? { x, z: 0, yaw: 0, opacity: 1 } : driveOff(s))),
  leaveLane("B. Fades in place", "10 s after the stop.", "Dissolves after every push.", (s, x) => ({ x, z: 0, yaw: 0, opacity: 1 - clamp01(s - 10) })),
  leaveLane("C. Stays until taxi", "Fades as the aircraft moves.", "Stands ten minutes, then driven through.", (s, x, taxi) => ({ x: 0.23 * Math.max(0, -s) ** 2, z: 0, yaw: 0, opacity: 1 - clamp01((taxi - Math.sqrt(1 / 0.3)) / 0.5) })),
], (t) => (t < STOP_AT ? "Still pushing" : t < TAXI_AT ? Math.floor(t - STOP_AT) + " s after the stop" : "Taxiing"));
