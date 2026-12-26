import { describe, expect, it } from 'vitest'
import { bodyKind, CLOSED_VIEW, openedPlace, toggledChanged, typedQuery } from '@/components/UI/settings/drawerView'

describe('what the drawer shows', () => {
  it('is the page until something is typed or the changed settings are asked for', () => {
    expect(bodyKind(CLOSED_VIEW)).toBe('page')
    expect(bodyKind(typedQuery('  '))).toBe('page')
    expect(bodyKind(typedQuery('fog'))).toBe('search')
    expect(bodyKind(toggledChanged(CLOSED_VIEW))).toBe('changed')
  })

  it('is a search or the changed settings, never both', () => {
    expect(toggledChanged(typedQuery('fog'))).toMatchObject({ query: '', changedOnly: true })
    expect(typedQuery('fog')).toMatchObject({ query: 'fog', changedOnly: false })
  })

  it('is the page again when the changed settings are asked for twice', () => {
    expect(bodyKind(toggledChanged(toggledChanged(CLOSED_VIEW)))).toBe('page')
  })

  it('is the page with one row to go to once a result is opened', () => {
    expect(openedPlace('scene.quality.hdr')).toEqual({ query: '', changedOnly: false, target: 'scene.quality.hdr' })
  })
})
