import * as THREE from "three";

// Seconds over which a spark fades before it disappears.
const FADE_SECONDS = 0.3;
const color = new THREE.Color();

function dotTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 32;
  const context = canvas.getContext("2d");
  const glow = context.createRadialGradient(16, 16, 0, 16, 16, 16);
  glow.addColorStop(0, "rgba(255,255,255,1)");
  glow.addColorStop(0.35, "rgba(255,255,255,0.8)");
  glow.addColorStop(1, "rgba(255,255,255,0)");
  context.fillStyle = glow;
  context.fillRect(0, 0, 32, 32);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Sparks drawn in one batch, after Koules' point list: each one flies at a
 * constant velocity until its time runs out or it leaves the arena. When the
 * field is full, new sparks replace the oldest, as in the source.
 */
export class ParticleField {
  constructor(capacity, bounds) {
    this.capacity = capacity;
    this.bounds = bounds;
    this.next = 0;
    this.active = 0;
    this.position = new Float32Array(capacity * 3);
    this.color = new Float32Array(capacity * 3);
    this.base = new Float32Array(capacity * 3);
    this.velocity = new Float32Array(capacity * 2);
    this.life = new Float32Array(capacity);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(this.position, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute("color", new THREE.BufferAttribute(this.color, 3).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(geometry, new THREE.PointsMaterial({
      size: 4, map: dotTexture(), vertexColors: true, transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    // Sparks spread across the whole arena; the bounding sphere never changes.
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  /** Adds one spark in render coordinates; brightness scales its color. */
  emit(x, y, z, vx, vy, life, hex, brightness = 1) {
    const i = this.next;
    this.next = (i + 1) % this.capacity;
    if (this.life[i] <= 0) this.active++;
    color.setHex(hex);
    this.position.set([x, y, z], i * 3);
    this.base.set([color.r * brightness, color.g * brightness, color.b * brightness], i * 3);
    this.velocity[i * 2] = vx;
    this.velocity[i * 2 + 1] = vy;
    this.life[i] = life;
    this.paint(i);
  }

  paint(i) {
    const fade = Math.min(1, this.life[i] / FADE_SECONDS);
    for (let c = 0; c < 3; c++) this.color[i * 3 + c] = this.base[i * 3 + c] * fade;
  }

  kill(i) {
    this.life[i] = 0;
    this.active--;
    // Additive blending draws black as nothing.
    this.color.fill(0, i * 3, i * 3 + 3);
  }

  update(seconds) {
    if (this.active === 0 && !this.dirty) return;
    const { width, height } = this.bounds;
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= seconds;
      const x = this.position[i * 3] += this.velocity[i * 2] * seconds;
      const y = this.position[i * 3 + 1] += this.velocity[i * 2 + 1] * seconds;
      if (this.life[i] <= 0 || x < 0 || x > width || y < 0 || y > height) this.kill(i);
      else this.paint(i);
    }
    // Upload once more after the last spark dies, so it is cleared on screen.
    this.dirty = this.active > 0;
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }

  /** Spark size in arena units, given how many screen pixels one unit covers. */
  setScale(size, pixelsPerUnit) {
    this.points.material.size = size * pixelsPerUnit;
  }

  clear() {
    this.life.fill(0);
    this.color.fill(0);
    this.active = 0;
    this.dirty = true;
  }

  dispose() {
    this.points.geometry.dispose();
    this.points.material.map.dispose();
    this.points.material.dispose();
    this.points.removeFromParent();
  }
}
