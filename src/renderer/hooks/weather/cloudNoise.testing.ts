type Arrive = (noise: object | null) => void
/** The cloud noise a test loads: set `loaded`, or leave it pending and call `arrive` */
export const cloudNoise = {
  /** What the load gives, or 'pending' to leave it open until `arrive` */
  loaded: {} as object | null | 'pending',
  waiting: [] as Arrive[],
  /** Loads asked for */
  loads: 0,
  /** Whether the graphics card takes no 3D texture */
  textureless: false,
  made: [] as { shape: object; detail: object; cells: object; storms: object; destroyed: boolean }[],
  arrive(noise: object | null) {
    for (const waiter of cloudNoise.waiting.splice(0)) waiter(noise)
  },
  reset() {
    cloudNoise.loaded = {}
    cloudNoise.waiting.length = 0
    cloudNoise.made.length = 0
    cloudNoise.loads = 0
    cloudNoise.textureless = false
  },
}

/** What a test's `@/utils/cloudNoiseTexture` module mock returns */
export const cloudNoiseFake = {
  loadCloudNoise: () => ({
    // biome-ignore lint/suspicious/noThenProperty: a promise that is already there, so one render settles the clouds
    then(arrive: (noise: object | null) => void) {
      cloudNoise.loads++
      if (cloudNoise.loaded === 'pending') cloudNoise.waiting.push(arrive)
      else arrive(cloudNoise.loaded)
    },
  }),
  createCloudNoiseTextures: () => {
    if (cloudNoise.textureless) return null
    const textures = {
      shape: { name: 'shape' },
      detail: { name: 'detail' },
      cells: { name: 'cells' },
      storms: { name: 'storms' },
      destroyed: false,
    }
    cloudNoise.made.push(textures)
    return textures
  },
  destroyCloudNoiseTextures: (_viewer: unknown, textures: { destroyed: boolean }) => {
    textures.destroyed = true
  },
}
