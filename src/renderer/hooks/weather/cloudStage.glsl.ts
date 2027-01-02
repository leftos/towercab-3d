import {
  type BlowingSnowKind,
  CLOUD_HAZE_COVERAGE,
  CLOUD_HAZE_VISIBILITY_M,
  CLOUD_NOISE,
  CLOUD_OCTAVES,
  CLOUD_OCTAVES_FADE_COVERAGE,
  CLOUD_PHASE,
  CLOUD_ROLL_OFF_KNEE,
  CLOUD_STORM,
  CLOUD_SUN_FADE_SINE,
  WEATHER_STAGE_PRESETS,
  type WeatherStageQuality,
} from '@/constants/weather'
import { fogAlongRay, hasPaleLowSky, LOW_SKY } from '@/hooks/weather/lowSky.glsl'
import { SCENE_DISTANCE, VIEW_RAY_ENU } from '@/hooks/weather/sceneRay.glsl'
import { CLOUD_CELL_MAP_CELLS, CLOUD_DETAIL_SIZE, CLOUD_SHAPE_SIZE, STORM_MAP_REACH } from '@/utils/cloudNoise'

/**
 * GLSL for the cloud pass of the weather stage drawn by `useCesiumWeatherStages`, and what its composite pass
 * (`compositeStage.glsl.ts`) shares with it.
 *
 * Both passes work in a local east-north-up frame anchored on the airport's
 * ground (z = meters above the airport). The camera position in that frame is
 * computed on the CPU in double precision and passed as `u_camPosEnu`; ray
 * directions come from Cesium's inverse projection and inverse view. A flash of
 * lightning lights the clouds, only while `u_flash` is above 0.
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

/** How much is seen through the fog; needs the uniforms u_visibility, u_fogExtinction and u_fogHeightScale */
export const FOG_TRANSMITTANCE = /* glsl */ `// Length of the segment from ro over distance d along rd that lies below the anchor ground (z < 0).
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
}`

/** What both passes of the stage start with: their uniforms, the pixel's distance and ray, and the fog */
export const COMMON = /* glsl */ `
uniform sampler2D colorTexture;
uniform sampler2D depthTexture;
uniform vec3 u_camPosEnu;
uniform mat3 u_ecefToEnu;
uniform float u_visibility;
uniform float u_fogExtinction;
uniform float u_fogHeightScale;
// The fog's colours of the hour toward the sun and away from it, the sun's level direction (east, north) and the power
// that narrows the glow round it.
uniform vec3 u_fogToward;
uniform vec3 u_fogAway;
uniform vec2 u_sunAround;
uniform float u_glowPower;
// How much daylight there is: 0 without any light, 1 by day.
uniform float u_lightLevel;
// Lightning: strength of the flash (0 for none) and its place, z being the height above the curved datum.
uniform float u_flash;
uniform vec3 u_flashPos;
in vec2 v_textureCoordinates;

${SCENE_DISTANCE}

// The place of the one full-resolution depth pixel that the cloud texel centred on uv stands for. At half resolution the
// centre lies on the corner of four pixels; the offset picks one of them, and lies clear of the rounding at every scale.
vec2 cloudDepthUv(vec2 uv) {
  vec2 size = vec2(textureSize(depthTexture, 0));
  return (floor(uv * size + 0.29) + 0.5) / size;
}

${VIEW_RAY_ENU}

// How far a ray is turned toward the sun round the horizon, 0 to 1, narrowed as the glow of the sky and the haze is.
float sunFacing(vec3 rd) {
  float around = 0.5 + 0.5 * dot(rd.xy, u_sunAround) / max(length(rd.xy), 1.0e-4);
  return pow(clamp(around, 0.0, 1.0), u_glowPower);
}

vec3 fogColor(vec3 rd) {
  return mix(u_fogAway, u_fogToward, sunFacing(rd));
}

${FOG_TRANSMITTANCE}
`

/** A hash of a place, 0 to 1: the grain of the march, and what value noise is made of */
export const HASH = /* glsl */ `float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}`

/** The most the detail can add to a density and take from it, as shares of `u_erosion` */
const DETAIL_MOST = 0.5 * (1 + CLOUD_NOISE.fineShare) - CLOUD_NOISE.detailBias
const DETAIL_LEAST = 0.5 * (1 + CLOUD_NOISE.fineShare) + CLOUD_NOISE.detailBias

/** log2 of a cube's texel in the sky, meters: the level at which it is read no finer than a length L is log2(L) less this */
const DETAIL_TEXEL_LOD = texelLod(CLOUD_NOISE.detailTileM.acrossM, CLOUD_DETAIL_SIZE)
const FINE_TEXEL_LOD = texelLod(CLOUD_NOISE.fineTileM.acrossM, CLOUD_DETAIL_SIZE)
const SHAPE_TEXEL_LOD = texelLod(CLOUD_NOISE.shapeTileM.acrossM, CLOUD_SHAPE_SIZE)

