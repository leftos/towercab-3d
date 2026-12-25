import { DEVELOPER_SECTIONS } from '@/components/UI/settings/registry/developer'
import { GENERAL_SECTIONS } from '@/components/UI/settings/registry/general'
import { LABELS_SECTIONS } from '@/components/UI/settings/registry/labels'
import type { SettingSection } from '@/components/UI/settings/registry/types'
import { WEATHER_SECTIONS } from '@/components/UI/settings/registry/weather'

/** The drawer's pages that are built from the registry */
export type RegistryPageId = 'general' | 'labels' | 'developer' | 'weather'

/** The sections of each page, in the order it shows them */
export const REGISTRY_PAGES: Readonly<Record<RegistryPageId, readonly SettingSection[]>> = {
  general: GENERAL_SECTIONS,
  labels: LABELS_SECTIONS,
  developer: DEVELOPER_SECTIONS,
  weather: WEATHER_SECTIONS,
}
