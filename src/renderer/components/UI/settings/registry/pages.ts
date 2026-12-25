import { DEVELOPER_SECTIONS } from '@/components/UI/settings/registry/developer'
import { LABELS_SECTIONS } from '@/components/UI/settings/registry/labels'
import type { SettingSection } from '@/components/UI/settings/registry/types'

/** The drawer's pages that are built from the registry */
export type RegistryPageId = 'labels' | 'developer'

/** The sections of each page, in the order it shows them */
export const REGISTRY_PAGES: Readonly<Record<RegistryPageId, readonly SettingSection[]>> = {
  labels: LABELS_SECTIONS,
  developer: DEVELOPER_SECTIONS,
}
