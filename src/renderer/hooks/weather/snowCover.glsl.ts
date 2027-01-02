import { glslFloat } from '@/hooks/weather/cloudStage.glsl'
import { PAVEMENT_SNOW } from '@/hooks/weather/pavementSnow.glsl'
import { HAZE_LIGHT } from '@/utils/hazeStage.glsl'
import { TERRAIN_ALPHA } from '@/utils/waterMark'

/**
 * GLSL that lying snow and blowing snow (`blowingSnow.glsl.ts`) share: the light of the snow, the haze in front of it, what
 * tells a model from the ground behind it, and what the alpha of the scene's colour says (`utils/waterMark.ts`). It
 * follows the uniforms and functions of the composite.
 */
export const SNOW_LIGHT = /* glsl */ `
// Level white ground as the ground's light shows it, screen colour.
uniform vec3 u_snowLight;
// The globe's depth copy behind a stand-in, since Cesium has none in a frame that draws nothing.
uniform sampler2D u_groundDepth;
// 1 where the scene's colour has the haze over it already, else 0.
uniform float u_hazeOn;

${HAZE_LIGHT}

// Depth is copied through four bytes, so equal depths come back this far apart at most.
const float SNOW_DEPTH_SLACK = 1.0e-6;
const vec3 SNOW_GREY = vec3(0.299, 0.587, 0.114);
// The scene's alpha on open land, where everything else that is open has 1.
const float TERRAIN_ALPHA = ${glslFloat(TERRAIN_ALPHA)};

// The share of a pixel that is open to snow, by the scene's alpha.
float openShare(float alpha) {
  return clamp(alpha / TERRAIN_ALPHA, 0.0, 1.0);
}

// Whether the scene's alpha is that of open terrain, within half the step to 1 of it. Water, lamps and what stands behind
// something see-through take the band of built things, which reaches a few meters over the ground.
bool isTerrain(float alpha) {
  return abs(alpha - TERRAIN_ALPHA) < 0.5 * (1.0 - TERRAIN_ALPHA);
}

float groundRawDepth(vec2 uv) {
  float raw = czm_unpackDepth(textureLod(u_groundDepth, uv, 0.0));
  // Packing turns a cleared depth of 1 into 0.
  return raw <= 0.0 ? 1.0 : raw;
}

// Whether a model is drawn at the pixel, in front of the terrain and the tiles.
bool modelAt(vec2 uv) {
  return groundRawDepth(uv) - textureLod(depthTexture, uv, 0.0).r > SNOW_DEPTH_SLACK;
}

// Meters a pixel spans across the view.
float pixelSize(float dist) {
  return 2.0 * dist / (czm_projection[1][1] * czm_viewport.w);
}
`

/**
 * GLSL for snow lying on the ground, a term of the weather composite (`compositeStage.glsl.ts`), which it follows with `SNOW_LIGHT`.
 *
 * Cesium copies the depth of terrain, 3D Tiles and the scenery drawn with them before it draws any other model. Where the
 * scene's own depth is nearer, such a model stands in front (aircraft, tower, cab), and the pixel gets no snow. The alpha
 * of the scene's colour holds the share of the pixel that is open to snow (`utils/waterMark.ts`): 0 on water and lamps.
 */
