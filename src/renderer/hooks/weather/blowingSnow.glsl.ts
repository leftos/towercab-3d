import { BLOWING_SNOW, type BlowingSnowKind } from '@/constants/weather'
import { glslFloat } from '@/hooks/weather/cloudStage.glsl'
import { LOW_SKY } from '@/hooks/weather/lowSky.glsl'

const { gustMean, groupMean, patternMean } = BLOWING_SNOW

const vec2 = ([x, y]: readonly [number, number]) => `vec2(${glslFloat(x)}, ${glslFloat(y)})`

/** Share of the pattern that streams between the groups, a thin veil */
const VEIL = 0.15

/** The pattern's strength between the gusts and in them, scaled so that the mean over the gusts is a value */
function scaledGusts([between, inside]: readonly [number, number], mean: number): string {
  const scale = mean / (between + (inside - between) * gustMean)
  return `vec2(${(between * scale).toFixed(4)}, ${(inside * scale).toFixed(4)})`
}

const SHEET = /* glsl */ `
// Level direction (east, north) that the pattern lies along (xy), and that of the one it fades out of (zw).
uniform vec4 u_blowAxes;
// Meters that the gusts (xy) and the groups (zw) have gone along the axis and across it; the same for the pattern before.
uniform vec4 u_blowGone;
uniform vec4 u_blowGoneBefore;
// How far the pattern has come in for the one before it, 0 to 1.
uniform float u_blowTurned;
// Height of the ground under the camera in the stage's frame, meters.
uniform float u_blowGround;
// Gust patches and the sideways waver; the groups in which snow streams. Both lie along the wind.
uniform sampler2D u_blowGusts;
uniform sampler2D u_blowGroups;

const vec2 BLOW_GUST_TILE = ${vec2(BLOWING_SNOW.gustTileM)};
const vec2 BLOW_GROUP_TILE = ${vec2(BLOWING_SNOW.groupTileM)};
const vec2 BLOW_TERRAIN_BAND = ${vec2(BLOWING_SNOW.groundBandM.terrain)};
const vec2 BLOW_BUILT_BAND = ${vec2(BLOWING_SNOW.groundBandM.built)};
const float BLOW_GROUP_MEAN = ${glslFloat(groupMean)};
const float BLOW_VEIL = ${glslFloat(VEIL)};
// One step of L* by day as a share of the screen colour.
const float BLOW_STEP = 0.0127;
// Screen brightness of L* 92, which no snow in the air goes above.
const float BLOW_BRIGHTEST = 0.905;

// A level direction or place in the axes of the wind: along it and across it.
vec2 blowAlong(vec2 level, vec2 axis) {
  return vec2(dot(level, axis), dot(level, vec2(-axis.y, axis.x)));
}

// What a pixel spans on the ground to its side (xy) and along the view (zw), in the axes of the wind, meters.
vec4 blowFootprint(float dist, vec3 rd, vec2 axis) {
  float side = pixelSize(dist);
  vec2 view = blowAlong(rd.xy / max(length(rd.xy), 1.0e-4), axis);
  return vec4(side * vec2(view.y, -view.x), side / max(-rd.z, 0.002) * view);
}

vec2 blowGusts(vec2 at, vec4 span, vec2 gone) {
  return textureGrad(u_blowGusts, (at - gone) / BLOW_GUST_TILE, span.xy / BLOW_GUST_TILE, span.zw / BLOW_GUST_TILE).rg;
}

// How much snow streams over a place in one pattern.
float blowPattern(vec2 level, float dist, vec3 rd, vec2 axis, vec4 gone) {
  vec2 at = blowAlong(level, axis);
  vec4 span = blowFootprint(dist, rd, axis);
  vec2 gust = blowGusts(at, span, gone.xy);
  // The waver is 0.5 m to either side at most.
  vec2 place = (at - gone.zw + vec2(0.0, gust.y - 0.5)) / BLOW_GROUP_TILE;
  float group = textureGrad(u_blowGroups, place, span.xy / BLOW_GROUP_TILE, span.zw / BLOW_GROUP_TILE).r;
  // A pixel that spans several groups across the wind shows their mean, never ruled lines.
  group = mix(group, BLOW_GROUP_MEAN, smoothstep(2.0, 8.0, abs(span.y) + abs(span.w)));
  // Far off they would draw out into long level fibres, however far the view is zoomed in.
  group = mix(group, BLOW_GROUP_MEAN, smoothstep(600.0, 1200.0, dist));
  return mix(BLOW_GUSTS.x, BLOW_GUSTS.y, gust.x) * mix(BLOW_VEIL, 1.0, group);
}

// How much snow streams over a place, BLOW_MEAN in the mean.
float blowSheet(vec2 level, float dist, vec3 rd) {
  float sheet = blowPattern(level, dist, rd, u_blowAxes.xy, u_blowGone);
  if (u_blowTurned < 1.0) {
    sheet = mix(blowPattern(level, dist, rd, u_blowAxes.zw, u_blowGoneBefore), sheet, u_blowTurned);
  }
  return sheet;
}

// How much denser the snow is drawn 100 to 300 m away, where the ray's short way through it hides little; from straight
// above it stays as thin as it is.
float blowNear(float down) {
  return 1.0 + 1.8 * smoothstep(0.12, 0.3, down) * (1.0 - smoothstep(0.6, 0.95, down));
}

// Snow in the air as the light of the hour shows it: duller than lying snow under cloud and away from the sun, lighter
// toward it. The lift is in steps of L*.
vec3 blowWhite(vec3 rd, float lift) {
  float shade = mix(mix(-4.0, 3.0, sunFacing(rd)), -3.0, u_hazeGreyness);
  vec3 white = u_snowLight * (1.0 + BLOW_STEP * (shade + lift));
  return white * min(1.0, BLOW_BRIGHTEST / max(dot(white, SNOW_GREY), 0.01));
}
`

