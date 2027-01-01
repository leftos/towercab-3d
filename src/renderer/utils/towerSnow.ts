import type * as Cesium from 'cesium'

/**
 * The snow on the control towers of each scene. The weather stage decides whether a viewport draws snow and the scenery
 * draws the tower, so the one tells the other here. The scenery also keeps its lamps clear of the stage's snow by it.
 */

interface SceneTowers {
  share: number
  followers: Set<(share: number) => void>
}

const towersOf = new WeakMap<Cesium.Scene, SceneTowers>()

function towersIn(scene: Cesium.Scene): SceneTowers {
  const found = towersOf.get(scene) ?? { share: 0, followers: new Set() }
  towersOf.set(scene, found)
  return found
}

/** The share of snow on the level faces of a scene's towers, 0 for none. */
export function towerSnow(scene: Cesium.Scene): number {
  return towersOf.get(scene)?.share ?? 0
}

/** Sets the share of snow on a scene's towers, from `snowShare`, or 0 where the viewport draws none. */
export function setTowerSnow(scene: Cesium.Scene, share: number): void {
  const towers = towersIn(scene)
  if (towers.share === share) return
  towers.share = share
  for (const follower of towers.followers) follower(share)
}

/**
 * Calls back with the share of snow on a scene's towers, at once and after each change.
 *
 * @returns Stops the calls
 */
export function followTowerSnow(scene: Cesium.Scene, follower: (share: number) => void): () => void {
  const { followers, share } = towersIn(scene)
  followers.add(follower)
  follower(share)
  return () => {
    followers.delete(follower)
  }
}