/** Most raymarch steps the cloud pass takes per layer; the `u_steps` uniform is clamped to it. */
export const CLOUD_STAGE_MAX_STEPS = 256

/** The functions of the cloud pass, and the uniforms they read */
const CLOUD_FUNCTIONS = /* glsl */ `
${COMMON}
uniform vec4 u_layer0;
uniform vec4 u_layer1;
uniform vec4 u_layer2;
uniform vec4 u_layer3;
// Per layer (x..w = layer 0..3): 1 when a higher BKN or OVC layer shades it from direct sun.
uniform vec4 u_layerShade;
// Colours of the hour: of the clouds' lit edge toward the sun and away from it, and of their shadow side.
uniform vec3 u_cloudLitToward;
uniform vec3 u_cloudLitAway;
uniform vec3 u_cloudShade;
uniform vec3 u_fogGreyToward, u_fogGreyAway;
// Direction of the sun the clouds are lit from, in the local frame.
uniform vec3 u_sunDirection;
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
// Holds the steps through a sheet short: the least a step is held to, meters, and its share of the distance; 0 and 0
// leave the steps even.
uniform vec2 u_stepCap;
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
// The most steps through one sheet that u_stepCap brings.
const int CAPPED_STEPS = ${mostCappedSteps(WEATHER_STAGE_PRESETS.high)};
const float EARTH_R = 6371000.0;
// Of the layer being marched: the offset of its noise field east and north, in meters, and its form.
vec2 g_drift = vec2(0.0);
vec4 g_shape = vec4(0.0);
vec4 g_cells = vec4(0.0);
float g_uneven = 0.0;
bool g_storm = false;
// log2 of the length in meters the noise is read no finer than, and of the size of the layer's billows.
float g_readLod = 0.0;
float g_billowLod = 0.0;
// Of the sheet being marched: the length of a step across its whole stretch, which terrain does not cut short.
float g_wholeM = 0.0;
// Of the ray: how much sunlight each octave scatters to the camera against an even spread, and 1 while the sun is up.
vec3 g_phases = vec3(1.0);
float g_sunUp = 0.0;
// Of the ray: the colours of the clouds' lit edge and of the fog where it looks.
vec3 g_lit = vec3(1.0);
vec3 g_fog = vec3(1.0), g_fogGrey = vec3(1.0);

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
  float lod = max(max(log2(dist / ${glslFloat(CLOUD_NOISE.detailSharpM)}), g_readLod - ${DETAIL_TEXEL_LOD}), 0.0);
  float detail = textureLod(u_detailNoise, world / vec3(${tileSize(CLOUD_NOISE.detailTileM)}), lod).r - 0.5;
  if (dist < ${glslFloat(CLOUD_NOISE.fineEndM)}) {
    float fineLod = max(g_readLod - ${FINE_TEXEL_LOD}, 0.0);
    float fine = textureLod(u_detailNoise, world / vec3(${tileSize(CLOUD_NOISE.fineTileM)}), fineLod).r - 0.5;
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
  float lod = max(max(log2(dist / ${glslFloat(CLOUD_NOISE.shapeSharpM)}), g_readLod - ${SHAPE_TEXEL_LOD}) - g_billowLod, 0.0);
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
  return u_flash * glow * broken * mix(1.0, 0.55, u_lightLevel) * vec3(0.80, 0.87, 1.0);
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
  g_lit = mix(u_cloudLitAway, u_cloudLitToward, sunFacing(rd));
  g_fog = fogColor(rd);
  g_fogGrey = mix(u_fogGreyAway, u_fogGreyToward, sunFacing(rd));
}

// Colour of the shadow side: the table's, and the fog's where cover or haze is thick, so the two meet without a seam.
vec3 shadowColor(float coverage) {
  float overcast = smoothstep(${glslFloat(CLOUD_HAZE_COVERAGE.from)}, ${glslFloat(CLOUD_HAZE_COVERAGE.to)}, coverage);
  float seen = smoothstep(${glslFloat(CLOUD_HAZE_VISIBILITY_M.to)}, ${glslFloat(CLOUD_HAZE_VISIBILITY_M.from)}, u_visibility);
  float hazy = u_visibility > 0.0 ? 1.0 - seen : 0.0;
  return mix(u_cloudShade, mix(g_fogGrey, g_fog, hazy), max(overcast, hazy));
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
  vec3 bright = mix(g_lit, sky, shade);
  float share = 0.35 * hf + 0.65 * sunlight(tau, layer.z);
  // Toward the sun the share passes 1, and the glow goes on top, but not under higher cover.
  vec3 lit = mix(dark, bright, min(share, 1.0)) + bright * max(share - 1.0, 0.0) * (1.0 - shade);
  return rollOff(lit);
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
  g_billowLod = log2(max(g_shape.y, 0.01));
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

// The longest step through a sheet at a distance.
float stepCap(float t) {
  return u_stepCap.x > 0.0 ? max(u_stepCap.x, u_stepCap.y * t) : SKY_DISTANCE;
}

// The level the noise is read at for steps of a length; -100 holds nothing back.
float readLod(float stepM) {
  return u_stepCap.x > 0.0 ? log2(max(stepM, 0.001)) : -100.0;
}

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

// Marches a sheet from one distance to at least another, in the even steps its whole stretch is crossed in, or shorter
// ones where those are capped, and returns where the next step starts.
float marchSheet(vec3 ro, vec3 rd, vec2 stretch, vec2 part, vec4 layer, float shade, float jitter, vec3 sun, inout Gathered got) {
  float dt = (stretch.y - stretch.x) / u_steps;
  float at = part.x;
  for (int i = 0; i < MAX_STEPS; i++) {
    if (at >= part.y || got.transmittance < 0.01) {
      break;
    }
    float cap = stepCap(at);
    g_readLod = readLod(min(g_wholeM, cap));
    // A step shorter than a meter is lost in the float of a far distance, and the march would never end.
    float len = min(max(min(dt, cap), 1.0), stretch.y - at);
    float t = at + len * jitter;
    gather(got, ro + rd * t, layer, shade, sun, t, len);
    at += len;
  }
  return at;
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

// Turns the layers can take on a ray: each is one step at least. A capped step is a little shorter than the cap at its
// end, so that a sheet can take a few more than CAPPED_STEPS.
const int MAX_TURNS = 4 * (MAX_STEPS + CAPPED_STEPS + 16);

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
    // Clouds that stand apart are read as sharp as their distance allows.
    g_readLod = -100.0;
    vec2 whole = layerStretch(ro, rd, SKY_DISTANCE, layer);
    g_wholeM = (whole.y - whole.x) / u_steps;
    // On by one step at least where another layer has come as far.
    vec2 part = vec2(here, min(max(others, here + 1.0), stretch.y));
    float came = g_shape.x > 0.0 ? marchCells(ro, rd, stretch, part, layer, layerShade(j), jitter, sun, got)
                                 : marchSheet(ro, rd, stretch, part, layer, layerShade(j), jitter, sun, got);
    at = mix(at, vec4(came >= stretch.y ? SKY_DISTANCE : came), own);
  }
}
`

