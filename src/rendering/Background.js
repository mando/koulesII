import * as THREE from "three";
import { GRID_SPACING } from "../game/world.js";

const MAX_WELLS = 24;
const MAX_RIPPLES = 12;
// Lines are cut into short segments so they can curve.
const GRID_STEP = 8;
const RIPPLE_SECONDS = 1.6;
// Wells open and close at this rate per second, so arrivals ease in.
const WELL_RATE = 3;
// A long frame, such as after a hidden tab, advances the background this far at most.
const MAX_STEP = 0.1;

// Far to near: nearer stars are fewer, larger, and brighter, and slide more.
const STAR_LAYERS = [
  { count: 150, size: 1.8, opacity: 0.65, drift: 6, parallax: 0.04 },
  { count: 70, size: 2.6, opacity: 0.85, drift: 14, parallax: 0.1 },
  { count: 28, size: 3.8, opacity: 1, drift: 28, parallax: 0.2 },
];

const GRID_VERTEX = `
  attribute vec2 aNudge; // moves the second copy of each line one pixel sideways
  uniform vec2 uPixel;
  uniform vec2 uWorld;
  uniform float uTime;
  uniform int uWellCount;
  uniform int uRippleCount;
  uniform vec4 uWells[${MAX_WELLS}];     // x, y, strength, 1 for a magnet
  uniform vec4 uRipples[${MAX_RIPPLES}]; // x, y, age, power
  varying float vGlow;
  varying float vMagnet;

  void main() {
    vec2 home = position.xy;
    vec2 shift = vec2(0.0);
    vGlow = 0.0;
    vMagnet = 0.0;

    for (int i = 0; i < uWellCount; i++) {
      vec4 well = uWells[i];
      vec2 toward = well.xy - home;
      float d = max(length(toward), 0.001);
      // Ordinary holes bend the grid as far as their gravity reaches. Magnets
      // draw it in from farther away, in waves that fall inward.
      float reach = mix(95.0, 180.0, well.w);
      float depth = mix(34.0, 60.0, well.w) * well.z;
      float falloff = exp(-(d * d) / (reach * reach));
      float wave = 1.0 + well.w * 0.22 * sin(d * 0.05 + uTime * 4.0);
      shift += toward / d * min(depth * falloff * wave, d * 0.7);
      vMagnet += well.w * well.z * falloff * wave;
    }

    for (int i = 0; i < uRippleCount; i++) {
      vec4 ripple = uRipples[i];
      vec2 away = home - ripple.xy;
      float d = max(length(away), 0.001);
      float offset = (d - ripple.z * 420.0) / 46.0;
      float fade = 1.0 - ripple.z / ${RIPPLE_SECONDS.toFixed(1)};
      float crest = exp(-offset * offset) * fade * fade * ripple.w;
      shift += away / d * crest * 34.0;
      vGlow += crest;
    }

    // The grid stays pinned to the walls, which kill exactly where they are drawn.
    vec2 edge = min(home, uWorld - home);
    shift *= smoothstep(0.0, 60.0, min(edge.x, edge.y));
    vGlow = min(vGlow, 1.0);
    vMagnet = min(vMagnet, 1.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(home + shift, position.z, 1.0);
    gl_Position.xy += aNudge * uPixel;
  }
`;

const GRID_FRAGMENT = `
  uniform vec3 uColor;
  uniform vec3 uGlowColor;
  uniform vec3 uMagnetColor;
  varying float vGlow;
  varying float vMagnet;

  void main() {
    vec3 color = mix(uColor, uMagnetColor, vMagnet * 0.7);
    color = mix(color, uGlowColor, vGlow * 0.85);
    gl_FragColor = vec4(color, min(1.0, 0.55 + vMagnet * 0.2 + vGlow * 0.45));
    #include <colorspace_fragment>
  }
`;

