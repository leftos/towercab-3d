import { shellApi } from '@/utils/tauriApi'
import '@/components/UI/settings/SettingsDrawer.css'

/** A link in a panel's text that opens the system's browser */
export function ExternalLink({ url, children }: { url: string; children: string }) {
  const open = () => {
    shellApi.openExternal(url).catch((error: unknown) => console.error(`[Settings] Could not open ${url}:`, error))
  }
  return (
    <button type="button" className="drawer-link" onClick={open}>
      {children}
    </button>
  )
}
