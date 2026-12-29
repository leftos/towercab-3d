/**
 * GLSL for snow lying on the ground, a term of the weather composite (`cloudStage.glsl.ts`), which it follows.
 *
 * Cesium copies the depth of terrain and 3D Tiles to `czm_globeDepthTexture` before it draws any model. Where the
 * scene's own depth is nearer, a model stands in front (aircraft, scenery, cab), and the pixel gets no snow.
 */

/** Runways the shader can tell apart */
export const SNOW_MAX_RUNWAYS = 8

export const SNOW_COVER = /* glsl */ `
// Depth in mm (0 for none), dusting on cleared pavement, strength of the traces on it, strength of the banks.
uniform vec4 u_snow;
// Share of the imagery's light and dark kept, whether water is told by colour, albedo, picture of a working value.
uniform vec4 u_snowLook;
// Light on level white ground.
uniform vec3 u_snowLight;
// \`czm_globeDepthTexture\` behind a stand-in, since Cesium has none in a frame that draws nothing.
uniform sampler2D u_groundDepth;
uniform sampler2D u_snowMask;
// From this stage's frame to the mask's.
uniform mat4 u_snowToMask;
// West and south edge and size of the mask, meters, and 1 when there is one.
uniform vec4 u_snowMaskBox;
// Middle and direction, then half length and half width, meters.
uniform vec4 u_snowRunway[${SNOW_MAX_RUNWAYS}];
uniform vec4 u_snowRunwaySize[${SNOW_MAX_RUNWAYS}];

// Depth is copied through four bytes, so equal depths come back this far apart at most.
const float SNOW_DEPTH_SLACK = 1.0e-6;

float groundRawDepth(vec2 uv) {
  float raw = czm_unpackDepth(texture(u_groundDepth, uv));
  // Packing turns a cleared depth of 1 into 0.
  return raw <= 0.0 ? 1.0 : raw;
}

// Whether a model is drawn at the pixel, in front of the terrain and the tiles.
bool modelAt(vec2 uv) {
  return groundRawDepth(uv) - texture(depthTexture, uv).r > SNOW_DEPTH_SLACK;
}

// Distance to the terrain or tile at the pixel, whatever stands in front of it.
float groundDistance(vec2 uv) {
  float raw = groundRawDepth(uv);
  if (raw >= 1.0) {
    return SKY_DISTANCE;
  }
  vec4 eye = czm_windowToEyeCoordinates(uv * czm_viewport.zw + czm_viewport.xy, raw);
  return min(length(eye.xyz / eye.w), SKY_DISTANCE);
}

// Up part of the slope of terrain and tiles, from the nearer neighbour on each axis; level where neither is near.
float groundLevel(vec2 uv, float dist, vec3 p) {
  vec2 px = 1.0 / czm_viewport.zw;
  vec2 right = vec2(px.x, 0.0);
  vec2 up = vec2(0.0, px.y);
  float distL = groundDistance(uv - right);
  float distR = groundDistance(uv + right);
  float distD = groundDistance(uv - up);
  float distU = groundDistance(uv + up);
  if (isolated(distL, distR, dist) && isolated(distD, distU, dist)) {
    return 1.0;
  }
  bvec2 through = runsOn(vec2(distL, distD), vec2(distR, distU), dist);
  vec3 r = scenePoint(uv + right, distR) - p;
  vec3 l = p - scenePoint(uv - right, distL);
  vec3 u = scenePoint(uv + up, distU) - p;
  vec3 d = p - scenePoint(uv - up, distD);
  vec3 dx = through.x ? r + l : dot(r, r) < dot(l, l) ? r : l;
  vec3 dy = through.y ? u + d : dot(u, u) < dot(d, d) ? u : d;
  return normalize(cross(dx, dy)).z;
}

struct Pavement {
  float inside;   // meters inside its edge, negative outside
  float apron;    // 0 to 1
  vec2 inward;    // unit vector away from the nearest edge
  float across;   // meters from a line it is swept along
};

float runwayInside(int i, vec2 at, out float across) {
  vec4 way = u_snowRunway[i];
  vec2 from = at - way.xy;
  across = dot(from, vec2(-way.w, way.z));
  return min(u_snowRunwaySize[i].x - abs(dot(from, way.zw)), u_snowRunwaySize[i].y - abs(across));
}

// Height of the field at a place, from the heights of the runway ends, the nearer the more.
float fieldHeight(vec2 at) {
  vec2 sum = vec2(0.0, 1.0e-9);
  for (int i = 0; i < ${SNOW_MAX_RUNWAYS}; i++) {
    vec4 size = u_snowRunwaySize[i];
    if (size.x > 0.0) {
      vec2 reach = u_snowRunway[i].zw * size.x;
      vec2 low = at - u_snowRunway[i].xy + reach;
      vec2 high = at - u_snowRunway[i].xy - reach;
      vec2 near = 1.0 / (vec2(dot(low, low), dot(high, high)) + 100.0);
      sum += vec2(dot(near, size.zw), near.x + near.y);
    }
  }
  return sum.x / sum.y;
}

// 1 on the ground, 0 on a roof that stands on pavement. at is in the mask's frame, which the earth curves away from.
float onField(vec3 at) {
  float height = at.z + dot(at.xy, at.xy) / 12.742e6 - fieldHeight(at.xy);
  return 1.0 - smoothstep(3.0, 4.5, height);
}

Pavement pavementAt(vec2 at) {
  Pavement found = Pavement(-60.0, 0.0, vec2(0.0), 0.0);
  vec2 uv = (at - u_snowMaskBox.xy) / u_snowMaskBox.z;
  if (u_snowMaskBox.w < 0.5 || any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) {
    return found;
  }
  vec2 here = texture(u_snowMask, uv).rg;
  float reach = 1.5 / float(textureSize(u_snowMask, 0).x);
  vec2 slope = vec2(
    texture(u_snowMask, uv + vec2(reach, 0.0)).r - texture(u_snowMask, uv - vec2(reach, 0.0)).r,
    texture(u_snowMask, uv + vec2(0.0, reach)).r - texture(u_snowMask, uv - vec2(0.0, reach)).r
  );
  found.inside = here.r;
  found.apron = here.g;
  found.inward = length(slope) > 1.0e-4 ? normalize(slope) : vec2(0.0);
  // A taxiway is swept along its edge, so the distance to the edge is the place across it.
  found.across = here.r;
  for (int i = 0; i < ${SNOW_MAX_RUNWAYS}; i++) {
    float across;
    float inside = runwayInside(i, at, across);
    if (inside > 0.0 && u_snowRunwaySize[i].x > 0.0) {
      found.inside = max(found.inside, inside);
      found.apron = 0.0;
      found.across = across;
    }
  }
  return found;
}

// Meters a pixel spans on the ground: across the view, and along it.
vec2 footprintOf(float dist, vec3 rd) {
  float across = 2.0 * dist / (czm_projection[1][1] * czm_viewport.w);
  return vec2(across, across / max(-rd.z, 0.01));
}

// Meters a pixel spans on the ground along one direction.
float footprintAlong(vec2 dir, vec2 footprint, vec3 rd) {
  vec2 ahead = normalize(rd.xy + vec2(1.0e-6, 0.0));
  return abs(dot(dir, ahead)) * footprint.y + abs(dot(dir, vec2(-ahead.y, ahead.x))) * footprint.x;
}

// Noise fixed in the world, 0 to 1 and evenly spread, which turns into its mean where a pixel spans its size.
float groundNoise(vec2 world, float sizeM, float seed, float footprintM) {
  float n = smoothstep(0.18, 0.82, valueNoise(vec3(world / sizeM, seed)));
  return mix(n, 0.5, smoothstep(0.35, 1.2, footprintM / sizeM));
}

// Share of open ground a depth covers at a place. A thin cover lies in the hollows, which the imagery shows darker or
// lighter than the ground round them (rough, about 0), so grass and ruts show through it.
float openCover(vec2 world, float footprintM, float rough) {
  float share = tanh(u_snow.x / 14.0);
  float n = 0.45 * groundNoise(world, 24.0, 3.0, footprintM) + 0.55 * groundNoise(world, 3.2, 17.0, footprintM);
  float patches = smoothstep(-0.05, 0.75, share * 1.9 - n - 1.1 * rough);
  return mix(share, patches, 0.65);
}

// How far the pixel's brightness lies from that of the ground round it, as a share.
float roughness(vec3 c, vec2 uv) {
  vec2 px = 3.0 / czm_viewport.zw;
  vec3 grey = vec3(0.299, 0.587, 0.114);
  float round_ = dot(
    texture(colorTexture, uv + vec2(px.x, px.y)).rgb + texture(colorTexture, uv - vec2(px.x, px.y)).rgb
      + texture(colorTexture, uv + vec2(px.x, -px.y)).rgb + texture(colorTexture, uv + vec2(-px.x, px.y)).rgb,
    0.25 * grey
  );
  return clamp((dot(c, grey) - round_) / max(round_, 0.02), -0.15, 0.15);
}

// Faint white lines along a swept lane, 0 to 1. Lines finer than a pixel turn into their mean.
float sweptLines(float across, vec2 world, float footprintM) {
  float fine = valueNoise(vec3(across / 0.8, world / 70.0));
  float broad = valueNoise(vec3(across / 3.4, world / 120.0));
  float fineShown = mix(smoothstep(0.5, 0.85, fine), 0.24, smoothstep(0.4, 1.4, footprintM));
  float broadShown = mix(smoothstep(0.45, 0.85, broad), 0.3, smoothstep(1.6, 6.0, footprintM));
  return 0.5 * fineShown + 0.5 * broadShown;
}

// Share of cleared pavement that is still white.
float clearedCover(Pavement way, vec2 world, vec2 footprint, vec3 rd) {
  float footprintM = footprint.y;
  float across = footprintAlong(way.inward, footprint, rd);
  float ragged = groundNoise(world, 5.0, 23.0, footprintM) - 0.5;
  float blotches = groundNoise(world, 24.0, 31.0, footprintM) * groundNoise(world, 4.0, 37.0, footprintM);
  float lines = sweptLines(way.across, world, across);
  float traces = u_snow.z * mix(0.95 * lines, 0.12 + 0.7 * blotches, way.apron);
  float rim = mix(2.2, 11.0, way.apron);
  float edge = 1.0 - smoothstep(0.0, rim, way.inside + ragged * 0.8 * rim);
  float drifted = groundNoise(world, 34.0, 41.0, footprintM);
  float dust = u_snow.y * (0.62 + 0.45 * drifted + 0.25 * lines);
  float white = 1.0 - (1.0 - clamp(traces, 0.0, 1.0)) * (1.0 - edge * mix(1.0, 0.75, way.apron));
  return clamp(max(white * tanh(u_snow.x / 14.0), dust), 0.0, 1.0);
}

// Light and shade of a low bank just outside the edge: a soft swell whose side toward the light is brighter.
float bankShade(Pavement way, vec2 world, vec2 footprint, vec3 rd) {
  float t = -way.inside / 6.0;
  if (t <= 0.0 || t >= 1.0) {
    return 0.0;
  }
  float slope = sin(t * 6.2832) * (1.0 - t);
  vec3 sun = sunEnu();
  float lit = dot(way.inward, normalize(sun.xy + vec2(1.0e-6))) * slope;
  float seen = 1.0 - smoothstep(1.0, 4.0, footprintAlong(way.inward, footprint, rd));
  float low = 1.0 - 0.75 * smoothstep(0.1, 0.5, sun.z);
  float height = smoothstep(0.25, 0.75, valueNoise(vec3(world / 26.0, 59.0)));
  return u_snow.w * height * lit * low * seen * smoothstep(-0.05, 0.05, sun.z) * smoothstep(20.0, 100.0, u_snow.x);
}

// How surely the imagery shows water: dark, with less red than green and blue. Pixels beside it are taken in, so that
// a wave or a boat leaves no white speck.
float waterByColor(vec3 c, vec2 uv) {
  vec2 px = 2.0 / czm_viewport.zw;
  vec3 sum = 2.0 * c;
  sum += texture(colorTexture, uv + vec2(px.x, 0.0)).rgb + texture(colorTexture, uv - vec2(px.x, 0.0)).rgb;
  sum += texture(colorTexture, uv + vec2(0.0, px.y)).rgb + texture(colorTexture, uv - vec2(0.0, px.y)).rgb;
  sum /= 6.0;
  float grey = max(dot(sum, vec3(0.299, 0.587, 0.114)), 0.004);
  float bright = grey / max(dot(u_snowLight, vec3(0.299, 0.587, 0.114)), 0.02);
  return smoothstep(0.07, 0.12, (min(sum.g, sum.b) - sum.r) / grey) * (1.0 - smoothstep(0.55, 0.68, bright));
}

// What far snow fades into: the air's light, a little bluer than the snow's.
vec3 snowHaze() {
  return u_snowLight * vec3(0.88, 0.94, 1.0);
}

// The scene colour of terrain or a tile with snow on it. dist and rd are the pixel's.
vec3 snowGround(vec3 bare, vec2 uv, float dist, vec3 rd) {
  vec3 p = scenePoint(uv, dist);
  // Far off a pixel spans hills and hollows, so only what stands upright stays bare.
  float far = smoothstep(4000.0, 12000.0, dist);
  float level = smoothstep(mix(0.45, 0.1, far), mix(0.75, 0.3, far), groundLevel(uv, dist, p));
  if (level <= 0.0 || insideCab(p)) {
    return bare;
  }
  vec2 world = p.xy + u_noiseOffset.xy;
  vec2 footprint = footprintOf(dist, rd);
  vec3 at = (u_snowToMask * vec4(p, 1.0)).xyz;
  Pavement way = pavementAt(at.xy);
  float soft = max(0.3, 0.5 * footprintAlong(way.inward, footprint, rd));
  float paved = smoothstep(-soft, soft, way.inside);
  float field = way.inside > -8.0 ? onField(at) : 0.0;
  paved *= field;
  float cover = openCover(world, footprint.y, roughness(bare, uv));
  float wet = 0.0;
  if (paved > 0.0) {
    cover = mix(cover, clearedCover(way, world, footprint, rd), paved);
    wet = paved * tanh(u_snow.x / 14.0);
  }
  cover *= level * (1.0 - u_snowLook.y * waterByColor(bare, uv));
  float grey = dot(bare, vec3(0.299, 0.587, 0.114)) / max(dot(u_snowLight, vec3(0.299, 0.587, 0.114)), 0.02);
  float tone = 1.0 - u_snowLook.x * (1.0 - smoothstep(0.02, 0.45, grey));
  // Drifts too low to see as shapes, as a slow change of tone.
  float drifts = 0.55 * groundNoise(world, 70.0, 61.0, footprint.y) + 0.45 * groundNoise(world, 9.0, 67.0, footprint.y) - 0.5;
  vec3 white = u_snowLight * u_snowLook.z * tone * (1.0 + 0.07 * drifts + field * bankShade(way, world, footprint, rd));
  white = mix(white, snowHaze(), 0.8 * (1.0 - exp(-dist / 16000.0)));
  // Swept pavement is damp, so it lies a little darker than the imagery's.
  vec3 ground = bare * (1.0 - 0.3 * wet * (1.0 - 0.6 * smoothstep(0.5, 0.75, grey)));
  if (u_snowLook.w > 2.5) {
    return mix(bare, way.inside > 0.0 ? vec3(1.0, 0.2 + way.apron * 0.8, 0.0) : bare, abs(way.inside) < 1.0 + soft ? 1.0 : 0.25);
  }
  return mix(ground, white, cover);
}

// A pixel on a model's edge is part model and part bare ground. The share of the ground is worked out from the
// colours on both sides, and only that part turns white.
vec3 snowBesideModel(vec3 c, vec2 uv, vec2 toGround, vec2 toModel) {
  // Two pixels off, clear of the pixels that antialiasing mixes.
  vec2 groundUv = modelAt(uv + 2.0 * toGround) ? uv + toGround : uv + 2.0 * toGround;
  vec2 modelUv = modelAt(uv + 2.0 * toModel) ? uv + 2.0 * toModel : uv + toModel;
  float dist = groundDistance(groundUv);
  if (dist >= SKY_DISTANCE) {
    return c;
  }
  vec3 ground = texture(colorTexture, groundUv).rgb;
  vec3 span = texture(colorTexture, modelUv).rgb - ground;
  float model = clamp(dot(c - ground, span) / max(dot(span, span), 1.0e-4), 0.0, 1.0);
  return c + (1.0 - model) * (snowGround(ground, groundUv, dist, viewRayEnu(groundUv)) - ground);
}

// Whether models lie close on both sides, across and upright: a cabin window, whose pane leaves no depth.
bool insideModel(vec2 uv, float reach) {
  vec2 px = reach / czm_viewport.zw;
  return modelAt(uv + vec2(px.x, 0.0)) && modelAt(uv - vec2(px.x, 0.0))
    && modelAt(uv + vec2(0.0, px.y)) && modelAt(uv - vec2(0.0, px.y));
}

vec3 snowOnScene(vec3 c, vec2 uv, float dist, vec3 rd) {
  bool isModel = modelAt(uv);
  if (!isModel && (insideModel(uv, 3.0) || insideModel(uv, 7.0))) {
    return c;
  }
  if (u_snowLook.w > 1.5 && u_snowLook.w < 2.5) {
    float gap = groundRawDepth(uv) - texture(depthTexture, uv).r;
    return vec3(clamp(abs(gap) * 1.0e6, 0.0, 1.0), clamp(gap * 1.0e5, 0.0, 1.0), clamp(gap * 1.0e4, 0.0, 1.0));
  }
  vec2 px = 1.0 / czm_viewport.zw;
  vec2 steps[4] = vec2[4](vec2(px.x, 0.0), vec2(-px.x, 0.0), vec2(0.0, px.y), vec2(0.0, -px.y));
  for (int i = 0; i < 4; i++) {
    if (modelAt(uv + steps[i]) != isModel) {
      vec2 other = steps[i];
      if (u_snowLook.w > 0.5 && u_snowLook.w < 1.5) {
        break;
      }
      return isModel ? snowBesideModel(c, uv, other, -other) : snowBesideModel(c, uv, -other, other);
    }
  }
  if (isModel) {
    return u_snowLook.w > 0.5 ? mix(c, vec3(1.0, 0.0, 0.5), 0.6) : c;
  }
  return snowGround(c, uv, dist, rd);
}
`
