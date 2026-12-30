import { describe, expect, it } from 'vitest'
import { devToolsPlugin, devToolsRefusal, hasDevToolsFlag } from '../scripts/dev/devTools'

describe('dev tools in a build', () => {
  it.each([
    [{}, false],
    [{ TC3D_DEV_TOOLS: '' }, false],
    [{ TC3D_DEV_TOOLS: '0' }, false],
    [{ TC3D_DEV_TOOLS: 'true' }, false],
    [{ TC3D_DEV_TOOLS: '1' }, true],
  ])('reads the flag of %j', (env, expected) => {
    expect(hasDevToolsFlag(env)).toBe(expected)
  })

  it.each([
    ['GITHUB_ACTIONS', 'true'],
    ['TAURI_SIGNING_PRIVATE_KEY', 'secret-text'],
    ['TAURI_SIGNING_PRIVATE_KEY_PASSWORD', ''],
    ['TAURI_SIGNING_PRIVATE_KEY_PATH', 'secret-text'],
    ['CI', 'true'],
    ['CI', '1'],
    ['CI', 'woodpecker'],
    ['TAURI_ENV_PLATFORM', 'windows'],
  ])('refuses the flag beside %s, naming the variable and not its value', (name, value) => {
    const refusal = devToolsRefusal({ TC3D_DEV_TOOLS: '1', [name]: value })
    expect(refusal).toContain(name)
    expect(refusal).not.toContain('secret-text')
    expect(devToolsRefusal({ [name]: value })).toBeNull()
  })

  it.each([{}, { CI: '' }, { CI: '0' }, { CI: 'false' }, { TAURI_CLI_NO_DEV_SERVER: '1' }])(
    'allows the flag on a machine that ships nothing: %j',
    (env) => {
      expect(devToolsRefusal({ TC3D_DEV_TOOLS: '1', ...env })).toBeNull()
    },
  )

  it('marks the title of the page', () => {
    const { transformIndexHtml } = devToolsPlugin({ TC3D_DEV_TOOLS: '1' })
    const transform = transformIndexHtml as (html: string) => string
    expect(transform('<title>TowerCab 3D</title>')).toBe('<title>TowerCab 3D (dev tools)</title>')
  })
})
