/**
 * GLSL of the clouds and spray drawn by `useGroundPlumes`: one soft quad per puff. A puff's place, size and strength
 * follow from its birth and the clock alone. Axes are the runway's: x along it, y to its left, z up, metres.
 */

export const GROUND_PLUME_VS = /* glsl */ `
in vec2 corner;
in vec4 born;   // place, metres; w time, seconds
in vec4 motion; // velocity, metres a second; w life, seconds
in vec4 size;   // radius at birth and once spread, metres; z alpha; w random
in vec4 nature; // x time its motion takes to die down, s; y fall, m/s2; z height of the ground; w brightness
uniform float u_time;
uniform vec2 u_wind;      // metres a second along the runway's axes
uniform mat4 u_runToEye;
uniform vec3 u_upEye;
out vec2 v_corner;
out vec4 v_puff;   // alpha, random, radius, brightness
out vec3 v_eye;
out vec2 v_height; // height of the fragment above the ground, age as a share of its life

void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  float age = u_time - born.w;
  float life = motion.w;
  if (age <= 0.0 || age >= life) return;
  float share = age / life;
  bool falls = nature.y > 0.0;
  float carried = nature.x * (1.0 - exp(-age / nature.x));
  float radius = mix(size.x, size.y, 1.0 - exp(-3.2 * share));
  vec3 p = born.xyz + motion.xyz * carried;
  if (falls) p.z = born.z + motion.z * age - 0.5 * nature.y * age * age;
  // Once it has left the jet it drifts with the wind.
  p.xy += u_wind * (age - 1.5 * (1.0 - exp(-age / 1.5))) * (falls ? 0.5 : 1.0);
  vec2 sway = vec2(sin(age * 0.9 + size.w * 40.0), cos(age * 0.7 + size.w * 73.0));
  p.xy += sway * 0.16 * radius * share * 2.0;
  float height = max(p.z, falls ? 0.05 : 0.32 * radius);
  p.z = nature.z + height;
  float fadeIn = smoothstep(0.0, falls ? 0.06 : 0.22, age);
  float fadeOut = falls ? 1.0 - smoothstep(0.6, 1.0, share) : pow(1.0 - share, 1.5);
  float alpha = size.z * fadeIn * fadeOut;
  if (alpha < 0.003) return;
  vec4 eye = u_runToEye * vec4(p, 1.0);
  eye.xy += corner * radius;
  if (eye.z > -1.0) return;
  v_corner = corner;
  v_puff = vec4(alpha, size.w, radius, nature.w);
  v_eye = eye.xyz;
  v_height = vec2(height + dot(vec3(corner * radius, 0.0), u_upEye), share);
  vec4 clip = czm_projection * eye;
  gl_Position = vec4(clip.xy, 0.0, clip.w);
}
`

/** Needs LOG_DEPTH defined while the scene's depth is logarithmic, for czm_windowToEyeCoordinates */
export const GROUND_PLUME_FS = /* glsl */ `
uniform sampler2D u_depth;
uniform sampler2D u_noise;
uniform vec3 u_sunEye;
uniform vec3 u_sunColor;
uniform vec3 u_ambient;
uniform vec3 u_fogColor;
uniform float u_fogPerM;
in vec2 v_corner;
in vec4 v_puff;
in vec3 v_eye;
in vec2 v_height;

void main() {
  float r2 = dot(v_corner, v_corner);
  if (r2 >= 1.0) discard;
  float above = smoothstep(-0.05, 0.3, v_height.x / v_puff.z);
  if (above <= 0.0) discard;
  float raw = texture(u_depth, gl_FragCoord.xy / czm_viewport.zw).r;
  float soft = 1.0;
  if (raw < 1.0) {
    vec4 scene = czm_windowToEyeCoordinates(gl_FragCoord.xy, raw);
    soft = clamp((v_eye.z - scene.z / scene.w) / (0.6 * v_puff.z), 0.0, 1.0);
    if (soft <= 0.0) discard;
  }
  // Each puff shows its own part of the noise, turned its own way.
  float turn = v_puff.y * 6.2831853 + (v_puff.y - 0.5) * 1.2 * v_height.y;
  mat2 spin = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
  vec4 grain = texture(u_noise, spin * v_corner * 0.24 + vec2(v_puff.y * 7.13, v_puff.y * 3.71));
  float body = (1.0 - r2) * (1.0 - r2);
  float dense = body * smoothstep(0.22, 0.72, grain.r + 0.35 * body - 0.12);
  float a = v_puff.x * dense * soft * above;
  if (a < 0.002) discard;
  vec2 bump = (grain.gb - 0.5) * spin * 2.2;
  vec3 normal = normalize(vec3(v_corner * 0.8 + bump, sqrt(1.0 - r2) + 0.25));
  // Snow in the air lets the light through, so its thin parts glow when the sun is behind them.
  float through = pow(max(dot(normalize(v_eye), u_sunEye), 0.0), 1.5) * (1.0 - 0.45 * dense);
  float lit = min(smoothstep(-0.3, 0.9, dot(normal, u_sunEye)) + 0.8 * through, 1.0);
  // Light scattered about inside the cloud keeps its side away from the sun a grey-blue little darker than the snow.
  lit = mix(0.2, 1.0, lit);
  float foot = mix(0.78, 1.0, smoothstep(0.0, 1.2, v_height.x / v_puff.z));
  vec3 color = (u_ambient * (0.88 + 0.24 * grain.r) + u_sunColor * lit) * v_puff.w * foot;
  float clear = exp(-u_fogPerM * length(v_eye));
  color = mix(u_fogColor, min(color, vec3(1.0)), clear);
  out_FragColor = vec4(color * a, a);
}
`
