import { type BlowingSnowKind, FILM_PUDDLES, WET_GROUND_SPLASHES } from '@/constants/weather'
import { blowingSnowGlsl } from '@/hooks/weather/blowingSnow.glsl'
import { COMMON, glslFloat, HASH } from '@/hooks/weather/cloudStage.glsl'
import { fogAlongRay } from '@/hooks/weather/lowSky.glsl'
import { SNOW_COVER, SNOW_LIGHT } from '@/hooks/weather/snowCover.glsl'
import { VALUE_NOISE } from '@/hooks/weather/valueNoise.glsl'

/**
 * GLSL for the composite pass of the weather stage (`cloudStage.glsl.ts` has the clouds): the ground's weather, a
 * flash's light and the fog over the scene.
 *
 * Rain darkens the ground and gives it a sheen, only while `u_wetness` is above 0, with puddles that standing water
 * grows into pools, and splashes on it near the terrain the camera looks at, only while `u_splashRate` is above 0 too. A
 * flash of lightning lights the scene and the open sky, only while `u_flash` is above 0.
 */

/**
 * Light a cell's splashes add on average over its area and over time, as a share of the sky's, if every chance
 * splashes: what far rings turn into. The ring's profile has the area of a band as wide as its soft edge, and
 * the speck's 0.3 of its full disc.
 */
function splashMean(): number {
  const { cellM, periodS, lifeS, ringFromM, ringToM, softM, ringStrength, speckM, speckStrength, speckLife } =
    WET_GROUND_SPLASHES
  const ring = 2 * Math.PI * softM * ringStrength * (ringFromM / 2 + (ringToM - ringFromM) / 6)
  const speck = 0.3 * Math.PI * speckM ** 2 * speckStrength * (speckLife / 2)
  return ((ring + speck) * (lifeS / periodS)) / cellM ** 2
}

