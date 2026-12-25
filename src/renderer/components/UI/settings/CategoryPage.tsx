import { useId } from 'react'
import { isPanel } from '@/components/UI/settings/registry'
import type { SectionItem, SettingSection } from '@/components/UI/settings/registry/types'
import { SettingRow } from '@/components/UI/settings/SettingRow'
import { isRemoteMode } from '@/utils/remoteMode'
import '@/components/UI/SettingsDrawer.css'

/** Whether the page shows an item here: a remote browser leaves out the panels for the desktop app alone */
function isShown(item: SectionItem, remote: boolean): boolean {
  return !(remote && isPanel(item) && item.tauriOnly)
}

function PageSection({ title, items }: SettingSection) {
  const titleId = useId()
  return (
    <section className="drawer-section" aria-labelledby={titleId}>
      <h3 id={titleId} className="drawer-section-title">
        {title}
      </h3>
      {items.map((item) =>
        isPanel(item) ? <item.Component key={item.id} /> : <SettingRow key={item.id} def={item} />,
      )}
    </section>
  )
}

/**
 * A drawer page built from the registry: its sections, each with a title that stays in view above its rows.
 * A section with nothing to show is left out.
 */
export function CategoryPage({ sections }: { sections: readonly SettingSection[] }) {
  const remote = isRemoteMode()
  return sections
    .map(({ title, items }) => ({ title, items: items.filter((item) => isShown(item, remote)) }))
    .filter(({ items }) => items.length > 0)
    .map((section) => <PageSection key={section.title} {...section} />)
}