export const SNOW_COVER = /* glsl */ `
// Depth in mm (0 for none), the share of open ground it covers, the share of the imagery's light and dark kept, and the
// strength of the drifts.
uniform vec4 u_snow;
// Up part of the slope between which ground goes from bare to covered.
uniform vec2 u_snowSlope;
// 1 where the scene's colour has CesiumJS's own fog in it already, else 0; its density says nothing of that.
uniform float u_cesiumFogOn;

// Meters within which a model stands on all four sides of its widest window.
const float SNOW_PANE = 1.3;
// Meters from the eye up to which a crack between terrain tiles is told from a low wall.
const float SNOW_SEAM_REACH = 800.0;
// Meters from the eye between which the grain of the surface fades out.
const vec2 SNOW_GRAIN_FADE = vec2(150.0, 300.0);

// How deep in the picture the terrain or tile at the pixel lies, whatever stands in front of it.
float groundZ(vec2 uv) {
  float raw = groundRawDepth(uv);
  return raw >= 1.0 ? SKY_DISTANCE : exp2(raw * czm_log2FarDepthFromNearPlusOne) - 1.0 + czm_currentFrustum.x;
}

// Distance to the terrain or tile at the pixel, whatever stands in front of it.
float groundDistance(vec2 uv) {
  float z = groundZ(uv);
  return z >= SKY_DISTANCE ? SKY_DISTANCE : min(z * length(viewRayZ(uv)), SKY_DISTANCE);
}

// Up part of the slope round a pixel that lies in a crack between two terrain tiles, or on the skirt that closes it,
// where its own depth belongs to neither: from the ground 3 pixels off on four sides, turned a little so that no seam
// runs through two of them. 0 where those four lie at no one height nor in one plane, or the pixel stands up out of them
// as a wall does.
float levelAcross(vec2 uv, float dist, vec3 p) {
  vec2 along = vec2(3.0, 1.0) / czm_viewport.zw;
  vec2 aside = vec2(-1.0, 3.0) / czm_viewport.zw;
  vec3 a = scenePoint(uv + along, groundDistance(uv + along));
  vec3 b = scenePoint(uv - along, groundDistance(uv - along));
  vec3 c = scenePoint(uv + aside, groundDistance(uv + aside));
  vec3 d = scenePoint(uv - aside, groundDistance(uv - aside));
  float low = min(min(a.z, b.z), min(c.z, d.z));
  float high = max(max(a.z, b.z), max(c.z, d.z));
  if (high - low < 0.5 && p.z < high + 0.5) {
    return 1.0;
  }
  vec3 n = normalize(cross(a - b, c - d));
  vec3 middle = 0.5 * (a + b);
  bool agree = abs(dot(middle - 0.5 * (c + d), n)) < 0.15 + 0.0001 * dist;
  return agree && dot(p - middle, n) < 0.5 ? n.z : 0.0;
}

// Up part of the slope of terrain and tiles, from the nearer neighbour on each axis; level where neither is near.
float groundLevel(vec2 uv, float dist, vec3 p) {
  vec2 px = 1.0 / czm_viewport.zw;
  vec2 right = vec2(px.x, 0.0);
  vec2 up = vec2(0.0, px.y);
  vec4 z = vec4(groundZ(uv - right), groundZ(uv + right), groundZ(uv - up), groundZ(uv + up));
  vec3 ray = viewRayZ(uv);
  float own = dist / length(ray);
  vec4 far = z * vec4(length(viewRayZ(uv - right)), length(viewRayZ(uv + right)), length(viewRayZ(uv - up)), length(viewRayZ(uv + up)));
  if (isolated(far.x, far.y, dist) && isolated(far.z, far.w, dist)) {
    return 1.0;
  }
  bvec2 through = runsOn(far.xz, far.yw, dist);
  vec3 middle = ray * own;
  vec3 r = viewRayZ(uv + right) * z.y - middle;
  vec3 l = middle - viewRayZ(uv - right) * z.x;
  vec3 u = viewRayZ(uv + up) * z.w - middle;
  vec3 d = middle - viewRayZ(uv - up) * z.z;
  vec3 dx = through.x ? r + l : dot(r, r) < dot(l, l) ? r : l;
  vec3 dy = through.y ? u + d : dot(u, u) < dot(d, d) ? u : d;
  float level = normalize(cross(dx, dy)).z;
  // A wall runs on through its pixels, so only a pixel out of line with its neighbours asks farther off.
  bool isSteep = dist < SNOW_SEAM_REACH && level < u_snowSlope.y && !(through.x && through.y);
  return isSteep ? max(level, levelAcross(uv, dist, p)) : level;
}

// Meters a pixel spans on the ground along the view.
float footprintOf(float dist, vec3 rd) {
  return pixelSize(dist) / max(-rd.z, 0.01);
}

// Noise fixed in the world, 0 to 1 and evenly spread, which turns into its mean where a pixel spans its size.
float groundNoise(vec2 world, float sizeM, float seed, float footprintM) {
  float n = smoothstep(0.18, 0.82, valueNoise(vec3(world / sizeM, seed)));
  return mix(n, 0.5, smoothstep(0.35, 1.2, footprintM / sizeM));
}

// Grain of the surface near the eye, -0.5 to 0.5 and 0 where a pixel outgrows it.
float snowGrain(vec2 world, float footprintM, float dist) {
  if (dist >= SNOW_GRAIN_FADE.y) {
    return 0.0;
  }
  // Turned, so that its squares never line up with those of the drifts.
  vec2 turned = mat2(0.8, 0.6, -0.6, 0.8) * world;
  float n = 0.5 * groundNoise(turned, 0.5, 29.0, footprintM) + 0.5 * groundNoise(turned.yx, 0.12, 41.0, footprintM);
  return (n - 0.5) * (1.0 - smoothstep(SNOW_GRAIN_FADE.x, SNOW_GRAIN_FADE.y, dist));
}

// Share of open ground a depth covers at a place. A thin cover lies in the hollows, which the imagery shows darker or
// lighter than the ground round them (rough, about 0), so grass and ruts show through it.
float openCover(vec2 world, float footprintM, float rough, float grain) {
  float share = u_snow.y;
  float n = 0.45 * groundNoise(world, 24.0, 3.0, footprintM) + 0.55 * groundNoise(world, 3.2, 17.0, footprintM);
  float patches = smoothstep(-0.05, 0.75, share * 1.9 - n - 1.1 * rough - 0.6 * grain);
  return mix(share, patches, 0.65);
}

// How far the pixel's brightness lies from that of the ground round it, as a share.
float roughness(vec3 c, vec2 uv) {
  vec2 px = 3.0 / czm_viewport.zw;
  float around = dot(
    textureLod(colorTexture, uv + vec2(px.x, px.y), 0.0).rgb + textureLod(colorTexture, uv - vec2(px.x, px.y), 0.0).rgb
      + textureLod(colorTexture, uv + vec2(px.x, -px.y), 0.0).rgb + textureLod(colorTexture, uv + vec2(-px.x, px.y), 0.0).rgb,
    0.25 * SNOW_GREY
  );
  return clamp((dot(c, SNOW_GREY) - around) / max(around, 0.02), -0.15, 0.15);
}

// The share of the ground's colour that CesiumJS's own fog leaves, by the formula of its czm_fog.
float openInCesiumFog(float dist) {
  if (u_cesiumFogOn < 0.5) {
    return 1.0;
  }
  float s = dist * czm_fogDensity;
  float m = czm_fogVisualDensityScalar;
  return exp(-((m * s + m) * (s * (1.0 + m))));
}
${PAVEMENT_SNOW}
// The scene colour of terrain or a tile with snow on it. dist and rd are the pixel's; bare has the scene's alpha in a.
vec3 snowGround(vec4 bare, vec2 uv, float dist, vec3 rd) {
  float land = openShare(bare.a);
  vec3 p = scenePoint(uv, dist);
  // Far off a pixel spans hills and hollows, so only what stands upright stays bare.
  float far = smoothstep(4000.0, 12000.0, dist);
  float level = smoothstep(mix(u_snowSlope.x, 0.1, far), mix(u_snowSlope.y, 0.3, far), groundLevel(uv, dist, p));
  if (land * level <= 0.0 || insideCab(p)) {
    return bare.rgb;
  }
  vec2 world = p.xy + u_noiseOffset.xy;
  float footprint = footprintOf(dist, rd);
  float grain = snowGrain(world, footprint, dist);
  // The grain frays the soft edges of the patches and the drifts.
  world += grain;
  float cover = openCover(world, footprint, roughness(bare.rgb, uv), grain) * level * land * openInCesiumFog(dist);
  // A roof stands on pavement too, and keeps its snow.
  if (isTerrain(bare.a) || atTerrain(uv, p)) {
    cover *= 1.0 - clearedShare(p, world, dist, rd);
  }
  float seen = u_hazeOn > 0.5 ? hazeTransmittance(u_hazeCameraHeight, rd.z, dist) : 1.0;
  vec3 haze = u_hazeOn > 0.5 ? hazeColor(rd.xy) : vec3(0.0);
  float clear = max(dot(bare.rgb - haze * (1.0 - seen), SNOW_GREY) / max(seen, 0.15), 0.0);
  float grey = clear / max(dot(u_snowLight, SNOW_GREY), 0.02);
  float tone = 1.0 - u_snow.z * (1.0 - smoothstep(0.02, 0.45, grey));
  // Drifts too low to see as shapes, as a slow change of tone.
  float drifts = 0.55 * groundNoise(world, 70.0, 61.0, footprint) + 0.45 * groundNoise(world, 9.0, 67.0, footprint) - 0.5;
  vec3 white = u_snowLight * tone * (1.0 + u_snow.w * drifts + 0.055 * grain);
  return mix(bare.rgb, mix(haze, white, seen), cover);
}

// A step of whole pixels.
vec2 pixels(vec2 count) {
  return floor(count + 0.5) / czm_viewport.zw;
}

// Whether a model stands within reach along a direction.
bool modelToward(vec2 uv, vec2 reach) {
  return modelAt(uv + pixels(0.15 * reach)) || modelAt(uv + pixels(0.35 * reach)) || modelAt(uv + pixels(0.65 * reach))
    || modelAt(uv + pixels(reach));
}

// Whether a model stands close on both sides, across and upright: a window, whose pane leaves no depth.
bool insideModel(vec2 uv, float dist) {
  float reach = clamp(SNOW_PANE / pixelSize(dist), 7.0, 64.0);
  return modelToward(uv, vec2(reach, 0.0)) && modelToward(uv, vec2(-reach, 0.0))
    && modelToward(uv, vec2(0.0, reach)) && modelToward(uv, vec2(0.0, -reach));
}

// The place 2 pixels along a direction, clear of those that antialiasing mixes, or 1 where that one is on the other side
// of the model's edge; the pixel itself where both are, as on an antenna.
vec2 clearOfEdge(vec2 uv, vec2 direction, bool onModel) {
  for (int i = 2; i > 0; i--) {
    vec2 place = uv + pixels(float(i) * direction);
    if (modelAt(place) == onModel) {
      return place;
    }
  }
  return uv;
}

// The share of the model in a pixel's colour, mixed from the ground's and the model's, and how far the colour lies from
// any such mix.
vec2 modelShare(vec3 c, vec3 ground, vec3 ofModel) {
  vec3 span = ofModel - ground;
  float share = clamp(dot(c - ground, span) / max(dot(span, span), 1.0e-4), 0.0, 1.0);
  return vec2(share, distance(c, mix(ground, ofModel, share)));
}

// A pixel on a model's edge is part model and part bare ground. The share of the model is worked out from the colours
// on both sides, and only the ground's part turns white, without the ground's own light and dark.
vec3 snowBesideModel(vec3 c, vec2 uv, vec2 toGround, bool isModel) {
  vec2 groundUv = clearOfEdge(uv, toGround, false);
  float dist = groundDistance(groundUv);
  if (dist >= SKY_DISTANCE) {
    return c;
  }
  // The edge of a window in the model, behind whose pane the ground stays as it is.
  if (isModel && insideModel(groundUv, dist)) {
    return c;
  }
  vec4 ground = textureLod(colorTexture, groundUv, 0.0);
  vec3 ofModel = textureLod(colorTexture, clearOfEdge(uv, -toGround, true), 0.0).rgb;
  vec2 found = modelShare(c, ground.rgb, ofModel);
  // A narrow stripe along the edge, such as a wing's, has a colour of its own.
  vec3 atEdge = textureLod(colorTexture, uv - pixels(toGround), 0.0).rgb;
  vec2 foundAtEdge = modelShare(c, ground.rgb, atEdge);
  if (foundAtEdge.y + 0.02 < found.y) {
    ofModel = atEdge;
    found = foundAtEdge;
  }
  // Two colours too much alike, or a third one, tell nothing, but the depth does.
  float contrast = smoothstep(0.045, 0.1, distance(ofModel, ground.rgb));
  float trust = contrast * (1.0 - smoothstep(0.1, 0.2, found.y));
  // Nearly the ground's own colour is bare ground all the same, beside a model of another colour.
  float byDepth = isModel ? max(1.0 - contrast, smoothstep(0.06, 0.16, distance(c, ground.rgb))) : 0.0;
  float model = mix(byDepth, found.x, trust);
  vec3 white = snowGround(ground, groundUv, dist, viewRayEnu(groundUv));
  vec3 rest = c - mix(ground.rgb, ofModel, model);
  float covered = isModel ? 0.0 : smoothstep(0.0, 0.1, distance(white, ground.rgb));
  return mix(white, ofModel, model) + rest * (1.0 - covered);
}

// Whether the edge of a model runs beside the pixel, told from its four corners.
bool besideEdge(vec2 uv, bool isModel) {
  vec2 px = 1.0 / czm_viewport.zw;
  return modelAt(uv + px) != isModel || modelAt(uv - px) != isModel
    || modelAt(uv + vec2(px.x, -px.y)) != isModel || modelAt(uv + vec2(-px.x, px.y)) != isModel;
}

// Direction in pixels, its longer part 1, to what lies beyond the model's edge at the pixel; 0 where there is none.
vec2 acrossEdge(vec2 uv, bool isModel) {
  vec2 sum = vec2(0.0);
  vec2 last = vec2(0.0);
  for (int i = 0; i < 9; i++) {
    vec2 beside = vec2(float(i % 3) - 1.0, float(i / 3) - 1.0);
    if (i != 4 && modelAt(uv + beside / czm_viewport.zw) != isModel) {
      sum += beside;
      last = beside;
    }
  }
  vec2 toward = sum == vec2(0.0) ? last : sum;
  return toward / max(max(abs(toward.x), abs(toward.y)), 1.0);
}

vec3 snowOnScene(vec4 c, vec2 uv, float dist, vec3 rd) {
  bool isModel = modelAt(uv);
  if (!isModel && insideModel(uv, dist)) {
    return c.rgb;
  }
  if (besideEdge(uv, isModel)) {
    vec2 across = acrossEdge(uv, isModel);
    return snowBesideModel(c.rgb, uv, isModel ? across : -across, isModel);
  }
  return isModel ? c.rgb : snowGround(c, uv, dist, rd);
}
`
