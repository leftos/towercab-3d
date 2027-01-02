import { BEFORE_TONEMAPPING } from '@/utils/naturalSky.glsl'
import { TERRAIN_ALPHA } from '@/utils/waterMark'

const float = (value: number) => value.toFixed(6)

/** Heights over the horizon the mirrored sky's colours are given at, degrees; between them the shader mixes */
export const SEA_SKY_LOW_DEG = 7
export const SEA_SKY_HIGH_DEG = 20

/** The switch of both marks, put ahead of the globe's whole shader */
export const TERRAIN_MARK_GLOBAL = /* glsl */ `// 1 to mark water and land in the alpha (waterMark.ts), else 0
uniform float u_waterMark;
`

/**
 * Marks a tile as terrain in its alpha, put right after its imagery is laid together: CesiumJS runs its function for the
 * water's colour on no pixel that is all land. Only the first of a tile's imagery passes carries the mark.
 */
export const TERRAIN_MARK = /* glsl */ `
    color.a *= mix(1.0, ${float(TERRAIN_ALPHA)}, u_waterMark * step(0.5, u_initialColor.a));`

/**
 * What the water's colour is worked out with, put in front of CesiumJS's own function
 *
 * Their names stay clear of those CesiumJS's shader declares.
 */
export const SEA_MIRROR_GLOBALS = /* glsl */ `// How much the water mirrors, 0 to 1
uniform float u_seaMirror;
// The sky's linear light toward the sun and away from it, low down and higher up
uniform vec3 u_seaTowardLow;
uniform vec3 u_seaTowardHigh;
uniform vec3 u_seaAwayLow;
uniform vec3 u_seaAwayHigh;
// Level direction of the sun, east and north
uniform vec2 u_seaSunAround;
// Power that narrows the glow round that direction
uniform float u_seaGlowPower;

vec3 seaToLinear(vec3 screen)
{
    return mix(screen / 12.92, pow((screen + 0.055) / 1.055, vec3(2.4)), step(0.04045, screen));
}

vec3 seaToScreen(vec3 light)
{
    vec3 held = clamp(light, 0.0, 1.0);
    return mix(held * 12.92, 1.055 * pow(held, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, held));
}

// The part of the water's light that is the sky's, by the degrees below the horizon it is seen at
float seaMirrorShare(float down)
{
    return (0.21 + 0.115 * exp(-down / 1.5)) * (1.0 - smoothstep(10.0, 45.0, down));
}

#ifdef HDR
${BEFORE_TONEMAPPING}#endif

`

/**
 * The body of CesiumJS's `computeWaterColor`, whose parameters it reads: the ground's own colour with some of the sky
 * mixed in
 *
 * CesiumJS multiplies what comes back by `czm_lightColor`, so the sky, which has its light already, is divided by it.
 */
export const SEA_MIRROR_BODY = /* glsl */ `
    vec3 ray = normalize(positionEyeCoordinates);
    float down = degrees(asin(clamp(-dot(ray, enuToEye[2]), 0.0, 1.0)));
    // The mask is blurred at the shore: under a half nothing mirrors. Lakes and rivers (LAKE_MASK in waterPaint.ts) mirror as sea does.
    float water = smoothstep(0.5, 0.67, maskValue);
    // The mark for the snow reaches further out on the blurred shore than the mirror does.
    float marked = smoothstep(0.15, 0.25, maskValue);
    float share = seaMirrorShare(down) * u_seaMirror * water;
    // A tile's further imagery passes start clear and are blended by their alpha, so only the first can carry the mark.
    // The step keeps a partly wet pixel from being half covered.
    float alpha = imageryColor.a * smoothstep(0.1, 0.5, 1.0 - marked * u_waterMark * step(0.5, u_initialColor.a));
    if (share <= 0.0)
    {
        return vec4(imageryColor.rgb, alpha);
    }

    vec2 around = vec2(dot(ray, enuToEye[0]), dot(ray, enuToEye[1]));
    float facing = clamp(0.5 + 0.5 * dot(around, u_seaSunAround) / max(length(around), 1.0e-4), 0.0, 1.0);
    float high = clamp(down / ${float(SEA_SKY_HIGH_DEG - SEA_SKY_LOW_DEG)}, 0.0, 1.0);
    vec3 toward = mix(u_seaTowardLow, u_seaTowardHigh, high);
    vec3 away = mix(u_seaAwayLow, u_seaAwayHigh, high);
    vec3 sky = mix(away, toward, pow(facing, u_seaGlowPower));

    // The imagery's contrast, saturation and hue can take it below black.
    vec3 drawn = max(imageryColor.rgb * czm_lightColor, vec3(0.0));
    // In high dynamic range the finished picture is tone mapped, so the light is mixed as it will be seen and turned back.
#ifdef HDR
    vec3 seen = beforeTonemapping(mix(czm_pbrNeutralTonemapping(drawn), sky, share));
#else
    vec3 seen = seaToScreen(mix(seaToLinear(drawn), sky, share));
#endif
    return vec4(seen / max(czm_lightColor, vec3(1.0e-4)), alpha);
`
