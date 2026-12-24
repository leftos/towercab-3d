import { beforeEach, describe, expect, it } from 'vitest'
import { useDatablockPositionStore } from '@/stores/datablockPositionStore'

const store = useDatablockPositionStore.getState()

beforeEach(() => {
  store.clearAllLabelBounds()
})

describe('findLabelAtPosition', () => {
  it('takes the topmost of two overlapping labels', () => {
    store.setLabelBounds('UNDER', { x: 0, y: 0, width: 100, height: 40 })
    store.setLabelBounds('OVER', { x: 50, y: 20, width: 100, height: 40 })

    expect(store.findLabelAtPosition(75, 30)).toBe('OVER')
    expect(store.findLabelAtPosition(25, 10)).toBe('UNDER')
  })

  it('finds nothing where no label was drawn', () => {
    store.setLabelBounds('ONLY', { x: 0, y: 0, width: 100, height: 40 })

    expect(store.findLabelAtPosition(101, 20)).toBeNull()
  })
})
