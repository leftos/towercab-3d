/** Turns the nose wheels of aircraft models that have a steering clip, and puts them straight again. */
import type * as Cesium from 'cesium'
import { steeringTime } from '@/utils/gltf/noseSteering'
import type { NoseSteering } from '@/utils/gltf/types'
import { type AnimationSet, getModelGroundData, parseAnimationSetFromUrl, poseClip } from '@/utils/gltfAnimationParser'

/** What steers a model whose nose wheel has been turned */
interface TurnedModel {
  animationSet: AnimationSet
  steering: NoseSteering
  /** Whether it has been steered since the last frame ended */
  isInFrame: boolean
}

function turnWheel(model: Cesium.Model, { animationSet, steering }: TurnedModel, deg: number): void {
  poseClip(model, animationSet, steering.clip, steeringTime(steering, deg))
}

/** Whether CesiumJS lets a model's nodes be written */
const isWritable = (model: Cesium.Model): boolean => !model.isDestroyed() && model.ready

/**
 * The nose wheels of one viewer's aircraft models. It remembers which models it has turned and not how far: a model is
 * steered in every frame in which its wheel is to stand at an angle, and is straight after a frame that left it out.
 */
export class NoseWheels {
  private readonly turned = new Map<Cesium.Model, TurnedModel>()
  /** The clips of each model asked for, null until they are read and for good when they cannot be */
  private readonly animationSets = new WeakMap<Cesium.Model, AnimationSet | null>()

  /**
   * Turns a model's nose wheel for this frame. A model without a steering clip is left alone, and so is one whose file
   * has not been read yet.
   *
   * Args:
   *   model: The model on screen.
   *   url: The address it was loaded from.
   *   deg: The wheel's angle against straight ahead, in degrees, positive to the aircraft's right.
   */
  steer(model: Cesium.Model, url: string, deg: number): void {
    if (!isWritable(model)) return
    const steering = getModelGroundData(url)?.noseWheel?.steering
    if (!steering) return
    const animationSet = this.animationSetOf(model, url)
    if (!animationSet) return
    const turned = this.turned.get(model) ?? { animationSet, steering, isInFrame: true }
    turned.isInFrame = true
    this.turned.set(model, turned)
    turnWheel(model, turned, deg)
  }

  /** Puts every model straight that was steered before and not in this frame, and forgets it */
  endFrame(): void {
    for (const [model, turned] of this.turned) {
      if (turned.isInFrame) turned.isInFrame = false
      else this.straighten(model, turned)
    }
  }

  /** Puts every model straight that is turned, and forgets them all */
  straightenAll(): void {
    for (const [model, turned] of this.turned) this.straighten(model, turned)
  }

  private straighten(model: Cesium.Model, turned: TurnedModel): void {
    this.turned.delete(model)
    if (isWritable(model)) turnWheel(model, turned, 0)
  }

  /** A model's clips, or null while they are being read; the first call asks for them */
  private animationSetOf(model: Cesium.Model, url: string): AnimationSet | null {
    const known = this.animationSets.get(model)
    if (known !== undefined) return known
    this.animationSets.set(model, null)
    // The parser answers null for a file it cannot read, and has logged why
    void parseAnimationSetFromUrl(url).then((animationSet) => this.animationSets.set(model, animationSet))
    return null
  }
}
