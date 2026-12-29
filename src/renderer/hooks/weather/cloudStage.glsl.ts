import { WEATHER_DAYLIGHT_END_SINE, WEATHER_DAYLIGHT_START_SINE } from '@/constants'
import {
  CLOUD_HAZE_COVERAGE,
  CLOUD_HAZE_VISIBILITY_M,
  CLOUD_NOISE,
  CLOUD_OCTAVES,
  CLOUD_OCTAVES_FADE_COVERAGE,
  CLOUD_PHASE,
  CLOUD_ROLL_OFF_KNEE,
  CLOUD_STORM,
  CLOUD_SUN_FADE_SINE,
  WET_GROUND_SPLASHES,
} from '@/constants/weather'
import { SNOW_COVER } from '@/hooks/weather/snowCover.glsl'
import { CLOUD_CELL_MAP_CELLS, STORM_MAP_REACH } from '@/utils/cloudNoise'

/**
 * GLSL for the cloud and fog post-process stages drawn by `useCesiumWeatherStages`.
 *
 * Both stages work in a local east-north-up frame anchored on the airport's
 * ground (z = meters above the airport). The camera position in that frame is
 * computed on the CPU in double precision and passed as `u_camPosEnu`; ray
 * directions come from Cesium's inverse projection and inverse view. A flash of
 * lightning lights the clouds in the cloud pass, and the scene and the open sky
 * in the composite, only while `u_flash` is above 0. Rain darkens the ground and
 * gives it a sheen in the composite, only while `u_wetness` is above 0, and
 * splashes on it near the terrain the camera looks at, only while `u_splashRate` is above 0 too.
 * The clouds are shaped from two cubes of noise (`utils/cloudNoise.ts`) that repeat through the sky. A layer is
 * either a sheet, one field of noise under a threshold, or clouds that stand apart, each on a place of the cell map
 * with a flat base and an outline of its own; `utils/cloudForm.ts` picks which and gives the numbers.
 * Cumulonimbus are storms of a map of their own, each a body of turrets under an anvil.
 * Layers whose slabs overlap take turns along the ray, in the order of distance.
 * Cloud layers sit on a datum that falls away with the earth's curvature (`deckZ`),
 * mirrored on the CPU in `utils/cloudDeckGeometry.ts`.
 *
 * Scene distance per pixel comes from the stage's `depthTexture`. With the
 * logarithmic depth buffer the stage is compiled with LOG_DEPTH, and
 * `czm_windowToEyeCoordinates(vec2, float)` undoes the log encoding and returns
 * an eye position whose w is 1 / depthFromCamera, so xyz / w is the eye-space
 * point. A cleared depth of 1.0 means nothing was drawn (sky).
 */

const COMMON = /* glsl */ `
uniform sampler2D colorTexture;
uniform sampler2D depthTexture;
uniform vec3 u_camPosEnu;
uniform mat3 u_ecefToEnu;
uniform float u_visibility;
uniform float u_fogExtinction;
uniform float u_fogHeightScale;
uniform vec3 u_fogTint;
uniform float u_fogGlow;
// Lightning: strength of the flash (0 for none) and its place, z being the height above the curved datum.
uniform float u_flash;
uniform vec3 u_flashPos;
in vec2 v_textureCoordinates;

const float SKY_DISTANCE = 1.0e6;

float sceneDistance(vec2 uv) {
  float rawDepth = texture(depthTexture, uv).r;
  if (rawDepth >= 1.0) {
    return SKY_DISTANCE;
  }
  // Called through czm_windowToEyeCoordinates: Cesium injects a built-in file only for the
  // name the file is keyed by, and czm_screenToEyeCoordinates lives in that file.
  vec4 eye = czm_windowToEyeCoordinates(uv * czm_viewport.zw + czm_viewport.xy, rawDepth);
  return min(length(eye.xyz / eye.w), SKY_DISTANCE);
}

// The place of the one full-resolution depth pixel that the cloud texel centred on uv stands for. At half resolution the
// centre lies on the corner of four pixels; the offset picks one of them, and lies clear of the rounding at every scale.
vec2 cloudDepthUv(vec2 uv) {
  vec2 size = vec2(textureSize(depthTexture, 0));
  return (floor(uv * size + 0.29) + 0.5) / size;
}

vec3 viewRayEnu(vec2 uv) {
  vec4 p = czm_inverseProjection * vec4(uv * 2.0 - 1.0, 0.0, 1.0);
  vec3 dirEye = normalize(p.xyz / p.w);
  vec3 dirWc = mat3(czm_inverseView) * dirEye;
  return normalize(u_ecefToEnu * dirWc);
}

vec3 sunEnu() {
  return normalize(u_ecefToEnu * czm_sunDirectionWC);
}

float daylight() {
  return smoothstep(${WEATHER_DAYLIGHT_START_SINE}, ${WEATHER_DAYLIGHT_END_SINE}, sunEnu().z);
}

// Neutral fog grey of the clouds' shadow side at night and under an overcast without fog.
const vec3 FOG_GREY = vec3(0.62, 0.66, 0.70);

// Colour the low sun adds to the fog, round its direction.
const vec3 GLOW_COLOR = vec3(1.0, 0.72, 0.42);

vec3 fogColor(vec3 rd) {
  vec3 sun = sunEnu();
  vec3 fog = u_fogTint * (0.08 + 0.92 * daylight());
  // The glow lies round the sun's direction, only while the sun is low, and never shows after dusk.
  float low = smoothstep(-0.12, 0.0, sun.z) * (1.0 - smoothstep(0.06, 0.35, sun.z));
  fog += GLOW_COLOR * u_fogGlow * low * pow(max(dot(rd, sun), 0.0), 8.0);
  return min(fog, vec3(1.0));
}

// Length of the segment from ro over distance d along rd that lies below the anchor ground (z < 0).
float fogBelowGroundLength(vec3 ro, vec3 rd, float d) {
  float h1 = ro.z + rd.z * d;
  if (ro.z >= 0.0 && h1 >= 0.0) {
    return 0.0;
  }
  if (ro.z < 0.0 && h1 < 0.0) {
    return d;
  }
  float tGround = -ro.z / rd.z;
  return ro.z < 0.0 ? tGround : d - tGround;
}

// Transmittance of height fog between the camera and distance d along rd.
// Density is (1 / visibility) * exp(-max(height, 0) / u_fogHeightScale): never denser than at
// the anchor ground, so terrain below it is not drowned. Below the ground the density is
// constant; above it the integral is analytic, starting at the camera or at the ground.
// u_fogExtinction is the optical depth at ground level over the visibility distance: ln 20, which
// leaves 5 percent of the contrast there, times the fog intensity setting.
float fogTransmittance(vec3 ro, vec3 rd, float d) {
  if (u_visibility <= 0.0) {
    return 1.0;
  }
  float below = fogBelowGroundLength(ro, rd, d);
  float above = d - below;
  float integral = below / u_visibility;
  float base = exp(-max(ro.z, 0.0) / u_fogHeightScale) / u_visibility;
  float k = rd.z / u_fogHeightScale;
  if (abs(k * above) < 1.0e-4) {
    integral += base * above;
  } else {
    integral += base * (1.0 - exp(min(-k * above, 80.0))) / k;
  }
  return exp(-u_fogExtinction * integral);
}
`