/** Drifting snow, with the haze in front of it */
const DRIFTING = /* glsl */ `
vec3 blowHaze(vec3 scene, float hidden, float dist, vec3 rd) {
  float seen = u_hazeOn > 0.5 ? hazeTransmittance(u_hazeCameraHeight, rd.z, dist) : 1.0;
  return mix(scene, mix(hazeColor(rd.xy), blowWhite(rd, 0.0), seen), hidden);
}
`

/** The body of blowing snow over the ground, which runs into the tone of the low sky far off */
const BLOWING = /* glsl */ `${LOW_SKY}
const float BLOW_BODY = ${glslFloat(BLOWING_SNOW.blowing.body)};
const float BLOW_ON_MODELS = ${glslFloat(BLOWING_SNOW.onModels)};
const vec2 BLOW_BODY_HEIGHT = ${vec2(BLOWING_SNOW.bodyM)};
// Meters of the body at its full density that are as thick as all of it.
const float BLOW_BODY_DEPTH = 0.5 * (BLOW_BODY_HEIGHT.x + BLOW_BODY_HEIGHT.y);
// Height at which the ray reads the gusts of the body, so that they slide over those of the ground, meters.
const float BLOW_BODY_SHEET = 1.5;
const vec2 BLOW_BODY_GUSTS = ${scaledGusts(BLOWING_SNOW.blowing.gusts, 1)};
const float BLOW_GUST_MEAN = ${glslFloat(gustMean)};
// How much duller the snow is between the gusts and lighter in them, steps of L*.
const vec2 BLOW_GUST_SHADE = vec2(-4.0, 2.5);

// How dense the body is at a height: 1 up to the lower height, 0 from the upper one.
float blowDensity(float height) {
  return clamp((BLOW_BODY_HEIGHT.y - height) / (BLOW_BODY_HEIGHT.y - BLOW_BODY_HEIGHT.x), 0.0, 1.0);
}

// Share of the body that lies over a height: 1 from the ground, thinning out from the lower height to the upper one.
float blowOverHeight(float height) {
  float from = BLOW_BODY_HEIGHT.x;
  float thinning = BLOW_BODY_HEIGHT.y - from;
  float left = clamp(BLOW_BODY_HEIGHT.y - height, 0.0, thinning);
  return (max(from - max(height, 0.0), 0.0) + 0.5 * left * left / thinning) / BLOW_BODY_DEPTH;
}

// How much of the body lies along the ray between the eye and a height, as a share of all of it from top to ground. rise
// is the up part of the ray.
float blowWay(float eye, float height, float rise, float dist) {
  float most = dist / BLOW_BODY_DEPTH;
  if (abs(rise * dist) < 0.05) {
    return blowDensity(eye + 0.5 * rise * dist) * most;
  }
  float over = abs(blowOverHeight(height) - blowOverHeight(eye));
  // From well over the body a grazing ray goes no longer way through it than one at 1.1 degrees.
  float least = 0.02 * smoothstep(BLOW_BODY_HEIGHT.y, 1.5 * BLOW_BODY_HEIGHT.y, eye);
  return min(over / max(abs(rise), least), most);
}

// How far the ray meets the body in a gust, 0 to 1.
float blowBodyGust(float dist, vec3 rd) {
  float down = max(-rd.z, 0.02);
  float reach = clamp((u_camPosEnu.z - u_blowGround - BLOW_BODY_SHEET) / down, 0.0, dist);
  vec2 level = u_camPosEnu.xy + rd.xy * reach + u_noiseOffset.xy;
  vec2 axis = u_blowAxes.xy;
  float gust = blowGusts(blowAlong(level, axis), blowFootprint(reach, rd, axis), u_blowGone.xy).x;
  if (u_blowTurned < 1.0) {
    axis = u_blowAxes.zw;
    float before = blowGusts(blowAlong(level, axis), blowFootprint(reach, rd, axis), u_blowGoneBefore.xy).x;
    gust = mix(before, gust, u_blowTurned);
  }
  return gust;
}

// The scene colour behind the body, which already has the snow over its ground; open is 0 over water, where the veil is
// even.
vec3 blowThrough(vec3 scene, float hidden, float body, float open, float dist, vec3 rd) {
  float gust = mix(BLOW_GUST_MEAN, blowBodyGust(dist, rd), open);
  float thick = body * mix(BLOW_BODY_GUSTS.x, BLOW_BODY_GUSTS.y, gust);
  float shown = 1.0 - (1.0 - hidden) * exp(-thick);
  // Snow in the air is as light as the lying snow under it, so the gusts show by their shade alone.
  vec3 white = blowWhite(rd, mix(BLOW_GUST_SHADE.x, BLOW_GUST_SHADE.y, gust));
  return mix(scene, mix(white, blowTone(), smoothstep(1500.0, 3000.0, dist)), shown);
}
`

