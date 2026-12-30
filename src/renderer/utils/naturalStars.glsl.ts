import { BEFORE_TONEMAPPING, SKY_ANGLE } from '@/utils/naturalSky.glsl'

/** Side of the square a star is drawn in, pixels */
export const STAR_SPRITE_PX = 7

/** One point per star, at infinite distance */
export const NATURAL_STARS_VS = `
// Direction on the axes of the date
in vec3 star;
in float magnitude;
// Screen colour at the middle of the dot
in vec3 colour;
// Reach of the dot, pixels
in float sigma;

uniform vec3 u_up;
// Degrees the horizon lies below the level, beyond what a tower sees
uniform float u_horizonDip;
uniform float u_limitingMagnitude;

out vec3 v_colour;
out float v_sigma;

const float COMES_IN_OVER = 0.5;
${SKY_ANGLE}
void main()
{
    vec3 direction = czm_temeToPseudoFixed * star;
    float level = degrees(asin(clamp(dot(direction, u_up), -1.0, 1.0)));
    float high = smoothstep(10.0, 30.0, skyAngle(level, u_horizonDip));
    float seen = high * clamp((u_limitingMagnitude - magnitude) / COMES_IN_OVER, 0.0, 1.0);

    v_colour = colour * seen;
    v_sigma = sigma;
    vec4 place = czm_projection * vec4(czm_viewRotation * direction, 0.0);
    // A star that is not seen is put outside the view.
    gl_Position = seen > 0.0 ? vec4(place.xy, 0.0, place.w) : vec4(2.0, 2.0, 0.0, 1.0);
    gl_PointSize = ${STAR_SPRITE_PX.toFixed(1)} * czm_pixelRatio;
}
`

export const NATURAL_STARS_FS = `
in vec3 v_colour;
in float v_sigma;

// Whether the frame is drawn in high dynamic range
uniform bool u_isHdr;
// Screen colour of the sky behind the stars, one for all of them
uniform vec3 u_skyColour;

const float REACH = ${(STAR_SPRITE_PX / 2).toFixed(1)};

float dotAt(float pixels)
{
    return exp(-0.5 * pixels * pixels / (v_sigma * v_sigma));
}
${BEFORE_TONEMAPPING}
vec3 toHdr(vec3 screen)
{
    return beforeTonemapping(pow(screen, vec3(czm_gamma)));
}

void main()
{
    // The dot ends at nothing on the sprite's edge, so that no square is seen.
    float edge = dotAt(REACH);
    float light = max(dotAt(length(gl_PointCoord - 0.5) * 2.0 * REACH) - edge, 0.0) / (1.0 - edge);
    vec3 color = v_colour * light;
    // Light adds up differently there, so the star is what the sky lacks of the two screen colours added.
    if (u_isHdr) color = toHdr(min(u_skyColour + color, 1.0)) - toHdr(u_skyColour);
    // Light that is added to what lies there.
    out_FragColor = vec4(color, 0.0);
}
`
