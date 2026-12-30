import { ExternalLink } from '@/components/UI/settings/ExternalLink'
import { trySave } from '@/components/UI/settings/panels/panelAction'
import { SecretSaveRow } from '@/components/UI/settings/panels/SecretSaveRow'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'

const saveToken = (token: string) =>
  trySave('the Cesium Ion token', () => useGlobalSettingsStore.getState().setCesiumIonToken(token))

/** The Cesium Ion access token, which the globe cannot do without */
export function CesiumTokenPanel() {
  const stored = useGlobalSettingsStore((state) => state.cesiumIonToken)
  return (
    <SecretSaveRow
      id="setting-connections.cesium.token"
      label="Cesium Ion token"
      placeholder="Paste your Cesium Ion token"
      stored={stored}
      canBeEmpty={false}
      blockedReason={null}
      hint={
        <>
          Get a free token at <ExternalLink url="https://ion.cesium.com/tokens">ion.cesium.com</ExternalLink>. Press
          Save to use it.
        </>
      }
      save={saveToken}
    />
  )
}
