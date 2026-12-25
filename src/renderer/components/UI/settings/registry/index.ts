import { CONNECTIONS_SECTIONS } from '@/components/UI/settings/registry/connections'
import { LABELS_SECTIONS } from '@/components/UI/settings/registry/labels'
import { SCENE_SECTIONS } from '@/components/UI/settings/registry/scene'
import type { SettingDef } from '@/components/UI/settings/registry/types'

/** Every registered setting, in the order the category pages show them */
export const SETTINGS: readonly SettingDef[] = [CONNECTIONS_SECTIONS, LABELS_SECTIONS, SCENE_SECTIONS]
  .flat()
  .flatMap((section) => section.settings)
