import { FOG_TRANSMITTANCE } from '@/hooks/weather/cloudStage.glsl'
import { HAZE_TRANSMITTANCE } from '@/utils/hazeStage.glsl'
import { LAMP_GROUPS } from '@/utils/lamps/lampMath'

/**
 * GLSL of the lamps. A lamp's size and glow come from the light that reaches the eye, in powers of ten over the least it
 * sees. They are drawn over the finished picture, so the haze and the fog dim them here.
 */

export const LAMP_VS = /* glsl */ `
in vec2 corner;
in vec4 place;  // from the buffer's origin, metres; how far it shows through what stands before it
in vec4 light;  // colour; candela, or the strength of thrown light
in vec4 axis;   // along the beam; share of the light beside it, below 0 for a beam both ways
in vec4 beam;   // cosines of the beam's outer and inner edge; flash period and shift, seconds
in vec4 extra;  // seconds a flash is lit; group; share of its full size; radius of an aircraft lamp's glow or of thrown light, metres
in float kind;  // 0 for a lamp whose middle is washed out to white, 1 for one that keeps its colour, 2 for thrown light
uniform mat4 u_toEye;
uniform vec3 u_camera;
uniform vec3 u_up;
uniform vec2 u_viewport;
uniform sampler2D u_depth;
uniform float u_time;
uniform float u_frameStep;  // seconds since the last drawn frame
uniform float u_threshold;
uniform float u_viewGain;
uniform float u_groupGain[${LAMP_GROUPS}];
uniform float u_hazeOn;
uniform float u_hazeHeight;
uniform float u_visibility;
uniform float u_fogExtinction;
uniform float u_fogHeightScale;
uniform float u_fogHeight;
uniform vec4 u_size;  // least and most core radius, most glow radius, px at 1080 lines; strength of the glow
out vec2 v_px;
out vec4 v_light;
out vec3 v_size;
out float v_sharp;  // how much of its core fog leaves
out float v_pure;
out float v_fall;  // how far from its middle half the glow is gone, px
out float v_near;  // whether an aircraft lamp is so close that it has a size of its own
out vec4 v_thrown;  // for thrown light, its middle before the eye and its radius, metres

${HAZE_TRANSMITTANCE}

${FOG_TRANSMITTANCE}

float beamGain(float along) {
  if (beam.x < -2.5) {
    return 1.0;
  }
  float c = axis.w < 0.0 ? abs(along) : along;
  float inBeam = smoothstep(beam.x, beam.y, c);
  // Nothing leaks behind a beam that ends before its sides; a wider one keeps the light its angles promise.
  float front = axis.w < 0.0 || beam.x <= 0.0 ? 1.0 : smoothstep(-0.05, 0.1, c);
  return front * exp(mix(log(max(abs(axis.w), 1.0e-6)), 0.0, inBeam));
}

float seenThroughAir(vec3 ray, float dist) {
  float rise = dot(ray, u_up);
  float seen = u_hazeOn > 0.5 ? hazeTransmittance(u_hazeHeight, rise, dist) : 1.0;
  return seen * fogTransmittance(vec3(0.0, 0.0, u_fogHeight), vec3(0.0, 0.0, rise), dist);
}

// The part of the lamp that nothing stands before, from a few pixels round its middle.
float freeShare(vec2 middle, float depth, float tolerance, float px) {
  float free = 0.0;
  for (int i = 0; i < 5; i++) {
    vec2 off = i == 0 ? vec2(0.0) : vec2(i < 3 ? float(i * 2 - 3) : 0.0, i < 3 ? 0.0 : float(i * 2 - 7));
    vec2 at = clamp(middle + off * 1.5 * px, vec2(0.5), u_viewport - 0.5);
    float raw = textureLod(u_depth, at / u_viewport, 0.0).r;
    vec4 eye = czm_windowToEyeCoordinates(at, min(raw, 0.999999));
    free += raw >= 1.0 || -eye.z / eye.w > depth - tolerance ? 0.2 : 0.0;
  }
  return free;
}

// Lit for its time, and in at least one drawn frame.
bool isFlashLit(float time, float shift, float period, float lit, float frameStep) {
  return mod(time + shift, period) <= lit + frameStep;
}

void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  v_px = vec2(0.0);
  v_light = vec4(0.0);
  v_size = vec3(1.0);
  v_sharp = 1.0;
  v_pure = kind;
  v_fall = 1.0;
  v_near = 0.0;
  v_thrown = vec4(0.0);
  float gain = u_groupGain[int(extra.y + 0.5)];
  bool isLit = beam.z <= 0.0 || isFlashLit(u_time, beam.w, beam.z, extra.x, u_frameStep);
  vec4 eye = u_toEye * vec4(place.xyz, 1.0);
  if (gain <= 0.0 || !isLit || eye.z > -0.5) {
    return;
  }
  vec3 toLamp = place.xyz - u_camera;
  float dist = length(toLamp);
  vec3 ray = toLamp / dist;
  float seen = seenThroughAir(ray, dist);
  if (kind > 1.5) {
    vec4 middle = czm_projection * eye;
    vec2 reach = vec2(czm_projection[0][0], czm_projection[1][1]) * extra.w / max(-eye.z - extra.w, 1.0);
    gl_Position = vec4(middle.xy / middle.w + reach * corner, 0.0, 1.0);
    v_light = vec4(light.rgb, light.a * gain * seen);
    v_thrown = vec4(eye.xyz, extra.w);
    return;
  }
  float lux = light.a * gain * u_viewGain * beamGain(dot(-ray, axis.xyz)) * seen / (dist * dist);
  float level = log(max(lux / u_threshold, 1.0e-9)) / 2.302585;
  if (level <= 0.0) {
    return;
  }
  vec4 clip = czm_projection * eye;
  vec2 ndc = clip.xy / clip.w;
  float px = u_viewport.y / 1080.0;
  float tolerance = place.w >= 0.0 ? place.w : 1.0 - place.w / max(abs(dot(ray, u_up)), 0.02);
  float free = freeShare((ndc * 0.5 + 0.5) * u_viewport, -eye.z, tolerance, px);
  if (free <= 0.0) {
    return;
  }
  float s = clamp(level / 4.0, 0.0, 1.0);
  float scatter = 1.0 - seen;
  float pxPerMetre = czm_projection[1][1] * 0.5 * u_viewport.y / -eye.z;
  float real = (extra.w > 0.0 ? 0.25 : 0.1) * pxPerMetre;
  // A lamp with a wide glow close by has a soft one round a small middle from afar too.
  bool isWide = extra.w > 1.5;
  float core = max(mix(u_size.x, u_size.y, s) * px * (isWide ? 1.0 : extra.z), min(real, 12.0 * px));
  float spread = pow(isWide ? max(s, 0.5) : s, 1.5);
  float glow = core + u_size.z * px * extra.z * spread * (1.0 + 1.2 * scatter);
  float halo = min(extra.w * pxPerMetre, (isWide ? 160.0 : 48.0) * px);
  // The glow fades toward its edge, so it reaches farther than the halo an eye makes out.
  glow = max(glow, 2.5 * halo);
  v_near = smoothstep(3.0, 12.0, halo / px);
  v_fall = max(core + 0.14 * glow, 0.6 * halo);
  v_px = (glow + 1.0) * corner;
  gl_Position = vec4(ndc + v_px / u_viewport * 2.0, 0.0, 1.0);
  v_size = vec3(core, glow, u_size.w * (0.3 + 0.7 * s) * (1.0 + 0.6 * scatter) * (1.0 + 0.5 * v_near));
  if (isWide) {
    v_size.z = 1.2;
    v_pure = 1.0 - v_near;
    v_near = 1.0;
  }
  v_sharp = 1.0 - 0.45 * scatter;
  v_light = vec4(light.rgb, smoothstep(0.0, 1.0, level) * free);
}
`

