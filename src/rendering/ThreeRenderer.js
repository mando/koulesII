import * as THREE from "three";
import { WORLD, PILOT_COLORS, LETTER_COLORS, OBJECT_RADII, HOLE_TYPES } from "../game/GameEngine.js";
import { WORLD_SCALE } from "../game/world.js";
import { SHIP_OUTLINE, SHIP_BEVEL_SIZE, SHIP_BOUNDING_RADIUS } from "../game/collisions.js";
import { ParticleField } from "./ParticleField.js";
import { Background } from "./Background.js";

function disposeObject(root) {
  root.traverse((object) => {
    object.geometry?.dispose();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    materials.filter(Boolean).forEach((material) => {
      material.map?.dispose();
      material.dispose();
    });
  });
  root.removeFromParent();
}

const S = WORLD_SCALE;
const SHIP_SHIELD_RADIUS = SHIP_BOUNDING_RADIUS + 4 * S;

// Koules 1.4 effects, converted from its 25 Hz ticks and 640-wide pixels.
const TICK = 1 / 25;
const PIXELS_PER_TICK = S / TICK;
const SPARK_CAPACITY = 8192;
const SPARK_SIZE = 2.6 * S;
// Thrust sprays five sparks a tick backwards within ±22°, for 10 ticks.
const EXHAUST_RATE = 5 / TICK;
const EXHAUST_SPREAD = 22 * Math.PI / 180;
const EXHAUST_COLOR = 0xffc061;
// Explosions and arrival clouds use one spark per square pixel of the object.
const sparkCount = (radius) => Math.ceil(Math.PI * (radius / S) ** 2);
const SPAWN_COLORS = {
  hole: 0xff9070, ball_large: 0xffcf70, ball_small: 0x8cdaec, magnet: 0x74a8ff, inspector: 0xb7a6ff, lunatic: 0xff6ad5,
};
const MAGNET_COLOR = 0x74a8ff;
const MAX_TETHERS = 64;

function ring(radius, color, opacity = 1) {
  const points = Array.from({ length: 96 }, (_, i) => {
    const angle = i / 96 * Math.PI * 2;
    return new THREE.Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, 0);
  });
  return new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(points),
    new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }),
  );
}

