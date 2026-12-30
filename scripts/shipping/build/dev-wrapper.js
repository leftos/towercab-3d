#!/usr/bin/env node

/**
 * Development wrapper script that builds the frontend and starts Tauri dev.
 *
 * This script:
 * 1. Checks if frontend rebuild is needed (compares source file timestamps)
 *    - Skips build entirely if no source files changed (~instant startup)
 *    - Only rebuilds when src/renderer or vite.config.ts are modified
 * 2. When rebuilding:
 *    - Skips Cesium asset copy if already in dist (~2s savings)
 *    - Uses fast build mode (no minification for dev)
 * 3. Points cargo at the private vNAS crate when --vnas is passed (the in-repo stub stands in otherwise)
 * 4. Starts tauri dev with the appropriate configuration
 *
 * Usage: node scripts/shipping/build/dev-wrapper.js [LOG_PATH] [--vnas] [--release] [--force] [--agent]
 * Examples:
 *   pnpm run dev
 *   pnpm run dev -- temp/console.log
 *   pnpm run dev:vnas
 *   pnpm run dev:vnas -- temp/console.log
 *   pnpm run dev -- --force              # Force rebuild even if no changes
 *   pnpm run dev -- --agent              # Window starts hidden and unfocused; saved window state untouched
 *   pnpm run release                     # Optimized Rust + minified frontend
 *   pnpm run release:vnas                # Same with vNAS
 *
 * Or use environment variable:
 *   set TOWERCAB_LOG_FILE=temp/console.log && pnpm run dev
 */

import { execSync } from 'child_process'
import fs from 'fs'
import path from 'path'
import { runWithVnas } from './vnas.js'

// A build with the dev tools goes to a folder of its own, while this script and Tauri take the one in dist/.
if (process.env.TC3D_DEV_TOOLS === '1') {
  console.error('[dev-wrapper] TC3D_DEV_TOOLS=1 is not for the desktop app, which would run an old frontend; unset it')
  process.exit(1)
}

const BUILD_MODE_MARKER = 'dist/.build-mode'

/**
 * Check if source files are newer than dist output
 * Returns true if rebuild is needed
 */
function needsRebuild() {
  const distIndex = path.resolve('dist/index.html')
  if (!fs.existsSync(distIndex)) {
    return true
  }

  // Check if last build mode matches current mode - rebuild if switching
  const expectedMode = useRelease ? 'prod' : 'dev'
  const markerPath = path.resolve(BUILD_MODE_MARKER)
  if (!fs.existsSync(markerPath) || fs.readFileSync(markerPath, 'utf8').trim() !== expectedMode) {
    const label = useRelease ? 'release (minified)' : 'dev (unminified)'
    console.log(`[dev-wrapper] Switching to ${label} build...`)
    return true
  }

  const distTime = fs.statSync(distIndex).mtimeMs

  // Check key source directories for any file newer than dist
  const srcDirs = ['src/renderer']
  for (const dir of srcDirs) {
    const dirPath = path.resolve(dir)
    if (hasNewerFiles(dirPath, distTime)) {
      return true
    }
  }

  // Also check config files that affect the build
  const configFiles = ['vite.config.ts', 'package.json', 'tsconfig.json']
  for (const file of configFiles) {
    const filePath = path.resolve(file)
    if (fs.existsSync(filePath) && fs.statSync(filePath).mtimeMs > distTime) {
      return true
    }
  }

  return false
}

/**
 * Recursively check if any file in directory is newer than given time
 */
function hasNewerFiles(dirPath, compareTime) {
  if (!fs.existsSync(dirPath)) return false

  const entries = fs.readdirSync(dirPath, { withFileTypes: true })
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name)
    if (entry.isDirectory()) {
      if (hasNewerFiles(fullPath, compareTime)) return true
    } else {
      if (fs.statSync(fullPath).mtimeMs > compareTime) return true
    }
  }
  return false
}