export const LAMP_FS = /* glsl */ `
in vec2 v_px;
in vec4 v_light;
in vec3 v_size;
in float v_sharp;
in float v_pure;
in float v_fall;
in float v_near;
in vec4 v_thrown;
uniform vec2 u_viewport;
uniform sampler2D u_depth;

// Light thrown on whatever the picture shows within its radius, skin and ground alike.
vec4 thrownColour() {
  float raw = textureLod(u_depth, gl_FragCoord.xy / u_viewport, 0.0).r;
  if (raw >= 1.0) {
    discard;
  }
  vec4 eye = czm_windowToEyeCoordinates(gl_FragCoord.xy, raw);
  float off = distance(eye.xyz / eye.w, v_thrown.xyz) / v_thrown.w;
  float left = max(1.0 - off * off, 0.0);
  return vec4(v_light.rgb * v_light.a * left * left, 0.0);
}

void main() {
  if (v_thrown.w > 0.0) {
    out_FragColor = thrownColour();
    return;
  }
  float r = length(v_px);
  // Close by, the middle melts into the glow: a hard edge would look like a sticker.
  float from = mix(v_size.x - 0.7, 0.2 * v_size.x, v_near);
  float core = v_sharp * (1.0 - smoothstep(from, v_size.x + 0.7, r));
  float edge = max(1.0 - r / v_size.y, 0.0);
  float fall = r / v_fall;
  float glow = v_size.z * edge * edge / (1.0 + fall * fall);
  float strength = (core + glow * (1.0 - v_pure * core)) * v_light.a;
  if (strength < 0.003) {
    discard;
  }
  // Only the middle of a bright lamp blinds, and hides what is behind it: its glow keeps its colour and adds to the picture.
  float white = mix(0.45 * v_size.z, 0.15, v_pure) * core;
  out_FragColor = vec4(mix(v_light.rgb, vec3(1.0), white) * strength, 0.85 * core * v_light.a);
}
`