/**
 * The fragment shader of the cloud pass
 *
 * @param blowingSnow - What snow the wind carries over the ground, null for none; blowing snow makes the low sky pale, which
 *   clouds far off run into as the scene does
 */
export function cloudStageFs(blowingSnow: BlowingSnowKind | null): string {
  const lowSky = hasPaleLowSky(blowingSnow) ? `uniform vec3 u_snowLight;\n${LOW_SKY}` : ''
  return /* glsl */ `${CLOUD_FUNCTIONS}${lowSky}
void main() {
  vec2 uv = v_textureCoordinates;
  vec3 ro = u_camPosEnu;
  vec3 rd = viewRayEnu(uv);
  float tScene = sceneDistance(cloudDepthUv(uv));
  vec3 sun = u_sunDirection;
  float jitter = hash13(vec3(gl_FragCoord.xy, 0.0));

  takeSunAngle(rd, sun);
  Gathered got = Gathered(1.0, vec3(0.0), 0.0, 0.0);
  marchLayers(ro, rd, tScene, jitter, sun, got);

  float alpha = 1.0 - got.transmittance;
  vec3 color = got.color;
  if (got.weightSum > 0.0) {
    float fogT = fogTransmittance(ro, rd, got.weightedT / got.weightSum);
    color = color * fogT + ${fogAlongRay(blowingSnow)} * (1.0 - fogT) * alpha;
  }
  out_FragColor = vec4(color, alpha);
}
`
}

/** A number as a GLSL float literal */
export function glslFloat(value: number): string {
  return Number.isInteger(value) ? value.toFixed(1) : String(value)
}

/**
 * The most steps a preset's `stepCap` can bring to one sheet: those as long as it allows from the camera to the
 * preset's radius, even ones first and then ones that grow with the distance.
 *
 * @param quality The preset's knobs.
 * @returns The number of steps, rounded up; 0 for a preset without a cap.
 */
export function mostCappedSteps({ stepCap, radius }: WeatherStageQuality): number {
  if (!stepCap) return 0
  const evenToM = stepCap.leastM / stepCap.perM
  const even = Math.min(radius, evenToM) / stepCap.leastM
  return Math.ceil(even + Math.log(Math.max(radius, evenToM) / evenToM) / stepCap.perM)
}

/** log2 of the size of one texel of a noise cube `cells` texels across, as a GLSL float literal */
function texelLod(acrossM: number, cells: number): string {
  return Math.log2(acrossM / cells).toFixed(4)
}

/** A noise cube's size in the sky as the arguments of a GLSL vec3 */
function tileSize({ acrossM, upM }: { acrossM: number; upM: number }): string {
  return `${glslFloat(acrossM)}, ${glslFloat(acrossM)}, ${glslFloat(upM)}`
}
