/**
 * GLSL for the pavement that is cleared of lying snow, a part of `SNOW_COVER` that reads the mask of `usePavementMask`:
 * runways and taxiways whole, aprons up to a white rim along their edge. It follows the noise and the footprint.
 */
export const PAVEMENT_SNOW = /* glsl */ `
// Meters inside the edge of the pavement, negative outside and at most 60 either way, and the share of apron.
uniform highp sampler2D u_pavementMask;
// West and south edge of the mask and its side, meters, and 1 while there is a mask, else 0.
uniform vec4 u_pavementBox;
// From the stage's frame to the mask's, both east, north and up.
uniform mat4 u_toPavement;

// Farthest outside the pavement the mask tells of, meters, a little less than what it holds there.
const float PAVEMENT_REACH = 59.0;
// Meters along the edge of an apron over which the cover comes back.
const float APRON_RIM = 11.0;

// Half the meters over which the pixel blurs an edge that runs across inward.
float edgeBlur(vec2 inward, float dist, vec3 rd) {
  vec2 ahead = normalize(rd.xy + vec2(1.0e-6, 0.0));
  float along = abs(dot(inward, ahead)) * footprintOf(dist, rd);
  float aside = abs(dot(inward, vec2(-ahead.y, ahead.x))) * pixelSize(dist);
  return clamp(0.5 * (along + aside), 0.3, 40.0);
}

// Whether open terrain lies beside the pixel at the height of its place: the foot of a wall, whose pixels hold both.
bool atTerrain(vec2 uv, vec3 p) {
  vec2 px = 1.0 / czm_viewport.zw;
  vec2 steps[4] = vec2[4](vec2(px.x, 0.0), vec2(-px.x, 0.0), vec2(0.0, px.y), vec2(0.0, -px.y));
  for (int i = 0; i < 4; i++) {
    vec2 beside = uv + steps[i];
    if (isTerrain(textureLod(colorTexture, beside, 0.0).a) && p.z < scenePoint(beside, groundDistance(beside)).z + 0.5) {
      return true;
    }
  }
  return false;
}

// Share of the cover that is cleared off a place of the stage's frame.
float clearedShare(vec3 p, vec2 world, float dist, vec3 rd) {
  if (u_pavementBox.w < 0.5) {
    return 0.0;
  }
  vec2 at = (u_toPavement * vec4(p, 1.0)).xy;
  vec2 uv = (at - u_pavementBox.xy) / u_pavementBox.z;
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) {
    return 0.0;
  }
  vec2 here = textureLod(u_pavementMask, uv, 0.0).rg;
  if (here.r <= -PAVEMENT_REACH) {
    return 0.0;
  }
  vec2 reach = vec2(1.5 / float(textureSize(u_pavementMask, 0).x), 0.0);
  vec2 slope = vec2(
    textureLod(u_pavementMask, uv + reach.xy, 0.0).r - textureLod(u_pavementMask, uv - reach.xy, 0.0).r,
    textureLod(u_pavementMask, uv + reach.yx, 0.0).r - textureLod(u_pavementMask, uv - reach.yx, 0.0).r
  );
  // The two frames lie level within a tenth of a degree and turned by less than one, so a direction holds in both.
  float blur = edgeBlur(slope / max(length(slope), 1.0e-4), dist, rd);
  float share = smoothstep(-blur, blur, here.r);
  if (share <= 0.0) {
    return 0.0;
  }
  float frayed = here.r + 0.8 * APRON_RIM * (groundNoise(world, 5.0, 23.0, footprintOf(dist, rd)) - 0.5);
  float middle = smoothstep(-blur, APRON_RIM + blur, frayed);
  return share * mix(1.0, middle, here.g);
}
`
