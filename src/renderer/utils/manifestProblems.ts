import type { ModError } from '@/services/ModService'
import type { ManifestProblem } from '@/utils/tauriApi'

/** What the Errors page says of a mod whose manifest gives no mod, and what puts it right */
export const MANIFEST_PROBLEMS: Record<ManifestProblem, Pick<ModError, 'error' | 'fix'>> = {
  unreadable: {
    error: 'manifest.json could not be read, or is not saved as UTF-8 text.',
    fix: 'Save manifest.json as UTF-8 text, and check that the file can be opened.',
  },
  byteOrderMark: {
    error: 'manifest.json starts with a byte order mark, which the app cannot read.',
    fix: 'Save manifest.json as UTF-8 without a byte order mark (BOM).',
  },
  invalidJson: {
    error: 'manifest.json is not valid JSON.',
    fix: 'Look for a missing or extra comma, bracket or quotation mark in manifest.json.',
  },
  unknownType: {
    error: 'manifest.json has a type the app does not know.',
    fix: 'Set "type" in manifest.json to "scenery" or "aircraft".',
  },
  missingType: {
    error: 'manifest.json has no type.',
    fix: 'Add "type": "scenery" to manifest.json, or "type": "aircraft" with the list aircraftTypes.',
  },
}