const SPLASHES = /* glsl */ `const float SPLASH_CELL_M = ${glslFloat(WET_GROUND_SPLASHES.cellM)};
const float SPLASH_MARGIN_M = ${glslFloat(WET_GROUND_SPLASHES.marginM)};
const float SPLASH_PERIOD_S = ${glslFloat(WET_GROUND_SPLASHES.periodS)};
const float SPLASH_PERIOD_WRAP = ${glslFloat(WET_GROUND_SPLASHES.wrapPeriods)};
const float SPLASH_LIFE_S = ${glslFloat(WET_GROUND_SPLASHES.lifeS)};
const float SPLASH_START_RADIUS_M = ${glslFloat(WET_GROUND_SPLASHES.ringFromM)};
const float SPLASH_RADIUS_M = ${glslFloat(WET_GROUND_SPLASHES.ringToM)};
const float SPLASH_SOFT_M = ${glslFloat(WET_GROUND_SPLASHES.softM)};
const float SPLASH_RING = ${glslFloat(WET_GROUND_SPLASHES.ringStrength)};
const float SPLASH_SPECK_M = ${glslFloat(WET_GROUND_SPLASHES.speckM)};
const float SPLASH_SPECK = ${glslFloat(WET_GROUND_SPLASHES.speckStrength)};
const float SPLASH_SPECK_LIFE = ${glslFloat(WET_GROUND_SPLASHES.speckLife)};
const float SPLASH_RATE_SCALE = ${glslFloat(WET_GROUND_SPLASHES.rateScaleMmH)};
const float SPLASH_FADE_M = ${glslFloat(WET_GROUND_SPLASHES.fadeM)};
const float SPLASH_END_M = ${glslFloat(WET_GROUND_SPLASHES.endM)};
const float SPLASH_GROUND_BAND_M = ${glslFloat(WET_GROUND_SPLASHES.groundBandM)};
const float SPLASH_GROUND_BAND_END_M = ${glslFloat(WET_GROUND_SPLASHES.groundBandEndM)};
const float SPLASH_MEAN = ${splashMean().toFixed(6)};
// Cells after which the pattern repeats, over 300 m apart, so that no two in reach are alike.
const float SPLASH_CELL_WRAP = ${glslFloat(WET_GROUND_SPLASHES.cellWrap)};

// One splash, r meters from its middle and at this age (0 to 1). A pixel wider than the soft edge widens it, and
// dims it by as much, so that the light stays the same.
float splashShape(float r, float age, float footprintM) {
  float edge = max(SPLASH_SOFT_M, footprintM);
  float ring = 1.0 - smoothstep(0.0, edge, abs(r - mix(SPLASH_START_RADIUS_M, SPLASH_RADIUS_M, age)));
  float speckM = max(SPLASH_SPECK_M, footprintM);
  float speck = 1.0 - smoothstep(0.0, speckM, r);
  float speckShare = SPLASH_SPECK_M * SPLASH_SPECK_M / (speckM * speckM);
  return SPLASH_RING * ring * (1.0 - age) * SPLASH_SOFT_M / edge
    + SPLASH_SPECK * speck * speckShare * max(1.0 - age / SPLASH_SPECK_LIFE, 0.0);
}

// Share of the ground splashes drawn at point p: in full within SPLASH_GROUND_BAND_M of the terrain height the
// view samples, gone at SPLASH_GROUND_BAND_END_M above or below it, and none while that height is unknown.
float splashGround(vec3 p) {
  return u_splashGround.y * (1.0 - smoothstep(SPLASH_GROUND_BAND_M, SPLASH_GROUND_BAND_END_M, abs(p.z - u_splashGround.x)));
}

// Light that rain splashing on the wet ground adds. Each ground cell has its own phase, and in every period a new
// place and a new chance to splash. Rings too small to see turn into their mean, which ends at SPLASH_END_M.
vec3 splashLight(vec3 rd, float dist, float wet) {
  if (dist >= SPLASH_END_M) {
    return vec3(0.0);
  }
  vec2 world = (u_splashOffset + rd.xy * dist) / SPLASH_CELL_M;
  vec2 cell = mod(floor(world), SPLASH_CELL_WRAP);
  float periods = u_splashTime / SPLASH_PERIOD_S + hash13(vec3(cell, 7.0));
  float turn = mod(floor(periods), SPLASH_PERIOD_WRAP);
  float age = fract(periods) * SPLASH_PERIOD_S / SPLASH_LIFE_S;
  float chance = 1.0 - exp(-u_splashRate / SPLASH_RATE_SCALE);
  float footprintM = 2.0 * dist / (czm_projection[1][1] * czm_viewport.w * max(-rd.z, 0.02));
  float splash = 0.0;
  if (age < 1.0 && hash13(vec3(cell, turn + 1100.0)) < chance) {
    vec2 place = vec2(hash13(vec3(cell, turn + 2200.0)), hash13(vec3(cell, turn + 3300.0)));
    vec2 at = fract(world) * SPLASH_CELL_M;
    vec2 toEdge = min(at, SPLASH_CELL_M - at);
    // What a wide pixel's soft edge would carry over the cell's edge fades out before it.
    float inside = smoothstep(0.0, SPLASH_MARGIN_M - SPLASH_RADIUS_M, min(toEdge.x, toEdge.y));
    float r = length(at - mix(vec2(SPLASH_MARGIN_M), vec2(SPLASH_CELL_M - SPLASH_MARGIN_M), place));
    splash = inside * splashShape(r, age, footprintM);
  }
  float unseen = smoothstep(0.5 * SPLASH_RADIUS_M, SPLASH_RADIUS_M, footprintM);
  float share = mix(splash, chance * SPLASH_MEAN, unseen) * (1.0 - smoothstep(SPLASH_FADE_M, SPLASH_END_M, dist));
  return fogColor(vec3(rd.xy, abs(rd.z))) * wet * share;
}`

