import { Search } from 'lucide-react'
import '@/components/UI/settings/SettingsDrawer.css'

interface SearchFieldProps {
  value: string
  onChange: (value: string) => void
}

/** The drawer's search field. Filled, it owns Escape, which clears it; empty, Escape closes the drawer. */
export function SearchField({ value, onChange }: SearchFieldProps) {
  const filled = value !== ''
  return (
    <div className="drawer-search">
      <Search size={17} aria-hidden="true" />
      <input
        type="search"
        placeholder="Search settings"
        aria-label="Search settings"
        autoComplete="off"
        spellCheck={false}
        data-owns-escape={filled || undefined}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Escape' || !filled || e.nativeEvent.isComposing) return
          e.preventDefault()
          e.stopPropagation()
          onChange('')
        }}
      />
    </div>
  )
}
