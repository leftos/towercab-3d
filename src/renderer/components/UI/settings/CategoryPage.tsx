import { type MouseEvent, useId, useMemo } from 'react'
import { flushSync } from 'react-dom'
import { useChangedIds, useKeptIds } from '@/components/UI/settings/changedHooks'
import { findItem } from '@/components/UI/settings/drawerHooks'
import { pageContent, type ShownSection, settingsOf } from '@/components/UI/settings/pageRules'
import { isPanel } from '@/components/UI/settings/registry'
import type { PanelItem, SettingDef, SettingSection } from '@/components/UI/settings/registry/types'
import { SettingRow } from '@/components/UI/settings/SettingRow'
import { HostNoteContext, ScopeTag } from '@/components/UI/settings/SettingTags'
import { useSettingsStore } from '@/stores/settingsStore'
import { isRemoteMode } from '@/utils/remoteMode'
import '@/components/UI/SettingsDrawer.css'

/** A panel in an element that can be found by its id and take the focus from a script */
export function PanelPlace({ item }: { item: PanelItem }) {
  return (
    <div className="drawer-panel" tabIndex={-1} data-panel-id={item.id}>
      <item.Component />
    </div>
  )
}

/** A section the page shows now, with the id of its title */
interface PlacedSection extends ShownSection {
  titleId: string
}

/**
 * Scrolls a section to the top of the page, where its title then stands, and moves the focus to that title.
 *
 * @param title - The section's title
 */
export function goToSection(title: HTMLElement): void {
  const section = title.closest('section')
  const page = section?.parentElement
  // The title itself sticks to the top, so its section is measured
  if (section && page) page.scrollTop += section.getBoundingClientRect().top - page.getBoundingClientRect().top
  title.focus({ preventScroll: true })
}

/** A link to each section of a page that shows more than two */
function SectionLinks({ sections }: { sections: readonly PlacedSection[] }) {
  if (sections.length <= 2) return null
  const go = (titleId: string) => {
    const title = document.getElementById(titleId)
    if (title) goToSection(title)
  }
  return (
    <nav className="drawer-sections" aria-label="Sections">
      {sections.map(({ title, titleId }) => (
        <button key={title} type="button" className="drawer-section-link" onClick={() => go(titleId)}>
          {title}
        </button>
      ))}
    </nav>
  )
}

function PageSection({ title, titleId, items, scope, remote }: PlacedSection & { remote: boolean }) {
  const noteId = `${titleId}-scope`
  const readOnly = remote && scope === 'shared'
  return (
    <section className="drawer-section" aria-labelledby={titleId}>
      <h3 id={titleId} tabIndex={-1} className="drawer-section-title">
        {title}
        {scope && <ScopeTag id={noteId} scope={scope} readOnly={readOnly} />}
      </h3>
      <HostNoteContext value={readOnly ? noteId : null}>
        {items.map((item) =>
          isPanel(item) ? (
            <PanelPlace key={item.id} item={item} />
          ) : (
            <SettingRow key={item.id} def={item} showScope={item.scope !== scope} query="" />
          ),
        )}
      </HostNoteContext>
    </section>
  )
}

/** Turns "Show advanced" on, leaves the page scrolled where it is and moves the focus to the first new row */
function ShowAdvancedButton({ hidden }: { hidden: readonly SettingDef[] }) {
  const updateUISettings = useSettingsStore((state) => state.updateUISettings)
  const reveal = (e: MouseEvent<HTMLButtonElement>) => {
    const page = e.currentTarget.parentElement
    const scrollTop = page?.scrollTop ?? 0
    flushSync(() => updateUISettings({ showAdvancedSettings: true }))
    if (!page) return
    findItem(page, hidden[0].id)?.focus({ preventScroll: true })
    page.scrollTop = scrollTop
  }
  return (
    <button type="button" className="drawer-more" onClick={reveal}>
      {hidden.length === 1 ? 'Show 1 advanced setting here' : `Show ${hidden.length} advanced settings here`}
    </button>
  )
}

interface CategoryPageProps {
  /** The page's sections; the same array on every render */
  sections: readonly SettingSection[]
}

/**
 * A drawer page built from the registry: links to its sections when there are more than two, and the sections,
 * each with a title that stays in view above its rows.
 * A section with nothing to show is left out. While "Show advanced" is off, so are the advanced settings that
 * are not changed, and a button at the end counts and shows them.
 */
export function CategoryPage({ sections }: CategoryPageProps) {
  const showAdvanced = useSettingsStore((state) => state.ui.showAdvancedSettings)
  return <CategoryPageView sections={sections} showAdvanced={showAdvanced} />
}

export function CategoryPageView({ sections, showAdvanced }: CategoryPageProps & { showAdvanced: boolean }) {
  const remote = isRemoteMode()
  const defs = useMemo(() => settingsOf(sections), [sections])
  const kept = useKeptIds(useChangedIds(defs), showAdvanced)
  const page = pageContent(sections, { remote, showAdvanced, changed: new Set(kept) })
  const pageId = useId()
  const placed = page.sections.map((section, i) => ({ ...section, titleId: `${pageId}-${i}` }))
  return (
    <>
      <SectionLinks sections={placed} />
      {placed.map((section) => (
        <PageSection key={section.title} {...section} remote={remote} />
      ))}
      {page.hidden.length > 0 && <ShowAdvancedButton hidden={page.hidden} />}
    </>
  )
}
