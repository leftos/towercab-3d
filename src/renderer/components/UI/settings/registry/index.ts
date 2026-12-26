import { ABOUT_SECTIONS } from '@/components/UI/settings/registry/about'
import { CAMERA_SECTIONS } from '@/components/UI/settings/registry/camera'
import { CONNECTIONS_SECTIONS } from '@/components/UI/settings/registry/connections'
import { DEVELOPER_SECTIONS } from '@/components/UI/settings/registry/developer'
import { GENERAL_SECTIONS } from '@/components/UI/settings/registry/general'
import { LABELS_SECTIONS } from '@/components/UI/settings/registry/labels'
import { MODELS_SECTIONS } from '@/components/UI/settings/registry/models'
import { SCENE_SECTIONS } from '@/components/UI/settings/registry/scene'
import { STORAGE_SECTIONS } from '@/components/UI/settings/registry/storage'
import type { PanelItem, SectionItem, SettingDef } from '@/components/UI/settings/registry/types'
import { WEATHER_SECTIONS } from '@/components/UI/settings/registry/weather'

export function isPanel(item: SectionItem): item is PanelItem {
  return 'kind' in item
}

/** Every registered setting, in the order the category pages show them; the panels between them are left out */
export const SETTINGS: readonly SettingDef[] = [
  GENERAL_SECTIONS,
  CONNECTIONS_SECTIONS,
  LABELS_SECTIONS,
  MODELS_SECTIONS,
  SCENE_SECTIONS,
  WEATHER_SECTIONS,
  CAMERA_SECTIONS,
  STORAGE_SECTIONS,
  DEVELOPER_SECTIONS,
  ABOUT_SECTIONS,
]
  .flat()
  .flatMap((section) => section.items)
  .filter((item): item is SettingDef => !isPanel(item))
