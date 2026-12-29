import * as Cesium from 'cesium'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  type AircraftView,
  aircraftSamples,
  aircraftView,
  HiddenLabels,
  nearestOccluderM,
  readAnswer,
  SAMPLES_PER_AIRCRAFT,
  type SampleView,
} from '@/utils/labelOcclusion'

const views = (hidden: number, seen: number, offScreen: number): SampleView[] => [
  ...Array<SampleView>(hidden).fill('hidden'),
  ...Array<SampleView>(seen).fill('seen'),
  ...Array<SampleView>(offScreen).fill('offScreen'),
]

describe('aircraftView', () => {
  it.each<[string, SampleView[], AircraftView]>([
    ['all samples hidden', views(7, 0, 0), 'hidden'],
    ['one sample seen', views(6, 1, 0), 'seen'],
    ['all samples off the screen', views(0, 0, 7), 'offScreen'],
    ['one hidden and six off the screen', views(1, 0, 6), 'hidden'],
    ['one seen and six off the screen', views(0, 1, 6), 'seen'],
  ])('with %s', (_name, samples, expected) => {
    expect(aircraftView(samples)).toBe(expected)
  })
})

describe('readAnswer', () => {
  /** The pixels of an aircraft's samples: red for on the screen, green for hidden */
  const pixels = (samples: SampleView[]) =>
    samples.flatMap((view) => [view === 'offScreen' ? 0 : 255, view === 'hidden' ? 255 : 0, 0, 255])

  it('reads a row of samples for each aircraft, in the order asked', () => {
    const bytes = new Uint8Array([...pixels(views(7, 0, 0)), ...pixels(views(6, 1, 0)), ...pixels(views(0, 0, 7))])
    expect([...readAnswer(bytes, ['UAL1', 'UAL2', 'UAL3'])]).toEqual([
      ['UAL1', 'hidden'],
      ['UAL2', 'seen'],
      ['UAL3', 'offScreen'],
    ])
  })

  it.each<[string, number, AircraftView]>([
    ['the tail fin', 5, 'seen'],
    ['the top of the fuselage', 6, 'seen'],
    ['none of the seven points', -1, 'hidden'],
  ])('with %s seen (point %i): %s', (_name, seenAt, expected) => {
    const samples = views(7, 0, 0)
    if (seenAt >= 0) samples[seenAt] = 'seen'
    expect(readAnswer(new Uint8Array(pixels(samples)), ['UAL1']).get('UAL1')).toBe(expected)
  })
})

describe('aircraftSamples', () => {
  const place = { longitude: -122.38, latitude: 37.62, height: 10 }
  const contact = Cesium.Cartesian3.fromDegrees(place.longitude, place.latitude, place.height)
  const toLocal = Cesium.Matrix4.inverseTransformation(
    Cesium.Transforms.eastNorthUpToFixedFrame(contact),
    new Cesium.Matrix4(),
  )
  const local = (headingDeg: number) => {
    const samples = aircraftSamples(place, headingDeg, { wingspan: 30, length: 40 })
    return samples.map((sample) => Cesium.Matrix4.multiplyByPoint(toLocal, sample, new Cesium.Cartesian3()))
  }

  it.each([
    [0, [0, 0], [0, 20], [0, -20], [-15, 0], [15, 0]],
    [90, [0, 0], [20, 0], [-20, 0], [0, 15], [0, -15]],
  ])('stand 3 m over the contact at the middle, nose, tail and wing tips, heading %i', (heading, ...expected) => {
    const samples = local(heading)
    expect(samples).toHaveLength(SAMPLES_PER_AIRCRAFT)
    samples.slice(0, expected.length).forEach((sample, i) => {
      expect(sample.x).toBeCloseTo(expected[i][0], 3)
      expect(sample.y).toBeCloseTo(expected[i][1], 3)
      expect(sample.z).toBeCloseTo(3, 3)
    })
  })

  it('put the tail fin and the fuselage top of a B738 over the place, the fin behind the middle', () => {
    const b738 = aircraftSamples(place, 90, { wingspan: 35.78, length: 39.47 })
    const [fin, top] = b738
      .slice(5)
      .map((sample) => Cesium.Matrix4.multiplyByPoint(toLocal, sample, new Cesium.Cartesian3()))
    expect(fin.x).toBeCloseTo(-18.16, 1)
    expect(fin.y).toBeCloseTo(0, 1)
    expect(fin.z).toBeCloseTo(9.87, 1)
    expect(top.x).toBeCloseTo(0, 1)
    expect(top.y).toBeCloseTo(0, 1)
    expect(top.z).toBeCloseTo(5.53, 1)
  })

  it('takes a middle-sized airliner for an aircraft of unknown size', () => {
    const [, nose, tail] = aircraftSamples(place, 0, null)
    const length = Cesium.Cartesian3.distance(nose, tail)
    expect(length).toBeGreaterThan(30)
    expect(length).toBeLessThan(50)
  })
})

