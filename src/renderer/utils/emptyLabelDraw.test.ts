import { beforeEach, describe, expect, it } from 'vitest'
import type { DatablockLabel, DatablockLayer } from '@/hooks/useDatablockLayer'
import { useDatablockPositionStore } from '@/stores/datablockPositionStore'
import { createEmptyLabelDrawer } from '@/utils/emptyLabelDraw'

function label(callsign: string): DatablockLabel {
  return {
    callsign,
    text: callsign,
    color: '#00ff00',
    isFollowed: false,
    aircraftX: 400,
    aircraftY: 300,
    labelX: 450,
    labelY: 200,
    width: 60,
    height: 21,
  }
}

/** A layer that publishes the boxes drawn as the click areas, as the real layer does. */
function createFakeLayer(): { layer: DatablockLayer; drawn: DatablockLabel[][] } {
  const drawn: DatablockLabel[][] = []
  const layer: DatablockLayer = {
    measure: () => ({ width: 0, height: 0 }),
    draw: (labels) => {
      drawn.push(labels)
      const store = useDatablockPositionStore.getState()
      store.clearAllLabelBounds()
      for (const item of labels) store.setLabelBounds(item.callsign, { x: 0, y: 0, width: 1, height: 1 })
    },
  }
  return { layer, drawn }
}

function drawnBounds(): string[] {
  return [...useDatablockPositionStore.getState().labelBounds.keys()]
}

beforeEach(() => {
  useDatablockPositionStore.getState().clearAllLabelBounds()
})

describe('createEmptyLabelDrawer', () => {
  it('clears the labels when there is no reference position', () => {
    const { layer, drawn } = createFakeLayer()
    const drawer = createEmptyLabelDrawer()

    drawer.arm()
    layer.draw([label('AAL1'), label('BAW2')])
    expect(drawnBounds()).toEqual(['AAL1', 'BAW2'])

    drawer.clearIfMissingReference(layer)
    expect(drawnBounds()).toEqual([])
    expect(drawn).toEqual([[label('AAL1'), label('BAW2')], []])

    drawer.clearIfMissingReference(layer)
    expect(drawn).toHaveLength(2)

    drawer.arm()
    layer.draw([label('AAL1')])
    expect(drawnBounds()).toEqual(['AAL1'])

    drawer.clearIfMissingReference(layer)
    expect(drawn).toHaveLength(4)
    expect(drawnBounds()).toEqual([])
  })

  it('does nothing without a layer, and stays armed until one exists', () => {
    const { layer, drawn } = createFakeLayer()
    const drawer = createEmptyLabelDrawer()

    drawer.clearIfMissingReference(null)
    drawer.clearIfMissingReference(layer)

    expect(drawn).toEqual([[]])
  })
})
