import { FOG_TRANSMITTANCE } from '@/hooks/weather/cloudStage.glsl'
import { HAZE_TRANSMITTANCE } from '@/utils/hazeStage.glsl'

/**
 * GLSL of the lamps. A lamp's size and glow come from the light that reaches the eye, in powers of ten over the least it
 * sees. They are drawn over the finished picture, so the haze and the fog dim them here.
 */

export const LAMP_VS = /* glsl */ `
in vec2 corner;
in vec4 place;  // in the layer's axes, metres; how far it shows through what stands before it
in vec4 light;  // colour, candela
in vec4 axis;   // along the beam; share of the light beside it, below 0 for a beam both ways
in vec4 beam;   // cosines of the beam's outer and inner edge; flash period and shift, seconds
in vec2 extra;  // seconds a flash is lit; rule
uniform mat4 u_toEye;
uniform vec3 u_camera;
uniform vec3 u_up;
uniform vec2 u_viewport;
uniform sampler2D u_depth;
uniform float u_time;
uniform float u_threshold;
uniform float u_step;
uniform float u_lowVisibility;
uniform float u_flat;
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

${HAZE_TRANSMITTANCE}

${FOG_TRANSMITTANCE}

float beamGain(float along) {
  if (u_flat > 0.5) {
    return beam.x < -2.5 ? 1.0 : 0.15;
  }
  if (beam.x < -2.5) {
    return 1.0;
  }
  float c = axis.w < 0.0 ? abs(along) : along;
  float inBeam = smoothstep(beam.x, beam.y, c);
  float front = axis.w < 0.0 ? 1.0 : smoothstep(-0.05, 0.1, c);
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

bool isOut() {
  bool isHidden = u_lowVisibility < 0.5 ? abs(extra.y - 2.0) < 0.5 : extra.y > 2.5;
  return isHidden || (beam.z > 0.0 && mod(u_time + beam.w, beam.z) > extra.x);
}

void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  v_px = vec2(0.0);
  v_light = vec4(0.0);
  v_size = vec3(1.0);
  v_sharp = 1.0;
  vec4 eye = u_toEye * vec4(place.xyz, 1.0);
  if (isOut() || eye.z > -0.5) {
    return;
  }
  vec3 toLamp = place.xyz - u_camera;
  float dist = length(toLamp);
  vec3 ray = toLamp / dist;
  float seen = seenThroughAir(ray, dist);
  // Glasses that enlarge the picture also gather more light.
  float zoom = max(czm_projection[1][1] / 1.732, 1.0);
  float candela = light.a * (abs(extra.y - 1.0) < 0.5 ? u_step : 1.0);
  float lux = candela * beamGain(dot(-ray, axis.xyz)) * seen * zoom * zoom / (dist * dist);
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
  float real = 0.1 * czm_projection[1][1] * 0.5 * u_viewport.y / -eye.z;
  float core = max(mix(u_size.x, u_size.y, s) * px, min(real, 12.0 * px));
  float glow = core + u_size.z * px * pow(s, 1.5) * (1.0 + 1.2 * scatter);
  v_px = (glow + 1.0) * corner;
  gl_Position = vec4(ndc + v_px / u_viewport * 2.0, 0.0, 1.0);
  v_size = vec3(core, glow, u_size.w * (0.3 + 0.7 * s) * (1.0 + 0.6 * scatter));
  v_sharp = 1.0 - 0.45 * scatter;
  v_light = vec4(light.rgb, smoothstep(0.0, 1.0, level) * free);
}
`

export const LAMP_FS = /* glsl */ `
in vec2 v_px;
in vec4 v_light;
in vec3 v_size;
in float v_sharp;
void main() {
  float r = length(v_px);
  float core = v_sharp * (1.0 - smoothstep(v_size.x - 0.7, v_size.x + 0.7, r));
  float edge = max(1.0 - r / v_size.y, 0.0);
  float fall = r / (v_size.x + 0.14 * v_size.y);
  float glow = v_size.z * edge * edge / (1.0 + fall * fall);
  float strength = (core + glow) * v_light.a;
  if (strength < 0.003) {
    discard;
  }
  // Only the middle of a bright lamp blinds, and hides what is behind it: its glow keeps its colour and adds to the picture.
  out_FragColor = vec4(mix(v_light.rgb, vec3(1.0), 0.45 * core * v_size.z) * strength, 0.85 * core * v_light.a);
}
`
