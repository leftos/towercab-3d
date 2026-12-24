import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getModelInfo: vi.fn(),
  getDimensions: vi.fn(),
}))

vi.mock('@/services/AircraftModelService', () => ({
  aircraftModelService: { getModelInfo: mocks.getModelInfo },
}))

vi.mock('@/services/AircraftDimensionsService', () => ({
  aircraftDimensionsService: { getDimensions: mocks.getDimensions },
}))

import { wingspanForLabel } from '@/hooks/labelWingspan'

describe('wingspanForLabel', () => {
  beforeEach(() => {
    mocks.getModelInfo.mockReset()
    mocks.getDimensions.mockReset()
    mocks.getModelInfo.mockReturnValue({ dimensions: { wingspan: 35.81, length: 40.41 } })
    mocks.getDimensions.mockReturnValue(null)
  })

  it('asks the model service for a drawn aircraft', () => {
    expect(wingspanForLabel('B738', true)).toBe(35.81)
    expect(mocks.getModelInfo).toHaveBeenCalledWith('B738')
    expect(mocks.getDimensions).not.toHaveBeenCalled()
  })

  it('reads the dimensions table for an undrawn aircraft without asking the model service', () => {
    mocks.getDimensions.mockReturnValue({ wingspan: 17.53, length: 14.5 })
    expect(wingspanForLabel('C172', false)).toBe(17.53)
    expect(mocks.getDimensions).toHaveBeenCalledWith('C172')
    expect(mocks.getModelInfo).not.toHaveBeenCalled()
  })

  it('falls back to the B738 wingspan for an undrawn aircraft of unknown type', () => {
    expect(wingspanForLabel('ZZZZ', false)).toBe(35.78)
    expect(mocks.getModelInfo).not.toHaveBeenCalled()
  })
})
