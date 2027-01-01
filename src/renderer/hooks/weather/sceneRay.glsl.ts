/**
 * GLSL that reads where a pixel of the scene is, for the post-process stages.
 *
 * Both parts need the varying `v_textureCoordinates` of a stage only through the `uv` they are given. A stage puts them
 * after its uniforms.
 */

/** Distance from the camera to what a pixel shows, metres; needs the uniform `depthTexture` */
export const SCENE_DISTANCE = /* glsl */ `const float SKY_DISTANCE = 1.0e6;

float sceneDistance(vec2 uv) {
  // Direct3D's compiler moves a read that needs derivatives, and all it hangs on, out of the branch it stands in.
  float rawDepth = textureLod(depthTexture, uv, 0.0).r;
  if (rawDepth >= 1.0) {
    return SKY_DISTANCE;
  }
  // Called through czm_windowToEyeCoordinates: Cesium injects a built-in file only for the
  // name the file is keyed by, and czm_screenToEyeCoordinates lives in that file.
  vec4 eye = czm_windowToEyeCoordinates(uv * czm_viewport.zw + czm_viewport.xy, rawDepth);
  return min(length(eye.xyz / eye.w), SKY_DISTANCE);
}`

/** Direction a pixel looks in, in a local east-north-up frame; needs the uniform `u_ecefToEnu` */
export const VIEW_RAY_ENU = /* glsl */ `// The same direction, as long as it takes to go 1 m deeper into the picture: it changes evenly across the
// picture.
vec3 viewRayZ(vec2 uv) {
  mat3 eyeToEnu = u_ecefToEnu * mat3(czm_inverseView);
  vec2 ndc = uv * 2.0 - 1.0;
  return (ndc.x * czm_inverseProjection[0][0] + czm_inverseProjection[3][0]) * eyeToEnu[0]
    + (ndc.y * czm_inverseProjection[1][1] + czm_inverseProjection[3][1]) * eyeToEnu[1] - eyeToEnu[2];
}

vec3 viewRayEnu(vec2 uv) {
  return normalize(viewRayZ(uv));
}`