/** The composite's uniforms and functions in every form, all but its `main` */
const COMPOSITE_HEAD = /* glsl */ `${COMMON}
// Peak of the glow a flash adds to open sky, 0 under a broken or overcast layer.
uniform float u_skyGlowPeak;
// Wet ground: 0 (dry) to 1 (soaked), and its look: x darkening, y sky sheen, z mirrored light, w puddles.
uniform float u_wetness;
// Pools of standing water: x the share of the ground they cover, 0 for none, y and z the puddle noise at which a
// pool starts and from which it is there in full.
uniform vec3 u_pools;
uniform vec4 u_wetLook;
// The sky's colours that wet ground mirrors toward the sun and away from it.
uniform vec3 u_sheenToward, u_sheenAway;
// The cab the drops keep out of: radius, reach below and above, meters, and 1 while the camera is inside it.
uniform vec4 u_cab;
// Camera minus tower viewpoint, east-north-up, meters.
uniform vec3 u_camFromTower;
// Horizontal position of this frame's origin from a fixed noise origin, in this frame's axes, to fix the puddles in
// the world; only its horizontal part is used.
uniform vec3 u_noiseOffset;
// Rain rate that splashes, millimetres an hour (0 for no splashes), and the splash clock, wrapped, in seconds.
uniform float u_splashRate;
uniform float u_splashTime;
// The camera's horizontal position from the noise origin, wrapped on the CPU to whole cell wraps, meters.
uniform vec2 u_splashOffset;
// The terrain height where the view line meets the ground, in the frame's axes, meters, and 1 when it is known, else 0.
uniform vec2 u_splashGround;

${HASH}

${VALUE_NOISE}

${SPLASHES}

// Soft glow low in the sky, gone 20 degrees either side of the flash and 20 degrees up.
float skyGlowAt(vec3 rd) {
  float up = degrees(asin(clamp(rd.z, 0.0, 1.0))) / 20.0;
  if (up >= 1.0) {
    return 0.0;
  }
  vec2 toFlash = normalize(u_flashPos.xy - u_camPosEnu.xy);
  float across = degrees(acos(clamp(dot(normalize(rd.xy), toFlash), -1.0, 1.0))) / 20.0;
  float fall = max(1.0 - across * across - up * up, 0.0);
  return u_flash * u_skyGlowPeak * fall * fall;
}

vec3 scenePoint(vec2 uv, float dist) {
  return u_camPosEnu + viewRayEnu(uv) * dist;
}

// Whether the depth jumps on both sides of a pixel along one screen axis.
bool isolated(float before, float after, float dist) {
  return min(abs(before - dist), abs(after - dist)) > 0.05 * dist;
}

// 1 where the surface runs on through the pixel, falling to 0 with the size of a drop to something farther
// off beside it. Along any plane 1 / distance changes evenly from pixel to pixel, however flat the view, so
// the bend is 0 there; it is negative at the foot of a wall and beside something nearer, where the pixel's
// own ground still gives its slope. Level ground seen down (sine) changes by slope a pixel.
float unbroken(vec2 before, vec2 after, float dist, float down) {
  float slope = 2.0 / (czm_projection[1][1] * czm_viewport.w * max(down, 0.01));
  vec2 bend = 2.0 - dist / before - dist / after;
  return 1.0 - smoothstep(0.02 + 2.0 * slope, 0.06 + 4.0 * slope, max(bend.x, bend.y));
}

// Whether the surface runs on through the pixel, along x and along y. Where two terrain triangles meet,
// antialiasing can take the pixel's depth from beside its middle, so it lies off the line through its neighbours
// by up to half a step to the next pixel: at most 0.73 of the smaller steps on the two axes together. At the edge
// of an object it lies off by far more.
bvec2 runsOn(vec2 before, vec2 after, float dist) {
  vec2 nearer = min(abs(before - dist), abs(after - dist));
  return lessThan(abs(0.5 * (before + after) - dist), vec2(0.75 * (nearer.x + nearer.y)));
}

// Surface normal rebuilt from the depth around the pixel: from neighbour to neighbour where the surface runs on,
// so that the pixel's own depth cannot tilt it and leave a row of dry dots along a terrain seam, else to the nearer
// neighbour on each axis.
// A pixel with no neighbour on its own surface (an aircraft's or roof's edge) has no usable slope and
// would flare as a white dot, so it faces up. known is how far the slope can be trusted (0 to 1): not at
// all there, and less the larger the depth jump beside the pixel.
vec3 surfaceNormal(vec2 uv, float dist, vec3 p, out float known) {
  known = 0.0;
  vec2 px = 1.0 / czm_viewport.zw;
  vec2 right = vec2(px.x, 0.0);
  vec2 up = vec2(0.0, px.y);
  float distL = sceneDistance(uv - right);
  float distR = sceneDistance(uv + right);
  float distD = sceneDistance(uv - up);
  float distU = sceneDistance(uv + up);
  if (isolated(distL, distR, dist) || isolated(distD, distU, dist)) {
    return vec3(0.0, 0.0, 1.0);
  }
  known = unbroken(vec2(distL, distD), vec2(distR, distU), dist, max(u_camPosEnu.z - p.z, 0.0) / dist);
  vec3 r = scenePoint(uv + right, distR) - p;
  vec3 l = p - scenePoint(uv - right, distL);
  vec3 u = scenePoint(uv + up, distU) - p;
  vec3 d = p - scenePoint(uv - up, distD);
  bvec2 through = runsOn(vec2(distL, distD), vec2(distR, distU), dist);
  vec3 dx = through.x ? r + l : dot(r, r) < dot(l, l) ? r : l;
  vec3 dy = through.y ? u + d : dot(u, u) < dot(d, d) ? u : d;
  vec3 n = normalize(cross(dx, dy));
  // The rim of a flat roof drops off too, but its slope comes out dead level, as a curved top's edge never does.
  known = max(known, smoothstep(0.99, 0.999, n.z));
  return n;
}

// How much of the flash's light the surface at this pixel takes.
float surfaceFlash(vec3 p, vec3 normal, float dist) {
  vec3 n = normalize(mix(normal, vec3(0.0, 0.0, 1.0), smoothstep(1500.0, 4000.0, dist)));
  vec3 toFlash = u_flashPos - p;
  float range = length(toFlash);
  // The lit cloud is broad, so its light comes from higher than the flash's centre.
  vec3 dir = normalize(toFlash / range + vec3(0.0, 0.0, 0.45));
  float facing = 0.3 * (0.5 + 0.5 * n.z) + 0.9 * max(dot(n, dir), 0.0);
  return u_flash * facing / (1.0 + (range * range) / (9000.0 * 9000.0));
}

// How wet the surface at this pixel is: level ground, roofs included, but no wall and no edge.
float wetWeight(vec3 n, float known, float dist) {
  return u_wetness * known * smoothstep(0.85, 0.97, n.z) * (1.0 - smoothstep(4000.0, 8000.0, dist));
}

const float PUDDLE_FROM = ${glslFloat(FILM_PUDDLES.noiseFrom)};
const float PUDDLE_TO = ${glslFloat(FILM_PUDDLES.noiseFrom + FILM_PUDDLES.noiseSoft)};
const float PUDDLE_SHARE = ${glslFloat(FILM_PUDDLES.share)};

// Puddles, 0 to 1, fixed in the world: those of the film, and the pools of standing water, which grow out of the same
// places. Far away, where a pixel covers several of them, their mean.
float puddles(vec3 p, float dist, float down) {
  vec2 world = p.xy + u_noiseOffset.xy;
  float n = 0.7 * valueNoise(vec3(world / 9.0, 0.0)) + 0.3 * valueNoise(vec3(world / 2.6, 9.0));
  float footprintM = 2.0 * dist / (czm_projection[1][1] * czm_viewport.w * max(down, 0.02));
  float far = smoothstep(2.0, 9.0, footprintM);
  float film = mix(smoothstep(PUDDLE_FROM, PUDDLE_TO, n), PUDDLE_SHARE, far);
  return max(film, mix(smoothstep(u_pools.y, u_pools.z, n), u_pools.x, far));
}

// Screen position of a point in the stage's frame (xy, 0 to 1) and its depth along the view (z, negative behind).
vec3 screenPoint(vec3 p) {
  vec3 eye = mat3(czm_view) * ((p - u_camPosEnu) * u_ecefToEnu);
  vec4 clip = czm_projection * vec4(eye, 1.0);
  return vec3(clip.xy / clip.w * 0.5 + 0.5, clip.w);
}

const int MIRROR_STEPS = 9;
const int MIRROR_REFINES = 1;
// Depth looked up beside a hit, to fade it towards the object's edge
const int MIRROR_EDGE_STEPS = 2;
// Blur taps on each side of the mirrored point
const int MIRROR_BLUR = 2;

// How far a point of the mirrored ray lies behind what is drawn at its pixel, in meters; negative in front of it.
float behindScene(vec3 q, out vec2 at) {
  vec3 screen = screenPoint(q);
  at = screen.xy;
  if (screen.z <= 0.0 || any(lessThan(at, vec2(0.0))) || any(greaterThan(at, vec2(1.0)))) {
    return -SKY_DISTANCE;
  }
  return length(q - u_camPosEnu) - sceneDistance(at);
}

// Scene colour around a mirrored point, smeared up and down as a rough wet surface does. The taps lie spacing
// apart, close enough to run together.
vec3 mirroredColor(vec2 at, float spacing) {
  // Direct3D's compiler moves a read that needs derivatives, and all it hangs on, out of the branch it stands in.
  vec3 sum = 3.0 * textureLod(colorTexture, at, 0.0).rgb;
  for (int i = 1; i <= MIRROR_BLUR; i++) {
    vec2 off = vec2(0.0, float(i) * spacing);
    sum += float(3 - i) * (textureLod(colorTexture, at + off, 0.0).rgb + textureLod(colorTexture, at - off, 0.0).rgb);
  }
  return sum / 9.0;
}

// How far inside the object a hit lies, 0 to 1: beyond the object's top and sides the scene is far behind the
// ray. One look goes up to the left and one farther up to the right, so every edge fades over two steps.
float insideObject(vec2 at, float spacing, float hit, float thickness) {
  float inside = 0.0;
  for (int i = 1; i <= MIRROR_EDGE_STEPS; i++) {
    float side = i == 1 ? -1.0 : 1.0;
    vec2 off = 2.0 * spacing * vec2(side * czm_viewport.w / czm_viewport.z, float(i));
    float beyond = sceneDistance(at + off) - hit;
    inside += 1.0 - smoothstep(0.5 * thickness, thickness, beyond);
  }
  return inside / float(MIRROR_EDGE_STEPS);
}

// Searches the drawn scene along the mirrored ray. Returns the light found (rgb) and how sure it is (a).
vec4 mirroredLight(vec3 p, vec3 dir, float dist) {
  float reach = clamp(dist, 50.0, 1500.0);
  float from = 0.0;
  for (int i = 1; i <= MIRROR_STEPS; i++) {
    float to = reach * pow(float(i) / float(MIRROR_STEPS), 1.4);
    vec2 at;
    float behind = behindScene(p + dir * to, at);
    // Farther behind than the step explains, the ray passes behind something nearer, which it does not meet.
    float thickness = 2.0 * (to - from) + 0.01 * dist + 1.0;
    if (behind > 0.0 && behind < thickness) {
      // About one pixel apart where the object meets the ground, wider with the way the light has come.
      float spacing = 1.0 / czm_viewport.w + 0.008 * to / (dist + to);
      float sure = 1.0 - smoothstep(0.5 * thickness, thickness, behind);
      float stepStart = from;
      float stepEnd = to;
      for (int k = 0; k < MIRROR_REFINES; k++) {
        float middle = 0.5 * (from + to);
        float middleBehind = behindScene(p + dir * middle, at);
        if (middleBehind > 0.0 && middleBehind < thickness) {
          to = middle;
          behind = middleBehind;
        } else {
          from = middle;
        }
      }
      // Back along the ray by how far it has gone behind, to where it met the surface. Without this the picture
      // breaks into rows, one a step, most of all at cabin windows, which are holes in the depth.
      float away = dot(dir, normalize(p + dir * to - u_camPosEnu));
      float met = clamp(to - behind / max(away, 0.5), stepStart, stepEnd);
      vec3 q = p + dir * met;
      at = screenPoint(q).xy;
      sure *= insideObject(at, spacing, length(q - u_camPosEnu), thickness);
      vec2 fade = vec2(0.04, 0.08);
      vec2 edge = smoothstep(vec2(0.0), fade, at) * smoothstep(vec2(0.0), fade, 1.0 - at);
      sure *= 1.0 - smoothstep(0.75, 1.0, met / reach);
      return vec4(mirroredColor(at, spacing), sure * edge.x * edge.y);
    }
    from = to;
  }
  return vec4(0.0);
}

// The scene colour of ground that is this wet: darker and deeper, with the sky and the lights on it.
vec3 wetGround(vec3 dry, vec3 p, vec3 rd, float dist, float wet) {
  float down = clamp(-rd.z, 0.0, 1.0);
  float pool = puddles(p, dist, down) * u_wetLook.w * u_wetness;
  float grey = dot(dry, vec3(0.299, 0.587, 0.114));
  // Night ground is near black already, so it keeps more of what the lamps give it. White is mostly paint,
  // on aircraft and markings, which takes up no water and hardly darkens.
  float darken = u_wetLook.x * wet * mix(0.5, 1.0, u_lightLevel) * (1.0 - 0.75 * smoothstep(0.55, 0.8, grey));
  vec3 ground = max(mix(vec3(grey), dry, 1.0 + 0.5 * darken), 0.0) * (1.0 - darken);
  // Schlick: 0.02 seen from above. At a grazing angle standing water shows nearly all of the sky, while the
  // grain of tarmac and grass, facing every way, never does. Lit things stand out from it far sooner.
  float grazing = pow(1.0 - down, 5.0);
  float fresnel = 0.02 + mix(0.45, 0.98, pool) * grazing;
  vec3 up = vec3(rd.xy, abs(rd.z));
  vec3 sky = mix(u_sheenAway, u_sheenToward, sunFacing(up));
  float shine = fresnel * wet;
  float skyShare = clamp(shine * u_wetLook.y, 0.0, 0.9);
  vec3 shown = mix(ground, sky, skyShare);
  if (u_wetLook.z > 0.0) {
    vec4 mirrored = mirroredLight(p, up, dist);
    float mirrorShare = wet * (0.03 + mix(0.75, 0.97, pool) * grazing) * u_wetLook.z;
    vec3 lit = mix(ground, mirrored.rgb, clamp(mirrorShare, 0.0, 0.8));
    shown = mix(shown, lit, mirrored.a);
  }
  return shown;
}

// Whether a scene point belongs to the tower cab the camera is in, whose floor and desks stay dry.
bool insideCab(vec3 p) {
  vec3 c = p - u_camPosEnu + u_camFromTower;
  return u_cab.w > 0.5 && length(c.xy) < u_cab.x && c.z > -u_cab.y && c.z < u_cab.z;
}
`

