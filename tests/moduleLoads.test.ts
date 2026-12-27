import { expect, it, vi } from 'vitest'
import { countLoads, createLoadCounter, heldExports, type ModuleMap, settledReset } from './setup/moduleLoads'

const worker = (globalThis as unknown as { __vitest_worker__: { evaluatedModules: { idToModuleMap: ModuleMap } } }).__vitest_worker__
const modules = worker.evaluatedModules.idToModuleMap

await import('./fixtures/moduleLoads/root')

it('counts nothing when nothing is imported', () => {
  const before = heldExports(modules)
  expect(countLoads(before, modules)).toBe(0)
})

it('counts nothing for an import that is already evaluated', async () => {
  const before = heldExports(modules)
  await import('./fixtures/moduleLoads/root')
  expect(countLoads(before, modules)).toBe(0)
})

it('counts a first import', async () => {
  // A query suffix is a module of its own; held in a variable because TypeScript cannot resolve it.
  const fresh = './fixtures/moduleLoads/leaf?fresh'
  const before = heldExports(modules)
  await import(/* @vite-ignore */ fresh)
  expect(countLoads(before, modules)).toBeGreaterThanOrEqual(1)
})

it('counts every module evaluated again after a reset', async () => {
  const before = heldExports(modules)
  vi.resetModules()
  await import('./fixtures/moduleLoads/root')
  expect(countLoads(before, modules)).toBeGreaterThanOrEqual(2)
})

it('counts nothing for a reset without an import', () => {
  const before = heldExports(modules)
  vi.resetModules()
  expect(countLoads(before, modules)).toBe(0)
})

// A counter of this file's own, reset the way the setup file wraps vi.resetModules.
await import('node:fs')
const counter = createLoadCounter(modules, new Set())
const reset = settledReset(counter, () => vi.resetModules())

it('counts a module imported again, then reset before the end', async () => {
  vi.resetModules()
  counter.start()
  await import('./fixtures/moduleLoads/root')
  reset()
  counter.settle()
  expect(counter.total()).toBeGreaterThanOrEqual(2)
})

it('counts a first import, then reset before the end', async () => {
  const fresh = './fixtures/moduleLoads/leaf?fresh-then-reset'
  counter.start()
  await import(/* @vite-ignore */ fresh)
  reset()
  counter.settle()
  expect(counter.total()).toBeGreaterThanOrEqual(1)
})

it('counts an import between two resets', async () => {
  counter.start()
  reset()
  await import('./fixtures/moduleLoads/root')
  reset()
  counter.settle()
  expect(counter.total()).toBeGreaterThanOrEqual(2)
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

it('counts only the fixture modules when a builtin is imported with them after a reset', async () => {
  counter.start()
  reset()
  await import('node:fs')
  await import('./fixtures/moduleLoads/root')
  counter.settle()
  expect(counter.total()).toBe(2)
})

it('counts an external first imported inside the unit', async () => {
  counter.start()
  await import('node:querystring')
  counter.settle()
  expect(counter.total()).toBe(1)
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
