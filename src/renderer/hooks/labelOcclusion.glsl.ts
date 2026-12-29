/**
 * GLSL of the test `useLabelOcclusion` draws: a point for each tested place on an aircraft, each on its own pixel
 * of a small picture, red where the place is on the screen and green where the drawn scene hides it.
 */

import { OCCLUSION_MARGIN_M, SAMPLES_PER_AIRCRAFT } from '@/utils/labelOcclusion'

/** Needs a picture SAMPLES_PER_AIRCRAFT pixels wide and `u_rows` high */
export const LABEL_OCCLUSION_VS = /* glsl */ `
in vec3 eyePosition;
uniform float u_rows;
flat out vec3 v_eye;
flat out vec3 v_at;      // place on the screen, 0 to 1; z 1 on the screen

void main() {
  vec4 clip = czm_projection * vec4(eyePosition, 1.0);
  vec2 ndc = clip.xy / max(clip.w, 1.0e-6);
  bool isOnScreen = clip.w > 0.0 && all(lessThan(abs(ndc), vec2(1.0)));
  v_eye = eyePosition;
  v_at = vec3(ndc * 0.5 + 0.5, isOnScreen ? 1.0 : 0.0);
  vec2 pixel = vec2(float(gl_VertexID % ${SAMPLES_PER_AIRCRAFT}), float(gl_VertexID / ${SAMPLES_PER_AIRCRAFT})) + 0.5;
  gl_Position = vec4(pixel / vec2(${SAMPLES_PER_AIRCRAFT}.0, u_rows) * 2.0 - 1.0, 0.0, 1.0);
  gl_PointSize = 1.0;
}
`

/** Reads Cesium's copied scene depth, which must be logarithmic */
export const LABEL_OCCLUSION_FS = /* glsl */ `
uniform sampler2D u_sceneDepth; // packed, 0 where nothing is drawn
uniform float u_nearestM;       // a scene nearer than this hides nothing
flat in vec3 v_eye;
flat in vec3 v_at;

void main() {
  float behind = 0.0;
  if (v_at.z > 0.5) {
    vec2 size = vec2(textureSize(u_sceneDepth, 0));
    float depth = czm_unpackDepth(texelFetch(u_sceneDepth, ivec2(v_at.xy * size), 0));
    if (depth > 0.0) {
      float sceneDepthM = exp2(depth * czm_log2FarDepthFromNearPlusOne) - 1.0 + czm_currentFrustum.x;
      float pointM = length(v_eye);
      float sceneM = sceneDepthM * pointM / -v_eye.z;
      behind = sceneM >= u_nearestM && pointM - sceneM > float(${OCCLUSION_MARGIN_M}) ? 1.0 : 0.0;
    }
  }
  out_FragColor = vec4(v_at.z, behind, 0.0, 1.0);
}
`
