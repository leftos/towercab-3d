/**
 * GLSL of the rain and snow drawn by `useCesiumPrecipitation`: one quad per drop, instanced
 * in boxes that wrap round the camera. Axes are east-north-up, metres.
 */

/** The uniform arrays are sized for DROP_CLASSES classes in three boxes */
export const PRECIPITATION_VS = /* glsl */ `
in vec2 corner;
in vec4 seed;            // xyz position in the unit box, w random
in vec3 props;           // x class 0..7, y box 0..2, z phase of the sway
uniform vec3 u_off[24];  // per box and class: where the wind, the fall and the camera put the box, metres
uniform vec4 u_class[8]; // xyz velocity, metres a second; w diameter, metres
uniform vec3 u_boxes;    // box sizes, metres
uniform mat3 u_enuToEye;
uniform vec3 u_camRel;   // camera minus tower viewpoint, metres
uniform vec4 u_cab;      // dry cylinder: radius, metres below, metres above, 1 while the camera is inside
uniform vec4 u_shape;    // exposure s, size variation 0..1, minimum width px, alpha
uniform vec2 u_look;     // coverage power, sway m
uniform vec2 u_viewport;
uniform float u_time;
out vec2 v_local;
out vec3 v_cap;          // half length px, radius px, alpha
out float v_depth;

void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  int k = int(props.x + 0.5);
  int b = int(props.y + 0.5);
  float box = b == 0 ? u_boxes.x : (b == 1 ? u_boxes.y : u_boxes.z);
  vec3 p = mod(seed.xyz * box + u_off[b * 8 + k], box) - 0.5 * box;
  p.x += u_look.y * sin(u_time * (0.9 + seed.w) + props.z);
  p.y += u_look.y * cos(u_time * (0.7 + seed.w * 1.3) + props.z * 1.7);
  if (u_cab.w > 0.5) {
    vec3 c = p + u_camRel;
    if (length(c.xy) < u_cab.x && c.z > -u_cab.y && c.z < u_cab.z) return;
  }
  vec3 mid = u_enuToEye * p;
  vec3 h = u_enuToEye * (u_class[k].xyz * 0.5 * u_shape.x);
  vec3 ea = mid - h;
  vec3 eb = mid + h;
  if (ea.z > -0.4 || eb.z > -0.4) return;
  vec2 f = vec2(czm_projection[0][0], czm_projection[1][1]) * 0.5 * u_viewport;
  vec2 o = 0.5 * u_viewport;
  vec2 sa = f * ea.xy / -ea.z + o;
  vec2 sb = f * eb.xy / -eb.z + o;
  float dist = length(mid);
  float diameter = u_class[k].w * (1.0 + u_shape.y * (2.0 * seed.w - 1.0));
  float wpx = diameter * f.y / dist;
  float draw = max(wpx, u_shape.z);
  float edge = 1.0 - smoothstep(0.36, 0.5, max(length(p.xy), abs(p.z)) / box);
  float alpha = u_shape.w * pow(wpx / draw, u_look.x) * edge;
  if (alpha < 0.004) return;
  float r = 0.5 * draw;
  vec2 along = sb - sa;
  float len = length(along);
  vec2 dir = len > 0.01 ? along / len : vec2(0.0, 1.0);
  vec2 perp = vec2(-dir.y, dir.x);
  vec2 local = vec2(corner.x * (r + 1.0), corner.y * (0.5 * len + r + 1.0));
  vec2 px = 0.5 * (sa + sb) + dir * local.y + perp * local.x;
  v_local = local;
  v_cap = vec3(0.5 * len, r, alpha);
  v_depth = -mid.z;
  gl_Position = vec4(px / u_viewport * 2.0 - 1.0, 0.0, 1.0);
}
`

/** Needs LOG_DEPTH defined while the scene's depth is logarithmic, for czm_windowToEyeCoordinates */
export const PRECIPITATION_FS = /* glsl */ `
uniform sampler2D u_depth;
uniform vec3 u_color;
uniform float u_additive;
uniform float u_rim;     // darkens the edge of a flake, so it reads on a white sky
in vec2 v_local;
in vec3 v_cap;
in float v_depth;

void main() {
  float raw = texture(u_depth, gl_FragCoord.xy / czm_viewport.zw).r;
  if (raw < 1.0) {
    vec4 eye = czm_windowToEyeCoordinates(gl_FragCoord.xy, raw);
    if (-eye.z / eye.w < v_depth) discard;
  }
  float d = length(vec2(v_local.x, max(abs(v_local.y) - v_cap.x, 0.0)));
  float a = 1.0 - smoothstep(v_cap.y - 0.6, v_cap.y + 0.6, d);
  float t = abs(v_local.y) / (v_cap.x + v_cap.y);
  a *= sqrt(max(1.0 - t * t, 0.0)) * v_cap.z;
  if (a < 0.003) discard;
  vec3 c = u_color * (1.0 - u_rim * smoothstep(0.35, 1.0, d / v_cap.y));
  out_FragColor = vec4(c * a, a * (1.0 - u_additive));
}
`
