/**
 * GLSL that reads where a pixel of the scene is, for the post-process stages.
 *
 * Both parts need the varying `v_textureCoordinates` of a stage only through the `uv` they are given. A stage puts them
 * after its uniforms.
 */

/** Distance from the camera to what a pixel shows, metres; needs the uniform `depthTexture` */
export const SCENE_DISTANCE = /* glsl */ `const float SKY_DISTANCE = 1.0e6;

float sceneDistance(vec2 uv) {
  float rawDepth = texture(depthTexture, uv).r;
  if (rawDepth >= 1.0) {
    return SKY_DISTANCE;
  }
  // Called through czm_windowToEyeCoordinates: Cesium injects a built-in file only for the
  // name the file is keyed by, and czm_screenToEyeCoordinates lives in that file.
  vec4 eye = czm_windowToEyeCoordinates(uv * czm_viewport.zw + czm_viewport.xy, rawDepth);
  return min(length(eye.xyz / eye.w), SKY_DISTANCE);
}`

/** Direction a pixel looks in, in a local east-north-up frame; needs the uniform `u_ecefToEnu` */
export const VIEW_RAY_ENU = /* glsl */ `vec3 viewRayEnu(vec2 uv) {
  vec4 p = czm_inverseProjection * vec4(uv * 2.0 - 1.0, 0.0, 1.0);
  vec3 dirEye = normalize(p.xyz / p.w);
  vec3 dirWc = mat3(czm_inverseView) * dirEye;
  return normalize(u_ecefToEnu * dirWc);
}`
