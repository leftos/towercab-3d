import { useId } from 'react'
import { isPanel } from '@/components/UI/settings/registry'
import type { SettingSection } from '@/components/UI/settings/registry/types'
import { SettingRow } from '@/components/UI/settings/SettingRow'
import '@/components/UI/SettingsDrawer.css'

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

/** A drawer page built from the registry: its sections, each with a title that stays in view above its rows */
export function CategoryPage({ sections }: { sections: readonly SettingSection[] }) {
  return sections.map((section) => <PageSection key={section.title} {...section} />)
}