/** The clouds the first pass drew, laid over the composite's pixels */
const CLOUD_UPSAMPLE = /* glsl */ `uniform sampler2D cloudTexture;
// 1 to hold the clouds' edges to the scene's, 0 for a plain bilinear upsample.
uniform float u_depthAwareUpsample;

// How far a cloud texel's scene distance may be from the pixel's, as a share of the larger: in full up to LIKE_FULL,
// not at all from LIKE_NONE.
const float LIKE_FULL = 0.05;
const float LIKE_NONE = 0.1;

// The weights of four cloud texels, given their places, by how alike their scene distances and the pixel's are. Sky is
// like sky alone. Without a texel alike, the nearest in distance.
vec4 depthAwareWeights(vec4 weights, vec4 us, vec4 vs, float dist) {
  vec4 dists = vec4(
    sceneDistance(cloudDepthUv(vec2(us.x, vs.x))),
    sceneDistance(cloudDepthUv(vec2(us.y, vs.y))),
    sceneDistance(cloudDepthUv(vec2(us.z, vs.z))),
    sceneDistance(cloudDepthUv(vec2(us.w, vs.w)))
  );
  vec4 gaps = abs(dists - dist) / max(dists, vec4(dist));
  gaps += abs(step(SKY_DISTANCE, dists) - step(SKY_DISTANCE, dist));
  if (all(lessThanEqual(gaps, vec4(LIKE_FULL)))) {
    return weights;
  }
  vec4 alike = weights * (1.0 - smoothstep(LIKE_FULL, LIKE_NONE, gaps));
  float total = dot(alike, vec4(1.0));
  if (total < 1.0e-4) {
    alike = vec4(lessThanEqual(gaps, vec4(min(min(gaps.x, gaps.y), min(gaps.z, gaps.w)))));
    total = dot(alike, vec4(1.0));
  }
  return alike / total;
}

// The clouds at a pixel, from the four cloud texels round it. Their colour is premultiplied, so it is weighted with the
// alpha.
vec4 upsampledCloud(vec2 uv, float dist) {
  ivec2 size = textureSize(cloudTexture, 0);
  vec2 at = uv * vec2(size) - 0.5;
  vec2 f = fract(at);
  ivec2 low = clamp(ivec2(floor(at)), ivec2(0), size - 1);
  ivec2 high = clamp(ivec2(floor(at)) + 1, ivec2(0), size - 1);
  mat4 clouds = mat4(
    texelFetch(cloudTexture, low, 0),
    texelFetch(cloudTexture, ivec2(high.x, low.y), 0),
    texelFetch(cloudTexture, ivec2(low.x, high.y), 0),
    texelFetch(cloudTexture, high, 0)
  );
  // Nothing to weigh in a clear part of the sky, nor while there are no clouds.
  if (clouds == mat4(0.0)) {
    return vec4(0.0);
  }
  vec4 weights = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y);
  if (u_depthAwareUpsample > 0.5) {
    vec2 from = (vec2(low) + 0.5) / vec2(size);
    vec2 to = (vec2(high) + 0.5) / vec2(size);
    weights = depthAwareWeights(weights, vec4(from.x, to.x, from.x, to.x), vec4(from.y, from.y, to.y, to.y), dist);
  }
  return clouds * weights;
}`