export class ThreeRenderer {
  constructor(container) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x060b14);
    this.renderer.domElement.setAttribute("aria-label", "KoulesII space arena");
    this.renderer.domElement.setAttribute("role", "img");
    container.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.arena = new THREE.Group();
    this.scene.add(this.arena);
    this.camera = new THREE.OrthographicCamera();
    this.views = new Map();
    this.spawnViews = new Map();
    this.particles = new ParticleField(SPARK_CAPACITY, WORLD);
    this.scene.add(this.particles.points);
    // Spit tethers, drawn as lines from each ball to its ship like the original.
    const tetherGeometry = new THREE.BufferGeometry();
    tetherGeometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(MAX_TETHERS * 6), 3)
      .setUsage(THREE.DynamicDrawUsage));
    tetherGeometry.setDrawRange(0, 0);
    this.tethers = new THREE.LineSegments(tetherGeometry,
      new THREE.LineBasicMaterial({ color: 0xeaf6ff, transparent: true, opacity: 0.75 }));
    this.tethers.frustumCulled = false;
    this.scene.add(this.tethers);
    this.time = 0;
    this.scene.add(new THREE.AmbientLight(0xc6dcff, 2));
    const key = new THREE.DirectionalLight(0xe4efff, 3);
    key.position.set(200, 600, 500);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x429eff, 2);
    rim.position.set(800, 100, 200);
    this.scene.add(rim);
    this.createArena();
    this.container = container;
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
  }

  resize() {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(width, height, false);
    this.background.setSize(width, height, this.renderer.getPixelRatio());
    this.particles.setScale(SPARK_SIZE, Math.min(width / WORLD.width, height / WORLD.height));
  }

  /** Redraws the scenery for a new arena size. */
  rebuildArena() {
    disposeObject(this.background.stars);
    [...this.arena.children].forEach(disposeObject);
    this.createArena();
    this.resize();
  }

  createArena() {
    Object.assign(this.camera, {
      left: -WORLD.width / 2, right: WORLD.width / 2, top: WORLD.height / 2, bottom: -WORLD.height / 2, near: 0.1, far: 2000,
    });
    this.camera.position.set(WORLD.width / 2, WORLD.height / 2, 1000);
    this.camera.updateProjectionMatrix();
    this.background = new Background(WORLD);
    this.arena.add(this.background.grid);
    this.scene.add(this.background.stars);

    const border = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(2, 2, 0), new THREE.Vector3(WORLD.width - 2, 2, 0),
      new THREE.Vector3(WORLD.width - 2, WORLD.height - 2, 0), new THREE.Vector3(2, WORLD.height - 2, 0),
    ]);
    this.arena.add(new THREE.LineLoop(border, new THREE.LineBasicMaterial({ color: 0x93475b })));
    for (const x of [2, WORLD.width - 2]) {
      for (const y of [2, WORLD.height - 2]) {
        const corner = new THREE.Mesh(new THREE.CircleGeometry(3, 12), new THREE.MeshBasicMaterial({ color: 0xff7b87 }));
        corner.position.set(x, y, 1);
        this.arena.add(corner);
      }
    }
  }

  createView(obj) {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    if (obj.type === "rocket") {
      const shape = new THREE.Shape();
      shape.moveTo(SHIP_OUTLINE[0].x, SHIP_OUTLINE[0].y);
      SHIP_OUTLINE.slice(1).forEach(({ x, y }) => shape.lineTo(x, y));
      shape.closePath();
      body.add(new THREE.Mesh(
        new THREE.ExtrudeGeometry(shape, { depth: 5 * S, bevelEnabled: true, bevelSize: SHIP_BEVEL_SIZE, bevelThickness: 0.8 * S, bevelSegments: 1, steps: 1 }),
        new THREE.MeshStandardMaterial({ color: PILOT_COLORS[obj.pilot], metalness: 0.45, roughness: 0.35, emissive: PILOT_COLORS[obj.pilot], emissiveIntensity: 0.15 }),
      ));
      const cockpit = new THREE.Mesh(new THREE.SphereGeometry(3 * S, 12, 8), new THREE.MeshStandardMaterial({ color: 0xe5f9ff, emissive: 0x74d9ff, emissiveIntensity: 0.6 }));
      cockpit.position.set(0, 3 * S, 6 * S);
      body.add(cockpit);
      // Glows in the toolkit's color while the ship can steal.
      root.userData.cockpit = cockpit;
      const flame = new THREE.Mesh(new THREE.ConeGeometry(3.5 * S, 18 * S, 12), new THREE.MeshBasicMaterial({ color: 0x8beaff, transparent: true, opacity: 0.85 }));
      flame.rotation.z = Math.PI;
      flame.position.set(0, -17 * S, 2 * S);
      flame.visible = false;
      body.add(flame);
      root.userData.flame = flame;
      // Shown while balls ignore the ship, until it thrusts or the shield ends.
      const shield = ring(SHIP_SHIELD_RADIUS, PILOT_COLORS[obj.pilot], 0.7);
      shield.visible = false;
      root.add(shield);
      root.userData.shield = shield;
      root.userData.exhaust = 0;
    } else if (HOLE_TYPES.has(obj.type)) {
      const magnet = obj.type === "magnet";
      const disc = new THREE.Mesh(new THREE.CircleGeometry(obj.radius, 48), new THREE.MeshBasicMaterial({ color: 0x000104 }));
      disc.position.z = 3;
      body.add(disc);
      const accretion = new THREE.Mesh(new THREE.TorusGeometry(obj.radius + 5 * S, 1.7 * S, 8, 80),
        new THREE.MeshBasicMaterial({ color: magnet ? 0x9cc4ff : 0xffb766 }));
      body.add(accretion);
      const outer = new THREE.Mesh(new THREE.TorusGeometry(obj.radius + 11 * S, 0.7 * S, 6, 80),
        new THREE.MeshBasicMaterial({ color: magnet ? MAGNET_COLOR : 0xf1784d, transparent: true, opacity: 0.65 }));
      outer.rotation.x = 0.65;
      outer.position.z = 2;
      body.add(outer);
      root.userData.accretion = accretion;
      root.userData.outer = outer;
      if (magnet) {
        // Field lines that keep falling inward show the pull on ships.
        root.userData.field = [0, 1, 2].map(() => {
          const line = ring(obj.radius + 30 * S, MAGNET_COLOR, 0);
          line.position.z = 1;
          root.add(line);
          return line;
        });
      }
    } else if (obj.type === "inspector") {
      // A faceted watcher that holds still against ships, circled by a scanning ring.
      body.add(new THREE.Mesh(new THREE.OctahedronGeometry(obj.radius, 0), new THREE.MeshStandardMaterial({
        color: 0xb7a6ff, emissive: 0x4b3a9a, emissiveIntensity: 0.5, metalness: 0.7, roughness: 0.3, flatShading: true,
      })));
      const lens = new THREE.Mesh(new THREE.SphereGeometry(4 * S, 12, 8),
        new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xe4dcff, emissiveIntensity: 0.9 }));
      lens.position.z = obj.radius * 0.8;
      root.add(lens);
      const scan = new THREE.Mesh(new THREE.TorusGeometry(obj.radius + 5 * S, 0.8 * S, 6, 64),
        new THREE.MeshBasicMaterial({ color: 0xd4c9ff, transparent: true, opacity: 0.7 }));
      root.add(scan);
      root.userData.scan = scan;
    } else if (obj.type === "lunatic") {
      // Small, bright, and never still.
      body.add(new THREE.Mesh(new THREE.IcosahedronGeometry(obj.radius, 0), new THREE.MeshStandardMaterial({
        color: 0xff6ad5, emissive: 0xff2fb4, emissiveIntensity: 0.8, roughness: 0.4, flatShading: true,
      })));
      const halo = ring(obj.radius + 4 * S, 0xff9be3, 0.8);
      halo.position.z = -1;
      root.add(halo);
      root.userData.halo = halo;
    } else if (obj.type === "apple") {
      // The Dark Applepolisher: a great apple with a stem, a leaf, and one eye
      // low on its face, as in the original bitmap.
      const skin = new THREE.Mesh(new THREE.SphereGeometry(obj.radius, 40, 28), new THREE.MeshStandardMaterial({
        color: 0xb3182b, emissive: 0x4a0610, emissiveIntensity: 0.6, roughness: 0.35, metalness: 0.15,
      }));
      skin.scale.set(1, 0.94, 0.8);
      body.add(skin);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(1.4 * S, 2 * S, 20 * S, 8),
        new THREE.MeshStandardMaterial({ color: 0x6b4426, roughness: 0.8 }));
      stem.position.set(5 * S, obj.radius * 0.94 + 2 * S, 0);
      stem.rotation.z = -0.45;
      body.add(stem);
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(6 * S, 12, 8),
        new THREE.MeshStandardMaterial({ color: 0x3fae5a, emissive: 0x124a22, emissiveIntensity: 0.5, roughness: 0.5 }));
      leaf.scale.set(1.6, 0.6, 0.3);
      leaf.position.set(-7 * S, obj.radius * 0.94 + 2 * S, 0);
      leaf.rotation.z = 0.4;
      body.add(leaf);
      const eye = new THREE.Group();
      eye.position.set(0, -(obj.radius - 15 * S), obj.radius * 0.8);
      eye.add(new THREE.Mesh(new THREE.SphereGeometry(6 * S, 16, 12),
        new THREE.MeshStandardMaterial({ color: 0xf4f6ff, emissive: 0x9aa4c4, emissiveIntensity: 0.4 })));
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(2.6 * S, 12, 8), new THREE.MeshBasicMaterial({ color: 0x05070c }));
      pupil.position.z = 4.5 * S;
      eye.add(pupil);
      body.add(eye);
      root.userData.pupil = pupil;
    } else {
      const large = obj.type === "ball_large";
      const color = LETTER_COLORS[obj.upgrade] ?? (large ? 0xc0a17b : 0x7f9aae);
      const geometry = new THREE.IcosahedronGeometry(obj.radius, 1);
      body.add(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
        color, emissive: obj.upgrade ? color : 0x000000, emissiveIntensity: 0.4,
        roughness: 0.65, metalness: 0.35, flatShading: true,
      })));
      const outline = ring(obj.radius + 1.5, obj.upgrade ? color : large ? 0xe8bf7b : 0x93b7ce, obj.upgrade ? 0.8 : 0.35);
      outline.position.z = -1;
      body.add(outline);
      if (obj.upgrade) root.userData.upgradeGlow = outline;
    }
    root.userData.body = body;
    root.userData.type = obj.type;
    root.userData.upgrade = obj.upgrade;
    this.scene.add(root);
    this.views.set(obj.id, root);
    return root;
  }

  updateLabel(view, obj, displayStats) {
    if (!displayStats) {
      if (view.userData.label) view.userData.label.visible = false;
      return;
    }
    if (!view.userData.label) {
      const canvas = document.createElement("canvas");
      canvas.width = 256;
      canvas.height = 80;
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false, transparent: true }));
      label.scale.set(60, 18.75, 1);
      label.position.set(0, obj.radius + 16, 20);
      label.renderOrder = 10;
      view.add(label);
      view.userData.label = label;
      view.userData.canvas = canvas;
    }
    const label = view.userData.label;
    label.visible = true;
    const text = `m ${obj.mass.toFixed(1)}${HOLE_TYPES.has(obj.type) ? "" : `  v ${Math.hypot(obj.vx, obj.vy).toFixed(1)}`}`;
    if (view.userData.labelText === text) return;
    view.userData.labelText = text;
    const context = view.userData.canvas.getContext("2d");
    context.clearRect(0, 0, 256, 80);
    context.font = "26px monospace";
    context.textAlign = "center";
    context.fillStyle = HOLE_TYPES.has(obj.type) ? "#ffbf69" : "#c6edff";
    context.fillText(text, 128, 48);
    label.material.map.needsUpdate = true;
  }

  sync(engine, seconds, displayStats) {
    this.time += seconds;
    const liveIds = new Set();
    for (const obj of engine.objects) {
      if (!obj.live) continue;
      liveIds.add(obj.id);
      let view = this.views.get(obj.id);
      // Koules, lunatics, inspectors, and magnetic holes can turn into letters.
      if (view && (view.userData.upgrade !== obj.upgrade || view.userData.type !== obj.type)) {
        disposeObject(view);
        this.views.delete(obj.id);
        view = null;
      }
      view ||= this.createView(obj);
      view.visible = !this.cinematic;
      view.position.set(obj.x, WORLD.height - obj.y, 0);
      view.userData.body.rotation.z = -obj.rotation;
      if (obj.type === "rocket") {
        const thrusting = engine.gameState === "running" && obj.thrusting;
        view.userData.flame.visible = thrusting;
        view.userData.flame.scale.y = 0.8 + Math.sin(this.time * 45) * 0.25;
        if (thrusting) this.sprayExhaust(view, obj, seconds);
        else view.userData.exhaust = 0;
        const { shield } = view.userData;
        shield.visible = obj.shield > 0;
        // Pulse steadily, then flicker through the final second.
        shield.material.opacity = obj.shield > 1 ? 0.45 + Math.sin(this.time * 4) * 0.2 :
          (Math.sin(this.time * 30) > 0 ? 0.6 : 0.15);
        shield.scale.setScalar(1 + Math.sin(this.time * 4) * 0.04);
        const { cockpit } = view.userData;
        if (cockpit.userData.thief !== obj.thief) {
          cockpit.userData.thief = obj.thief;
          cockpit.material.color.setHex(obj.thief ? LETTER_COLORS.S : 0xe5f9ff);
          cockpit.material.emissive.setHex(obj.thief ? LETTER_COLORS.S : 0x74d9ff);
        }
      } else if (HOLE_TYPES.has(obj.type)) {
        view.userData.outer.rotation.z = this.time * (obj.type === "magnet" ? -1.4 : 0.6);
        view.userData.accretion.scale.setScalar(1 + Math.sin(this.time * 2.5) * 0.04);
        view.userData.field?.forEach((line, i) => {
          const phase = (this.time * 0.6 + i / 3) % 1;
          line.scale.setScalar(1 - phase * 0.6);
          line.material.opacity = Math.sin(phase * Math.PI) * 0.55;
        });
      } else if (obj.type === "inspector") {
        view.userData.body.rotation.y = this.time * 0.8;
        view.userData.scan.rotation.x = 1.1 + Math.sin(this.time * 1.3) * 0.25;
        view.userData.scan.rotation.y = this.time * 1.7;
      } else if (obj.type === "lunatic") {
        view.userData.body.rotation.x = this.time * 7;
        view.userData.body.rotation.y = this.time * 5.3;
        view.userData.halo.scale.setScalar(1 + Math.sin(this.time * 17) * 0.18);
      } else if (obj.type === "apple") {
        view.userData.body.rotation.z = Math.sin(this.time * 0.7) * 0.06;
        // The eye follows the nearest ship.
        const distance = (ship) => Math.hypot(ship.x - obj.x, ship.y - obj.y);
        const [ship] = engine.fleet.filter((candidate) => candidate?.live).sort((a, b) => distance(a) - distance(b));
        const look = ship ? Math.atan2(obj.y - ship.y, ship.x - obj.x) : -Math.PI / 2;
        view.userData.pupil.position.x = Math.cos(look) * 2.6 * S;
        view.userData.pupil.position.y = Math.sin(look) * 2.6 * S;
      } else {
        view.userData.body.rotation.x = this.time * 0.12;
        view.userData.body.rotation.y = this.time * 0.18;
        view.userData.upgradeGlow?.scale.setScalar(1.1 + Math.sin(this.time * 5) * 0.1);
      }
      this.updateLabel(view, obj, displayStats);
    }
    for (const [id, view] of this.views) {
      if (!liveIds.has(id)) {
        disposeObject(view);
        this.views.delete(id);
      }
    }
    const elapsed = engine.gameState === "paused" ? 0 : seconds;
    this.particles.update(elapsed);
    this.syncBackground(engine, elapsed);
    this.syncSpawnWarnings(engine.pendingSpawns);
    this.syncTethers(engine);
  }

  syncBackground(engine, seconds) {
    const holes = engine.objects.filter((obj) => obj.live && HOLE_TYPES.has(obj.type))
      .map(({ id, x, y, type }) => ({ id, x, y: WORLD.height - y, magnet: type === "magnet" }));
    // The stars follow the middle of the crew.
    const ships = engine.fleet.filter((ship) => ship?.live);
    const middle = (axis) => ships.reduce((sum, ship) => sum + ship[axis], 0) / ships.length;
    this.background.update(seconds, holes, ships.length ? { x: middle("x"), y: WORLD.height - middle("y") } : null);
  }

  syncTethers(engine) {
    const position = this.tethers.geometry.attributes.position;
    let count = 0;
    for (const ball of engine.objects) {
      if (count >= MAX_TETHERS || ball.tether === null || !ball.live) continue;
      const ship = engine.fleet.find((candidate) => candidate?.id === ball.tether);
      if (!ship?.live) continue;
      position.setXYZ(count * 2, ball.x, WORLD.height - ball.y, 1);
      position.setXYZ(count * 2 + 1, ship.x, WORLD.height - ship.y, 1);
      count++;
    }
    if (count || this.tethers.geometry.drawRange.count) {
      this.tethers.geometry.setDrawRange(0, count * 2);
      position.needsUpdate = true;
    }
    this.tethers.visible = !this.cinematic;
  }

  sprayExhaust(view, ship, seconds) {
    // Sparks leave the nozzle at random points through the frame, so the
    // stream stays smooth at any frame rate.
    view.userData.exhaust += seconds * EXHAUST_RATE;
    const nozzle = -6 * S;
    for (; view.userData.exhaust >= 1; view.userData.exhaust--) {
      const heading = ship.rotation + (Math.random() * 2 - 1) * EXHAUST_SPREAD;
      // The source fires sparks back at ten times the pilot's thrust, scaled
      // by a random 0–2, so A upgrades lengthen the plume.
      const speed = 9 * ship.acceleration * Math.random() * 2 * PIXELS_PER_TICK;
      const vx = -Math.sin(heading) * speed;
      const vy = -Math.cos(heading) * speed;
      const age = Math.random() * seconds;
      this.particles.emit(
        ship.x + Math.sin(ship.rotation) * nozzle + vx * age,
        WORLD.height - ship.y + Math.cos(ship.rotation) * nozzle + vy * age,
        -2, vx, vy, 10 * TICK - age, EXHAUST_COLOR, 0.55 + Math.random() * 0.45,
      );
    }
  }

  syncSpawnWarnings(spawns) {
    const ids = new Set();
    for (const spawn of spawns) {
      ids.add(spawn.id);
      let marker = this.spawnViews.get(spawn.id);
      if (!marker) {
        marker = new THREE.Group();
        const radius = spawn.type === "rocket" ? SHIP_SHIELD_RADIUS : OBJECT_RADII[spawn.type] + 6 * S;
        const color = spawn.type === "rocket" ? PILOT_COLORS[spawn.pilot] : SPAWN_COLORS[spawn.type];
        const circle = ring(radius, color, 0.8);
        marker.add(circle);
        const cross = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(-4 * S, 0, 0), new THREE.Vector3(4 * S, 0, 0),
          new THREE.Vector3(0, -4 * S, 0), new THREE.Vector3(0, 4 * S, 0),
        ]);
        marker.add(new THREE.LineSegments(cross, new THREE.LineBasicMaterial({ color })));
        marker.userData.circle = circle;
        this.scene.add(marker);
        this.spawnViews.set(spawn.id, marker);
        this.gatherCloud(spawn, color);
      }
      marker.position.set(spawn.x, WORLD.height - spawn.y, 15);
      marker.visible = !this.cinematic;
      marker.userData.circle.scale.setScalar(1 + Math.max(0, spawn.remaining) * 0.35);
      marker.userData.circle.material.opacity = 0.5 + Math.sin(this.time * 10) * 0.3;
    }
    for (const [id, marker] of this.spawnViews) {
      if (!ids.has(id)) { disposeObject(marker); this.spawnViews.delete(id); }
    }
  }

  gatherCloud(spawn, color) {
    // As in creators_points(), sparks start across the middle of the arena and
    // converge over the warning, forming a disc where the arrival will land.
    const radius = OBJECT_RADII[spawn.type];
    const span = Math.min(WORLD.width, WORLD.height) / 2;
    const time = Math.max(spawn.remaining, TICK);
    const target = { x: spawn.x, y: WORLD.height - spawn.y };
    for (let i = sparkCount(radius); i > 0; i--) {
      let dx;
      let dy;
      do {
        dx = (Math.random() * 2 - 1) * span;
        dy = (Math.random() * 2 - 1) * span;
      } while (dx * dx + dy * dy > span * span);
      const shrink = radius / span * 0.9;
      const x = WORLD.width / 2 + dx;
      const y = WORLD.height / 2 + dy;
      this.particles.emit(x, y, 14,
        (target.x + dx * shrink - x) / time, (target.y + dy * shrink - y) / time,
        time, color, 0.5 + Math.random() * 0.5);
    }
  }

  createExplosion({ kind = "explosion", x, y, radius = OBJECT_RADII.ball_small, color }) {
    const y3 = WORLD.height - y;
    if (kind === "spark") {
      // A short flash for letters: they are pickups, not deaths.
      for (let i = 0; i < 48; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = (20 + Math.random() * 140) * S;
        this.particles.emit(x, y3, 12, Math.cos(angle) * speed, Math.sin(angle) * speed,
          0.25 + Math.random() * 0.45, color, 0.6 + Math.random() * 0.5);
      }
      return;
    }
    // Bigger things shake the grid harder, up to a ship's worth.
    this.background.ripple(x, y3, Math.min(1, radius / OBJECT_RADII.rocket));
    // explosion(): sparks evenly spaced around the circle, each at a random
    // speed of up to 12 pixels a tick, lasting 10 to 110 ticks.
    const count = sparkCount(radius);
    for (let i = 0; i < count; i++) {
      const angle = i / count * Math.PI * 2;
      const speed = (Math.random() * 3096 + 10) / 256 * PIXELS_PER_TICK;
      this.particles.emit(x, y3, 12, Math.cos(angle) * speed, Math.sin(angle) * speed,
        (10 + Math.random() * 100) * TICK, color, 0.45 + Math.random() * 0.75);
    }
  }

  clear() {
    this.views.forEach(disposeObject);
    this.views.clear();
    this.spawnViews.forEach(disposeObject);
    this.spawnViews.clear();
    this.particles.clear();
    this.background.clear();
  }

  setCinematic(active) {
    this.cinematic = active;
    this.arena.visible = !active;
    this.views.forEach((view) => { view.visible = !active; });
    this.spawnViews.forEach((view) => { view.visible = !active; });
    this.particles.points.visible = !active;
    this.tethers.visible = !active;
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.renderer.setAnimationLoop(null);
    this.resizeObserver.disconnect();
    this.clear();
    this.particles.dispose();
    disposeObject(this.scene);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
