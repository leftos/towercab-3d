/**
 * The per-axis scale that brings a model to a target aircraft's dimensions, in the model frame
 * CesiumJS draws it in (utils/modelOrientation.ts): x runs along the fuselage, y along the wings
 * and z is height.
 *
 * @param target - Wingspan and length in meters of the aircraft to be drawn
 * @param model - Wingspan and length in meters of the model that draws it
 * @returns x scaling the length, y the wingspan, and z, the height, the average of the two
 */
export function closestMatchScale(
  target: { wingspan: number; length: number },
  model: { wingspan: number; length: number },
): { x: number; y: number; z: number } {
  const x = target.length / model.length
  const y = target.wingspan / model.wingspan
  return { x, y, z: (x + y) / 2 }
}