/** Shade and thickness over the ground, by the kind: blowing snow lies over water too, as an even veil */
const PARTS: Record<BlowingSnowKind, { functions: string; snowOnGround: string; result: string }> = {
  drifting: {
    functions: DRIFTING,
    snowOnGround: 'open * blowSheet(level, dist, rd) * (1.0 - smoothstep(3000.0, 6000.0, dist))',
    result: 'blowHaze(c.rgb, hidden, dist, rd)',
  },
  blowing: {
    functions: BLOWING,
    snowOnGround: 'mix(BLOW_MEAN, blowSheet(level, dist, rd), open)',
    result: 'blowThrough(c.rgb, hidden, body, open, dist, rd)',
  },
}

/** How much of the body the ray goes through, thicker in front of a model */
const BODY = /* glsl */ `  float way = blowWay(u_camPosEnu.z - u_blowGround, height, rd.z, dist);
  float body = BLOW_BODY * way * (isModel ? BLOW_ON_MODELS : 1.0);
  if (hidden + body <= 0.0) {
    return c.rgb;
  }
`

/**
 * GLSL for snow that the wind carries over the ground, a term of the weather composite (`compositeStage.glsl.ts`). It
 * follows `SNOW_LIGHT`, whose ground depth, light and haze it uses.
 *
 * It hides `1 - exp(-thickness / sin(angle))` of what lies behind it, by the angle the ray meets the ground at: little
 * from straight above, a pale film far away. Scene alpha 0 (water, lamps) gets no drifting snow and an even veil of
 * blowing snow.
 *
 * @param kind - Drifting snow streams over the ground alone; blowing snow has a body over it too, and a pale low sky
 */
export function blowingSnowGlsl(kind: BlowingSnowKind): string {
  const { ground, gusts, mostHidden } = BLOWING_SNOW[kind]
  const { functions, snowOnGround, result } = PARTS[kind]
  return /* glsl */ `
// Thickness of the snow over the ground, seen from straight above, and the most it hides.
const float BLOW_GROUND = ${glslFloat(ground)};
const float BLOW_MOST = ${glslFloat(mostHidden)};
const float BLOW_MEAN = ${glslFloat(patternMean)};
// How strong the pattern is between the gusts and in them.
const vec2 BLOW_GUSTS = ${scaledGusts(gusts, patternMean / (VEIL + (1 - VEIL) * groupMean))};
${SHEET}${functions}
// The scene with the snow over it; c has the scene's alpha in a.
vec3 blowingSnow(vec4 c, vec2 uv, float dist, vec3 rd) {
  if (dist >= SKY_DISTANCE || dist < 6.0) {
    return c.rgb;
  }
  vec3 p = scenePoint(uv, dist);
  if (insideCab(p)) {
    return c.rgb;
  }
  float down = max(-rd.z, 0.02);
  float height = p.z - u_blowGround;
  bool isModel = modelAt(uv);
  float open = isModel ? 1.0 : openShare(c.a);
  vec2 band = isTerrain(c.a) ? BLOW_TERRAIN_BAND : BLOW_BUILT_BAND;
  float hidden = 0.0;
  if (!isModel && height < band.y) {
    float low = 1.0 - smoothstep(band.x, band.y, height);
    vec2 level = p.xy + u_noiseOffset.xy;
    float thick = BLOW_GROUND * blowNear(down) * low * ${snowOnGround} / down;
    hidden = min(1.0 - exp(-thick), BLOW_MOST);
    // Ground a little over the field is as deep in the snow as the field.
    height *= 1.0 - low;
  }
${kind === 'blowing' ? BODY : ''}  return ${result};
}
`
}