// Parse arguments
const args = process.argv.slice(2)
let logFile = process.env.TOWERCAB_LOG_FILE || null
let useVnas = false
let useRelease = false
let forceRebuild = false
let agentRun = false

// Parse all arguments (order-independent)
for (const arg of args) {
  if (arg === '--vnas') {
    useVnas = true
  } else if (arg === '--agent') {
    agentRun = true
  } else if (arg === '--release') {
    useRelease = true
  } else if (arg === '--force') {
    forceRebuild = true
  } else if (!arg.startsWith('--')) {
    // Positional argument is the log file path
    logFile = arg
  }
}

// Set environment variable for the Tauri backend to read
if (logFile) {
  // Resolve to absolute path (relative to project root, where package.json is)
  const absolutePath = path.resolve(logFile)
  process.env.TOWERCAB_LOG_FILE = absolutePath
  console.log(`[dev-wrapper] Logging to: ${absolutePath}`)

  // Create directory if it doesn't exist
  const logDir = path.dirname(absolutePath)
  if (!fs.existsSync(logDir)) {
    fs.mkdirSync(logDir, { recursive: true })
  }
}

// Build the frontend first (ensures dist/ is up to date for remote browser clients)
// Skip build entirely if no source files changed (instant startup)
if (forceRebuild || needsRebuild()) {
  const cesiumExists = fs.existsSync(path.resolve('dist/cesium-package/Workers'))
  if (cesiumExists) {
    console.log('[dev-wrapper] Building frontend (Cesium cached)...')
  } else {
    console.log('[dev-wrapper] Building frontend (full build, copying Cesium)...')
  }
  try {
    const buildEnv = useRelease
      ? process.env
      : { ...process.env, VITE_FAST_BUILD: '1' }
    execSync('pnpm run vite:build', {
      stdio: 'inherit',
      env: buildEnv
    })
    // Mark build mode so we detect switches and rebuild when needed
    fs.writeFileSync(path.resolve(BUILD_MODE_MARKER), useRelease ? 'prod' : 'dev')
  } catch (error) {
    console.error('Failed to build frontend')
    process.exit(error.status || 1)
  }
} else {
  console.log('[dev-wrapper] Frontend up to date, skipping build')
}

// Tauri refuses to build when a bundled resource is missing, and the model converter
// is a build artifact that a fresh clone or worktree does not have yet.
const converterName = process.platform === 'win32' ? 'fsltl_converter.exe' : 'fsltl_converter'
const converterPath = path.resolve('src-tauri/resources', converterName)
if (!fs.existsSync(converterPath)) {
  console.log(`[dev-wrapper] ${converterName} not found, building it...`)
  try {
    execSync('pnpm run build:converter', { stdio: 'inherit', env: process.env })
  } catch (error) {
    console.error(
      `[dev-wrapper] Failed to build ${converterName}. It needs Python 3 with Pillow (pip install pillow);` +
        ` PyInstaller installs itself. Alternatively, copy ${converterName} from another checkout into src-tauri/resources/.`,
    )
    process.exit(error.status || 1)
  }
}

// Build the command
let command = 'tauri dev --config src-tauri/tauri.dev.conf.json'
if (useRelease) {
  command += ' --release'
}
if (useVnas) {
  command += ' --features vnas'
}
if (agentRun) {
  // Opens the window hidden and unfocused; the Rust side keeps the window-state plugin off it.
  command += ' --config src-tauri/tauri.agent.conf.json'
  process.env.TC3D_AGENT_RUN = '1'
  console.log('[dev-wrapper] Agent run: window starts hidden and unfocused')
}

// Execute tauri dev with environment variable
try {
  if (useVnas) {
    // Swaps the in-repo vNAS stub for the private crate while this runs.
    runWithVnas(command)
  } else {
    execSync(command, {
      stdio: 'inherit',
      env: { ...process.env, ...(logFile && { TOWERCAB_LOG_FILE: logFile }) }
    })
  }
} catch (error) {
  // execSync throws on non-zero exit, but we want to exit with the same code
  process.exit(error.status || 1)
}