/** A hash of a place, 0 to 1: the grain of the march, and what value noise is made of */
const HASH = /* glsl */ `float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}`

/** Value noise, 0 to 1, for the puddles */
const VALUE_NOISE = /* glsl */ `float valueNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash13(i);
  float n100 = hash13(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash13(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash13(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash13(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash13(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash13(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash13(i + vec3(1.0, 1.0, 1.0));
  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);
  return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
}`

/** The most the detail can add to a density and take from it, as shares of `u_erosion` */
const DETAIL_MOST = 0.5 * (1 + CLOUD_NOISE.fineShare) - CLOUD_NOISE.detailBias
const DETAIL_LEAST = 0.5 * (1 + CLOUD_NOISE.fineShare) + CLOUD_NOISE.detailBias

/** Most raymarch steps the cloud pass takes per layer; the `u_steps` uniform is clamped to it. */
export const CLOUD_STAGE_MAX_STEPS = 256

/** The cloud pass while there is no noise to shape clouds from: a clear sky */
export const NO_CLOUDS_FS = /* glsl */ `
void main() {
  out_FragColor = vec4(0.0);
}
`

export const CLOUD_STAGE_FS = /* glsl */ `
${COMMON}
uniform vec4 u_layer0;
uniform vec4 u_layer1;
uniform vec4 u_layer2;
uniform vec4 u_layer3;
// Per layer (x..w = layer 0..3): 1 when a higher BKN or OVC layer shades it from direct sun.
uniform vec4 u_layerShade;
// Colours of the hour, before the dimming toward night: of the sunlit side of the clouds, and of the side the sky lights.
uniform vec3 u_sunColor;
uniform vec3 u_skyColor;
// Per layer (a column each): distance between its clouds in meters (0 for a sheet), size of the billows, how steeply it
// thickens, how much darker its underside is.
uniform mat4 u_formShape;
// Per layer: share of the cell map filled (for a sheet, the density it holds on top of its noise; for cumulonimbus, how
// far down the strengths of the storm map storms show), how far the billows push the surface, how upright the sides are,
// how much narrower the body is than the top.
uniform mat4 u_formCells;
// Per layer (x..w = layer 0..3): how much lower than the others the lowest clouds end, and 1 for cumulonimbus.
uniform vec4 u_formUneven;
uniform vec4 u_formStorm;
uniform float u_layerCount;
uniform float u_steps;
uniform float u_densityScale;
uniform float u_radius;
// From this frame to the noise field, fixed in the world at the noise origin: its east and north are these axes of
// this frame, taken from the place of this frame's origin. It stays put horizontally when the anchor moves; vertically
// it follows the deck.
uniform vec3 u_noiseEast;
uniform vec3 u_noiseNorth;
uniform vec2 u_noisePlace;
// Per layer slot (x..w = layer 0..3): the noise field's offset with the wind, in meters east and north.
uniform vec4 u_layerDriftX;
uniform vec4 u_layerDriftY;
// Noise that repeats on every axis, its values spread evenly over 0 to 1.
uniform sampler3D u_shapeNoise;
uniform sampler3D u_detailNoise;
// Where clouds that stand apart are: 1 minus the root of the share claimed more strongly, and how tall each is.
uniform sampler2D u_cellMap;
// The same for cumulonimbus: how near the middle of the storm is, and how strong the storm is.
uniform sampler2D u_stormMap;
// How strongly the detail tears the clouds' edges; 0 leaves them smooth and reads no detail.
uniform float u_erosion;

const int MAX_STEPS = ${CLOUD_STAGE_MAX_STEPS};
const float EARTH_R = 6371000.0;
// Of the layer being marched: the offset of its noise field east and north, in meters, and its form.
vec2 g_drift = vec2(0.0);
vec4 g_shape = vec4(0.0);
vec4 g_cells = vec4(0.0);
float g_uneven = 0.0;
bool g_storm = false;
// Of the ray: how much sunlight each octave scatters to the camera against an even spread, and 1 while the sun is up.
vec3 g_phases = vec3(1.0);
float g_sunUp = 0.0;

${HASH}

// Four octaves of value noise, 0 to 1, for the light of a flash. All corners of all octaves go through one loop whose end
// the shader compiler cannot see. Unrolled they would need the most registers of the whole pass at once, and so make the
// GPU work on fewer pixels at a time, flash or not.
float fbm(vec3 p) {
  int corners = 32 * int(min(u_steps, 1.0));
  float sum = 0.0;
  float amplitude = 0.5;
  for (int n = 0; n < MAX_STEPS; n++) {
    if (n >= corners) {
      break;
    }
    vec3 corner = vec3(n & 1, (n >> 1) & 1, (n >> 2) & 1);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    vec3 weight = mix(1.0 - f, f, corner);
    sum += amplitude * weight.x * weight.y * weight.z * hash13(floor(p) + corner);
    if ((n & 7) == 7) {
      p = p * 2.03 + vec3(17.1, 9.7, 3.3);
      amplitude *= 0.5;
    }
  }
  return sum / 0.9375;
}

// Height above the curved deck datum: the earth falls away by d^2/2R at horizontal distance d.
// The parabola keeps float32 precision, where length(p + vec3(0, 0, R)) would lose about half a meter.
float deckZ(vec3 p) {
  return p.z + dot(p.xy, p.xy) / (2.0 * EARTH_R);
}

// Where a point of this frame lies in the noise field, east and north.
vec2 noisePlace(vec3 p) {
  return vec2(dot(u_noiseEast, p), dot(u_noiseNorth, p)) + u_noisePlace;
}

// Billowing noise at a point of the noise field. The slant cuts each repeat of the cube at another height, and the same
// cube looked up far larger and turned lifts some regions and lowers others, so that no two repeats look alike.
float billowNoise(vec3 world, float lod) {
  float climb = dot(world.xy, vec2(${glslFloat(CLOUD_NOISE.shapeSlant.east)}, ${glslFloat(CLOUD_NOISE.shapeSlant.north)}));
  vec3 slanted = vec3(world.xy, world.z + climb);
  float near = textureLod(u_shapeNoise, slanted / vec3(${tileSize(CLOUD_NOISE.shapeTileM)}), lod).r;
  vec2 turned = vec2(0.8 * world.x - 0.6 * world.y, 0.6 * world.x + 0.8 * world.y);
  float wide = textureLod(u_shapeNoise, vec3(turned, world.z) / ${glslFloat(CLOUD_NOISE.wideTileM)}, 0.0).r;
  return near + (wide - 0.5) * ${glslFloat(CLOUD_NOISE.wideShare)};
}

// What the fine noise adds to or takes from a density near the cloud's edge: hollows and wisps at the base, small
// billows at the top. Afar, where a pixel is wider than its grains, it fades out, the finer lookup first.
float edgeDetail(vec3 world, float hf, float dist) {
  float lod = max(log2(dist / ${glslFloat(CLOUD_NOISE.detailSharpM)}), 0.0);
  float detail = textureLod(u_detailNoise, world / vec3(${tileSize(CLOUD_NOISE.detailTileM)}), lod).r - 0.5;
  if (dist < ${glslFloat(CLOUD_NOISE.fineEndM)}) {
    float fine = textureLod(u_detailNoise, world / vec3(${tileSize(CLOUD_NOISE.fineTileM)}), 0.0).r - 0.5;
    float fineFade = 1.0 - smoothstep(${glslFloat(CLOUD_NOISE.fineFadeM)}, ${glslFloat(CLOUD_NOISE.fineEndM)}, dist);
    detail += ${glslFloat(CLOUD_NOISE.fineShare)} * fineFade * fine;
  }
  float fade = 1.0 - smoothstep(${glslFloat(CLOUD_NOISE.detailFadeM)}, ${glslFloat(CLOUD_NOISE.detailEndM)}, dist);
  float e = u_erosion * fade * (detail * mix(-1.0, 1.0, smoothstep(0.1, 0.5, hf)) - ${glslFloat(CLOUD_NOISE.detailBias)});
  // What is added would end in a level cut face where the slab does, so it fades out there; what is taken away stays.
  float rim = smoothstep(0.0, ${glslFloat(CLOUD_NOISE.detailRim.foot)}, hf) * (1.0 - smoothstep(${glslFloat(CLOUD_NOISE.detailRim.top)}, 1.0, hf));
  return min(e, e * rim);
}

// Tears a density near its edge with the detail noise. Only there can the detail change anything: elsewhere it cannot
// lift the density above 0 or bring it below 1.
float tornDensity(float d, vec3 world, float hf, float dist) {
  bool atEdge = d > -${glslFloat(DETAIL_MOST)} * u_erosion && d < 1.0 + ${glslFloat(DETAIL_LEAST)} * u_erosion;
  if (u_erosion > 0.0 && atEdge && dist < ${glslFloat(CLOUD_NOISE.detailEndM)}) {
    d += edgeDetail(world, hf, dist);
  }
  return clamp(d, 0.0, 1.0);
}

float sheetDensity(vec3 world, float hf, float dist, float coverage) {
  float shape = smoothstep(0.0, 0.12, hf) * (1.0 - smoothstep(0.5, 1.0, hf));
  float lod = max(log2(dist / (${glslFloat(CLOUD_NOISE.shapeSharpM)} * g_shape.y)), 0.0);
  // Stretched so that the coverage threshold leaves the share of sky covered that each cover code stands for.
  float n = clamp((billowNoise(world / g_shape.y, lod) - ${glslFloat(CLOUD_NOISE.low)}) / ${glslFloat(CLOUD_NOISE.high - CLOUD_NOISE.low)}, 0.0, 1.0);
  // Afar an overcast sheet closes up, where its thin places would line up into rows with the repeats of the noise.
  float closed = coverage < ${glslFloat(CLOUD_NOISE.overcastCoverage)} ? 0.0 : smoothstep(5000.0, 25000.0, dist);
  float gain = mix(g_shape.z, ${glslFloat(CLOUD_NOISE.edgeGain)}, closed);
  return tornDensity((n * shape + coverage - 1.0) * gain + g_cells.x * shape, world, hf, dist);
}

// The depth of a point in the anvil of a storm, before the billows, and the share of its density left there. out2 is
// the square of the way from the storm's middle to the anvil's rim, h the height as a share of the storm's own, and
// ragged noise that runs the rim in and out.
vec2 anvilDepth(float out2, float h, float ragged) {
  out2 *= 1.0 + ${glslFloat(CLOUD_STORM.anvilRagged)} * (ragged - 0.5);
  float level = h - ${glslFloat(CLOUD_STORM.anvilMiddle)};
  // Its top is flat, and its underside rises towards the rim, steeply where it leaves the body.
  float over = 1.0 - min(out2, 1.0);
  float down = ${glslFloat(CLOUD_STORM.anvilDown)} + ${glslFloat(CLOUD_STORM.anvilFlare)} * over * over * over * over;
  level /= level > 0.0 ? ${glslFloat(CLOUD_STORM.anvilUp)} : down;
  float veil = mix(1.0, ${glslFloat(CLOUD_STORM.veilLeast)}, smoothstep(${glslFloat(CLOUD_STORM.veilFrom)}, 1.0, out2));
  return vec2(${glslFloat(CLOUD_STORM.anvilFirm)} * (1.0 - out2 - level * level), veil);
}

// The same for a storm: a body of turrets that end the lower the farther out they stand, and its anvil on top.
vec2 stormDepth(vec3 world, float hf, float dist) {
  float lod = max(log2(dist / (40.0 * g_shape.x)), 0.0);
  float lean = g_cells.w * ${glslFloat(CLOUD_STORM.lean)} * hf * hf * hf;
  vec2 cell = textureLod(u_stormMap, (world.xy / g_shape.x - vec2(lean, 0.0)) / ${glslFloat(CLOUD_CELL_MAP_CELLS)}, lod).rg;
  float strength = cell.y + g_cells.x - 1.0;
  float away = (1.0 - cell.x) * ${glslFloat(STORM_MAP_REACH)};
  float out2 = away * away / max(strength, ${glslFloat(CLOUD_STORM.leastStrength)});
  // No bulge reaches farther out than this.
  if (strength <= ${glslFloat(CLOUD_STORM.leastStrength)} || out2 > 2.5) {
    return vec2(-10.0, 1.0);
  }
  float h = hf / (1.0 - g_uneven * (1.0 - smoothstep(0.0, ${glslFloat(CLOUD_STORM.fullStrength)}, strength)));
  vec3 turretTile = vec3(vec2(${glslFloat(CLOUD_STORM.turretTileM)}), ${glslFloat(CLOUD_STORM.turretUpM)});
  float turret = textureLod(u_shapeNoise, world / turretTile, 2.0).r;
  float push = 1.0 - ${glslFloat(CLOUD_STORM.turretPush)} * (turret - 0.5);
  float body2 = out2 * (1.0 + ${glslFloat(CLOUD_STORM.taper)} * h) / (1.0 - g_cells.w) * push;
  float lowRoof = ${glslFloat(CLOUD_STORM.turretLow)} + ${glslFloat(CLOUD_STORM.turretSpan)} * turret;
  float roof = mix(1.0, lowRoof, smoothstep(0.05, 0.7, body2));
  vec2 body = vec2(1.0 - body2 - pow(h / roof, g_cells.z), 1.0);
  if (g_cells.w <= 0.0) {
    return body;
  }
  vec2 anvil = anvilDepth(out2, h, turret);
  return anvil.x > body.x ? anvil : body;
}

// How deep a point lies in a cloud that stands apart, before the billows: 1 at the middle of its base, 0 on its
// surface; and the share of its density left there. The first term falls evenly with the area of the cloud from its
// middle out, the second with the height.
vec2 cellDepth(vec3 world, float hf, float dist) {
  if (g_storm) {
    return stormDepth(world, hf, dist);
  }
  float lod = max(log2(dist / (40.0 * g_shape.x)), 0.0);
  vec2 cell = textureLod(u_cellMap, world.xy / (${glslFloat(CLOUD_CELL_MAP_CELLS)} * g_shape.x), lod).rg;
  float out2 = (1.0 - cell.x) * (1.0 - cell.x);
  float top = 1.0 - g_uneven * (1.0 - cell.y);
  return vec2(1.0 - out2 / g_cells.x - pow(hf / top, g_cells.z), 1.0);
}

// That depth with the billows in it: what the density is made from.
float billowedDepth(float depth, vec3 world, float dist) {
  float lod = max(log2(dist / (${glslFloat(CLOUD_NOISE.shapeSharpM)} * g_shape.y)), 0.0);
  float n = textureLod(u_shapeNoise, world / (g_shape.y * vec3(${tileSize(CLOUD_NOISE.shapeTileM)})), lod).r - 0.5;
  return depth + g_cells.y * n;
}

float cellDensity(vec3 world, float hf, float dist) {
  vec2 cell = cellDepth(world, hf, dist);
  if (cell.x < -0.5 * g_cells.y - ${glslFloat(DETAIL_MOST)} * u_erosion / g_shape.z) {
    return 0.0;
  }
  float d = tornDensity(billowedDepth(cell.x, world, dist) * g_shape.z, world, hf, dist);
  return d * smoothstep(0.0, 0.03, hf) * cell.y;
}

// Share of the layer's density left at the rim of the deck.
float deckEdge(vec3 p) {
  return 1.0 - smoothstep(u_radius * 0.75, u_radius, length(p.xy));
}

// Layer: x = base (m above the curved datum), y = thickness (m), z = coverage (0..1), w = active.
float cloudDensity(vec3 p, vec4 layer) {
  float z = deckZ(p);
  float hf = (z - layer.x) / layer.y;
  float edge = deckEdge(p);
  if (hf < 0.0 || hf > 1.0 || edge <= 0.0) {
    return 0.0;
  }
  vec3 world = vec3(noisePlace(p) + g_drift, z);
  float dist = distance(p, u_camPosEnu);
  return edge * (g_shape.x > 0.0 ? cellDensity(world, hf, dist) : sheetDensity(world, hf, dist, layer.z));
}

// Whether a cloud that stands apart can reach a point, whatever its billows; far cheaper than its density.
bool nearCell(vec3 p, vec4 layer) {
  float z = deckZ(p);
  float hf = clamp((z - layer.x) / layer.y, 0.0, 1.0);
  vec3 world = vec3(noisePlace(p) + g_drift, z);
  return cellDepth(world, hf, distance(p, u_camPosEnu)).x > -0.5 * g_cells.y - ${glslFloat(DETAIL_MOST)} * u_erosion / g_shape.z;
}

// How much a cloud that stands apart keeps the sun from a point beside this one, 0 to 1. Its density would do so all or
// nothing, so this grows evenly with the depth in the cloud instead.
float cellShade(vec3 p, vec4 layer) {
  float z = deckZ(p);
  float hf = (z - layer.x) / layer.y;
  if (hf > 1.0) {
    return 0.0;
  }
  vec3 world = vec3(noisePlace(p) + g_drift, z);
  float dist = distance(p, u_camPosEnu);
  return smoothstep(-0.25, 0.6, billowedDepth(cellDepth(world, max(hf, 0.0), dist).x, world, dist));
}

// Light of a flash inside the deck: a hot core and a wide glow, broken up by the cloud between.
vec3 flashLight(vec3 p, vec4 layer) {
  vec3 toFlash = u_flashPos - vec3(p.xy, deckZ(p));
  float d = length(toFlash);
  // The clouds of a cumulonimbus are so wide that from the middle of one the glow has to reach farther to show.
  float reach = d / max(1.0, g_shape.x / 6000.0);
  float glow = 1.5 * exp(-reach / 1100.0) + 0.75 / pow(1.0 + (reach * reach) / (3200.0 * 3200.0), 2.0);
  if (glow < 0.004) {
    return vec3(0.0);
  }
  float between = cloudDensity(p + toFlash / max(d, 1.0) * min(d, 260.0), layer);
  // On the sides of a tall cloud, lumps that kept their shape all the way up would show as stripes.
  float lumpsZ = g_shape.x > 0.0 ? deckZ(p) : 0.0;
  float lumps = fbm(vec3(noisePlace(p) + g_drift, lumpsZ) / 1300.0 + 7.0);
  float broken = mix(1.0, 0.3, between) * (0.35 + 1.3 * smoothstep(0.3, 0.7, lumps));
  return u_flash * glow * broken * mix(1.0, 0.55, daylight()) * vec3(0.80, 0.87, 1.0);
}

// Henyey-Greenstein scattering against an even spread, which is 1.
float henyey(float cosAngle, float g) {
  return (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * cosAngle, 1.5);
}

// A lobe toward the sun and one back, each keeping this share of its narrowness.
float lobes(float cosAngle, float keep) {
  float ahead = henyey(cosAngle, ${glslFloat(CLOUD_PHASE.forward)} * keep);
  float behind = henyey(cosAngle, -${glslFloat(CLOUD_PHASE.back)} * keep);
  return mix(ahead, behind, ${glslFloat(CLOUD_PHASE.backShare)});
}

// 1 at right angles to the sun, so that only the view toward it and the one away from it change.
float phase(float cosAngle, float keep) {
  return mix(1.0, lobes(cosAngle, keep) / lobes(0.0, keep), ${glslFloat(CLOUD_PHASE.strength)});
}

// Works out what the angle between the ray and the sun decides, which is the same all along the ray.
void takeSunAngle(vec3 rd, vec3 sun) {
  const float KEEP = ${glslFloat(CLOUD_OCTAVES.lobes)};
  float cosAngle = dot(rd, sun);
  g_phases = vec3(phase(cosAngle, 1.0), phase(cosAngle, KEEP), phase(cosAngle, KEEP * KEEP));
  g_sunUp = smoothstep(${glslFloat(CLOUD_SUN_FADE_SINE.to)}, ${glslFloat(CLOUD_SUN_FADE_SINE.from)}, sun.z);
}

// Colour of the shadow side: the sky's, and the haze's where cover or haze is thick, so the two meet without a seam.
vec3 shadowColor(float coverage) {
  float overcast = smoothstep(${glslFloat(CLOUD_HAZE_COVERAGE.from)}, ${glslFloat(CLOUD_HAZE_COVERAGE.to)}, coverage);
  float seen = smoothstep(${glslFloat(CLOUD_HAZE_VISIBILITY_M.to)}, ${glslFloat(CLOUD_HAZE_VISIBILITY_M.from)}, u_visibility);
  float hazy = u_visibility > 0.0 ? 1.0 - seen : 0.0;
  // The tint only as far as fog is drawn: without any, nothing else in the view has it.
  vec3 haze = mix(FOG_GREY, u_fogTint, hazy * daylight());
  return mix(u_skyColor, haze, max(max(overcast, hazy), 1.0 - daylight()));
}

// Sunlight left at an optical depth: scattered once, and in two weaker octaves that reach deeper for light scattered
// many times. Those are left out under an overcast, whose underside would leave the colour of the haze it meets.
float sunlight(float tau, float coverage) {
  const float DEPTH = ${glslFloat(CLOUD_OCTAVES.depth)};
  const float LIGHT = ${glslFloat(CLOUD_OCTAVES.light)};
  float plain = exp(-tau);
  float many = g_phases.x * plain;
  many += LIGHT * g_phases.y * exp(-DEPTH * tau);
  many += LIGHT * LIGHT * g_phases.z * exp(-DEPTH * DEPTH * tau);
  many /= 1.0 + LIGHT + LIGHT * LIGHT;
  float covered = smoothstep(${glslFloat(CLOUD_OCTAVES_FADE_COVERAGE.from)}, ${glslFloat(CLOUD_OCTAVES_FADE_COVERAGE.to)}, coverage);
  return mix(plain, many, g_sunUp * (1.0 - covered));
}

// Bends light whose strongest channel is over the knee toward 1, and keeps its hue.
vec3 rollOff(vec3 light) {
  const float KNEE = ${glslFloat(CLOUD_ROLL_OFF_KNEE)};
  float most = max(light.r, max(light.g, light.b));
  if (most <= KNEE) {
    return light;
  }
  float bent = KNEE + (1.0 - KNEE) * (1.0 - exp(-(most - KNEE) / (1.0 - KNEE)));
  return light * (bent / most);
}

// shade: 1 under higher cover, whose sunlit end falls to the colour of the shadow side, so its tops do not shine.
vec3 cloudLight(vec3 p, vec4 layer, float shade, vec3 sun) {
  // A tall cloud is looked through over a part of its width instead, and never blacker than the thickest sheet.
  bool cells = g_shape.x > 0.0;
  float lightStep = cells ? min(layer.y * 0.3, g_shape.x * 0.07) : layer.y * 0.3;
  vec3 towardsSun = p + sun * lightStep;
  float occluder = cells ? cellShade(towardsSun, layer) : cloudDensity(towardsSun, layer);
  float tau = occluder * min(u_densityScale * lightStep * 0.5, 3.6);
  float hf = clamp((deckZ(p) - layer.x) / layer.y, 0.0, 1.0);
  vec3 sky = shadowColor(layer.z);
  vec3 dark = sky * (1.0 - g_shape.w * (1.0 - smoothstep(0.0, 0.7, hf)));
  vec3 bright = mix(u_sunColor, sky, shade);
  float share = 0.35 * hf + 0.65 * sunlight(tau, layer.z);
  // Toward the sun the share passes 1, and the glow goes on top, but not under higher cover.
  vec3 lit = mix(dark, bright, min(share, 1.0)) + bright * max(share - 1.0, 0.0) * (1.0 - shade);
  return rollOff(lit * (0.08 + 0.92 * daylight()));
}

vec4 layerAt(int i) {
  if (i == 0) return u_layer0;
  if (i == 1) return u_layer1;
  if (i == 2) return u_layer2;
  return u_layer3;
}

float layerShade(int i) {
  if (i == 0) return u_layerShade.x;
  if (i == 1) return u_layerShade.y;
  if (i == 2) return u_layerShade.z;
  return u_layerShade.w;
}

vec2 layerDrift(int i) {
  if (i == 0) return vec2(u_layerDriftX.x, u_layerDriftY.x);
  if (i == 1) return vec2(u_layerDriftX.y, u_layerDriftY.y);
  if (i == 2) return vec2(u_layerDriftX.z, u_layerDriftY.z);
  return vec2(u_layerDriftX.w, u_layerDriftY.w);
}

// Makes layer i the one the density and the light are taken of.
void takeForm(int i) {
  g_drift = layerDrift(i);
  g_shape = u_formShape[i];
  g_cells = u_formCells[i];
  g_uneven = u_formUneven[i];
  g_storm = u_formStorm[i] > 0.0;
}

// Exit distance of the ray from the cylinder of radius u_radius around the airport.
float cylinderExit(vec3 ro, vec3 rd) {
  vec2 o = ro.xy;
  vec2 d = rd.xy;
  float a = dot(d, d);
  if (a < 1.0e-8) {
    return SKY_DISTANCE;
  }
  float b = dot(o, d);
  float c = dot(o, o) - u_radius * u_radius;
  float disc = b * b - a * c;
  if (disc < 0.0) {
    return -1.0;
  }
  return (-b + sqrt(disc)) / a;
}

// Interval of t where deckZ(ro + rd * t) <= h, as (lo, hi); lo > hi when empty.
// deckZ along the ray is qc + qb t + qa t^2 with qa >= 0, so the set is one interval.
// The roots use the numerically stable form, which keeps the small root accurate for grazing rays.
vec2 belowLevel(vec3 ro, vec3 rd, float h) {
  const float BIG = 1.0e9;
  float qa = dot(rd.xy, rd.xy) / (2.0 * EARTH_R);
  float qb = rd.z + dot(ro.xy, rd.xy) / EARTH_R;
  float qc = deckZ(ro) - h;
  if (qa < 1.0e-14) {
    if (abs(qb) < 1.0e-7) {
      return qc <= 0.0 ? vec2(-BIG, BIG) : vec2(1.0, -1.0);
    }
    float r = -qc / qb;
    return qb > 0.0 ? vec2(-BIG, r) : vec2(r, BIG);
  }
  float disc = qb * qb - 4.0 * qa * qc;
  if (disc < 0.0) {
    return vec2(1.0, -1.0);
  }
  float s = sqrt(disc);
  float q = -0.5 * (qb + (qb >= 0.0 ? s : -s));
  float r0 = q / qa;
  float r1 = qc / q;
  return vec2(min(r0, r1), max(r0, r1));
}

// The ray's first stretch through the curved slab of one layer, inside the deck's cylinder, as (from, to); empty when
// to is not above from.
vec2 layerStretch(vec3 ro, vec3 rd, float tScene, vec4 layer) {
  vec2 inTop = belowLevel(ro, rd, layer.x + layer.y);
  float t0 = max(inTop.x, 0.0);
  float t1 = min(inTop.y, min(tScene, cylinderExit(ro, rd)));
  vec2 under = belowLevel(ro, rd, layer.x);
  if (under.x <= under.y) {
    if (under.x <= t0 && under.y > t0) {
      t0 = under.y;
    } else if (under.x > t0 && under.x < t1) {
      t1 = under.x;
    }
  }
  return vec2(t0, t1);
}

// What a ray has gathered: the light and what still shows behind it, and the distance of the light, weighted by it.
struct Gathered {
  float transmittance;
  vec3 color;
  float weightedT;
  float weightSum;
};

// Adds a step of length dt at distance t along the ray.
void gather(inout Gathered got, vec3 p, vec4 layer, float shade, vec3 sun, float t, float dt) {
  float density = cloudDensity(p, layer);
  if (density <= 0.0) {
    return;
  }
  float alpha = 1.0 - exp(-density * u_densityScale * dt);
  float contribution = got.transmittance * alpha;
  got.color += contribution * cloudLight(p, layer, shade, sun);
  if (u_flash > 0.0) {
    got.color += contribution * flashLight(p, layer);
  }
  got.weightedT += contribution * t;
  got.weightSum += contribution;
  got.transmittance *= 1.0 - alpha;
}

// Marches a sheet from one distance to at least another, in the even steps its whole stretch is crossed in, and returns
// where the next step starts.
float marchSheet(vec3 ro, vec3 rd, vec2 stretch, vec2 part, vec4 layer, float shade, float jitter, vec3 sun, inout Gathered got) {
  float dt = (stretch.y - stretch.x) / u_steps;
  float step = floor((part.x - stretch.x) / dt + 0.5);
  for (int i = 0; i < MAX_STEPS; i++) {
    float from = stretch.x + dt * step;
    if (step >= u_steps || from >= part.y || got.transmittance < 0.01) {
      break;
    }
    float t = from + dt * jitter;
    gather(got, ro + rd * t, layer, shade, sun, t, dt);
    step += 1.0;
  }
  return step >= u_steps ? stretch.y : stretch.x + dt * step;
}

const int CELL_FINE_STEPS = 4;
// The steps grow with the distance plus this, meters.
const float CELL_STEP_M = 4000.0;
// Share of the preset's steps taken before the finer ones.
const float CELL_STEP_SHARE = 0.75;

// The same for clouds that stand apart. They leave most of the way clear, so it is crossed in steps that only ask
// whether one is near, and each step with one near at either end is taken again in finer ones.
float marchCells(vec3 ro, vec3 rd, vec2 stretch, vec2 part, vec4 layer, float shade, float jitter, vec3 sun, inout Gathered got) {
  float growth = pow((stretch.y + CELL_STEP_M) / (stretch.x + CELL_STEP_M), 1.0 / (CELL_STEP_SHARE * u_steps));
  float from = part.x;
  float next = (from + CELL_STEP_M) * (from > stretch.x ? growth : pow(growth, jitter));
  bool nearFrom = nearCell(ro + rd * from, layer);
  for (int i = 0; i < MAX_STEPS; i++) {
    if (from >= stretch.y || got.transmittance < 0.01) {
      break;
    }
    // A stretch that barely grazes the slab would have steps too short to come any farther.
    float to = min(max(next - CELL_STEP_M, from + 1.0), stretch.y);
    bool nearTo = nearCell(ro + rd * to, layer);
    if (nearFrom || nearTo) {
      // Past the end of its part only a clear way is crossed, which no other layer needs to wait for.
      if (from >= part.y) {
        break;
      }
      float dt = (to - from) / float(CELL_FINE_STEPS);
      for (int k = 0; k < CELL_FINE_STEPS; k++) {
        float t = from + dt * (float(k) + jitter);
        gather(got, ro + rd * t, layer, shade, sun, t, dt);
      }
    }
    from = to;
    nearFrom = nearTo;
    next *= growth;
  }
  return from;
}

// The least of the distances the marches through the layers have come to.
float least(vec4 at) {
  return min(min(at.x, at.y), min(at.z, at.w));
}

// Turns the layers can take on a ray: each is one step at least.
const int MAX_TURNS = 4 * MAX_STEPS;

// Marches the ray through all layers in the order of distance: always on through the layer whose march has come least
// far, until it has passed the next one. Layers whose slabs do not overlap are so marched whole, one after the other;
// those that do take turns, a step or a few at a time.
void marchLayers(vec3 ro, vec3 rd, float tScene, float jitter, vec3 sun, inout Gathered got) {
  // Per layer how far its march has come, SKY_DISTANCE once it has ended.
  vec4 at = vec4(SKY_DISTANCE);
  int count = int(u_layerCount);
  for (int j = 0; j < 4; j++) {
    if (j < count) {
      vec2 stretch = layerStretch(ro, rd, tScene, layerAt(j));
      at = mix(at, vec4(stretch.y > stretch.x ? stretch.x : SKY_DISTANCE), equal(ivec4(0, 1, 2, 3), ivec4(j)));
    }
  }
  for (int n = 0; n < MAX_TURNS; n++) {
    float here = least(at);
    if (here >= SKY_DISTANCE || got.transmittance < 0.01) {
      break;
    }
    int j = at.x == here ? 0 : at.y == here ? 1 : at.z == here ? 2 : 3;
    bvec4 own = equal(ivec4(0, 1, 2, 3), ivec4(j));
    float others = least(mix(at, vec4(SKY_DISTANCE), own));
    takeForm(j);
    vec4 layer = layerAt(j);
    vec2 stretch = layerStretch(ro, rd, tScene, layer);
    // On by one step at least where another layer has come as far.
    vec2 part = vec2(here, min(max(others, here + 1.0), stretch.y));
    float came = g_shape.x > 0.0 ? marchCells(ro, rd, stretch, part, layer, layerShade(j), jitter, sun, got)
                                 : marchSheet(ro, rd, stretch, part, layer, layerShade(j), jitter, sun, got);
    at = mix(at, vec4(came >= stretch.y ? SKY_DISTANCE : came), own);
  }
}

void main() {
  vec2 uv = v_textureCoordinates;
  vec3 ro = u_camPosEnu;
  vec3 rd = viewRayEnu(uv);
  float tScene = sceneDistance(cloudDepthUv(uv));
  vec3 sun = sunEnu();
  float jitter = hash13(vec3(gl_FragCoord.xy, 0.0));

  takeSunAngle(rd, sun);
  Gathered got = Gathered(1.0, vec3(0.0), 0.0, 0.0);
  marchLayers(ro, rd, tScene, jitter, sun, got);

  float alpha = 1.0 - got.transmittance;
  vec3 color = got.color;
  if (got.weightSum > 0.0) {
    float fogT = fogTransmittance(ro, rd, got.weightedT / got.weightSum);
    color = color * fogT + fogColor(rd) * (1.0 - fogT) * alpha;
  }
  out_FragColor = vec4(color, alpha);
}
`

