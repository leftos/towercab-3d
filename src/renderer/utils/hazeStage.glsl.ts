import { SCENE_DISTANCE, VIEW_RAY_ENU } from '@/hooks/weather/sceneRay.glsl'

const float = (value: number) => value.toFixed(6)

/** Distance over level ground at which the haze covers half of what lies behind it, metres */
const HALF_DISTANCE_M = 20_000

/** Height over the ground in which the haze thins to 1 / e, metres */
const SCALE_HEIGHT_M = 1_200

/** Shares of red, green and blue light in brightness (sRGB) */
export const LUMINANCE = [0.2126, 0.7152, 0.0722] as const

/**
 * How much of a colour is seen through the haze, by the camera's height over the ground, the sine of the angle the ray
 * rises at and the distance, metres
 *
 * The haze is no denser below the ground's height than on it, so land under the airport is not drowned. Only numbers go
 * in and come out, so that a test can work the shader's own lines out.
 */
export const HAZE_TRANSMITTANCE = /* glsl */ `float belowGroundLength(float height, float rise, float dist) {
  float end = height + rise * dist;
  if (height >= 0.0 && end >= 0.0) {
    return 0.0;
  }
  if (height < 0.0 && end < 0.0) {
    return dist;
  }
  float toGround = -height / rise;
  return height < 0.0 ? toGround : dist - toGround;
}

float hazeTransmittance(float height, float rise, float dist) {
  float below = belowGroundLength(height, rise, dist);
  float above = dist - below;
  float base = exp(-max(height, 0.0) / ${float(SCALE_HEIGHT_M)});
  float k = rise / ${float(SCALE_HEIGHT_M)};
  float integral = below;
  if (abs(k * above) < 1.0e-4) {
    integral += base * above;
  } else {
    integral += base * (1.0 - exp(min(-k * above, 80.0))) / k;
  }
  return exp2(-integral / ${float(HALF_DISTANCE_M)});
}`

/**
 * The haze's colour by the level direction of a ray, and how much is seen through it, with the uniforms they read
 * (`hazeUniforms` in `haze.ts`). For the haze stage, and for a later stage that lays something over hazed ground.
 */
export const HAZE_LIGHT = /* glsl */ `// The camera's height over the ground, meters
uniform float u_hazeCameraHeight;
// Screen colours of the sky at the horizon toward the sun and away from it
uniform vec3 u_hazeToward;
uniform vec3 u_hazeAway;
// Level direction of the sun, east and north
uniform vec2 u_hazeSunAround;
// Power that narrows the glow round that direction
uniform float u_hazeGlowPower;
// The haze's light as a share of the sky's
uniform float u_hazeShare;
// How far clouds turn it grey, 0 to 1
uniform float u_hazeGreyness;

${HAZE_TRANSMITTANCE}

vec3 toLinear(vec3 screen) {
  return mix(screen / 12.92, pow((screen + 0.055) / 1.055, vec3(2.4)), step(0.04045, screen));
}

vec3 toScreen(vec3 light) {
  vec3 held = clamp(light, 0.0, 1.0);
  return mix(held * 12.92, 1.055 * pow(held, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, held));
}

vec3 hazeColor(vec2 around) {
  float facing = clamp(0.5 + 0.5 * dot(around, u_hazeSunAround) / max(length(around), 1.0e-4), 0.0, 1.0);
  vec3 light = toLinear(mix(u_hazeAway, u_hazeToward, pow(facing, u_hazeGlowPower)));
  float grey = dot(light, vec3(${LUMINANCE.join(', ')}));
  return toScreen(u_hazeShare * mix(light, vec3(grey), u_hazeGreyness));
}`

/**
 * The haze over the far ground, in the colour of the sky low down behind it.
 *
 * It runs after the tone mapping, so the colours of the sky's table are drawn as they are. Pixels that show the sky keep
 * their colour.
 */
export const HAZE_STAGE_FS = /* glsl */ `
uniform sampler2D colorTexture;
uniform sampler2D depthTexture;
// To the east-north-up frame at the camera
uniform mat3 u_ecefToEnu;
in vec2 v_textureCoordinates;

${SCENE_DISTANCE}

${VIEW_RAY_ENU}

${HAZE_LIGHT}

void main() {
  vec4 color = texture(colorTexture, v_textureCoordinates);
  float dist = sceneDistance(v_textureCoordinates);
  if (dist >= SKY_DISTANCE) {
    out_FragColor = color;
    return;
  }
  vec3 ray = viewRayEnu(v_textureCoordinates);
  float seen = hazeTransmittance(u_hazeCameraHeight, ray.z, dist);
  out_FragColor = vec4(mix(hazeColor(ray.xy), color.rgb, seen), color.a);
}
`
