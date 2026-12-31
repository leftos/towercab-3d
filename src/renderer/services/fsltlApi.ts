/**
 * File Picker and VMR Listing Tauri API Wrapper
 *
 * Provides TypeScript bindings for the Tauri commands that open native file and
 * folder pickers and list the VMR files in a directory.
 *
 * In browser mode these functions return empty values.
 *
 * @see lib.rs - Rust backend implementation
 */

import { invoke } from '@tauri-apps/api/core'
import { isTauri } from '../utils/tauriApi'

/**
 * Open a native folder picker dialog
 * @returns Selected folder path, or null if cancelled
 * Note: Not available in browser mode
 */
export async function pickFolder(): Promise<string | null> {
  if (!isTauri()) {
    console.warn('[fsltlApi] pickFolder not available in browser mode')
    return null
  }
  return invoke<string | null>('pick_folder')
}

/**
 * Open a native file picker dialog for multiple files
 * @param filterName - Display name for the file filter (e.g., "VMR Files")
 * @param extensions - File extensions to filter (e.g., ["vmr"])
 * @returns Array of selected file paths, or empty array if cancelled
 * Note: Not available in browser mode
 */
export async function pickFiles(filterName?: string, extensions?: string[]): Promise<string[]> {
  if (!isTauri()) {
    console.warn('[fsltlApi] pickFiles not available in browser mode')
    return []
  }
  return invoke<string[]>('pick_files', { filterName, extensions })
}

/**
 * List all VMR files in a directory
 * @param directory - Path to scan for .vmr files
 * @returns Array of absolute paths to VMR files
 * Note: Not available in browser mode
 */
export async function listVmrFiles(directory: string): Promise<string[]> {
  if (!isTauri()) {
    return []
  }
  try {
    return await invoke<string[]>('list_vmr_files_in_dir', { directory })
  } catch {
    return []
  }
}
