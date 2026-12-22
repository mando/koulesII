import * as THREE from "three";
import { WORLD, PLAYER_COLORS, LETTER_COLORS, OBJECT_RADII } from "../game/GameEngine.js";
import { WORLD_SCALE } from "../game/world.js";
import { SHIP_OUTLINE, SHIP_BEVEL_SIZE, SHIP_BOUNDING_RADIUS } from "../game/collisions.js";
import { ParticleField } from "./ParticleField.js";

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
const SPAWN_COLORS = { hole: 0xff9070, ball_large: 0xffcf70, ball_small: 0x8cdaec };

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
    this.camera = new THREE.OrthographicCamera(-WORLD.width / 2, WORLD.width / 2, WORLD.height / 2, -WORLD.height / 2, 0.1, 2000);
    this.camera.position.set(WORLD.width / 2, WORLD.height / 2, 1000);
    this.views = new Map();
    this.spawnViews = new Map();
    this.particles = new ParticleField(SPARK_CAPACITY, WORLD);
    this.scene.add(this.particles.points);
    this.time = 0;
    this.scene.add(new THREE.AmbientLight(0xc6dcff, 2));
    const key = new THREE.DirectionalLight(0xe4efff, 3);
    key.position.set(200, 600, 500);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x429eff, 2);
    rim.position.set(800, 100, 200);
    this.scene.add(rim);
    this.createArena();
    this.resizeObserver = new ResizeObserver(() => this.resize(container));
    this.resizeObserver.observe(container);
    this.resize(container);
  }

  resize(container) {
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.renderer.setSize(width, height, false);
    this.particles.setScale(SPARK_SIZE, Math.min(width / WORLD.width, height / WORLD.height));
  }

  createArena() {
    const vertices = [];
    for (let x = 0; x <= WORLD.width; x += 48) vertices.push(x, 0, -30, x, WORLD.height, -30);
    for (let y = 0; y <= WORLD.height; y += 48) vertices.push(0, y, -30, WORLD.width, y, -30);
    const grid = new THREE.BufferGeometry();
    grid.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
    this.arena.add(new THREE.LineSegments(grid, new THREE.LineBasicMaterial({ color: 0x17314b, transparent: true, opacity: 0.3 })));

    const stars = [];
    for (let i = 0; i < 220; i++) stars.push(Math.random() * WORLD.width, Math.random() * WORLD.height, -20);
    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute("position", new THREE.Float32BufferAttribute(stars, 3));
    this.scene.add(new THREE.Points(starGeometry, new THREE.PointsMaterial({ color: 0x7298bb, size: 1.4, sizeAttenuation: false, transparent: true, opacity: 0.7 })));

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
        new THREE.MeshStandardMaterial({ color: PLAYER_COLORS[obj.playerId], metalness: 0.45, roughness: 0.35, emissive: PLAYER_COLORS[obj.playerId], emissiveIntensity: 0.15 }),
      ));
      const cockpit = new THREE.Mesh(new THREE.SphereGeometry(3 * S, 12, 8), new THREE.MeshStandardMaterial({ color: 0xe5f9ff, emissive: 0x74d9ff, emissiveIntensity: 0.6 }));
      cockpit.position.set(0, 3 * S, 6 * S);
      body.add(cockpit);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(3.5 * S, 18 * S, 12), new THREE.MeshBasicMaterial({ color: 0x8beaff, transparent: true, opacity: 0.85 }));
      flame.rotation.z = Math.PI;
      flame.position.set(0, -17 * S, 2 * S);
      flame.visible = false;
      body.add(flame);
      root.userData.flame = flame;
      // Shown while balls ignore the ship, until it thrusts or the shield ends.
      const shield = ring(SHIP_SHIELD_RADIUS, PLAYER_COLORS[obj.playerId], 0.7);
      shield.visible = false;
      root.add(shield);
      root.userData.shield = shield;
      root.userData.exhaust = 0;
    } else if (obj.type === "hole") {
      const disc = new THREE.Mesh(new THREE.CircleGeometry(obj.radius, 48), new THREE.MeshBasicMaterial({ color: 0x000104 }));
      disc.position.z = 3;
      body.add(disc);
      const accretion = new THREE.Mesh(new THREE.TorusGeometry(obj.radius + 5 * S, 1.7 * S, 8, 80), new THREE.MeshBasicMaterial({ color: 0xffb766 }));
      body.add(accretion);
      const outer = new THREE.Mesh(new THREE.TorusGeometry(obj.radius + 11 * S, 0.7 * S, 6, 80), new THREE.MeshBasicMaterial({ color: 0xf1784d, transparent: true, opacity: 0.65 }));
      outer.rotation.x = 0.65;
      outer.position.z = 2;
      body.add(outer);
      root.userData.accretion = accretion;
      root.userData.outer = outer;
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
    const text = `m ${obj.mass.toFixed(1)}${obj.type === "hole" ? "" : `  v ${Math.hypot(obj.vx, obj.vy).toFixed(1)}`}`;
    if (view.userData.labelText === text) return;
    view.userData.labelText = text;
    const context = view.userData.canvas.getContext("2d");
    context.clearRect(0, 0, 256, 80);
    context.font = "26px monospace";
    context.textAlign = "center";
    context.fillStyle = obj.type === "hole" ? "#ffbf69" : "#c6edff";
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
      if (view && view.userData.upgrade !== obj.upgrade) {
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
      } else if (obj.type === "hole") {
        view.userData.outer.rotation.z = this.time * 0.6;
        view.userData.accretion.scale.setScalar(1 + Math.sin(this.time * 2.5) * 0.04);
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
    this.particles.update(engine.gameState === "paused" ? 0 : seconds);
    this.syncSpawnWarnings(engine.pendingSpawns);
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
        const color = spawn.type === "rocket" ? PLAYER_COLORS[spawn.playerId] : SPAWN_COLORS[spawn.type];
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
  }

  setCinematic(active) {
    this.cinematic = active;
    this.arena.visible = !active;
    this.views.forEach((view) => { view.visible = !active; });
    this.spawnViews.forEach((view) => { view.visible = !active; });
    this.particles.points.visible = !active;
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
