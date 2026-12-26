/**
 * GLSL of the rain droplets on the tower cab glass drawn by `CabGlass`: a full-screen pass over a
 * copy of the finished picture.
 *
 * The glass is a cylinder round the tower's axis, unrolled into (azimuth, Mercator latitude), both in
 * radians. Mercator keeps angles, so a bead is round at every pitch, and every layer has a whole
 * number of cells round the cylinder, so the pattern has no seam. `CabGlass` moves the cells with the
 * zoom (`stepLattice`). The hash is the published PCG3D (Jarzynski and Olano, "Hash Functions for GPU
 * Rendering", JCGT 2020).
 */

/** Cell widths of the three layers of beads at scale 1, thousandths of a radian */
export const BEAD_CELLS_MRAD = [10, 17, 36] as const

/** Tangent of the angle to the horizon at which the droplets start to fade and at which none are left */
export const GLASS_FADE_CLIMB = { start: 1.7, end: 2.7 } as const

/** The shader's time starts again after this long, seconds */
export const GLASS_TIME_WRAP_S = 4096

/** Needs LOG_DEPTH defined while the scene's depth is logarithmic, for czm_windowToEyeCoordinates */
export const CAB_GLASS_FS = /* glsl */ `
uniform sampler2D u_picture; // the canvas before this pass, with mipmaps
uniform sampler2D u_depth;
uniform mat3 u_enuToEye;
uniform vec3 u_camRel;       // camera minus tower viewpoint, metres
uniform vec4 u_cab;          // dry cylinder: radius, metres below, metres above, 1 while the camera is inside
uniform float u_time;        // seconds, starts again every TIME_WRAP
uniform vec2 u_wind;         // bearing the wind blows towards, radians, and how strongly it turns the streaks
uniform float u_wetness;     // 0 dry to 1 in heavy rain
uniform vec3 u_beads;        // share of cells with a bead in heavy rain: small, medium, large
uniform vec2 u_streaks;      // share of columns with a running drop, head radius (mrad)
uniform float u_scale;       // size of the drops against the look, by the zoom
// The cells of each layer of beads, then the streaks' columns: how many go round the glass, how far they are
// moved round it and up it (cells; for the streaks' height, scales) and the first cell with a number of its own
uniform vec4 u_lattices[4];

const float TIME_WRAP = ${GLASS_TIME_WRAP_S.toFixed(1)};
const float TURN = 6.28318530718;
const int STREAKS = 3;

// What the glass does to a pixel: the place in the drop (-1 to 1), its radius in radians, its opacity and
// how much it bends the view.
struct Lens { vec2 at; float radius; float alpha; float bend; };

vec3 random3(ivec3 key) {
  uvec3 v = uvec3(key + 4096) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec3(v >> 8u) / 16777216.0;
}

// A phase that runs a whole number of times 64 cycles in TIME_WRAP, so that neither it nor its cycle number jumps there.
float phase(float cyclesPerSecond, float start) {
  float cycles = max(1.0, floor(cyclesPerSecond * TIME_WRAP / 64.0 + 0.5)) * 64.0;
  return u_time / TIME_WRAP * cycles + start * 64.0;
}

float wrapCell(float cell, vec4 lattice) { return mod(cell - lattice.w, lattice.x) + lattice.w; }

void cover(inout Lens lens, vec2 at, float radius, float pixel, float bend) {
  float d = length(at);
  float alpha = 1.0 - smoothstep(1.0 - 1.5 * pixel / max(radius, 1.5 * pixel), 1.0, d);
  if (alpha > lens.alpha * 0.5) lens = Lens(at, radius, max(alpha, lens.alpha), bend);
}

// The running drop of the column of glass a point lies in; present is 0 without one.
// size is the head's radius as drawn where no column caps it, which the trail is spaced by
struct Runner { float present; float across; float up; float head; float size; float trailLen; float column; };

// Height on the glass in scales, which the streaks are laid out in
float streakHeight(vec2 glass) { return glass.y / u_scale + u_lattices[STREAKS].z; }

Runner runnerAt(vec2 glass) {
  Runner none = Runner(0.0, 0.0, 0.0, 1.0, 1.0, 1.0, 0.0);
  vec4 lattice = u_lattices[STREAKS];
  float width = TURN / lattice.x;
  float len = 0.42 * u_scale;
  float y = streakHeight(glass);
  // The streaks follow the wind's flow lines. streakBearing in cabGlass.ts has the same formula; change both together.
  float off = mod(glass.x - u_wind.x + 0.5 * TURN, TURN) - 0.5 * TURN;
  float grow = exp(-u_wind.y * glass.y);
  float c = cos(0.5 * off), s = sin(0.5 * off);
  // How much wider in bearing a column's label is than the column itself
  float stretch = grow / (c * c + grow * grow * s * s);
  float x = (glass.x + 2.0 * atan(s * grow, c) - off) / width + lattice.y;
  float column = wrapCell(floor(x), lattice);
  vec3 a = random3(ivec3(int(column), 101, 3));
  // The drop sticks and slips on its way down.
  float crawl = phase(0.05 + 0.13 * a.x, a.y) + y / 0.42;
  crawl += 0.045 * sin(TURN * phase(0.11 + 0.1 * a.z, a.x)) + 0.02 * sin(TURN * phase(0.31, a.z));
  vec3 b = random3(ivec3(int(column), int(mod(floor(crawl), 64.0)), 211));
  if (b.x >= u_streaks.x * u_wetness) return none;
  float wobble = 0.13 * sin(y * 23.0 + a.x * 40.0) + 0.08 * sin(y * 61.0 + a.y * 40.0) + 0.03 * sin(y * 140.0 + a.z * 40.0);
  // A column narrower than its label narrows the wobble with it; a wider one leaves it its width.
  float path = 0.5 + min(stretch, 1.0) * wobble;
  float size = 0.001 * u_streaks.y * u_scale * (0.65 + 0.6 * b.z);
  float head = min(size, 0.3 * width / stretch);
  float up = (fract(crawl) - 0.08 - 0.15 * b.y) * len;
  return Runner(1.0, (fract(x) - path) * width / stretch, up, head, size, len * (0.45 + 0.3 * a.z), column);
}

// Whether a running drop has just wiped the glass at a point.
bool wiped(vec2 glass) {
  Runner run = runnerAt(glass);
  float t = run.up / run.trailLen;
  return run.present > 0.0 && t > -0.03 && t < 0.8 && abs(run.across) < 1.6 * run.head;
}

// One layer of beads that grow, then let go.
void beads(inout Lens lens, vec2 glass, vec2 radii, float share, float pixel, int layer) {
  vec4 lattice = u_lattices[layer];
  float size = TURN / lattice.x;
  vec2 p = glass / size + lattice.yz;
  float row = floor(p.y);
  p.x += random3(ivec3(int(row), layer, 7)).x * 16.0;
  vec2 f = fract(p);
  ivec3 key = ivec3(int(wrapCell(floor(p.x), lattice)), int(row), layer);
  vec3 a = random3(key);
  float life = phase(0.02 + 0.03 * a.y, a.x);
  int cycle = int(mod(floor(life), 64.0));
  float age = fract(life);
  vec3 b = random3(key + ivec3(0, 0, 16 + 16 * cycle));
  if (b.x >= share * u_wetness) return;
  float r = mix(radii.x, radii.y, b.y * b.y);
  r *= smoothstep(0.0, 0.03, age) * (0.65 + 0.35 * age) * (1.0 - smoothstep(0.97, 1.0, age));
  if (r < 0.02) return;
  vec3 c = random3(key + ivec3(0, 0, 17 + 16 * cycle));
  vec2 away = f - r * 1.25 - (1.0 - 2.5 * r) * c.xy;
  vec2 at = away / r;
  float angle = atan(at.y, at.x);
  // No bead is a true circle, and gravity makes the lower half fuller.
  at /= 1.0 + 0.1 * sin(2.0 * angle + c.z * TURN) + 0.06 * sin(3.0 * angle + b.z * TURN) - 0.06 * sin(angle);
  if (dot(at, at) < 1.0 && !wiped(glass - away * size)) cover(lens, at, r * size, pixel, 1.0);
}

// Running drops, one a column at a time, each with a trail that dries into beads.
void streaks(inout Lens lens, vec2 glass, float pixel) {
  Runner run = runnerAt(glass);
  if (run.present == 0.0) return;
  float dx = run.across, up = run.up, head = run.head;
  float t = up / run.trailLen;
  if (t > 0.0 && t < 1.0) {
    // The film breaks into beads as it dries.
    float film = head * mix(0.8, 0.35, min(t * 1.6, 1.0)) * (1.0 - smoothstep(0.45, 0.62, t));
    if (abs(dx) < film) cover(lens, vec2(dx / film, 0.0), film, pixel, 0.8);
    float gap = run.size * 1.9;
    float link = streakHeight(glass) * u_scale / gap;
    vec3 c = random3(ivec3(int(run.column), int(floor(link)), 307));
    float r = head * (0.35 + 0.45 * c.x) * (1.0 - t) * smoothstep(0.3, 0.6, t) * 1.6;
    vec2 at = vec2(dx - (c.y - 0.5) * head * 0.6, (fract(link) - 0.5) * gap) / max(r, 1e-6);
    if (c.z < 0.8 && r > pixel && dot(at, at) < 1.0) cover(lens, at, r, pixel, 1.0);
  }
  vec2 at = vec2(dx, up > 0.0 ? up * 0.55 : up) / head;
  // Narrower towards the trail
  at.x /= 1.0 - 0.35 * clamp(at.y, 0.0, 1.0);
  if (dot(at, at) < 1.0) cover(lens, at, head, pixel, 1.0);
}

bool insideCab(vec2 pixelAt) {
  float raw = texture(u_depth, pixelAt / czm_viewport.zw).r;
  if (raw >= 1.0) return false;
  vec4 eye = czm_windowToEyeCoordinates(pixelAt, raw);
  vec3 place = transpose(u_enuToEye) * (eye.xyz / eye.w) + u_camRel;
  return length(place.xy) < u_cab.x && place.z > -u_cab.y && place.z < u_cab.z;
}

void main() {
  vec2 lensScale = vec2(czm_projection[0][0], czm_projection[1][1]);
  vec3 ray = vec3((gl_FragCoord.xy / czm_viewport.zw * 2.0 - 1.0) / lensScale, -1.0);
  vec3 dir = transpose(u_enuToEye) * ray;
  float level = length(dir.xy);
  float climb = dir.z / max(level, 1e-4);
  vec2 glass = vec2(atan(dir.x, dir.y), asinh(climb));
  // Radians of glass a pixel covers; the latitude has no jump, unlike the azimuth.
  float pixel = max(length(vec2(dFdx(glass.y), dFdy(glass.y))), 1e-6);

  Lens lens = Lens(vec2(0.0), 0.0, 0.0, 0.0);
  streaks(lens, glass, pixel);
  if (lens.alpha < 0.99) {
    beads(lens, glass, vec2(0.16, 0.36), u_beads.x, pixel, 0);
    beads(lens, glass, vec2(0.16, 0.36), u_beads.y, pixel, 1);
    beads(lens, glass, vec2(0.18, 0.34), u_beads.z, pixel, 2);
  }
  // Steeply down or up there is no window.
  lens.alpha *= 1.0 - smoothstep(${GLASS_FADE_CLIMB.start.toFixed(1)}, ${GLASS_FADE_CLIMB.end.toFixed(1)}, abs(climb));
  if (lens.alpha < 0.01 || insideCab(gl_FragCoord.xy)) discard;

  float radiusPx = lens.radius / pixel;
  float edge = dot(lens.at, lens.at);
  // A drop is a small wide-angle lens: it shows a good part of the view, upside down.
  float reachPx = min(9.0 * radiusPx, 0.3 * czm_viewport.w) * lens.bend;
  vec2 bentPx = -lens.at * (radiusPx * lens.bend + reachPx * (0.4 + 0.6 * edge));
  // From the glass's axes to the screen's
  vec2 across = normalize((u_enuToEye * vec3(cos(glass.x), -sin(glass.x), 0.0)).xy);
  vec2 offset = across * bentPx.x + vec2(-across.y, across.x) * bentPx.y;
  vec2 from = clamp((gl_FragCoord.xy + offset) / czm_viewport.zw, 0.002, 0.998);
  float blur = max(log2(1.0 + reachPx / max(radiusPx, 1.0)) - 0.7, 0.0);
  vec3 color = textureLod(u_picture, from, blur).rgb;

  color *= 1.0 - 0.55 * smoothstep(0.45, 1.0, edge) * (0.65 + 0.35 * lens.at.y);
  // The highlight is the light above, so there is none at night.
  vec3 above = textureLod(u_picture, vec2(from.x, 0.96), 6.0).rgb;
  float glint = 1.0 - smoothstep(0.12, 0.3, length(lens.at - vec2(-0.32, 0.42)));
  color += above * glint * 0.45 * smoothstep(1.5, 4.0, radiusPx) * lens.bend;
  out_FragColor = vec4(min(color, 1.0) * lens.alpha, lens.alpha);
}
`