/** What the weather stage is built to draw besides fog, lightning and wet ground; the rest is not in its shaders */
export interface WeatherStageForm {
  /** Whether a pass draws clouds, for the composite to lay over the scene */
  clouds: boolean
  /** Whether snow lies on the ground */
  snow: boolean
  /** What snow the wind carries over the ground, null for none */
  blowingSnow: BlowingSnowKind | null
}

/** The line of the composite that lays the snow on the ground */
const SNOW_ON_SCENE = /* glsl */ `  if (u_snow.x > 0.0 && dist > 6.0 && dist < SKY_DISTANCE) {
    scene.rgb = snowOnScene(scene, uv, dist, rd);
  }
`

/** The line of the composite that draws the snow the wind carries */
const BLOWN_ON_SCENE = '  scene.rgb = blowingSnow(scene, uv, dist, rd);\n'

/** The functions of both kinds of snow, as far as the form has them */
function snowFunctions({ snow, blowingSnow }: WeatherStageForm): string {
  if (!snow && !blowingSnow) return ''
  return [SNOW_LIGHT, snow ? SNOW_COVER : '', blowingSnow ? blowingSnowGlsl(blowingSnow) : ''].join('\n')
}

/**
 * The fragment shader of the composite pass
 *
 * @param form - What it draws; a part left out leaves no text behind
 */