const STAR_VERTEX = `
  attribute vec2 aStar; // phase, brightness
  uniform vec2 uWorld;
  uniform vec2 uOffset;
  uniform float uTime;
  uniform float uTwinkle;
  uniform float uSize;
  varying float vLight;

  void main() {
    vec2 place = mod(position.xy + uOffset, uWorld);
    vLight = aStar.y * (1.0 - uTwinkle * (0.5 + 0.5 * sin(uTime * (0.8 + aStar.y) + aStar.x)));
    gl_PointSize = uSize;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(place, position.z, 1.0);
  }
`;

const STAR_FRAGMENT = `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vLight;

  void main() {
    float d = length(gl_PointCoord - 0.5);
    gl_FragColor = vec4(uColor, uOpacity * vLight * (1.0 - smoothstep(0.3, 0.5, d)));
    #include <colorspace_fragment>
  }
`;

function vectors(count) {
  return Array.from({ length: count }, () => new THREE.Vector4());
}

function gridGeometry({ width, height }) {
  const vertices = [];
  const nudges = [];
  for (let x = 0; x <= width; x += GRID_SPACING) {
    for (let y = 0; y < height; y += GRID_STEP) vertices.push(x, y, -30, x, y + GRID_STEP, -30);
  }
  for (let y = 0; y <= height; y += GRID_SPACING) {
    for (let x = 0; x < width; x += GRID_STEP) vertices.push(x, y, -30, x + GRID_STEP, y, -30);
  }
  // WebGL lines are one device pixel wide, which is too thin on dense screens.
  // A second copy of every line, one pixel over, doubles them there.
  const across = (width / GRID_SPACING + 1) * (height / GRID_STEP) * 2;
  for (let i = 0; i < vertices.length / 3; i++) nudges.push(...(i < across ? [1, 0] : [0, 1]));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([...vertices, ...vertices], 3));
  geometry.setAttribute("aNudge", new THREE.Float32BufferAttribute([...nudges.map(() => 0), ...nudges], 2));
  return geometry;
}

/** The scenery behind play: a grid that bends around holes and ripples when
 * something explodes, over stars that drift and slide against the ship. It is
 * only decoration and never changes the game. Positions are in render
 * coordinates, with y up.
 */
export class Background {
  constructor(world) {
    this.world = world;
    this.time = 0;
    this.wells = new Map();
    this.ripples = [];
    this.look = { x: 0, y: 0 };
    this.motionQuery = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
    const size = new THREE.Vector2(world.width, world.height);

    this.grid = new THREE.LineSegments(gridGeometry(world), new THREE.ShaderMaterial({
      vertexShader: GRID_VERTEX,
      fragmentShader: GRID_FRAGMENT,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uWorld: { value: size },
        uPixel: { value: new THREE.Vector2() },
        uTime: { value: 0 },
        uWellCount: { value: 0 },
        uRippleCount: { value: 0 },
        uWells: { value: vectors(MAX_WELLS) },
        uRipples: { value: vectors(MAX_RIPPLES) },
        uColor: { value: new THREE.Color(0x28557d) },
        uGlowColor: { value: new THREE.Color(0x7fdcff) },
        uMagnetColor: { value: new THREE.Color(0x5b92ff) },
      },
    }));
    this.grid.frustumCulled = false;
    this.grid.renderOrder = -1;

