import { expect, it, vi } from 'vitest'
import { countPackageFiles, createLoadCounter, type ModuleMap, settledReset } from './setup/moduleLoads'

const worker = (globalThis as unknown as { __vitest_worker__: { evaluatedModules: { idToModuleMap: ModuleMap } } }).__vitest_worker__
const modules = worker.evaluatedModules.idToModuleMap

await import('./fixtures/moduleLoads/root')

// A counter of this file's own, reset the way the setup file wraps vi.resetModules.
await import('node:fs')
const counter = createLoadCounter(modules, new Set())
const reset = settledReset(counter, () => vi.resetModules())

it('counts a first import, then reset before the end', async () => {
  const fresh = './fixtures/moduleLoads/leaf?fresh-then-reset'
  counter.start()
  await import(/* @vite-ignore */ fresh)
  reset()
  counter.settle()
  expect(counter.total()).toBeGreaterThanOrEqual(1)
})

it('counts nothing for two resets without an import', () => {
  counter.start()
  reset()
  reset()
  counter.settle()
  expect(counter.total()).toBe(0)
})

it('counts nothing for a builtin imported again after a reset', async () => {
  counter.start()
  reset()
  await import('node:fs')
  counter.settle()
  expect(counter.total()).toBe(0)
})

it('counts nothing for an external imported after a reset in two units', async () => {
  for (const unit of [1, 2]) {
    counter.start()
    reset()
    await import('node:fs')
    counter.settle()
    expect(counter.total(), `unit ${unit}`).toBe(0)
  }
})

it('counts nothing for modules evaluated again after a reset', async () => {
  counter.start()
  reset()
  await import('./fixtures/moduleLoads/root')
  counter.settle()
  expect(counter.total()).toBe(0)
})

it('counts a first import', async () => {
  const fresh = './fixtures/moduleLoads/leaf?fresh'
  counter.start()
  await import(/* @vite-ignore */ fresh)
  counter.settle()
  expect(counter.total()).toBe(1)
})

it('counts every file of a package once, and none when it is imported again', async () => {
  const files = countPackageFiles()
  await import('zustand')
  const read = files()
  expect(read).toBeGreaterThan(1)
  vi.resetModules()
  await import('zustand')
  expect(files()).toBe(read)
})
