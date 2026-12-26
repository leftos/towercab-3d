import { isPanel } from '@/components/UI/settings/registry'
import type { SectionItem, SettingDef, SettingSection } from '@/components/UI/settings/registry/types'

export type SettingScope = SettingDef['scope']

/** What decides which items of a page are shown */
export interface PageView {
  /** Whether this is a remote browser, which leaves out what works only in the desktop app */
  remote: boolean
  showAdvanced: boolean
  /** The ids of the settings that are shown even when they are advanced */
  changed: ReadonlySet<string>
}

export interface ShownSection extends SettingSection {
  /** Whose settings most of the section's rows are, the ones left out too; null when it has only panels */
  scope: SettingScope | null
}

export interface PageContent {
  sections: readonly ShownSection[]
  /** The advanced settings the page leaves out */
  hidden: readonly SettingDef[]
}

/** Whether an item exists on this device: a remote browser leaves out what works only in the desktop app */
export function isAvailable(item: SectionItem, remote: boolean): boolean {
  return !(remote && item.tauriOnly)
}

/** Whether this device shows a setting without being able to change it */
export function isReadOnly(def: SettingDef, remote: boolean): boolean {
  return remote && def.scope === 'shared'
}

/** The settings among a page's sections, without the panels */
export function settingsOf(sections: readonly SettingSection[]): readonly SettingDef[] {
  return sections.flatMap(({ items }) => items).filter((item): item is SettingDef => !isPanel(item))
}

/**
 * Whose settings a section's title names: those of most of its rows, and of an even split this device's.
 *
 * @param items - The section's items; panels do not count
 * @returns The scope, or null when there are only panels
 */
export function sectionScope(items: readonly SectionItem[]): SettingScope | null {
  const settings = items.filter((item): item is SettingDef => !isPanel(item))
  if (settings.length === 0) return null
  const shared = settings.filter((def) => def.scope === 'shared').length
  return shared * 2 > settings.length ? 'shared' : 'device'
}

function isLeftOut(item: SectionItem, view: PageView): item is SettingDef {
  return !isPanel(item) && item.advanced === true && !view.showAdvanced && !view.changed.has(item.id)
}

/**
 * What a page shows and what it leaves out.
 *
 * @param sections - The page's sections from the registry
 * @param view - The device, the "Show advanced" switch and the changed settings
 * @returns The sections that have something to show, and the advanced settings left out of them
 */
export function pageContent(sections: readonly SettingSection[], view: PageView): PageContent {
  const available = sections.map(({ title, items }) => ({
    title,
    items: items.filter((item) => isAvailable(item, view.remote)),
  }))
  return {
    sections: available
      .map(({ title, items }) => ({
        title,
        items: items.filter((item) => !isLeftOut(item, view)),
        scope: sectionScope(items),
      }))
      .filter(({ items }) => items.length > 0),
    hidden: available.flatMap(({ items }) => items).filter((item) => isLeftOut(item, view)),
  }
}

/** The ids of the rows that stay in view, and what they were collected for */
export interface KeptIds {
  epoch: unknown
  ids: readonly string[]
}

/**
 * Adds the settings that have become changed to those already in view. One that is changed no longer
 * stays, so that a reset, or a slider dragged over its default, does not take the row from under the user.
 *
 * @param kept - The ids kept so far
 * @param changed - The ids of the settings that are changed now
 * @param epoch - What the ids are collected for; another value starts over
 * @returns The same object when nothing was added
 */
export function keptIds(kept: KeptIds, changed: readonly string[], epoch: unknown): KeptIds {
  if (!Object.is(kept.epoch, epoch)) return { epoch, ids: changed }
  const added = changed.filter((id) => !kept.ids.includes(id))
  return added.length === 0 ? kept : { epoch, ids: [...kept.ids, ...added] }
}
