import { ABOUT_SECTIONS } from '@/components/UI/settings/registry/about'
import { CAMERA_SECTIONS } from '@/components/UI/settings/registry/camera'
import { CONNECTIONS_SECTIONS } from '@/components/UI/settings/registry/connections'
import { DEVELOPER_SECTIONS } from '@/components/UI/settings/registry/developer'
import { GENERAL_SECTIONS } from '@/components/UI/settings/registry/general'
import { LABELS_SECTIONS } from '@/components/UI/settings/registry/labels'
import { MODELS_SECTIONS } from '@/components/UI/settings/registry/models'
import { SCENE_SECTIONS } from '@/components/UI/settings/registry/scene'
import { STORAGE_SECTIONS } from '@/components/UI/settings/registry/storage'
import type { SettingSection } from '@/components/UI/settings/registry/types'
import { WEATHER_SECTIONS } from '@/components/UI/settings/registry/weather'

/** The drawer's pages that are built from the registry */
export type RegistryPageId =
  | 'general'
  | 'connections'
  | 'labels'
  | 'models'
  | 'scene'
  | 'developer'
  | 'weather'
  | 'camera'
  | 'storage'
  | 'about'

/** The sections of each page, in the order it shows them */
export const REGISTRY_PAGES: Readonly<Record<RegistryPageId, readonly SettingSection[]>> = {
  general: GENERAL_SECTIONS,
  connections: CONNECTIONS_SECTIONS,
  labels: LABELS_SECTIONS,
  models: MODELS_SECTIONS,
  scene: SCENE_SECTIONS,
  developer: DEVELOPER_SECTIONS,
  weather: WEATHER_SECTIONS,
  camera: CAMERA_SECTIONS,
  storage: STORAGE_SECTIONS,
  about: ABOUT_SECTIONS,
}
