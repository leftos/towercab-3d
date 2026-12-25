import { useState } from 'react'
import { ExternalLink } from '@/components/UI/settings/ExternalLink'
import { runPanelAction, trySave } from '@/components/UI/settings/panels/panelAction'
import { SecretSaveRow } from '@/components/UI/settings/panels/SecretSaveRow'
import type { ChoiceSpec, SettingValue } from '@/components/UI/settings/registry/types'
import { SegmentedControl } from '@/components/UI/settings/SettingControls'
import { HOST_REASON } from '@/components/UI/settings/SettingRow'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import type { ImageryProviderType } from '@/types/settings'
import { isRemoteMode } from '@/utils/remoteMode'
import '@/components/UI/settings/SettingsDrawer.css'

const PROVIDERS: ChoiceSpec<SettingValue> = {
  kind: 'segmented',
  options: [
    { value: 'cesium', label: 'Cesium Ion (Bing Maps)' },
    { value: 'google', label: 'Google Maps' },
  ],
}

export function saveProvider(provider: ImageryProviderType): Promise<string | null> {
  return trySave('the imagery provider', () => useGlobalSettingsStore.getState().updateImagery({ provider }))
}

export function saveGoogleKey(googleMapsApiKey: string): Promise<string | null> {
  return trySave('the API key', () => useGlobalSettingsStore.getState().updateImagery({ googleMapsApiKey }))
}

function ProviderRow({ provider, remote }: { provider: ImageryProviderType; remote: boolean }) {
  const [error, setError] = useState<string | null>(null)
  return (
    <div className={remote ? 'drawer-row blocked' : 'drawer-row'}>
      <span className="drawer-label">Imagery Provider</span>
      <div className="drawer-control">
        <SegmentedControl
          id="setting-connections.imagery.provider"
          label="Imagery Provider"
          describedBy="setting-connections.imagery.provider-hint"
          disabled={remote}
          spec={PROVIDERS}
          value={provider}
          onChange={(value) => void runPanelAction(setError, () => saveProvider(value as ImageryProviderType))}
        />
      </div>
      <p id="setting-connections.imagery.provider-hint" className="drawer-hint">
        Cesium Ion uses Bing Maps satellite imagery (default). Google Maps requires your own API key.
      </p>
      {remote && (
        <div className="drawer-foot">
          <span>{HOST_REASON}</span>
        </div>
      )}
      <p className="drawer-status drawer-error" role="status">
        {error}
      </p>
    </div>
  )
}

function GoogleKeyRow({ googleSelected, stored }: { googleSelected: boolean; stored: string }) {
  return (
    <SecretSaveRow
      id="setting-connections.imagery.googleKey"
      label="Google Maps API Key"
      placeholder="Enter your Google Maps API key"
      stored={stored}
      canBeEmpty
      blockedReason={googleSelected ? null : 'Needs Google Maps imagery'}
      hint={
        <>
          Get a key at{' '}
          <ExternalLink url="https://console.cloud.google.com/apis/credentials">Google Cloud Console</ExternalLink>.
          Enable the Map Tiles API for your project.
        </>
      }
      save={saveGoogleKey}
    />
  )
}

export interface ImageryProviderPanelViewProps {
  provider: ImageryProviderType
  googleKey: string
  /** Whether this is a remote browser, where the choice is read-only and the host keeps the key to itself */
  remote: boolean
}

export function ImageryProviderPanelView({ provider, googleKey, remote }: ImageryProviderPanelViewProps) {
  return (
    <>
      <ProviderRow provider={provider} remote={remote} />
      {!remote && <GoogleKeyRow googleSelected={provider === 'google'} stored={googleKey} />}
    </>
  )
}

/** Whose satellite pictures the globe shows, and the key Google Maps needs */
export function ImageryProviderPanel() {
  const provider = useGlobalSettingsStore((state) => state.imagery.provider)
  const googleKey = useGlobalSettingsStore((state) => state.imagery.googleMapsApiKey)
  return <ImageryProviderPanelView provider={provider} googleKey={googleKey} remote={isRemoteMode()} />
}