describe('nearestOccluderM', () => {
  const eye = new Cesium.Cartesian3(0, 0, 0)

  it.each([
    ['no cab', null, 40],
    ['a small cab round the camera', new Cesium.BoundingSphere(new Cesium.Cartesian3(2, 0, 0), 8), 40],
    ['a large cab round the camera', new Cesium.BoundingSphere(new Cesium.Cartesian3(10, 0, 0), 50), 60],
    ['a cab far from the camera', new Cesium.BoundingSphere(new Cesium.Cartesian3(3000, 0, 0), 8), 40],
  ])('with %s: %s', (_name, cab, expected) => {
    expect(nearestOccluderM(eye, cab)).toBe(expected)
  })
})

describe('HiddenLabels', () => {
  let labels: HiddenLabels
  beforeEach(() => {
    labels = new HiddenLabels()
  })
  const answer = (atMs: number, view: AircraftView, callsign = 'UAL1') =>
    labels.take(new Map([[callsign, view]]), atMs, atMs)
  const ask = (atMs: number, isRunning = true) => labels.ask('UAL1', atMs, isRunning)
  const hidden = (atMs: number) => labels.isHidden('UAL1', atMs)

  it('never shows a new aircraft that the first answer, within 150 ms, calls hidden', () => {
    ask(1000)
    expect(hidden(1000)).toBe(true)
    answer(1100, 'hidden')
    expect(hidden(1100)).toBe(true)
    expect(hidden(2000)).toBe(true)
  })

  it('shows a new aircraft at the first answer that sees it', () => {
    ask(1000)
    expect(hidden(1000)).toBe(true)
    answer(1100, 'seen')
    expect(hidden(1100)).toBe(false)
  })

  it('shows a new aircraft without an answer from 150 ms on', () => {
    ask(1000)
    expect(hidden(1149)).toBe(true)
    expect(hidden(1150)).toBe(false)
    expect(hidden(1200)).toBe(false)
  })

  it('keeps the label of a seen aircraft that is hidden for 0.4 s', () => {
    answer(1000, 'seen')
    answer(1100, 'hidden')
    answer(1500, 'hidden')
    expect(hidden(1500)).toBe(false)
    answer(1550, 'seen')
    answer(1700, 'hidden')
    expect(hidden(1700)).toBe(false)
  })

  it('hides the label of a seen aircraft that is hidden for 0.6 s', () => {
    answer(1000, 'seen')
    answer(1100, 'hidden')
    answer(1599, 'hidden')
    expect(hidden(1599)).toBe(false)
    answer(1700, 'hidden')
    expect(hidden(1700)).toBe(true)
    answer(1716, 'seen')
    expect(hidden(1716)).toBe(false)
  })

  it('hides at once an aircraft that comes from off the screen', () => {
    answer(1000, 'seen')
    answer(1100, 'offScreen')
    answer(1200, 'hidden')
    expect(hidden(1200)).toBe(true)
  })

  it('forgets a hidden aircraft whose points all leave the screen, and holds it back as a new one', () => {
    ask(500)
    answer(1000, 'hidden')
    answer(1100, 'offScreen')
    expect(hidden(1249)).toBe(true)
    expect(hidden(1250)).toBe(false)
    answer(1300, 'hidden')
    expect(hidden(1300)).toBe(true)
  })

  it('keeps a label shown at a reset until the answer, which hides it at once', () => {
    ask(1000)
    answer(1100, 'seen')
    labels.clear()
    expect(hidden(1100)).toBe(false)
    answer(1200, 'hidden')
    expect(hidden(1200)).toBe(true)
  })

  it('does not hold back an aircraft asked for before a reset', () => {
    ask(1000)
    labels.clear()
    ask(1010)
    expect(hidden(1010)).toBe(false)
  })

  it('shows a hidden label at a reset and hides it again at the next hidden answer', () => {
    answer(1000, 'hidden')
    labels.clear()
    expect(hidden(1000)).toBe(false)
    answer(1100, 'hidden')
    expect(hidden(1100)).toBe(true)
  })

  it('starts a run again after a gap of 1.2 s', () => {
    answer(1000, 'seen')
    answer(1100, 'hidden')
    answer(2300, 'hidden')
    expect(hidden(2300)).toBe(false)
    answer(2800, 'hidden')
    expect(hidden(2800)).toBe(true)
  })

  it('keeps a hidden aircraft hidden over a gap of 1.2 s', () => {
    answer(1000, 'hidden')
    answer(2200, 'hidden')
    expect(hidden(2200)).toBe(true)
  })

  it('holds nothing back while the test does not run', () => {
    ask(1000, false)
    expect(hidden(1000)).toBe(false)
  })

  it('takes an aircraft not asked for in a frame for new again', () => {
    ask(1000)
    answer(1100, 'seen')
    labels.nextFrame([])
    ask(2000)
    expect(hidden(2000)).toBe(true)
  })

  it('keeps an aircraft asked for in every frame', () => {
    ask(1000)
    labels.nextFrame(['UAL1'])
    ask(1200)
    expect(hidden(1200)).toBe(false)
  })

  it('keeps two aircraft apart', () => {
    answer(1000, 'hidden')
    labels.take(
      new Map<string, AircraftView>([
        ['UAL1', 'hidden'],
        ['UAL2', 'seen'],
      ]),
      1100,
      1100,
    )
    expect(labels.isHidden('UAL1', 1100)).toBe(true)
    expect(labels.isHidden('UAL2', 1100)).toBe(false)
  })
})
