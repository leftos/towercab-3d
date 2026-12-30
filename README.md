# TowerCab 3D

A 3D tower cab view application for VATSIM air traffic controllers. View real-time aircraft positions on a 3D globe with satellite imagery and terrain.

[Discord](https://discord.gg/TR3FSpzvvp)

![TowerCab 3D](resources/screenshot.png)

## Table of Contents

- [Features](#features)
- [Requirements](#requirements)
- [Quick Start](#quick-start)
- [Controls](#controls)
- [Building for Production](#building-for-production)
- [Project Structure](#project-structure)
- [Technology Stack](#technology-stack)
- [Data Sources](#data-sources)
- [Settings Reference](#settings-reference)
- [Performance Tips](#performance-tips)
- [Troubleshooting](#troubleshooting)
- [CI/CD](#cicd)
- [License](#license)
- [Acknowledgments](#acknowledgments)

## Features

### Remote Browser Access
- Access TowerCab from any device on your local network (iPad, tablets, other PCs)
- The desktop app serves it on port 8765 once you start the server in Settings → Connections → Remote Browser Access; only devices on your local network can connect unless you allow others
- Unified data streaming: all aircraft data (VATSIM, vNAS, RealTraffic) streamed via WebSocket
- Automatic vNAS 1Hz updates when host has active CRC session (no configuration needed)
- All mods, models, and settings served from host PC
- Touch controls optimized for iPad Safari and mobile browsers:
  - Single-finger drag to rotate camera or pan map
  - Two-finger pinch to zoom
  - Two-finger rotate to adjust heading
  - Virtual joystick for camera movement
- Responsive mobile-friendly UI adapts to screen size with flyout menus
- Remote client presence indicator shows device count on desktop
- Connection status indicator shows Live/Stale/Disconnected state on remote clients
- Camera bookmarks and datablock positions shared across all connected devices
- Device optimization presets automatically offered on first remote connection

### Live Traffic Integration
- **VATSIM Network**: Real-time virtual ATC traffic (polled every 1 second, VATSIM updates ~15 seconds)
- **vNAS Integration**: 1Hz real-time updates when using CRC (reduces display delay from 17s to 1.5s)
- **RealTraffic**: Optional real-world ADS-B traffic with ~2-3s updates (requires license key)
- Smooth 60 Hz interpolation for fluid aircraft movement between updates
- Global aircraft search (Ctrl+K) to find and follow any aircraft (sorted by distance when airport selected)
- Connection status indicator with pilot/aircraft count
- Compass direction indicator showing camera heading

### 3D Visualization
- High-fidelity 3D globe with Cesium Ion satellite imagery
- Configurable terrain quality (5 levels from Low to Ultra)
- Terrain flattening for runways, taxiways, and aprons
- Optional 3D OpenStreetMap buildings with configurable quality
- Dynamic time-of-day lighting (real-time or fixed hour)
- Aircraft rendered as 3D models with realistic type-based sizing
- Aircraft physics emulation: pitch during climbs/descents, banking in turns, landing flare
- METAR-based weather effects: visibility fog and cloud layers at real ceiling altitudes

### Multi-Viewport System
- Create multiple inset viewports for simultaneous views
- Each viewport has independent camera controls and can follow different aircraft
- Drag and resize inset viewports, positions saved per airport
- Click to activate a viewport for keyboard/mouse control

### Replay System
- Continuous recording of all VATSIM traffic (snapshots every 15 seconds)
- Scrub back to review past events (a 15 minute buffer by default, up to 60)
- Playback at 0.5x, 1x, 2x, or 4x speed
- Export/import replays to share or archive sessions
- Switch airports during replay to view traffic at any location

### Camera System
- **3D Tower View**: Look around from tower perspective with smooth controls
- **Top-Down View**: Bird's-eye view with pan and zoom (press T to toggle)
- **Aircraft Following**: Two modes - Tower (camera stays at tower) or Orbit (camera circles aircraft)
- **WASD Movement**: Move camera position relative to tower
- **Bookmark System**: Save up to 100 camera positions per airport with custom names
- **Quick Bookmarks**: Ctrl+0-9 for instant recall of first 10 bookmarks
- **Bookmark Manager**: Ctrl+B opens full bookmark management modal

### Aircraft Panel
- Nearby aircraft list with real-time updates
- Filter by callsign, aircraft type, or route
- Sort by distance (from tower or camera), callsign, altitude, speed, or smart sort
- Smart sort categorizes by flight phase (Short Final, Rolling, Taxi, etc.) with runway detection
- Datablock repositioning with numpad-style directions (1-9)
- Auto-rearrange to prevent label overlaps (optional)
- Adjustable leader line length (0.5-5)
- One-click following with mode selection
- Click-to-look: click any aircraft to pan camera to center on it

### Airport Selection
- Tabbed selector: Favorites, Recent, Popular, and vNAS-enabled airports
- Search airports worldwide by ICAO, IATA, name, or city
- Mark airports as favorites for quick access
- Recent airports history (last 10 visited)
- Popular airports ranked by current VATSIM traffic
- vNAS tab shows airports with 1Hz update availability
- Smooth camera animation when changing airports

### Measuring Tool
- Click-to-measure distances on terrain
- Live preview as you move the cursor
- Multiple measurements can be active simultaneously
- Right-click to remove individual measurements

### Modding Support
- Custom aircraft 3D models (glTF/GLB format)
- Scenery packages for an airport: a tower cab, the outside of its buildings, or both
- FSLTL and AIG model support with airline-specific liveries (on-demand conversion)
- Custom VMR rules for advanced model matching
- See [MODDING.md](MODDING.md) for details

## Requirements

- **Desktop App:** Windows 10/11 (64-bit) or macOS 11+ (Apple Silicon)
- **Remote Access:** Any device with a modern web browser (Chrome, Safari, Edge, Firefox)
- Cesium Ion account (free tier) for terrain and imagery
- Node.js 18+ and Rust toolchain (only for development)

## Quick Start

### Option A: Download (Recommended)

Download the latest build for your platform from [GitHub Releases](https://github.com/leftos/towercab-3d/releases):

- **Windows:** Run the `.exe` installer, follow the prompts, then launch TowerCab 3D from the Start Menu or desktop shortcut.
- **macOS (Apple Silicon):** Open the `.dmg` and drag TowerCab 3D to Applications. Releases up to v0.3.1-alpha aren't notarized; if macOS calls one **"damaged"**, run this in Terminal:
  ```bash
  xattr -dr com.apple.quarantine "/Applications/TowerCab 3D.app"
  ```
  MSFS itself doesn't run on macOS, but FSLTL/AIG models copied from a Windows MSFS install can still be converted and used (Settings → Aircraft Models).

The app checks for updates on startup and notifies you when a new version is available. Continue to [Get a Cesium Ion Token](#2-get-a-cesium-ion-token) below.

### Option B: Run from Source (Development)

#### 1. Install Dependencies

Prerequisites: Node.js with pnpm, the Rust toolchain, and Python 3 with Pillow (`pip install pillow`), which builds the MSFS model converter on first run.

```bash
pnpm install
```

#### 2. Run in Development Mode

```bash
pnpm run dev  # Starts the desktop app
```

Start the server in Settings → Connections → Remote Browser Access; it is then reachable at `http://[your-pc-ip]:8765` from other devices on your local network.

### 2. Get a Cesium Ion Token

1. Create a free account at [cesium.com/ion](https://cesium.com/ion)
2. Go to Access Tokens and create a new token with default permissions
3. Copy the token

### 3. Configure the Application

1. Click the **Settings** button (gear icon) in the bottom-right corner
2. Paste your Cesium Ion token in the token field
3. Adjust terrain quality and other settings as desired
4. Close the settings

### 4. Select an Airport

1. Click the airport button in the top-left (shows "Select Airport" initially)
2. Search for an airport by ICAO code (e.g., "KJFK"), IATA code (e.g., "JFK"), name, or city
3. Click an airport to fly there

### 5. Access from Remote Devices (Optional)

1. With the desktop app running, find your PC's local IP address:
   - Windows: Run `ipconfig` and look for "IPv4 Address"
   - macOS/Linux: Run `ifconfig` or `ip addr` and look for your network interface
2. On your iPad or other device, open a web browser and navigate to `http://[your-pc-ip]:8765`
3. The app will load with the same settings, bookmarks, and mods as the desktop app
4. On first connection from a touch device, you'll be prompted to apply optimized graphics settings

## Controls

### Keyboard Controls

| Key | Action |
|-----|--------|
| **W/A/S/D** | Move camera position (forward/left/back/right) |
| **Q/E** | Move camera down/up |
| **Shift** | Sprint (3x movement speed with WASD) |
| **Arrow Keys** | Rotate camera (heading/pitch) |
| **+/-** | Zoom in/out |
| **T** | Toggle 3D / top-down view |
| **R** | Reset camera position offset |
| **Shift+R** or **Home** | Reset to your saved default view |
| **Shift+Home** | Reset to app defaults |
| **O** | Toggle follow mode (Tower/Orbit) when following |
| **Escape** | Stop following / close modals |
| **Ctrl+K** | Open global aircraft search |
| **Ctrl+B** | Open bookmark manager |
| **Ctrl+0-9** | Load bookmarks 0-9 instantly |
| **Ctrl+M** | Toggle METAR overlay display |
| **M** | Toggle measuring tool |
| **F1** | Toggle performance HUD |
| **F3** | Open model matching debug modal |
| **F4** | Open aircraft timeline debug modal |
| **Space** | Play/Pause replay (in Replay mode) |
| **Left/Right Arrow** | Step backward/forward 15s (in Replay mode) |

### Mouse Controls

| Action | Effect |
|--------|--------|
| **Right-click + Drag** | Look around (rotate camera) |
| **Left-click + Drag** | Pan camera (top-down mode only) |
| **Scroll Wheel** | Zoom in/out |
| **Click Aircraft Label** | Follow that aircraft |

### Touch Controls (iPad/Mobile)

| Action | Effect |
|--------|--------|
| **Single-finger Drag** | Rotate camera (3D) or pan map (top-down) |
| **Two-finger Pinch** | Zoom in/out |
| **Two-finger Rotate** | Adjust heading |
| **Virtual Joystick** | Move camera position (WASD equivalent) |
| **Tap Aircraft Label** | Follow that aircraft |

### Bookmark System

Save and restore camera positions quickly:
- Type `.XX.` to **save** to slot XX (e.g., `.00.`, `.15.`)
- Type `.XX.NAME.` to **save** with a custom name (e.g., `.00.RWY 27.`, `.15.TOWER.`)
- Type `.XX` and press Enter to **load** from a slot
- Press **Ctrl+0-9** for instant recall of bookmarks 0-9
- Press **Ctrl+B** to open the Bookmark Manager with full keyboard navigation
- Bookmarks are saved per-airport

## Building for Production

### Development Build (Frontend Only)
```bash
pnpm run vite:build
```

### Full Application Build

**Windows installer:**
```bash
pnpm run build
```
The installer is created in `src-tauri/target/release/bundle/` — the same installer distributed via [GitHub Releases](https://github.com/leftos/towercab-3d/releases).

**macOS (Apple Silicon) dmg:**
```bash
pnpm tauri build --target aarch64-apple-darwin
```
The dmg is created in `src-tauri/target/aarch64-apple-darwin/release/bundle/dmg/`. This build is unsigned; released builds are signed and notarized ([macOS code signing](docs/macos-code-signing.md)).

## Project Structure

```
towercab-3d/
├── src/
│   └── renderer/       # React frontend
│       ├── components/ # React UI components
│       ├── hooks/      # Custom React hooks
│       ├── services/   # API services (VATSIM, airports)
│       ├── stores/     # Zustand state stores
│       ├── types/      # TypeScript type definitions
│       └── utils/      # Utility functions
├── src-tauri/          # Tauri Rust backend
│   ├── src/            # Rust source code
│   ├── icons/          # Application icons
│   └── tauri.conf.json # Tauri configuration
├── resources/          # Static assets (icons, etc.)
└── mods/               # Custom models directory
    ├── aircraft/       # Aircraft model mods
    └── scenery/        # Scenery packages
```

## Technology Stack

| Technology | Purpose |
|------------|---------|
| **Tauri 2** | Desktop application framework (Rust backend, WebView2 frontend) |
| **React 19** | UI framework |
| **TypeScript 7** | Type-safe development |
| **CesiumJS 1.136** | 3D globe rendering |
| **Babylon.js 8** | Overlay scene, which draws nothing |
| **Zustand 5** | State management |
| **Vite 7** | Build tool |

## Data Sources

- **VATSIM**: Virtual ATC traffic from [data.vatsim.net](https://data.vatsim.net/v3/vatsim-data.json)
- **RealTraffic**: Optional real-world ADS-B traffic (requires license key subscription)
- **Airports**: Database from [github.com/mwgg/Airports](https://github.com/mwgg/Airports)
- **Terrain/Imagery**: Cesium Ion World Terrain and Bing Maps Aerial. The main view shows the map credits in a strip at its bottom-right corner, and Settings > About lists them; [CREDITS.md](CREDITS.md) lists every data source and its licence
- **Aircraft Dimensions**: Wingspan and length data from [FAA Aircraft Characteristics Database](https://www.faa.gov/airports/engineering/aircraft_char_database)
- **Aircraft 3D Models**: Aircraft models from [Flightradar24/fr24-3d-models](https://github.com/Flightradar24/fr24-3d-models) (GPL-2.0, originally from FlightGear) - includes A320 family, B737/747/757/767/777/787, CRJ, E-Jets, Q400, and more

### Refreshing Aircraft Dimensions Data

The aircraft dimensions data (used for realistic model sizing) is bundled with the app. To update it with the latest FAA data:

```bash
# Requires Python 3 with pandas and openpyxl
pip install pandas openpyxl
python scripts/shipping/data-generation/convert-aircraft-data.py
```

This downloads the latest FAA Excel file and converts it to `src/renderer/public/aircraft-dimensions.json`.

## Settings Reference

Settings are a drawer at the right edge of the window, with these categories: General, Connections, Traffic & Labels, Aircraft Models, Scene, Weather, Camera & Input, Storage & Replay, Developer, and About. Mods are on the Mods and Scenery screen.

### General Tab
| Setting | Description | Range/Options |
|---------|-------------|---------------|
| Show Aircraft Panel | Toggle nearby aircraft list | On/Off |
| Aircraft Panel Dock Side | Screen edge the panel anchors to | Left/Right |
| Aircraft Panel Position | Return a dragged panel to the top of its dock side | Reset button |
| Dock Runway Panel | Keep the runway selection panel open after picking a runway | On/Off |
| Auto-Switch to Nearest Airport | Automatically switch to nearest airport when moving | On/Off |
| Updates | Check for a newer version | Button (desktop app) |
| Import / Export Settings | Save settings to a file or load them | Buttons (desktop app) |
| Repair Settings Migration | Re-check for settings missing after an upgrade | Button (desktop app) |

### Connections Tab
| Setting | Description | Range/Options |
|---------|-------------|---------------|
| Cesium Ion Token | API key for terrain/imagery (shared across devices) | Required |
| Imagery Provider | Cesium Ion (Bing Maps) or Google Maps, which needs your own API key | Cesium Ion/Google Maps |
| Hue, Saturation, Brightness, Contrast | Colors of the current provider's imagery | Sliders |
| Data Source | Choose VATSIM or RealTraffic | VATSIM/RealTraffic |
| RealTraffic License Key | Required for RealTraffic data | Optional |
| Query Radius | Aircraft fetch radius (RealTraffic only) | 10-200 nm |
| Max Parked Aircraft | Max stationary aircraft (RealTraffic only) | 0-200 |
| vNAS | Connect for 1Hz updates (desktop app, VATSIM only) | Environment |
| HTTP Server | Enable remote browser access | Start/Stop, port (default 8765) |

### Traffic & Labels Tab
| Setting | Description | Options |
|---------|-------------|---------|
| Visibility Range | How far to show aircraft labels | 5-100 nm |
| Show Ground Traffic | Display aircraft on ground | On/Off |
| Show Airborne Traffic | Display flying aircraft | On/Off |
| Max Aircraft Count | Limit displayed aircraft | 10-1000 |
| Aircraft Data Radius | Data fetch radius (VATSIM/RealTraffic) | 10-500 nm |
| Datablock Mode | Label detail level | Full/Airline Codes Only/None |
| Datablock Font Size | Size of label text | 8-20 px |
| Leader Line Length | Distance from aircraft to label | 5-50 px |
| Default Datablock Direction | Default label position (numpad-style) | 1-9 |
| Auto-Rearrange Datablocks | Prevent label overlaps | On/Off |
| Ground Traffic Labels | Filter labels for ground aircraft | All/Moving/Active Only/None |

### Aircraft Models Tab
| Setting | Description | Options |
|---------|-------------|---------|
| FSLTL Model Brightness | Brightness of imported FSLTL models | 50%-300% |
| Built-in Model Brightness | Brightness of the built-in (FR24) models | 50%-300% |
| Built-in Model Tint | Color tint for the built-in models | White/Light Blue/Tan/Yellow/Orange/Gray |
| Emulate Aircraft Pitch/Roll | Tilt aircraft with climb, descent and turn rate | On/Off |
| Orientation Intensity | Strength of pitch/roll effects | 25%-150% |
| Aircraft Outlines | Black outlines on built-in models (high GPU cost) | On/Main Only/Off |
| Model Sources | MSFS Community folder, and FSLTL and AIG in priority order (desktop app) | Folder, switches, order |
| VMR Files | Custom model matching rules (desktop app) | Import, order, remove |
| Texture Quality | Resolution for converted model textures | Full/2K/1K/512 |
| Cache Size Limit | Max disk space for model cache | 500 MB - 20 GB, Unlimited |
| Skip generic VMR matches | Ignore rules that map to generic white models | On/Off |
| Model Cache | Cache folder, usage and clearing (desktop app) | Folder, button |

### Scene Tab
| Setting | Description | Options |
|---------|-------------|---------|
| Graphics Quality | Set the graphics settings all at once | Low/Medium/High/Ultra/Custom |
| Graphics Backend | GPU API of the desktop app; needs a restart, read-only in a remote browser | Direct3D 11/Auto/OpenGL/Vulkan/Direct3D 9 |
| Max Framerate | Limit rendering framerate | 30/60/120/144/Unlimited |
| MSAA Samples | Anti-aliasing quality | 1x/2x/4x/8x |
| Terrain Quality | Level of terrain detail | Low to Ultra (5 levels) |
| Flatten Airport Runways | Flatten runways/taxiways for smooth ground movement | On/Off |
| Runway Edge Blend Distance | Transition zone between flat and natural terrain | 25-100 m |
| 3D Buildings | OpenStreetMap buildings and airport scenery; Tower cab only draws just the scenery's tower and tower cab | All/Tower cab only/Off |
| Buildings in Insets | Draws the buildings in inset windows too; needs 3D Buildings set to All | On/Off |
| Tower Cab From Outside | Shows the inside of the scenery's tower cab through its windows from outside; needs 3D Buildings set to All or Tower cab only | On/Off |
| Building Quality | LOD for 3D buildings | Low/Medium/High |
| Building Detail | With 3D Buildings at All: Reduced draws distant walls without windows in daylight; nights look the same | Full/Reduced |
| Time of Day | Real-time or fixed local hour | Real/0-24h |
| Enable Shadows | Aircraft and buildings cast shadows on the ground | On/Off |
| Building Shadows | Buildings cast shadows on the ground; when off, only aircraft do | On/Off |

### Weather Tab
| Setting | Description | Options |
|---------|-------------|---------|
| Enable Weather Effects | Real weather for the current airport | On/Off |
| Interpolate Weather from Nearby Stations | Blend the nearest METAR stations by camera position | On/Off |
| Weather Quality | Cloud, fog, rain and snow detail | Low/Medium/High |
| Show Cloud Layers | Cloud layers at METAR ceilings | On/Off |
| Cesium Fog (Distance Fade) | Reduce terrain draw distance with visibility | On/Off |
| Babylon Fog (Visual Atmosphere) | Visible fog over the scene | On/Off |
| Fog Intensity | Fog opacity multiplier | 0.5x-2x |
| Visibility Scale | Fog distance multiplier | 0.5x-2x |
| Show Precipitation (Rain/Snow) | Rain and snow from the METAR | On/Off |
| Droplets on the glass | Raindrops on the tower cab windows while it rains | On/Off |
| Precipitation Intensity | Multiplier for the number of drops and flakes | 0.5x-2x |
| Show Lightning (Thunderstorms) | Lightning flashes during storms | On/Off |

### Camera & Input Tab
| Setting | Description | Options |
|---------|-------------|---------|
| Mouse Sensitivity | Right-click drag rotation speed | 0.1-2 |
| Joystick Sensitivity | Virtual joystick movement speed (touch devices) | 1-10 |
| Camera Lag (Cinematic) | How slowly the orbit camera follows heading and altitude changes | 0-100% |
| Invert axes: Mouse, Touch, Arrow keys (each also for orbit mode) | Flip that input's rotation | Invert X, Invert Y |
| Invert Wheel Zoom | Flip scroll-wheel zoom direction | On/Off |
| Show Keyboard Shortcuts | Open the sheet of all keys and mouse controls | Button |

### Storage & Replay Tab
| Setting | Description | Options |
|---------|-------------|---------|
| Tile Cache (main view) | Terrain tiles cached in memory | 50-5000 tiles |
| Tile Cache (insets) | Terrain tiles cached per inset | Match Main/50/200 tiles |
| Clear Terrain Cache | Empty the terrain caches in memory and on disk | Button |
| Replay Buffer Duration | How far back replay can go | 1-60 min |
| Replay File | Export or import a recording; clear imported data | Buttons |

### Developer Tab
| Setting | Description | Options |
|---------|-------------|---------|
| Enable Interpolation Debug Logs | Log aircraft position calculations | On/Off |
| Enable Debug Coordinate Overlay | Show camera coordinates on screen | On/Off |
| Import Diagnostic | Load a diagnostic file of raw timeline data | `.tc3d-diag` file |

## Performance Tips

- Lower terrain quality for smoother performance on older hardware
- Disable 3D buildings if experiencing frame drops
- Reduce label visibility distance to show fewer labels
- The application uses Service Worker caching for tile persistence

## Troubleshooting

### Globe Not Loading
- Verify your Cesium Ion token is correct and has default permissions
- Check your internet connection

### No Aircraft Showing
- Ensure you've selected an airport
- Check the connection status in the top bar
- Verify VATSIM network is online

### Low Frame Rate
- Reduce terrain quality in settings
- Disable 3D buildings
- Close other GPU-intensive applications
- On touch devices: apply the suggested device optimization preset when prompted

### Remote Access Not Working
- Ensure the desktop app is running on your PC
- Verify both devices are on the same local network
- Check firewall settings aren't blocking port 8765
- Try accessing using your PC's IP address instead of hostname
- On Windows, run `ipconfig` to find your IPv4 address

## CI/CD

This project uses GitHub Actions for continuous integration and releases:

- **Build workflow**: Runs on every push and PR to `main` - builds the app and runs ESLint
- **Release workflow**: Triggered by version tags (e.g., `v0.0.6`) - creates GitHub releases with installers

To create a new release:
```bash
git tag v0.0.6
git push origin v0.0.6
```

## License

GPL-2.0 License - See [LICENSE](LICENSE) file for details.

## Acknowledgments

- [VATSIM](https://vatsim.net) - Virtual Air Traffic Simulation Network
- [Cesium](https://cesium.com) - 3D geospatial platform
- [mwgg/Airports](https://github.com/mwgg/Airports) - Airport database
- [Babylon.js](https://babylonjs.com) - 3D rendering engine
- [FlightGear](https://www.flightgear.org/) / [FGMEMBERS](https://github.com/FGMEMBERS) - Aircraft 3D model (via [Flightradar24](https://github.com/Flightradar24/fr24-3d-models))