export function weatherCompositeFs(form: WeatherStageForm): string {
  const { clouds, snow, blowingSnow } = form
  const drawn = clouds ? 'fogged * (1.0 - cloud.a) + cloud.rgb' : 'fogged'
  const ofSnow = snowFunctions(form)
  // With either snow the scene's alpha carries the share open to snow, which ends here.
  const alpha = ofSnow ? '1.0' : 'scene.a'
  return /* glsl */ `
${COMPOSITE_HEAD}
${clouds ? `${CLOUD_UPSAMPLE}\n` : ''}${ofSnow}
void main() {
  vec2 uv = v_textureCoordinates;
  vec4 scene = textureLod(colorTexture, uv, 0.0);
  float dist = sceneDistance(uv);
${clouds ? '  vec4 cloud = upsampledCloud(uv, dist);\n' : ''}  vec3 rd = viewRayEnu(uv);
  // Nothing nearer than 6 m is wet or lit, so the tower cab stays as it is.
  vec3 p = vec3(0.0);
  vec3 n = vec3(0.0, 0.0, 1.0);
  float known = 0.0;
  if ((u_wetness > 0.0 || u_flash > 0.0) && dist > 6.0 && dist < SKY_DISTANCE) {
    p = scenePoint(uv, dist);
    n = surfaceNormal(uv, dist, p, known);
  }
  if (u_wetness > 0.0 && dist > 6.0 && dist < SKY_DISTANCE) {
    float wet = insideCab(p) ? 0.0 : wetWeight(n, known, dist);
    if (wet > 0.0) {
      scene.rgb = wetGround(scene.rgb, p, rd, dist, wet);
      float splash = splashGround(p);
      if (u_splashRate > 0.0 && splash > 0.0) {
        scene.rgb += max(1.0 - scene.rgb, 0.0) * splash * splashLight(rd, dist, wet);
      }
    }
  }
${snow ? SNOW_ON_SCENE : ''}${blowingSnow ? BLOWN_ON_SCENE : ''}  if (u_flash > 0.0 && dist > 6.0 && dist < SKY_DISTANCE) {
    float lit = surfaceFlash(p, n, dist);
    float gain = lit * mix(2.2, 0.5, u_lightLevel);
    vec3 added = scene.rgb * gain + vec3(0.045, 0.05, 0.06) * lit;
    // A soft shoulder: dark ground takes the light in full, and nothing passes 0.95 however near the
    // flash, so pavement stays below white and lit windows do not blow out.
    float room = max(0.95 - max(scene.r, max(scene.g, scene.b)), 0.0);
    if (room > 0.0) {
      scene.rgb += room * (1.0 - exp(-added / room));
    }
  }
  // Before the fog, so that the fog swallows the glow together with the skyline in front of it.
  if (u_flash > 0.0 && dist >= SKY_DISTANCE) {
    scene.rgb = mix(scene.rgb, vec3(1.0), skyGlowAt(rd));
  }
  float fogT = fogTransmittance(u_camPosEnu, rd, dist);
  vec3 fogged = mix(${fogAlongRay(blowingSnow)}, scene.rgb, fogT);
  out_FragColor = vec4(${drawn}, ${alpha});
}
`
}