    this.stars = new THREE.Group();
    this.layers = STAR_LAYERS.map((layer) => {
      const positions = [];
      const stars = [];
      for (let i = 0; i < layer.count; i++) {
        positions.push(Math.random() * world.width, Math.random() * world.height, -40);
        stars.push(Math.random() * Math.PI * 2, 0.6 + Math.random() * 0.4);
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute("aStar", new THREE.Float32BufferAttribute(stars, 2));
      const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
        vertexShader: STAR_VERTEX,
        fragmentShader: STAR_FRAGMENT,
        transparent: true,
        depthWrite: false,
        uniforms: {
          uWorld: { value: size },
          uOffset: { value: new THREE.Vector2() },
          uTime: { value: 0 },
          uTwinkle: { value: 0 },
          uSize: { value: layer.size },
          uColor: { value: new THREE.Color(0xa9cdec) },
          uOpacity: { value: layer.opacity },
        },
      }));
      points.frustumCulled = false;
      points.renderOrder = -2;
      this.stars.add(points);
      return { ...layer, uniforms: points.material.uniforms };
    });
  }

  get reducedMotion() {
    return this.motionQuery?.matches ?? false;
  }

  /** Fits line and star sizes to a canvas of width × height CSS pixels. */
  setSize(width, height, ratio) {
    this.grid.material.uniforms.uPixel.value.set(2 / (width * ratio), 2 / (height * ratio));
    const { count } = this.grid.geometry.attributes.position;
    this.grid.geometry.setDrawRange(0, ratio >= 1.5 ? count : count / 2);
    for (const layer of this.layers) layer.uniforms.uSize.value = layer.size * ratio;
  }

  /** Sends a wave outward through the grid; power 1 is a ship's explosion. */
  ripple(x, y, power) {
    if (this.reducedMotion) return;
    if (this.ripples.length === MAX_RIPPLES) this.ripples.shift();
    this.ripples.push({ x, y, age: 0, power });
  }

  /** Advances by `seconds` (0 while paused). Holes are { id, x, y, magnet }; ship may be null. */
  update(seconds, holes, ship) {
    const step = Math.min(seconds, MAX_STEP);
    const still = this.reducedMotion;
    if (!still) this.time += step;
    this.updateWells(step, holes);
    this.updateRipples(step, still);
    this.updateStars(step, ship, still);
  }

  updateWells(step, holes) {
    for (const well of this.wells.values()) well.open = false;
    for (const { id, x, y, magnet } of holes) {
      const well = this.wells.get(id) ?? { strength: 0 };
      this.wells.set(id, Object.assign(well, { x, y, magnet, open: true }));
    }
    for (const [id, well] of this.wells) {
      well.strength = THREE.MathUtils.clamp(well.strength + (well.open ? step : -step) * WELL_RATE, 0, 1);
      if (!well.open && well.strength === 0) this.wells.delete(id);
    }
    // Magnets come first: if there are too many holes, theirs matter most.
    const shown = [...this.wells.values()].sort((a, b) => b.magnet - a.magnet).slice(0, MAX_WELLS);
    const { uTime, uWells, uWellCount } = this.grid.material.uniforms;
    shown.forEach((well, i) => uWells.value[i].set(well.x, well.y, well.strength, well.magnet ? 1 : 0));
    uWellCount.value = shown.length;
    uTime.value = this.time;
  }

  updateRipples(step, still) {
    for (const ripple of this.ripples) ripple.age += step;
    this.ripples = still ? [] : this.ripples.filter((ripple) => ripple.age < RIPPLE_SECONDS);
    const { uRipples, uRippleCount } = this.grid.material.uniforms;
    this.ripples.forEach(({ x, y, age, power }, i) => uRipples.value[i].set(x, y, age, power));
    uRippleCount.value = this.ripples.length;
  }

  updateStars(step, ship, still) {
    // Follow the ship with a lag, so a new ship glides the stars across
    // instead of making them jump. With no ship they hold where they are.
    if (ship && !still) {
      const follow = 1 - Math.exp(-step * 3);
      this.look.x += (ship.x - this.world.width / 2 - this.look.x) * follow;
      this.look.y += (ship.y - this.world.height / 2 - this.look.y) * follow;
    }
    for (const { uniforms, drift, parallax } of this.layers) {
      uniforms.uOffset.value.set(
        -this.time * drift - this.look.x * parallax,
        -this.time * drift * 0.3 - this.look.y * parallax,
      );
      uniforms.uTime.value = this.time;
      uniforms.uTwinkle.value = still ? 0 : 0.45;
    }
  }

  clear() {
    this.wells.clear();
    this.ripples = [];
  }
}
