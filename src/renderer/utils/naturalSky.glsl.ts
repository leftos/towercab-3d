import { HEIGHT_OFFSET_DEG, SKY_KNOT_HEIGHTS, SKY_KNOTS } from '@/utils/naturalSkyColours'

const float = (value: number) => value.toFixed(6)

/** Half the width of the soft edge of the sun's disc, degrees */
export const DISC_EDGE_DEG = 0.2

/** Degrees over the horizon a tower sees, from the degrees over the level and how far the horizon lies below that one */
export const SKY_ANGLE = `
float skyAngle(float level, float dip)
{
    return level + dip * (1.0 - smoothstep(0.0, 30.0, level));
}
`

/** Turns a colour as it is seen into the light that a frame in high dynamic range needs for it */
export const BEFORE_TONEMAPPING = `
// Undoes czm_pbrNeutralTonemapping, which the finished picture goes through, so that the same colour is seen.
// A stage between here and there may cut light off at 1, which turns orange yellow, so a colour that needs more is dimmed.
vec3 beforeTonemapping(vec3 seen)
{
    const float START = 0.76;
    const float ROOM = 1.0 - START;
    const float DESATURATION = 0.15;
    const float MOST_SEEN = 0.868;
    float seenPeak = max(seen.r, max(seen.g, seen.b));
    float newPeak = min(seenPeak, MOST_SEEN);
    vec3 color = seen * newPeak / max(seenPeak, 1.0e-4);
    if (newPeak > START) {
        float peak = ROOM * ROOM / (1.0 - newPeak) - ROOM + START;
        float grey = 1.0 - 1.0 / (DESATURATION * (peak - newPeak) + 1.0);
        color = max((color - newPeak * grey) / (1.0 - grey), 0.0) * peak / newPeak;
    }
    float low = min(color.r, min(color.g, color.b));
    return color + (low < 0.04 ? sqrt(low / 6.25) - low : 0.04);
}
`

/** One triangle over the whole view, with the direction each pixel looks in */
export const NATURAL_SKY_VS = `
in vec2 corner;
out vec3 v_directionWC;

void main()
{
    vec2 slope = (corner + vec2(czm_projection[2][0], czm_projection[2][1])) / vec2(czm_projection[0][0], czm_projection[1][1]);
    v_directionWC = czm_inverseViewRotation * vec3(slope, -1.0);
    gl_Position = vec4(corner, 0.0, 1.0);
}
`

export const NATURAL_SKY_FS = `
in vec3 v_directionWC;

// Screen colours from low to straight up, first toward the sun, then away from it, and their slopes
uniform vec3 u_colours[${2 * SKY_KNOTS}];
uniform vec3 u_slopes[${2 * SKY_KNOTS}];
uniform vec3 u_up;
// Level direction of the sun
uniform vec3 u_sunAround;
// Power that narrows the glow round the sun's direction
uniform float u_glowPower;
// Colour of the light round the sun's disc, and its strength
uniform vec4 u_halo;
// How fast that light falls off in its faint outer part, per squared radian, and that part's share
uniform vec2 u_haloWide;
// Colour of the sun's disc, and how much of it is drawn
uniform vec4 u_disc;
// Its radius, radians
uniform float u_discRadius;
// Degrees the horizon lies below the level, beyond what a tower sees
uniform float u_horizonDip;
// Whether the frame is drawn in high dynamic range. CesiumJS draws such a frame with a copy of this shader that has HDR
// defined and links it at the draw, so nothing here may depend on that: a fault in it would stop the whole view.
uniform bool u_isHdr;

const float KNOTS[${SKY_KNOTS}] = float[${SKY_KNOTS}](${SKY_KNOT_HEIGHTS.map(float).join(', ')});
const int LAST_SPAN = ${SKY_KNOTS - 2};

const float HALO_CORE = 1.5 * czm_radiansPerDegree;
const float HALO_CORE_FALLOFF = -0.5 / (HALO_CORE * HALO_CORE);
${SKY_ANGLE}
// The colour at a height on the knots' scale, from the side away from the sun (0) to the side toward it (1)
vec3 skyAt(float height, float toward)
{
    int span = 0;
    for (int i = 1; i <= LAST_SPAN; i++) {
        if (height >= KNOTS[i]) span = i;
    }
    float width = KNOTS[span + 1] - KNOTS[span];
    float t = clamp((height - KNOTS[span]) / width, 0.0, 1.0);
    float t2 = t * t;
    float t3 = t2 * t;
    float next = 3.0 * t2 - 2.0 * t3;
    vec4 share = vec4(1.0 - next, width * (t3 - 2.0 * t2 + t), next, width * (t3 - t2));
    int away = ${SKY_KNOTS} + span;
    vec3 towardColour = u_colours[span] * share.x + u_slopes[span] * share.y
        + u_colours[span + 1] * share.z + u_slopes[span + 1] * share.w;
    vec3 awayColour = u_colours[away] * share.x + u_slopes[away] * share.y
        + u_colours[away + 1] * share.z + u_slopes[away + 1] * share.w;
    return mix(awayColour, towardColour, toward);
}

float haloAt(float fromSun)
{
    float angle2 = fromSun * fromSun;
    float core = exp(HALO_CORE_FALLOFF * angle2);
    float wide = exp(u_haloWide.x * angle2);
    return mix(core, wide, u_haloWide.y);
}

// Even noise of one step of 8-bit colour, against bands
float ditherAt(vec2 pixel)
{
    return (fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
}

${BEFORE_TONEMAPPING}
void main()
{
    vec3 direction = normalize(v_directionWC);
    float rise = clamp(dot(direction, u_up), -1.0, 1.0);
    float level = degrees(asin(rise));
    float angle = skyAngle(level, u_horizonDip);
    float height = log2(max(angle, 1.0) + ${float(HEIGHT_OFFSET_DEG)});

    vec3 around = direction - u_up * rise;
    float facing = clamp(0.5 + 0.5 * dot(around, u_sunAround) / max(length(around), 1.0e-4), 0.0, 1.0);
    vec3 color = skyAt(height, pow(facing, u_glowPower));
    float fromSun = length(direction - czm_sunDirectionWC);
    if (u_halo.a > 0.0) color = mix(color, u_halo.rgb, u_halo.a * haloAt(fromSun));
    // Taken outside any branch, since it compares neighbouring pixels.
    float soft = max(fwidth(fromSun), radians(${float(DISC_EDGE_DEG)}));
    color = mix(color, u_disc.rgb, u_disc.a * (1.0 - smoothstep(u_discRadius - soft, u_discRadius + soft, fromSun)));
    color = clamp(color + ditherAt(gl_FragCoord.xy), 0.0, 1.0);

    if (u_isHdr) color = beforeTonemapping(pow(color, vec3(czm_gamma)));

    // The colour is added to the stars below it, which stay whole.
    out_FragColor = vec4(color, 0.0);
}
`