/** A number as a GLSL float literal */
function glslFloat(value: number): string {
  return Number.isInteger(value) ? value.toFixed(1) : String(value)
}

/** A noise cube's size in the sky as the arguments of a GLSL vec3 */
function tileSize({ acrossM, upM }: { acrossM: number; upM: number }): string {
  return `${glslFloat(acrossM)}, ${glslFloat(acrossM)}, ${glslFloat(upM)}`
}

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

export const WEATHER_COMPOSITE_FS = /* glsl */ `
${COMMON}
uniform sampler2D cloudTexture;
// 1 to hold the clouds' edges to the scene's, 0 for a plain bilinear upsample.
uniform float u_depthAwareUpsample;
// Peak of the glow a flash adds to open sky, 0 under a broken or overcast layer.
uniform float u_skyGlowPeak;
// Wet ground: 0 (dry) to 1 (soaked), and its look: x darkening, y sky sheen, z mirrored light, w puddles.
uniform float u_wetness;
uniform vec4 u_wetLook;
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
}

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

// Puddles, 0 to 1, fixed in the world. Far away, where a pixel covers several of them, their mean.
float puddles(vec3 p, float dist, float down) {
  vec2 world = p.xy + u_noiseOffset.xy;
  float n = 0.7 * valueNoise(vec3(world / 9.0, 0.0)) + 0.3 * valueNoise(vec3(world / 2.6, 9.0));
  float footprintM = 2.0 * dist / (czm_projection[1][1] * czm_viewport.w * max(down, 0.02));
  return mix(smoothstep(0.54, 0.74, n), 0.22, smoothstep(2.0, 9.0, footprintM));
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
  vec3 sum = 3.0 * texture(colorTexture, at).rgb;
  for (int i = 1; i <= MIRROR_BLUR; i++) {
    vec2 off = vec2(0.0, float(i) * spacing);
    sum += float(3 - i) * (texture(colorTexture, at + off).rgb + texture(colorTexture, at - off).rgb);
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
  float darken = u_wetLook.x * wet * mix(0.5, 1.0, daylight()) * (1.0 - 0.75 * smoothstep(0.55, 0.8, grey));
  vec3 ground = max(mix(vec3(grey), dry, 1.0 + 0.5 * darken), 0.0) * (1.0 - darken);
  // Schlick: 0.02 seen from above. At a grazing angle standing water shows nearly all of the sky, while the
  // grain of tarmac and grass, facing every way, never does. Lit things stand out from it far sooner.
  float grazing = pow(1.0 - down, 5.0);
  float fresnel = 0.02 + mix(0.45, 0.98, pool) * grazing;
  vec3 up = vec3(rd.xy, abs(rd.z));
  vec3 sky = fogColor(up);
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

${SNOW_COVER}

void main() {
  vec2 uv = v_textureCoordinates;
  vec4 scene = texture(colorTexture, uv);
  float dist = sceneDistance(uv);
  vec4 cloud = upsampledCloud(uv, dist);
  vec3 rd = viewRayEnu(uv);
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
  if (u_snow.x > 0.0 && dist > 6.0 && dist < SKY_DISTANCE) {
    scene.rgb = snowOnScene(scene.rgb, uv, dist, rd);
  }
  if (u_flash > 0.0 && dist > 6.0 && dist < SKY_DISTANCE) {
    float lit = surfaceFlash(p, n, dist);
    float gain = lit * mix(2.2, 0.5, daylight());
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
  vec3 fogged = mix(fogColor(rd), scene.rgb, fogT);
  out_FragColor = vec4(fogged * (1.0 - cloud.a) + cloud.rgb, scene.a);
}
`
