/**
 * Migration service for importing settings from the old Electron version.
 * Reads directly from Electron's LevelDB localStorage storage.
 */

const MIGRATION_FLAG_KEY = 'electron-migration-complete'

interface MigrationResult {
  success: boolean
  message: string
  settingsFound: boolean
}

/**
 * Check if migration has already been completed
 */
export function isMigrationComplete(): boolean {
  return localStorage.getItem(MIGRATION_FLAG_KEY) === 'true'
}

/**
 * Mark migration as complete
 */
export function setMigrationComplete(): void {
  localStorage.setItem(MIGRATION_FLAG_KEY, 'true')
}

/**
 * Extract settings-store value from LevelDB log file content.
 * LevelDB log files contain records with key-value pairs.
 * We search for the 'settings-store' key and extract its JSON value.
 *
 * Returns null when the file holds no settings, and throws when it holds some that cannot be parsed.
 */
function extractSettingsFromLevelDB(data: Uint8Array): string | null {
  // Convert to string for searching (LevelDB stores as UTF-8)
  const text = new TextDecoder('utf-8', { fatal: false }).decode(data)

  // Look for the settings-store key followed by JSON
  // The zustand persist format stores: {"state":{...},"version":0}
  // In LevelDB, keys are prefixed with _https://... or similar origin

  // Search patterns that might contain our settings
  const patterns = [
    /settings-store["']?\s*[:]*\s*(\{"state":\{[^}]+\}[^}]*\})/,
    /settings-store[^{]*(\{"state":\{.*?"version":\d+\})/,
    // Also try looking for the raw JSON structure
    /(\{"state":\{"cesiumIonToken":[^}]+.*?"version":\d+\})/,
  ]

  let parseError: unknown
  for (const pattern of patterns) {
    const match = text.match(pattern)
    if (match?.[1]) {
      try {
        // Try to parse to validate it's JSON
        JSON.parse(match[1])
        return match[1]
      } catch (error) {
        parseError = error
      }
    }
  }

  // Try a more aggressive search - find any JSON object with cesiumIonToken
  const jsonPattern = /\{"cesiumIonToken":[\s\S]*?"terrainQuality":\d+[\s\S]*?\}/g
  let jsonMatch: RegExpExecArray | null = jsonPattern.exec(text)
  while (jsonMatch !== null) {
    try {
      const parsed = JSON.parse(jsonMatch[0])
      if (parsed.cesiumIonToken !== undefined) {
        // Found raw settings object (old format without state wrapper)
        return JSON.stringify({ state: parsed, version: 0 })
      }
    } catch (error) {
      parseError = error
    }
    jsonMatch = jsonPattern.exec(text)
  }

  if (parseError) throw parseError
  return null
}

/** Imports the settings one file holds; false when it holds none, and throws when they cannot be taken over */
async function importFromFile(data: Uint8Array): Promise<boolean> {
  const settingsJson = extractSettingsFromLevelDB(data)
  if (!settingsJson) return false

  // Parse the zustand persist format
  const parsed = JSON.parse(settingsJson)
  const { useSettingsStore } = await import('../stores/settingsStore')
  if (!useSettingsStore.getState().importSettings(JSON.stringify(parsed.state || parsed))) {
    throw new Error('The settings were refused')
  }
  return true
}

/** Tries each file until one gives its settings, and counts those that failed */
async function importFromFiles(
  names: string[],
  read: (name: string) => Promise<Uint8Array>,
): Promise<{ imported: boolean; failures: number }> {
  let failures = 0
  for (const name of names) {
    try {
      if (await importFromFile(await read(name))) {
        console.log('Found settings in:', name)
        return { imported: true, failures }
      }
    } catch (err) {
      failures++
      console.warn(`Failed to read ${name}:`, err)
    }
  }
  return { imported: false, failures }
}

/**
 * Attempt to migrate settings from the old Electron version.
 * This reads from Electron's LevelDB localStorage storage.
 */
export async function migrateFromElectron(): Promise<MigrationResult> {
  // Don't run if already migrated
  if (isMigrationComplete()) {
    return { success: true, message: 'Migration already complete', settingsFound: false }
  }

  // Skip migration in browser mode (no filesystem access)
  if (!('__TAURI__' in window)) {
    setMigrationComplete()
    return { success: true, message: 'Browser mode - migration skipped', settingsFound: false }
  }

  try {
    // Import Tauri APIs
    const { appDataDir } = await import('@tauri-apps/api/path')
    const { readDir, readFile, exists } = await import('@tauri-apps/plugin-fs')

    // Get the Tauri app data directory and navigate to Electron's location
    const tauriAppData = await appDataDir()

    // Electron stores data in %APPDATA%/towercab-3d/ (no com. prefix)
    // Tauri stores in %APPDATA%/com.towercab.app/
    // Navigate to the Electron path
    const electronPath = tauriAppData.replace(/[/\\]com\.towercab\.app[/\\]?$/, '/towercab-3d/')
    const leveldbPath = `${electronPath}Local Storage/leveldb/`

    console.log(`Looking for Electron settings in: ${leveldbPath}`)

    // Check if the directory exists
    if (!(await exists(leveldbPath))) {
      console.log('Electron LevelDB directory not found')
      setMigrationComplete()
      return { success: true, message: 'No Electron installation found', settingsFound: false }
    }

    // List files in the LevelDB directory
    const files = await readDir(leveldbPath)

    // Look for .log and .ldb files which contain the actual data
    const dataFiles = files
      .filter((f) => f.name && (f.name.endsWith('.log') || f.name.endsWith('.ldb')))
      .sort((a, b) => {
        // Sort by file number descending (newer files first)
        const numA = parseInt(a.name?.match(/(\d+)/)?.[1] || '0', 10)
        const numB = parseInt(b.name?.match(/(\d+)/)?.[1] || '0', 10)
        return numB - numA
      })

    console.log(`Found ${dataFiles.length} LevelDB data files`)

    const names = dataFiles.flatMap((file) => (file.name ? [file.name] : []))
    const { imported, failures } = await importFromFiles(names, (name) => readFile(leveldbPath + name))

    if (imported) {
      setMigrationComplete()
      console.log('Successfully migrated settings from Electron')
      return { success: true, message: 'Settings migrated from Electron version', settingsFound: true }
    }

    // Complete even after a failed file: a later start would import over what the user has set up since
    setMigrationComplete()
    if (failures > 0) {
      return { success: false, message: `Migration error: ${failures} file(s) failed`, settingsFound: false }
    }

    console.log('No settings found in Electron LevelDB files')
    return { success: true, message: 'No settings found to migrate', settingsFound: false }
  } catch (err) {
    console.error('Migration failed:', err)
    // Don't mark as complete on error - let user try again
    return {
      success: false,
      message: `Migration error: ${err instanceof Error ? err.message : 'Unknown error'}`,
      settingsFound: false,
    }
  }
}

/**
 * Runs the migration again because the user asked for it. No later start runs it on its own, whatever
 * this attempt ends in.
 */
export async function reimportFromElectron(): Promise<MigrationResult> {
  localStorage.removeItem(MIGRATION_FLAG_KEY)
  try {
    return await migrateFromElectron()
  } finally {
    setMigrationComplete()
  }
}
