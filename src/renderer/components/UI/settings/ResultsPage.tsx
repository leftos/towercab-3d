import { type ReactNode, useId, useMemo } from 'react'
import { ActionButton } from '@/components/UI/settings/ActionButton'
import { PanelPlace } from '@/components/UI/settings/CategoryPage'
import { resetChanged, resettable } from '@/components/UI/settings/changedFilter'
import { useChangedIds, useKeptIds } from '@/components/UI/settings/changedHooks'
import { MarkedText } from '@/components/UI/settings/MarkedText'
import { isReadOnly } from '@/components/UI/settings/pageRules'
import { isPanel } from '@/components/UI/settings/registry'
import type { RegistryPageId } from '@/components/UI/settings/registry/pages'
import type { PanelItem, SectionItem, SettingDef } from '@/components/UI/settings/registry/types'
import { SettingRow } from '@/components/UI/settings/SettingRow'
import {
  type CatalogEntry,
  groupEntries,
  type ResultGroup,
  searchSettings,
} from '@/components/UI/settings/settingSearch'
import { isRemoteMode } from '@/utils/remoteMode'
import '@/components/UI/SettingsDrawer.css'

/** Goes to an item on the page of its category */
export type OpenPlace = (category: RegistryPageId, item: SectionItem) => void

interface ResultsPageProps {
  /** What the drawer can show, from `catalog`; the same array on every render */
  entries: readonly CatalogEntry[]
  onOpen: OpenPlace
}

interface GroupProps {
  group: ResultGroup
  query: string
  onOpen: OpenPlace
  /** What stands beside the link */
  action?: ReactNode
}

/**
 * A panel under its label. The line after it is shown by the stylesheet only while the panel draws nothing,
 * which may change at any time.
 */
function PanelResult({ item, query }: { item: PanelItem; query: string }) {
  return (
    <>
      {item.unlabelled && (
        <p className="drawer-label drawer-panel-label">
          <MarkedText text={item.label} query={query} />
        </p>
      )}
      <PanelPlace item={item} />
      <p className="drawer-panel-none">Nothing to show at the moment</p>
    </>
  )
}

/** The results of one section under a link to the first of them on its page */
function GroupSection({ group, query, onOpen, action }: GroupProps) {
  const titleId = useId()
  const { category, categoryName, section, items } = group
  return (
    <section className="drawer-section" aria-labelledby={titleId}>
      <h3 className="drawer-section-title">
        <button
          id={titleId}
          type="button"
          className="drawer-crumb"
          title={`Go to ${categoryName}`}
          onClick={() => onOpen(category, items[0])}
        >
          {`${categoryName} / ${section}`}
        </button>
        {action}
      </h3>
      {items.map((item) =>
        isPanel(item) ? (
          <PanelResult key={item.id} item={item} query={query} />
        ) : (
          <SettingRow key={item.id} def={item} showScope={item.scope === 'shared'} query={query} />
        ),
      )}
    </section>
  )
}

function groupKey({ category, section }: ResultGroup): string {
  return `${category}/${section}`
}

function searchHeading(count: number, query: string): string {
  if (count === 0) return `Nothing matches “${query}”`
  return count === 1 ? `1 setting matches “${query}”` : `${count} settings match “${query}”`
}

/** What a search finds in all categories, the expert settings last */
export function SearchPage({ entries, query, onOpen }: ResultsPageProps & { query: string }) {
  const { count, plain, expert } = useMemo(() => searchSettings(entries, query), [entries, query])
  return (
    <>
      <h2 className="drawer-page-title" aria-live="polite">
        {searchHeading(count, query.trim())}
      </h2>
      {count === 0 && <p className="drawer-none">Try a plainer word, such as dark, blurry, text or fps.</p>}
      {plain.map((group) => (
        <GroupSection key={groupKey(group)} group={group} query={query} onOpen={onOpen} />
      ))}
      {expert.length > 0 && <p className="drawer-expert-note">Advanced settings that match</p>}
      {expert.map((group) => (
        <GroupSection key={`expert/${groupKey(group)}`} group={group} query={query} onOpen={onOpen} />
      ))}
    </>
  )
}

function settingsIn(items: readonly SectionItem[]): readonly SettingDef[] {
  return items.filter((item): item is SettingDef => !isPanel(item))
}

/** Resets the changed settings of one group; it is missing where only the host PC may change them */
function ResetSection({ group, remote }: { group: ResultGroup; remote: boolean }) {
  const defs = settingsIn(group.items)
  if (defs.every((def) => isReadOnly(def, remote))) return null
  return (
    <ActionButton unavailable={resettable(defs, remote).length === 0} onClick={() => resetChanged(defs, remote)}>
      Reset section
    </ActionButton>
  )
}

/**
 * The changed settings of all categories. One that is reset here stays in view until the user leaves, so that
 * neither the row nor the focus in it goes away under the pointer.
 */
export function ChangedPage({ entries, onOpen }: ResultsPageProps) {
  const remote = isRemoteMode()
  const defs = useMemo(() => settingsIn(entries.map(({ item }) => item)), [entries])
  const changed = useChangedIds(defs)
  const kept = useKeptIds(changed, null)
  const groups = groupEntries(entries.filter(({ item }) => kept.includes(item.id)))
  return (
    <>
      <h2 className="drawer-page-title" aria-live="polite">
        {changed.length > 0 ? 'Changed from default' : 'Everything is at its default'}
      </h2>
      {groups.map((group) => (
        <GroupSection
          key={groupKey(group)}
          group={group}
          query=""
          onOpen={onOpen}
          action={<ResetSection group={group} remote={remote} />}
        />
      ))}
    </>
  )
}
