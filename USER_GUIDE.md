# TowerCab 3D User Guide

Welcome to TowerCab 3D, a real-time 3D tower visualization tool for VATSIM air traffic controllers. This guide covers all features and controls available in the application.

## Table of Contents

1. [Getting Started](#getting-started)
2. [Remote access](#remote-access)
3. [User Interface Overview](#user-interface-overview)
4. [Camera Controls](#camera-controls)
5. [Aircraft Following](#aircraft-following)
6. [Airport Selection](#airport-selection)
7. [Aircraft panel](#aircraft-panel)
8. [Search all VATSIM aircraft](#search-all-vatsim-aircraft)
9. [Bookmark System](#bookmark-system)
10. [Insets](#insets)
11. [Replay System](#replay-system)
12. [Measuring tool](#measuring-tool)
13. [Weather Effects](#weather-effects)
14. [Terrain Flattening](#terrain-flattening)
15. [Settings](#settings)
16. [MSFS Model Support](#msfs-model-support)
17. [Modding](#modding)
18. [Keyboard shortcuts Reference](#keyboard-shortcuts-reference)
19. [Troubleshooting](#troubleshooting)

---

## Getting Started

### First-Time Setup

1. **Launch the application** - Run `pnpm run dev` for development or use the installed application.

2. **Auto-Update Check** - The app automatically checks for updates on startup and every 4 hours. When an update is available, a notification bar appears with download progress and a restart prompt. You can also manually check for updates in Settings > General > Updates.

3. **Configure Cesium Ion Token**
   - Click the **Settings** button (gear icon) in the bottom-right corner
   - Enter your Cesium Ion token (get one free at [cesium.com/ion](https://cesium.com/ion))
   - The globe will load once a valid token is entered

4. **Select an Airport**
   - Click the airport button in the top-left corner
   - Search for an airport by ICAO code, IATA code, name, or city
   - Click an airport to fly there and start viewing traffic

### Understanding the Display

Once configured, you'll see:
- A 3D globe with satellite imagery and terrain (the map credits are in a strip at the bottom of the view and in Settings > About)
- Aircraft displayed as 3D models with callsign datablocks
- Aircraft physics emulation: pitch during climbs/descents, banking in turns, landing flare

### The Sky

- The sky follows the sun from day to night: blue at noon, deep orange and red toward the sun at sunset, and a pink to plum upper sky at dusk
- The sun is a soft-edged disc with a warm glow round it, drawn larger than the real sun; it is warm at the horizon and near white higher up
- Far hills and buildings fade into a haze in the colour of the low sky behind them: pale by day, orange toward a sunset, grey under heavy cloud
- The brightest stars, at their real places, come out one by one once the sun is more than 6 degrees below the horizon, and none show within 10 degrees of the horizon
- Under an overcast the sun, moon and stars are hidden, and no bright spot shows where the sun stands
- With Day and night light off, the sky is the day sky at every hour

---

## Remote access

TowerCab 3D can be accessed from any device on your local network through a web browser, allowing you to use iPads, tablets, or other PCs as remote viewing stations.

### How Remote Access Works

When the HTTP server is running (port 8765), it:
- Serves the complete TowerCab interface to web browsers
- Streams all aircraft data via WebSocket (VATSIM, vNAS, and RealTraffic)
- Provides all aircraft models and mods from your PC
- Shares global settings (Cesium Ion token, camera bookmarks, each airport's datablock position); your RealTraffic license key, vNAS sign-in and Google Maps key (unless Google is the imagery provider) are never sent to remote devices, and remote devices cannot change host-only settings such as the server options, file paths, imagery provider, traffic source or RealTraffic radius and parked limit
- Provides touch-optimized controls for mobile devices

Remote browsers receive all data from the host PC rather than polling sources directly. This means:
- Lower bandwidth usage on remote devices
- Consistent data across all connected devices
- Automatic vNAS real-time updates when the host has an active CRC session
- No configuration needed on remote devices

### Setting Up Remote Access

1. **Start the Server** on your main PC
   - Go to Settings > Connections > Remote access and click "Start server" (or tick "Start server with the app"); it listens on port 8765
   - The same section lists all available LAN IP addresses

2. **Find Your PC's IP Address**
   - **Easiest:** Check Settings > Connections > Remote access for all available addresses
   - **Windows:** Open Command Prompt and run `ipconfig`. Look for "IPv4 Address" under your network adapter (e.g., `192.168.1.100`)
   - **macOS/Linux:** Open Terminal and run `ifconfig` or `ip addr`. Look for your network interface's IP address

3. **Connect from Remote Device**
   - On your iPad, tablet, or another PC, open any modern web browser (Safari, Chrome, Edge, Firefox)
   - Navigate to `http://[your-pc-ip]:8765` (e.g., `http://192.168.1.100:8765`)
   - The TowerCab interface will load with all your settings and mods

By default only devices on your local network can connect, and only by your PC's IP address, its name (e.g. `http://DESKTOP-ABC:8765`) or `name.local`. To reach the PC over a VPN or the internet, turn on **Allow devices outside the local network** in Settings > Connections > Remote access. Anyone who can reach the port can then connect, so turn it on only on a network you trust.

### Touch Controls (iPad/Mobile)

Remote devices with touchscreens have specialized controls:

| Gesture | Action |
|---------|--------|
| **Single-finger drag** | Rotate camera (3D view) or pan map (top-down view) |
| **Two-finger pinch** | Zoom in/out |
| **Two-finger rotate** | Adjust heading/bearing |
| **Virtual joystick** | Move camera position (appears in bottom-left, equivalent to WASD keys) |
| **Tap aircraft datablock** | Follow that aircraft |

The round button at the right edge, above the controls bar, shows or hides the virtual joystick. The button beside it is the [binoculars](#binoculars).

**Virtual joystick sensitivity:** Adjust in Settings > Camera & input > Camera > Joystick sensitivity (range: 1-10, default: 5)

### Device Optimization

A new install starts with graphics settings chosen for the device: the desktop app and a desktop browser get full settings with 3D buildings on, iPads and other wide touch screens lighter ones with buildings on at reduced detail, and phones, Android tablets and low-end touch devices other than iPads the lightest, with buildings off.

A new install and a reset also set the replay length: 15 minutes in the desktop app and a desktop browser, 5 on an iPad or other wide touch screen, 3 on a phone.

In a browser on a touch device, you may also be offered a lighter preset, but only when using it would change something; a new iPad or phone already has them and sees no window. The window lists what it sets. **Use this preset** leaves **3D buildings** as you have it, and **Keep my settings** closes it. The desktop app never shows it.

**iPad or tablet preset** (every iPad, an iPad mini or a slow one included; phones, Android tablets and low-end touch devices other than iPads are offered the phone preset, with Low weather quality):
- Shadows off for smoother performance
- Lower MSAA anti-aliasing (2x instead of 4x)
- Smaller tile cache to conserve memory
- Lower weather quality (Medium)
- Building detail Reduced (phones too)
- Replay kept for 5 minutes (3 on phones)
- Optimized for 60 FPS on mobile devices

You can change these later in Settings, by hand on the [Scene](#scene-tab), [Weather](#weather-tab) and [Storage & replay](#storage--replay-tab) tabs, or all but the replay length at once with Graphics quality.

### URL Bookmarks (Direct Links)

You can create direct links to specific airports and camera bookmarks by adding query parameters to the URL:

| URL | Result |
|-----|--------|
| `/?airport=KJFK` | Opens JFK airport automatically |
| `/?airport=KJFK&bookmark=3` | Opens JFK and loads camera bookmark 3 |

The URL in your browser's address bar updates automatically as you switch airports or load bookmarks. Reloading the page brings back the airport and your view of it, whether you opened it by link or picked it from the menu. This means you can:

- **Save browser bookmarks** to jump directly to your favorite airports
- **Share links** with other remote users on your network
- **Set up multiple browser tabs** with different airports pre-loaded

Airport codes are case-insensitive (`kjfk` and `KJFK` both work). Invalid airport codes are silently ignored and the normal airport list is shown.

### Shared Settings

The following settings are synchronized across all connected devices (stored on the host PC):
- Cesium Ion token
- Camera bookmarks (100 slots per airport)
- Default views (the view you save for an airport)
- Orbit follow distance and angle
- Each airport's datablock position (a position set for a single aircraft is not shared or saved)
- Recent airports list
- Traffic filters and datablock settings (all but the datablock font size and Hide datablocks behind buildings); a remote browser shows these read-only

A device sends the host only what you changed, so a bookmark, default view or datablock position saved on one device stays when another open page saves something else. Every other open page shows it without a reload, and no camera moves; other shared settings show there after a reload. Lists, such as favorite and recent airports and switched-off mods, are saved whole, so of two pages that change the same list the later save wins.

The following settings remain local to each device (stored in browser):
- Your view of each airport: the camera and the insets. A device that has none starts at the airport's default view, and moving the camera on one device does not move it on another. Tabs of one browser share these views
- Graphics quality (terrain, shadows, MSAA)
- Display preferences (datablock font size, Hide datablocks behind buildings)
- Performance settings (tile cache, aircraft count and data radius)
- UI preferences (panel visibility, etc.)

### Connection Status Indicator

When using remote mode, you'll see a status indicator in the top bar showing connection health:

| Status | Meaning |
|--------|---------|
| **Live** (green) | Connected and receiving fresh data |
| **No data** (yellow) | Connected but data is stale (no updates received recently) |
| **Disconnected** (red) | WebSocket connection lost - will auto-reconnect |

A browser that hears nothing from the host for about 30 seconds, as can happen after the device slept or changed networks, drops the connection and connects again by itself.

The indicator uses source-aware thresholds: vNAS data is considered stale after 5 seconds, RealTraffic after 8 seconds, and VATSIM after 25 seconds.

### Limitations in Remote Mode

- **Connections tab:** The Cesium Ion token, Google Maps key, RealTraffic license key, vNAS connection, YAAT Local address and server controls are not shown. The other settings, the imagery provider included, are read-only, marked "Set on the host PC"
- **FSLTL Conversion:** Models are converted on the host PC, using its texture scale. A browser converts one model at a time and shares the host with the desktop app, so when the host is busy a model may appear a little later; the browser asks again by itself, up to 3 times
- **Converted models:** A browser uses the models already converted in the host's model cache folder, the default one included, if TowerCab 3D made them with its current conversion. Other files in that folder are never sent to it
- **MSFS Model List:** A browser gets the models of the sources that are enabled on the host and installed in its Community folder. While the host is still listing them (just after it starts, for example), the browser uses last session's models and asks again every 10 seconds, for up to 15 minutes; after that, reload the page to ask again. While the host cannot reach its Community folder, a browser gets only the models the host has already converted
- **Updates:** Update checks and downloads happen on the host PC only
- **General tab:** Updates, Import / export settings and Repair settings are not shown
- **Aircraft models tab:** Model sources, VMR files and Model cache are not shown, and the other MSFS model settings are read-only
- **Scene tab:** Graphics backend is read-only, marked "Set on the host PC"
- **Mods:** All mods must be installed on the host PC (remote browsers access them via HTTP)

### Firewall Configuration

If you can't connect from remote devices:
1. Ensure both devices are on the same local network (same Wi-Fi or wired network), and that the address you typed is your PC's IP address, its name or `name.local`; devices outside the local network need "Allow devices outside the local network" turned on
2. Check if your PC's firewall is blocking port 8765
3. **Windows Firewall:** Add an inbound rule allowing TCP port 8765
4. **macOS Firewall:** Go to System Preferences > Security & Privacy > Firewall > Firewall Options and ensure TowerCab is allowed
5. **Router Issues:** Some routers have client isolation enabled on guest networks - use the main network instead
- Weather effects: fog at visibility limits, cloud layers at ceilings
- A panel on the right showing nearby aircraft
- Status information in the top bar

---

## User Interface Overview

### Top Bar

| Element | Description |
|---------|-------------|
| **Airport Button** | Shows current airport ICAO. Click to change airports |
| **Zulu Time** | Current UTC time (updates every second) |
| **Aircraft Count** | Number of pilots currently online on VATSIM |
| **Compass** | Camera heading direction (N/NE/E/SE/S/SW/W/NW) |
| **Connection Status** | Green "Connected" or red "Disconnected" indicator |

### Controls Bar (Bottom)

The bottom bar has two modes, toggled by the button on the far left:

#### Main Controls Mode (default)

**Left Section:**
- **Mode Toggle**: Switch to replay controls
- **View Toggle** (T): Switches between 3D and top-down views
- **Defaults Dropdown**: Contains [Back to cab](#back-to-cab) (where Shift+Home goes into a tower cab), "Save as default" (saves current view) and "Go to default" (returns to saved view)
- **Look at RWY Dropdown**: Point camera at any runway threshold with calculated heading and pitch
- **Search aircraft**: Searches all VATSIM aircraft (Ctrl+K)
- **Camera Info**: Shows current HDG/PIT/FOV (3D), or HDG and AGL, the height above the ground (top-down)

**Center Section:**
- **Following Status**: Shows which aircraft you're following and hints

**Right Section:**
- **Measuring tool**: Activates distance measuring tool
- **Bookmarks** (Ctrl+B): Opens Bookmarks
- **Add inset**: Creates a new inset
- **Mods and Scenery**: Opens the [Mods and Scenery screen](#mods-and-scenery-screen)
- **Leave airport**: Leaves the airport, after asking you to confirm (shown while an airport is open)
- **Settings Button**: Opens or closes the [Settings](#settings) drawer

#### Replay Controls Mode

Switch to this mode to scrub through recorded traffic history:

**Left Section:**
- **Mode Toggle**: Switch back to main controls
- **Cab**: [Back to cab](#back-to-cab), where Shift+Home goes into a tower cab (only its icon shows in a narrower window)
- **Step Back**: Jump 15 seconds into the past
- **Play/Pause**: Start or pause playback
- **Step Forward**: Jump 15 seconds forward

**Center Section:**
- **Timeline Scrubber**: Drag to seek through the replay buffer
- **Time Display**: Shows relative time (e.g., "2m 30s ago") and UTC timestamp
- **Recorded**: Total recording time available

**Right Section:**
- **Speed Selector**: 0.5x, 1x, 2x, or 4x playback speed
- **LIVE Button**: Return to real-time data
- **Mods and Scenery**: Opens the [Mods and Scenery screen](#mods-and-scenery-screen)
- **Settings Button**: Opens or closes the [Settings](#settings) drawer

### Aircraft panel (Right Side)

The collapsible panel on the right shows:
- Nearby aircraft sorted by distance (default)
- Search/filter input
- Sort dropdown (Distance, Callsign, Altitude, Speed)
- Aircraft cards with callsign, type, altitude, speed, heading, distance, and route
- Target button to follow each aircraft

---

## Camera Controls

### View Modes

TowerCab 3D offers two primary view modes:

#### 3D Tower View (Default)
- Camera positioned at the control tower
- Full 360-degree rotation with pitch control
- Adjustable field of view for zoom effect
- WASD movement to reposition within the tower area

#### Top-Down View
- Overhead bird's-eye perspective
- Camera looks straight down at the airport
- Pan by dragging or using WASD
- Altitude adjustable for zoom level
- Press **T** to toggle between views

### Movement Controls

| Control | 3D View | Top-Down View |
|---------|---------|---------------|
| **W** | Move forward | Pan up |
| **S** | Move backward | Pan down |
| **A** | Strafe left | Pan left |
| **D** | Strafe right | Pan right |
| **Q** | Move down | - |
| **E** | Move up | - |
| **Shift + WASD** | Sprint (3x speed) | Fast pan |

### Rotation Controls

| Control | Action |
|---------|--------|
| **Arrow Left** | Rotate camera left (decrease heading) |
| **Arrow Right** | Rotate camera right (increase heading) |
| **Arrow Up** | Tilt camera up (increase pitch) |
| **Arrow Down** | Tilt camera down (decrease pitch) |
| **Right-click + Drag** | Freeform look-around |

### Zoom Controls

| Control | 3D View | Top-Down View |
|---------|---------|---------------|
| **Mouse Wheel Up** | Zoom in (decrease FOV) | Increase altitude |
| **Mouse Wheel Down** | Zoom out (increase FOV) | Decrease altitude |
| **+ or =** | Zoom in | Increase altitude |
| **-** | Zoom out | Decrease altitude |

### Binoculars

Press **B** for a quick, closer look, through the frame of a pair of binoculars. Hold the key and the zoom lasts until you let go; tap it and the zoom stays until you tap it again or press **Escape**. Either way you get back the view you had.

- **Where they look:** at the aircraft you are following, keeping it in the middle; with none followed, at the point under the mouse pointer (or the middle of the view when the pointer is not over it).
- **How strong:** 7x at first. The mouse wheel, **+** and **-**, or a pinch change it from 3x to 20x, and the last strength is remembered. If your view is already zoomed further than that, the binoculars start from there.
- **Looking around:** drag to move the aim, unless you are following an aircraft. The keys and joystick that move or turn the camera do nothing meanwhile, and one you are still holding afterwards works again once you let go of it.
- **Phones and tablets:** hold or tap the binocular button above the controls bar. It aims at the followed aircraft, or the middle of the view, and the **+** and **-** buttons by the joystick change the strength.
- **Insets:** the binoculars open in the active view, so click into an inset to use them there. An inset keeps its own change of strength only while it is open.

They also close when you switch views, view or follow modes, airports or the followed aircraft, load a bookmark, reset the view or go **Back to cab**, look at an aircraft or runway, open a dialog, the command line, Settings or the Mods screen, or leave the window. They do not open on the globe with nothing followed, or while you are repositioning a tower cab.

### Reset Controls

| Control | Action |
|---------|--------|
| **R** | Reset position offset only |
| **Shift+R** or **Home** | Go to your default view, like Home |
| **Shift+Home** | Go to the app default view, ignoring your saved view |

### Back to cab

**Back to cab**, the first item of the **Defaults** menu, goes where **Shift+Home** goes in 3D, when that is inside the airport's [scenery tower cab](#scenery-mods). It works from the top-down view too, and switches to 3D. In replay mode, the **Cab** button at the left of the replay controls does the same. It has no keyboard shortcut.

It stops following an aircraft, and looks the way the scenery's camera looks, with the app's usual tilt and zoom. Your saved view, your bookmarks and your top-down view stay as they are.

The menu item and the button show only while all of these hold:

- **Shift+Home** goes into a tower cab. With a [3D tower position of your own](#custom-tower-positions) beside the official scenery, it goes to your position instead, so there is no **Back to cab**.
- **3D buildings** is not **Off**.
- The main view is the active one, not an inset.
- The camera is not flying to the airport, and you are not repositioning a cab.

While the camera flies back after you stop following an aircraft, a matter of half a second, they are greyed out.

---

## Aircraft Following

TowerCab 3D provides two modes for following aircraft:

### Tower Mode

In Tower mode, the camera stays at the tower position and rotates to keep the selected aircraft in view.

**Features:**
- Camera remains at tower location
- Heading and pitch automatically track the aircraft
- Zoom adjusts the magnification (0.5x to 5.0x)
- Best for monitoring traffic patterns from tower perspective

**Controls while in Tower Mode:**
- **Mouse Wheel**: Adjust zoom level
- **+/-**: Adjust zoom level
- **Arrow Keys**: Breaks follow (returns to manual control)
- **Right-click Drag**: Breaks follow (returns to manual control)
- **Escape**: Stop following

### Orbit Mode

In Orbit mode, the camera circles around the aircraft, keeping it centered in view.

**Features:**
- Camera orbits the followed aircraft
- Adjustable distance (50-5000 meters)
- Adjustable orbit heading (view from any angle)
- Adjustable orbit pitch (view from above or below)
- Works globally without needing an airport selected

**Controls while in Orbit Mode:**
- **Mouse Wheel**: Adjust orbit distance
- **+/-**: Adjust orbit distance
- **Arrow Left/Right**: Adjust orbit heading (circle around)
- **Arrow Up/Down**: Adjust orbit pitch (view angle)
- **Escape**: Stop following

### Following an Aircraft

**Method 1: Click the Datablock**
- Click (or tap with one finger) any aircraft's callsign datablock, in the main view or an inset; an inset follows in its own view
- While you are measuring, or a datablock position is waiting for an aircraft, clicks on datablocks do not follow
- The followed aircraft's datablock is cyan on a dark blue box

**Method 2: Aircraft panel**
- Click the target icon on any aircraft in the right panel

**Method 3: Search all VATSIM aircraft**
- Press **Ctrl+K** to open the search
- Search for any aircraft on VATSIM
- Press Enter to follow the first result in Orbit mode

### Switching Follow Modes

- Press **O** to toggle between Tower and Orbit modes while following
- The mode indicator shows "Tower" or "Orbit" in the controls bar
- You can also click the mode button in the aircraft panel when following

---

## Airport Selection

### Opening the Airport List

Click the airport button in the top-left corner of the screen. This shows the current airport ICAO code, or "Select airport" if none is selected.

### Flying to an Airport

The camera flies to the airport you pick, from another airport or from the globe, and ends in your saved view of it.

- You can pick another airport while the camera is still flying: it flies on from where it is.
- Leaving the airport while still flying to it takes you out to the globe.
- If you switch between 3D and top-down during a flight, the change shows when you arrive.
- Turning the camera by mouse, touch or keys does nothing while it flies to an airport, or back after you stop following an aircraft, so your saved view stays as it is.
- If you look at an aircraft or runway during a flight to an airport, the camera turns to it after you arrive. Loading a bookmark, resetting the view, following an aircraft, changing the view mode or the active view, or turning or panning by hand after you arrive cancels that look.
- Loading a bookmark, [resetting the view](#reset-controls) or going [Back to cab](#back-to-cab) during a flight to an airport ends the flight and puts you in that view at once.
- If you start following an aircraft during a flight, ending the follow brings you back to your view of that airport.
- The airport in the page's address opens at once, without a flight, and so does the first airport a browser takes over from the host as the page loads.

### Tabbed Interface

The airport list uses a tabbed interface for easy navigation:

| Tab | Description |
|-----|-------------|
| **Favorites** | Airports you've starred for quick access (separate lists for VATSIM and RealTraffic modes) |
| **Recent** | Last 10 airports you've visited |
| **Popular** | Airports ranked by current VATSIM departures and arrivals |
| **vNAS** | Airports in your CRC session that support vNAS real-time updates |

### Adding Favorites

Click the star icon next to any airport to add it to your favorites. Favorites are saved separately for VATSIM and RealTraffic modes, so you can have different lists for virtual and real-world traffic.

### Searching for Airports

Type in the search box to find airports. The search supports multiple query types:
- **ICAO Code**: `KJFK`, `EGLL`, `RJTT`
- **IATA Code**: `JFK`, `LHR`, `HND`
- **Airport Name**: `John F Kennedy`, `Heathrow`
- **City Name**: `New York`, `London`, `Tokyo`

Results appear as you type, showing up to 50 matches. Press **Enter** to select the first result.

In the desktop app, airports with official TowerCab 3D scenery are marked **Scenery**.

### vNAS Integration

When using VATSIM with CRC (vNAS), the **vNAS** tab shows airports in your current session that can receive vNAS real-time updates. This reduces display delay from ~17 seconds (standard VATSIM) to ~1.5 seconds.

Aircraft at vNAS-enabled airports show a green indicator in the aircraft panel when receiving live updates.

An aircraft that leaves vNAS coverage eases onto its next VATSIM report instead of jumping to it, unless the report is too far off to close; then it is drawn at the report at once.

While you are in a vNAS session, on any server (Live, YAAT or Sweatbox), no RealTraffic aircraft, moving or parked, are requested or added, and those already on screen disappear after about 30 seconds. RealTraffic comes back when you leave the session, if it is your traffic source and you are signed in.

#### YAAT training servers

TowerCab can also join your CRC session on a [YAAT](https://github.com/leftos/yaat) training server. Pick the server in the vNAS **Environment** list before connecting:

- **YAAT1** — the public YAAT server. Sign in with VATSIM, as for Live.
- **YAAT Local** — a YAAT server running on your own machine in development mode. It appears in the list only while one answers at the **YAAT Local address** (Settings → Connections → vNAS real-time updates, default `http://localhost:5130`). It signs in with your VATSIM CID: TowerCab uses the CID of your saved VATSIM login, or asks for it once if you have none.

Connect CRC to the same YAAT server and start a session; TowerCab joins it the way it joins a vNAS session. YAAT sends all aircraft updates over its hub connection, so traffic keeps YAAT's own update rate.

#### Joining a YAAT room

On a YAAT server you can also join a room as its member, with no CRC session of your own. While neither a room nor a CRC session is open, the vNAS status reads "Waiting for a YAAT room or CRC...". If the last session ended because the room closed, the reason shows dimmed under the status while TowerCab waits for the next one. If the instructor removes you from the room, the status shows "Removed from the room by the instructor" and TowerCab disconnects.

When a room's session is joined the status reads "Joining room..." and then "Connected", with the room's airport marked as a room, for example "OAK · room". TowerCab moves to the room's airport, even if you had picked another one by hand, and subscribes to it.

Remote browsers do not follow the room, and RealTraffic remote browsers stay at their own airport. If the app has no tower view for the room's airport, TowerCab stays at your current airport and says so in the vNAS status and in a short message.

### Changing Airports

When you select a new airport:
1. The camera smoothly animates to the new location (5 seconds)
2. Your camera settings for that airport are restored (if previously saved)
3. The aircraft panel updates to show traffic near the new airport
4. Terrain flattening data loads for the runway/taxiway surfaces

---

## Aircraft panel

### Panel Header

The header shows:
- "Nearby aircraft" when not following, or "Near [CALLSIGN]" when following in Orbit mode
- Total count of aircraft in range
- Collapse/expand button (chevron icon)

### Filtering Aircraft

**Search Box:**
Use the search box to filter by:
- Callsign (e.g., `UAL`, `BAW123`)
- Aircraft type (e.g., `B738`, `A320`)
- Departure airport (e.g., `KJFK`)
- Arrival airport (e.g., `EGLL`)

**Quick Filters:**
| Filter | Description |
|--------|-------------|
| **Visible** | Show only aircraft visible through weather (not hidden by fog/clouds) |
| **Airport** | Show only aircraft departing from or arriving at the current airport |

### Sorting Aircraft

Click the sort dropdown to change order:
| Sort Option | Description |
|-------------|-------------|
| **Distance** | Closest aircraft first (default) |
| **Callsign** | Alphabetical by callsign |
| **Altitude** | Highest altitude first |
| **Speed** | Fastest groundspeed first |

### Aircraft Cards

Each aircraft card displays:
- **Callsign**: Airline code + flight number
- **Aircraft Type**: ICAO type designator
- **ALT**: Altitude in feet
- **GS**: Ground speed in knots
- **HDG**: Magnetic heading (0-360)
- **Distance**: Nautical miles from reference point
- **Bearing**: Direction from reference point
- **Route**: DEP → ARR if flight plan filed
- **Target Button**: Click to follow (filled = currently following)

### Following Status

When following an aircraft, the panel shows:
- Current followed aircraft callsign
- Mode toggle button (Tower/Orbit)
- Zoom or distance indicator
- Stop button with (Esc) hint

---

## Search all VATSIM aircraft

Press **Ctrl+K** (or **Cmd+K** on Mac) to open the search panel. While it is open, camera keys and other shortcuts wait.

### Searching

- Search across ALL pilots on the VATSIM network
- Search by callsign, aircraft type, or route
- Results update as you type
- Shows up to 20 matching aircraft

### Result Information

Each result shows:
- Callsign and aircraft type
- Route (departure → arrival)
- Altitude and ground speed
- Highlighted if you're already following

### Quick Follow

- Press **Enter** to follow the first result in Orbit mode
- Click any result to follow it
- Results that you're currently following are highlighted

---

## Bookmark System

Save and restore camera positions using the bookmark system. Each airport has 100 bookmark slots (numbered 00-99).

### Saving a Bookmark

1. Position your camera exactly as desired
2. Type `.NN.` where NN is a number from 00-99 (e.g., `.00.`, `.15.`)
3. Press **Enter**
4. A confirmation message appears briefly

**Example:** Type `.00.` and press Enter to save to slot 00.

### Saving a Named Bookmark (Optional)

You can optionally add a custom name when saving:

1. Type `.NN.NAME.` where NN is the slot number and NAME is your label (e.g., `.00.RWY 27 FINAL.`, `.15.TOWER VIEW.`)
2. Press **Enter**

**Example:** Type `.00.1L/1R FINAL.` and press Enter to save to slot 00 with name "1L/1R FINAL".

### Loading a Bookmark

1. Type `.NN` where NN is the slot number (e.g., `.00`, `.15`, `.99`)
2. Press **Enter**
3. Camera instantly moves to the saved position

**Example:** Type `.00` and press Enter to load slot 00.

### Quick Bookmark Recall

Press **Ctrl+0** through **Ctrl+9** to instantly load bookmarks 0-9 without typing.

### Bookmarks (Ctrl+B)

Press **Ctrl+B** to open Bookmarks:

**Features:**
- View all 100 bookmarks for the current airport
- See bookmark names and which slots are occupied
- Navigate with arrow keys
- Press **Enter** to load selected bookmark
- Press **R** to rename a bookmark
- Press **Del** to delete a bookmark
- Press **Escape** or click X to close

### What Gets Saved

Bookmarks store the complete camera state:
- Heading (rotation)
- Pitch (tilt angle)
- Field of view
- Position offset (X, Y, Z from tower)
- View mode (3D or top-down)

### Bookmark Tips

- Use meaningful slot numbers (e.g., runways: .27., .09.)
- Bookmarks are saved per-airport
- Bookmarks persist between sessions
- Press **Escape** to cancel bookmark input
- **Remote browsers:** The URL updates when you load a bookmark (e.g., `/?airport=KJFK&bookmark=3`), so you can use your browser's bookmark feature to save direct links to specific views. See [URL Bookmarks](#url-bookmarks-direct-links) for details.

---

## Insets

TowerCab 3D supports multiple simultaneous views through insets.

### Creating Insets

1. Click the **Add inset** button in the controls bar
2. A new inset window appears overlaid on the main view
3. Each inset has independent camera controls and follow modes

### Managing Insets

**Activating a View:**
- Click anywhere inside a view to activate it
- The active view has a cyan border
- Keyboard and mouse controls affect only the active view

**Moving and Resizing:**
- Drag the title bar to move an inset
- Drag any edge or corner to resize
- Minimum size is enforced for usability

**Closing Insets:**
- Click the × button in the top-right corner of an inset
- The main view cannot be closed

### Independent Camera Control

Each view maintains its own:
- Heading, pitch, and field of view
- Follow target and follow mode (Tower/Orbit)
- Top-down vs 3D view setting

### Performance Considerations

- Insets leave costly features such as shadows off by default, and take terrain detail and map tiles in memory from the main view (both can be lowered for insets: terrain in Settings > Scene, the map tiles in Settings > Storage & replay)
- Each inset keeps drawing while its camera is still, up to its frame rate setting, and shows the same time of day as the main view (Real time or your Fixed time)
- With three or more insets, if the main view cannot keep up, the insets take turns drawing, so each may update less often; they all draw every time again once there is room. This needs no setting, and a computer limited by its graphics card may not trigger it
- A warning appears at 3+ insets, severe warning at 6+
- Consider closing unused insets to improve frame rate

### View Layout Persistence

Each device saves its own view of each airport: the camera, and the insets with their positions and sizes. **Leave airport** closes the insets; when you return to an airport, your view is restored. An airport you opened and did not move or change saves no view, so it opens at its default view again.

---

## Replay System

TowerCab 3D continuously records VATSIM traffic data, allowing you to scrub back in time and review past events.

### How It Works

- Traffic snapshots are captured every 15 seconds automatically
- The replay buffer keeps 15 minutes of history by default (5 on an iPad, 3 on a phone); set 1 to 60 minutes with **Replay length** in Settings > Storage & replay
- Replaying the buffer reaches all of it, and each aircraft is where its reports put it at the time the live view showed. Where live had to guess ahead of the next report, the replay already has that report, so the two can differ a little
- Where the live view's delay suddenly fell, as after a change between VATSIM and vNAS, replaying the buffer makes it up at a second per second: an aircraft flies on faster instead of jumping, and is off the live view's place for that long (up to about 20 seconds), even where the live view itself jumped. Aircraft with ADS-B reports play as they were seen live
- An aircraft that left is there until it left, and one that arrived later is not there before. One first seen moving appears at its second report, as it does live
- Lowering **Replay length** shortens the replay bar at the next traffic update, and changing the traffic source empties the recording and returns to live
- The aircraft panel shows no display delay dot while you replay the buffer
- All aircraft within VATSIM's coverage are recorded, not just those near your current airport
- You can switch airports while viewing a replay to see traffic at a different location

### Using Replay Controls

1. Click the **mode toggle button** (far left of bottom bar) to switch to Replay mode
2. Use the playback controls:
   - **Step Back/Forward**: Jump 15 seconds at a time
   - **Play/Pause**: Start or pause automatic playback
   - **Timeline Scrubber**: Drag to seek to any point
   - **Speed Selector**: Choose 0.5x, 1x, 2x, or 4x speed
3. Click **LIVE** to return to real-time data. Traffic updates that arrived while you watched the replay are applied at once, and aircraft that have left in the meantime are removed. In your next replay and in saved files, an aircraft that left while you watched is absent for that time; one that never came back ends about 30 seconds after it was last heard

### Keyboard shortcuts (Replay mode)

| Key | Action |
|-----|--------|
| **Space** | Play/Pause |
| **Left Arrow** | Step backward 15 seconds |
| **Right Arrow** | Step forward 15 seconds |

### Export and Import Replays

In Settings > Storage & replay, under **Replay file**, you can:
- **Export replay**: Save the whole buffer, aircraft that have left included, to a JSON file (unavailable while nothing is recorded)
- **Import replay**: Load a replay or diagnostic file exported by TowerCab 3D; a file that cannot be used is explained in a red line under the buttons. Opening a file, over another one, over live traffic or over a replay, starts every aircraft afresh (gear, spoilers, flight phase and the like); labels stay where you put them
- **Close imported replay**: Return to live traffic after importing

The row also shows how many snapshots are recorded and about how much memory a full buffer uses with the aircraft present now.

A saved replay file covers at most the **Replay length** plus 2 minutes. A diagnostic file holds the last 5 minutes of each aircraft.

A saved replay file keeps the vNAS track of an aircraft that vNAS dropped within the time it covers (a diagnostic file, within the last 5 minutes), followed by VATSIM's later reports. Played back, the aircraft follows that track to the drop and then moves to the first VATSIM report.

An aircraft removed at the drop or after it is in these files too: it disappears where its track ends (a parked one stands until the drop) and reappears if it came back.

Replay mode shows these tracks without saving a file, and keeps them while the replay stays open.

### Tips

- The bar border turns orange when viewing historical data (not live)
- The mode toggle button pulses when you're not viewing live data
- Replays are filtered by your "Traffic data radius" setting
- Switching airports during replay shows traffic at the new location

---

## Measuring tool

The measuring tool allows you to measure distances on the terrain.

### Activating the Tool

1. Click the **Measuring tool** button in the controls bar, or press **M**
2. The cursor changes to indicate measuring mode
3. Click to place measurement points

While measuring mode is on, clicking a datablock does not follow the aircraft, in the main view or in insets.

### Taking Measurements

1. **First click**: Sets the starting point
2. **Move cursor**: See a live preview of the distance
3. **Second click**: Locks in the measurement line

### Multiple Measurements

- Continue clicking to add more measurement points
- Each pair of consecutive clicks creates a separate measurement
- All measurements remain visible on screen

### Removing Measurements

- **Right-click** on any measurement endpoint to remove that measurement
- Click the Measuring tool button again to exit measuring mode and clear all measurements

### Distance Display

- **Short distances**: Shown in meters and feet
- **Long distances**: Shown in kilometers and nautical miles
- Distance labels appear at the midpoint of each measurement line

---

## Weather Effects

TowerCab 3D displays real-time weather based on METAR reports.

### Weather Features

**Fog Effects:**
- Visibility-based fog that limits terrain draw distance
- Visual fog at the visibility boundary, drawn behind aircraft, buildings and terrain that are closer than the fog (not drawn in top-down view)
- Fog fades in as visibility drops from 10 to 8 statute miles, and eases over 6 seconds when the report changes (a new METAR, or a move of the interpolated weather); the Fog distance slider, the fog toggle and the top-down view apply at once
- By day the fog takes its colour from what the report says is in the air: fog, mist (BR), haze (HZ, and dust or sand: DU, SA, SS, DS) or smoke (FU, and volcanic ash: VA), with the neutral fog grey when it names none. With more than one, smoke wins over haze, haze over fog and fog over mist. Recent, vicinity and low drifting groups (REFG, VCFG, DRSA) do not count. Between stations, the nearest one's report decides
- With a low sun, the fog takes its colour from the haze: a soft dusty rose toward the sun, without a glow, and the haze's own colour away from it. Under an overcast or with a vertical visibility it takes none of this and only darkens from its day colour. With Cloud layers off it colours as under a clear sky, and switching clouds applies that at once
- Fog is as thick as the report says: near the ground, about 5% of the contrast is left at the reported visibility, so things beyond it are practically gone
- A report with a vertical visibility (`VV002`, or `VV///`) means the sky cannot be seen, and the fog then hides the open sky as well. Shallow or patchy fog (MIFG, BCFG) reported with a good visibility is not drawn
- Adjustable intensity and visibility scale
- A METAR reporting 9999, CAVOK or 10SM counts as 10 statute miles, so no fog is drawn

**Cloud Layers:**
- Clouds positioned at METAR-reported ceiling altitudes, hidden by anything closer to the camera
- With the Logarithmic depth buffer graphics setting off, no clouds or METAR fog are drawn, and only the globe's distance fog shows
- Clouds have billowing shapes, with torn edges at [Weather quality](#weather-settings) High and Medium; at Low the edges are smooth
- Clouds appear once their noise files have loaded; a failed download is tried again every 30 seconds
- Few (FEW), scattered (SCT), broken (BKN), and overcast (OVC) layers shown; a layer with a BKN or OVC layer above it gets no direct sun on top, with no bright streaks along the horizon. A CB or TCU counts a layer as above it only when that layer's base is at least halfway up the cloud, so one that rises through a deck stays sunlit
- Clouds take the light of the sky: the lit edge goes from cream to orange to rose to grey as the sun goes down, strongest toward the sun; the shadow side takes a sky colour (the fog's grey under heavy cover, with the fog's own colour in low visibility), and thin edges toward the sun glow
- The type of cloud follows the report. CB is drawn as tall storm clouds with flat anvils, TCU as towering cumulus. Otherwise BKN and OVC are stratus below 2,000 ft above the ground and stratocumulus from there; FEW and SCT are cumulus below 6,500 ft and flat patches from there
- A layer above can cut off the clouds under it, and a cut-off CB has no anvil. CB and TCU rise through a layer that is close above their base
- A layer hovering at one of these limits keeps its type instead of changing back and forth
- With weather interpolation, CB or TCU is drawn when the stations reporting it carry at least half the weight at that height, and the other stations' cloud there is drawn as a layer of its own
- Aircraft behind clouds may have hidden datablocks
- Drift with the reported wind (between stations, the interpolated one), easing to a new wind over about a minute; with no wind they come to a stop, after about 100 seconds. Gusts are left out
- A layer moves at the reported speed at ground level, rising evenly to twice that at 3,000 m above the ground and higher
- With variable wind the clouds keep the last known direction at the new speed, or stand still if none is known

**Rain and Snow:**
- Drawn for the rain or snow in the METAR; light, moderate and heavy reports differ in how much falls and, for rain, in drop size. Drizzle and hail draw as rain, ice pellets as snow
- Hidden by buildings, terrain and aircraft in front of them, and never inside the tower cab
- End at the top of the clouds they fall from: going up from the lowest cloud layer across gaps of at most 2,000 m, the highest top of the broken or overcast layers and CB or TCU reached. With none of these in reach, the highest top of any layer reached
- Thin out as the camera climbs through the upper part of that cloud (at most 300 m). With Cloud layers off, or no cloud reported, they have no upper limit. Raindrops on the cab windows are not affected
- Drift with the reported wind and gusts, build up and thin out over a few seconds, darken with the evening, and are lit by lightning
- [Weather quality](#weather-settings) sets how many drops and flakes are drawn: Medium draws 75% and Low 45% of what High draws, in any weather and at any Rain and snow density. A change of quality thins them out or builds them up over a few seconds
- Insets draw them too, fewer the smaller they are: on top of what Weather quality sets, an inset covering at least 50% of the main view's area draws all the drops and flakes, one covering at least 15% draws half, and a smaller one a quarter
- Not drawn in the top-down view

**Raindrops on the cab windows:**
- While the camera is in the tower cab, at any airport, rain (drizzle and hail included) leaves beads and running streaks on the windows, which bend the view and the falling rain behind them. Snow and ice pellets leave none
- They build up in 8 seconds and dry in 30 seconds after the rain, and fade out when you look steeply up or down. Another airport starts with dry glass
- Needs Rain and snow and Raindrops on the cab windows on, and [Weather quality](#weather-settings) at Medium or High
- Not drawn in insets or the top-down view

**Snow on the Ground:**
- At an airport, snow left by the last day's reports lies on the ground and on level roofs, in every view (the top-down one and insets too) and at every Weather quality. Aircraft, vehicles and the tower cab stay clean; runways and taxiways are covered like the grass
- Lakes and rivers stay free of snow, like the sea. Their shapes are downloaded the first time you visit an airport, and the PC running TowerCab 3D keeps them. Without internet on that first visit, or where there are none to download, snow may lie on them like on the ground
- The ground loads again once when the shapes arrive. Far off, very small lakes and narrow rivers may look broken up
- Needs Rain and snow on, and is not drawn with the Logarithmic depth buffer graphics setting off

**Drifting and Blowing Snow:**
- When the report names drifting snow (DRSN), soft patches of snow stream low over the ground with the wind and fade out between 3 and 6 km. There is none on open water
- With blowing snow (BLSN) the air over the ground is white up to about 8 m and aircraft standing in it are partly hidden. It lies over water too, as an even veil, and where fog is drawn the low sky is pale
- Both follow the reported wind and its gusts. Roofs stay clear of the streaming snow, though the white air of blowing snow reaches over low ones, and the tower cab stays clean. Blowing or drifting snow only in the vicinity (VCBLSN) does not count. Between stations, the nearest one's report decides
- Shown in every view (the top-down one and insets too) and at every Weather quality. Needs Rain and snow on, and is not drawn with the Logarithmic depth buffer graphics setting off

**Wet Ground:**
- In rain (drizzle and hail included) the ground gets darker, with a sheen of the sky, puddles, and mirrored buildings, aircraft and lit windows; the effect follows the light of the hour. Falling snow and ice pellets do not wet it
- At an airport, long or heavy rain, as the last day's reports tell it, grows the puddles into larger, shinier pools, over at most about half of the level ground. They fade as the ground dries and are gone once it is dry. With nearest-station or interpolated weather the puddles do not grow
- While rain, drizzle or hail falls, the sheen has the fog's colour. Once it stops, wet ground seen at a low angle takes on part of the clear sky's colour under a few clouds or none, less of it as the clouds gather, and none under a broken, overcast or obscured sky
- Raindrops splash on the wet ground only close to the camera: the splashes fade from 15 m away and end at 25 m, so a camera high above the ground, as in a tall tower cab, shows none. Drizzle and hail make no splashes
- Heavy rain soaks dry ground in 1 minute, and soaked ground is dry 10 minutes after the rain stops. At an airport where it already rains, or where the reports still have the ground wet from earlier rain or melting snow, it is wet at once
- Reflections show only what is on screen, and the tower cab stays dry
- Needs Rain and snow on and [Weather quality](#weather-settings) at Medium or High
- Not drawn in insets or the top-down view, or with the Logarithmic depth buffer graphics setting off

**Lightning:**
- In a thunderstorm a flash comes every 4 to 12 seconds, lighting the cloud from inside and briefly lighting terrain, buildings and aircraft from its direction; the tower cab stays unlit
- With CB clouds drawn, a flash strikes inside one of them when a large enough one stands 2 to 20 km away, within 30 degrees of the flash's direction
- With no broken or overcast layer drawn, the flash lights the ground and adds a soft glow low in the sky
- After switching airports, flashes wait for the new airport's weather; after a camera jump they wait for the next weather update, at most 5 minutes
- Insets flash at the same moment as the main view, on their clouds, rain and snow too, and keep flashing while the main view is top-down
- Not drawn in a top-down view or with the Logarithmic depth buffer graphics setting off. With Lightning or weather effects off, nothing flashes in any view

### Weather-Based Visibility

When weather effects are enabled:
- Aircraft hidden by the drawn fog have hidden datablocks, and leave the aircraft panel list while its "Visible" filter is on. This follows the fog as drawn at that moment and the distance from the camera, not the reported visibility alone
  - At 10 statute miles or more, no datablock is hidden by distance. Below that, datablocks go as the fog eases in; at 9 statute miles the limit is about 18 statute miles at a Fog distance of 1x
  - Nothing is hidden by distance in the top-down view, with Visible fog off, or with the Logarithmic depth buffer graphics setting off. Each inset uses its own fog
- Aircraft above broken or overcast cloud layers have hidden datablocks
- Followed aircraft are always visible regardless of weather
- Use the "Visible" filter in the aircraft panel to show only weather-visible aircraft

### Weather Settings

Weather is set on the [Weather tab](#weather-tab) of Settings.

### Automatic Weather Updates

- Weather updates every 5 minutes from Aviation Weather API
- When orbit-following without an airport, weather is based on camera position
- Weather station is automatically selected based on nearest METAR

---

## Terrain Flattening

TowerCab 3D automatically flattens airport surfaces to eliminate terrain bumps that cause unrealistic aircraft movement.

### How It Works

With **Flattened airport runways** on, the app:
- Flattens runways to their proper elevations
- Smooths taxiways and apron areas
- Creates natural transitions at surface edges
- Preserves realistic runway slopes (aircraft pitch appropriately on sloped runways)

### Coverage

Terrain flattening data is available for airports worldwide:
- **Runways**: Positions and elevations from the OurAirports database. A US runway it places off the pavement takes the FAA's positions from a table shipped with the app. A runway end it gives no elevation takes one from a table shipped with the app (FAA, USGS and Copernicus data), in the desktop app and remote browsers alike. Failing both, it takes the other end's, then the airport's field elevation. A runway with none of these is not flattened
- **Taxiways/Aprons**: Polygon data from the X-Plane Scenery Gateway airports shipped with X-Plane 12

### Settings

| Setting | Description | Default |
|---------|-------------|---------|
| Flattened airport runways | Master toggle for the feature | On |
| Runway edge blend distance | Width of transition zone between flat and natural terrain | 50m |

Access these settings in **Settings > Scene > Terrain**.

### Tips

- If aircraft appear to "float" at an airport, the terrain data may not be available for that location
- Increase blend distance (up to 100m) for smoother transitions at the cost of flattening more surrounding area
- Decrease blend distance (minimum 25m) for more precise runway boundaries

---

## Settings

Click the gear icon in the bottom-right corner to open or close the settings. They are a drawer at the right edge of the window, and the scene beside it stays live.

The column of icons on its left switches between the categories (tabs) described below. The drawer opens on Connections. A dot on a category's icon means it holds a changed setting. On General, Connections, Traffic & datablocks, Aircraft models, Scene, Weather, Camera & input, Storage & replay and Developer, a changed setting gets a button that resets it, and a setting that depends on another stays in view, disabled, with the reason.

- **Section links:** on a page with more than two sections, links under the page's name jump to each one.
- **Search:** type in **Search settings** to search every setting and panel on every category. Each word typed has to match; case and accents do not matter. Results can be changed where they are, and are grouped under a **Category / Section** link that opens that page and highlights the first row of the group. Advanced matches are listed last.
- **Show advanced:** off by default and kept per device. While it is off, a page leaves out its advanced settings, and **Show {n} advanced settings here** at its end turns the switch on. A changed advanced setting is always shown, and opening an advanced search result turns the switch on.
- **Changed:** **Changed {n}** counts and shows every setting that differs from its default (or from the chosen Graphics quality level), with **Reset section** for each group. Press it again, or pick a category, to go back.
- **Tags:** **All devices** (changing it changes it everywhere), **This device**, **Set on the host PC** (in a remote browser, where shared settings are read-only), **Advanced** and **Needs restart**. A section title names whose settings it holds, and a row that differs has its own tag.
- **Restart:** after you change a setting marked **Needs restart** (only Graphics backend), the drawer's header shows **1 change waits for a restart. Restart now**, and the row says **Takes effect after a restart.** with its own **Restart now**. Set it back to the value the app started with and it stops waiting.

  **Restart now** saves your settings, signs out of RealTraffic if connected, and restarts the app. If that fails, "Could not restart the app" is shown.

- **Width:** drag the drawer's left edge, or focus the edge and press the Left or Right arrow key. Each device keeps its own width, from 340 px up to 62% of the window. In a window 640 px wide or less, the drawer fills the whole window, and hides what is behind it, including the measuring tool, the tower positioning panel and the shortcuts tip.
- **Keyboard:** Ctrl+, (Cmd+, on Mac) opens the drawer and focuses the icon column, or the search field while search results or the changed settings are shown. Camera keys work while the drawer is open, except while the focus is in it; click the scene to give them back.
- **Escape:** with the focus in the drawer, Escape closes it, except that in a filled search field it first clears the field. Otherwise it first cancels a datablock position, a half-made measurement or the tower positioning wizard if one is pending, and else closes the drawer, together with any open menu or popover; an open aircraft search takes the first Escape alone.

  Closing the drawer this way does not stop following an aircraft. An inset's name field and the map credits' lightbox keep Escape for themselves while they have the focus, and holding the key down acts once.
- **Around it:** the aircraft panel, map credits, zoom readout and touch buttons move left to stay beside the drawer, and move back when it closes. Menus opened from the top and bottom bars appear over it.

### General Tab

| Setting | Description | Default |
|---------|-------------|---------|
| **Aircraft panel** | Toggle the aircraft list | On |
| **Aircraft panel side** | Screen edge the aircraft panel anchors to: Left or Right | Right |
| **Aircraft panel position** | **Reset position** returns a dragged panel to the top of its dock side | - |
| **Pin runway panel** | Keeps the runway selection panel open after you pick a runway; the same setting as the pin on that panel | Off |
| **Auto-switch to nearest airport** | Switch to the nearest airport as you move the camera, though not during a flight | Off |
| **Updates** | **Check for updates**, with the current version | - |
| **Import / export settings** | Save your settings to a file or load them from one (also brings settings over from the Electron version); the result shows as a line under the buttons; see [Import and Export settings](#import-and-export-settings) | - |
| **Repair settings** | Re-checks for settings that went missing after an upgrade | - |

In a remote browser, Updates, Import / export settings and Repair settings are hidden.

#### Import and Export settings

Both windows show a tree with a tick box for each part: the settings by category and section as in the drawer, **Views and panels** (METAR overlay, aircraft panel size, followed-aircraft pinning, answered prompts, default, recent and favorite airports, imagery provider; Google Maps is taken only where a Google key is set), and each airport's saved views.

An export holds what you tick, including the settings for all devices. It never holds keys or tokens, the server settings, the YAAT Local address or Graphics backend, and it does not hold the model folders, VMR files, model cache or your answers to the scenery prompts.

An import reads files from this and earlier versions, changes only what you tick and the file holds, and keeps every ticked airport. For bookmarks, **Merge** adds the file's to yours and **Replace** puts them in place of yours.

Values that are not valid are left out, and the result says how many. If the file uses RealTraffic and you have no license key here, the traffic source is left as it is. A result that reports anything left out stays open until you close it.

### Connections Tab

The rail labels this tab **Connect** on a touch screen.

| Setting | Description | Default |
|---------|-------------|---------|
| **Cesium Ion token** (Cesium Ion) | Token for terrain/imagery (required) | - |
| **Imagery provider** | Cesium Ion (Bing Maps) or Google Maps | Cesium Ion |
| **Google Maps API key** | Required for Google Maps imagery; usable only while Google Maps is the provider | - |
| **Hue shift, Saturation, Brightness, Contrast** | Colors of the current provider's imagery; each provider keeps its own | 0°, 100%, 100%, 100% |
| **Traffic source** | VATSIM or RealTraffic. Changing or resetting it also switches the traffic | VATSIM |
| **RealTraffic license key** | Required for RealTraffic data; **Connect** saves it and signs in | - |
| **RealTraffic radius** | RealTraffic only: how far from the tower aircraft are fetched | 100 nm |
| **Max parked aircraft** | RealTraffic only: parked aircraft to include (0 = none) | 50 |
| **vNAS connection** | Connect to and disconnect from vNAS or a YAAT server (VATSIM only) | - |
| **YAAT Local address** | Where a local YAAT dev server is looked for (VATSIM only); an advanced setting of this device alone | `http://localhost:5130` |
| **Remote server** | **Start server** and **Stop server**, with the server's addresses while it runs | Stopped |
| **Server port** | 1024 to 65535, saved with **Save** or by **Start server**; locked while the server runs | 8765 |
| **Start server with the app** | Starts the server when the app opens | Off |
| **Minimize to tray when closing** | Keeps a running server going when you close the window | On |
| **Allow devices outside the local network** | Let VPN or internet devices connect to the HTTP server | Off |

**When RealTraffic fails.** A request for aircraft that fails does not stop the traffic: the app goes on asking. If it cannot reach RealTraffic to sign in, or RealTraffic answers with a server fault, it says why and keeps trying, waiting 10 seconds at first and up to 2 minutes; **Disconnect** stops the tries.

A sign-in that RealTraffic refuses stops at once. If RealTraffic may still hold your previous session (it ended one, or an answer to a sign-in was lost), the app first tries 3 times, a minute apart. When RealTraffic ends a session, the app signs in again by itself.

RealTraffic aircraft are loaded only while an airport is open, or while you follow an aircraft in orbit after leaving its airport.

The Cesium Ion token, Google Maps key and RealTraffic license key show as dots, with **Show** and **Hide** buttons. They have no reset button and never count as changed. If something cannot be saved, a "Could not save ..." line says so, and you can try again.

**Getting a Cesium Ion token:**
1. Create a free account at [cesium.com/ion](https://cesium.com/ion)
2. Go to Access Tokens
3. Create a new token with default permissions
4. Paste the token in the settings field

The credits for the terrain and imagery it unlocks are in the strip at the bottom of the main view and in Settings > About.

**Google Maps imagery** (optional, with your own API key under **Imagery provider** on this tab): if Google refuses the key or cannot be reached, Bing imagery is shown instead and the main view says so for 8 seconds, once per key. If Bing cannot be loaded either, the imagery already on screen stays and the message says no other imagery is available.

### Traffic & datablocks Tab

| Setting | Description | Default |
|---------|-------------|---------|
| **Traffic range** | How far datablocks appear, including for aircraft too small on screen to draw as models; weather, Traffic data radius and Max aircraft count can also limit them | 30 nm |
| **Ground traffic** | Display aircraft on ground | On |
| **Airborne traffic** | Display flying aircraft | On |
| **Max aircraft count** | Limit on aircraft shown, datablocks and models alike; the closest to the camera are picked, and the followed aircraft is always among them | 200 |
| **Traffic data radius** | How far from your airport aircraft are processed and drawn; the whole traffic feed is still received, and followed aircraft stay drawn beyond it | 100 nm |
| **Datablock content** | Datablock detail level | Full |
| **Datablock font size** | Size of datablock text | 12 px |
| **Leader line length** | Distance from aircraft to datablock, 5 to 50 px (less on a narrow window) | 20 px |
| **Default datablock position** | Default datablock position (numpad-style) | 7 (top-left) |
| **Auto-Rearrange Datablocks** | Prevent datablock overlaps | On |
| **Hide datablocks behind buildings** | Hide the datablocks of aircraft that buildings or terrain block from view | On |
| **Ground datablocks** | Filter datablocks for ground aircraft; needs Ground traffic | All |

In a remote browser, the settings that all devices share are shown read-only, marked "Set on the host PC". Datablock font size, Hide datablocks behind buildings, Max aircraft count and Traffic data radius are each device's own and can be changed there.

**Datablock content:**
- **Full**: Shows callsign, aircraft type, altitude, and speed
- **Airline Codes Only**: Shows only the airline ICAO code (e.g., "UAL" instead of "UAL123")
- **None**: Hides datablocks entirely, showing only aircraft models

**Ground datablock modes:**
- **All**: Show datablocks for all ground aircraft
- **Moving Only**: Show datablocks only for aircraft above a speed threshold (Minimum speed for datablocks)
- **Active Only**: Show datablocks only for aircraft above 5 knots
- **None**: Hide all ground aircraft datablocks (models still visible)

**Hide datablocks behind buildings:**
- In 3D views, insets included, an aircraft hidden by buildings, scenery or terrain loses its datablock and leader line after half a second, and gets them back as soon as it is seen. One that comes into view already hidden shows no datablock
- The followed aircraft keeps its datablock
- The tower cab, the airport's scenery tower, other aircraft and anything within 40 m of the camera never hide one
- The top-down view shows every datablock, and the aircraft panel list is not changed
- Nothing is hidden with the Logarithmic depth buffer graphics setting off

### Aircraft models Tab

**Look and motion:**

| Setting | Description | Default |
|---------|-------------|---------|
| **FSLTL model brightness** | Brightness of imported FSLTL models; 100% keeps the livery colors | 100% |
| **Built-in model brightness** | Brightness of the built-in (FR24) models | 170% |
| **Built-in model tint** | Color tint for the built-in models | Light blue |
| **Aircraft pitch and roll** | Tilts aircraft based on climb, descent and turn rate | On |
| **Pitch and roll strength** | Strength of pitch/roll; needs Aircraft pitch and roll | 100% |
| **Aircraft outlines** | Black outlines on built-in models (high GPU cost): On, Main view (not in insets) or Off | Off |
| **Pushback tugs** | Draws a tug at the nose of airliners being pushed back. Needs vNAS or RealTraffic data | On |

**MSFS aircraft models:**

| Setting | Description | Default |
|---------|-------------|---------|
| **Model sources** | The MSFS Community folder, and FSLTL and AIG, each with a switch, in priority order | Both on, FSLTL first |
| **VMR files** | Imported model matching rules, in priority order | None |
| **Texture quality** | Resolution for converted textures | 1K |
| **Cache size limit** | Max disk space for the converted models in the model cache folder, the default one or your own | 5 GB |
| **Skip generic VMR matches** | Ignores rules that map to generic white models, so an airline-liveried model is found and scaled instead | Off |
| **Model cache** | The **Model cache folder**, how many converted models it holds and their size, and **Clear cache** | App data folder |

In a remote browser, Model sources, VMR files and Model cache are hidden, and Texture quality, Cache size limit and Skip generic VMR matches are read-only, marked "Set on the host PC".

See the [MSFS Model Support](#msfs-model-support) section for details on using FSLTL and AIG models.

### Scene Tab

The tab has the sections Picture quality, Buildings, Terrain, Lighting & atmosphere and Shadows. A setting that depends on another stays in view, disabled, with the reason: "Needs 3D buildings set to All", "Needs Flattened airport runways", "Needs Time of day set to Fixed time", "Needs Day and night light" or "Needs Shadows".

**Graphics quality**, five buttons at the top of the tab (Low, Medium, High, Ultra and Custom), sets the graphics settings all at once. It has no reset button.

| Level | For |
|-------|-----|
| **Low** | Phones and slow computers: no 3D buildings or shadows |
| **Medium** | Tablets and laptops: simpler 3D buildings, no shadows |
| **High** | The standard look: detailed 3D buildings and shadows |
| **Ultra** | A strong graphics card: sharper ground, more houses and smoother edges |

It reads **Custom** as soon as a setting that a level sets is changed by hand. Picking a level over a Custom mix keeps that mix, and picking **Custom** brings it back; Custom is dimmed while there is none to bring back. A reset forgets it, and settings export leaves it out.

A level sets **3D buildings** (Off at Low, All at the others) and turns aircraft outlines and HDR off. It does not set the maximum frame rate, the replay length, **Buildings in insets** or **Tower cab from outside**. No level sets **Tower cab only**, so choosing it reads as Custom.

| Setting | Description | Default |
|---------|-------------|---------|
| **Max framerate** | Limit rendering framerate | 60 |
| **Edge smoothing (MSAA)** | Anti-aliasing quality | 4x (iPad 2x, phone 1x) |
| **Graphics backend** | GPU API of the desktop app; a change takes effect after a restart, which **Restart now** does. A remote browser shows it read-only, marked "Set on the host PC" | Direct3D 11 |
| **Terrain quality** | Level of terrain detail, picked from a list | High (iPad Medium, phone Low) |
| **Flattened airport runways** | Flatten runways/taxiways for smooth ground movement | On |
| **Runway edge blend distance** | Transition zone at surface edges | 50m |
| **3D buildings** | **All**: OpenStreetMap building models and the models of [scenery mods](#scenery-mods). **Tower cab only**: just the airport scenery's tower and tower cab, in the main view alone. **Off**: neither | All (phone Off) |
| **Buildings in insets** | Draws the buildings in inset windows too; needs 3D buildings set to All | Off |
| **Tower cab from outside** | Shows the inside of the [scenery tower cab](#scenery-mods) through its windows when you look at the tower from outside; needs 3D buildings set to All or Tower cab only | Off |
| **Building distance** | LOD for 3D buildings | Low |
| **Building detail** | With 3D buildings at All: Full, or Reduced (distant walls draw without windows in daylight, which is faster; nights look the same) | Full; Reduced in a browser on a touch device (iPad, tablet, phone) |
| **Time of day** | Real-time or fixed local hour | Real |
| **Night brightness** | How bright the ground, buildings, scenery and aircraft stay at night, 8% to 30%; lower is darker. Needs Day and night light | 16% |
| **Shadows** | Aircraft and buildings cast shadows on the ground. They soften as the sun sinks and as clouds come: there are none below the horizon or under an overcast | On (iPad and phone Off) |
| **Building shadows** | Buildings and airport scenery cast shadows on the ground; when off, only aircraft do. Their outer walls take no shadows, and the top-down view shows aircraft shadows only | On (Low and Medium levels Off) |

In the Default column here and on the Weather and Storage & replay tabs, "iPad" means iPads and other wide touch screens in a browser, and "phone" means phones, Android tablets and low-end touch devices other than iPads.

**Terrain quality Levels:**
1. **Low**: Fastest loading, minimal detail
2. **Medium**: Balanced performance
3. **High**: Good detail (default on desktop)
4. **Very high**: Detailed terrain
5. **Ultra**: Maximum detail (may impact performance)

**Terrain quality in insets:** it has a Main view and an Insets column, and a change applies at once. Same as main view, the default, uses the main view's value.

- **Terrain quality**: Low and Medium give insets a fixed, coarser terrain that loads faster.
**Time of day Options:**
- **Real time**: Uses current UTC time for sun position
- **Fixed time**: Set a specific local hour (0-24) at the tower location

**Day and night:** With Day and night light on, the ground, 3D buildings, scenery, aircraft and the tower cab darken together as the sun goes down, to about 17% of daylight at the default **Night brightness** of 16%, which sets how far they go (the cab goes to about 7% at every value).

Cloud cover in the weather report darkens all of these too, unless weather effects or cloud layers are switched off. After sunset, roofs, walls, scenery and the cab take the ground's bluish colour. The sky, haze, clouds, fog and rain do not follow the slider.

Clouds, METAR fog, rain, snow and wet ground follow the hour too; under cloud cover, clouds and fog get darker from dusk on, and by day cover does not change their light. With Day and night light off everything keeps its daylight look, and scenery lamps do not glow.

**Water:** With Day and night light on, the sea, lakes and rivers mirror some of the sky when the sun is low, most toward the horizon and at full strength once the sun is 5 degrees up or lower, except in the top-down view; clouds make the reflection darker and greyer.

**3D buildings at night:** With Day and night light on, the sun does not light 3D buildings while it is at or below the horizon, and its direct light fades in over about the first 3 degrees above it. After dusk the sky light on them turns a bluish grey, like the ground, and they reflect little of it. Lit windows still glow.

How many windows are lit follows the airport's local time (the slider's hour while Fixed time is on). Terminals show long, evenly toned stretches of lit floor with dark stretches between them, about 60% lit at every hour and the lowest floor always lit; bridges and the skybridges mapped as bridges are about 85% lit, and offices light whole floors in one tone.

### Weather Tab

A setting that depends on another stays in view, disabled, with the reason: "Needs Weather effects", "Needs Visible fog" or "Needs Rain and snow".

**Airport weather**

| Setting | Description | Default |
|---------|-------------|---------|
| **Weather effects** | Fetches real weather data for the current airport; the settings below depend on it | On |
| **Blend nearby stations** | Blends the 3 nearest METAR stations by camera position while no airport is selected; when more than one is blended, a line lists them with their weights | On |
| **Weather quality** | Cloud, fog, rain and snow detail: Low, Medium or High. Lower draws clouds nearer and coarser and fewer drops and flakes for a faster frame; smaller inset windows use a lower quality. Low also leaves cloud edges smooth, the ground dry in rain and the cab glass clear. Graphics quality on the Scene tab sets it too | High in the desktop app; in a browser, High without touch, Medium on iPads, Low on phones |

**Clouds**

| Setting | Description | Default |
|---------|-------------|---------|
| **Cloud layers** | Cloud layers at METAR ceilings | On |

**Fog**

| Setting | Description | Default |
|---------|-------------|---------|
| **Far ground fade** | Reduces terrain and imagery draw distance with visibility | On |
| **Visible fog** | Visible fog over aircraft, buildings and terrain; hides the datablocks of aircraft lost in it | On |
| **Fog intensity** | How opaque the fog is (0.5x-2x); needs Visible fog | 1x |
| **Fog distance** | Multiplier for fog distance (0.5x-2x; 2x = see twice as far as METAR); needs Visible fog | 1x |

**Rain, snow and storms**

| Setting | Description | Default |
|---------|-------------|---------|
| **Rain and snow** | Rain and snow from the METAR, snow lying on the ground, drifting and blowing snow, and wet ground and droplets on the cab glass in rain | On |
| **Raindrops on the cab windows** | Raindrops on the tower cab windows while it rains; not at Low Weather quality, and needs Rain and snow. Kept per browser | On |
| **Rain and snow density** | Multiplier for the number of drops and flakes (0.5x-2x); needs Rain and snow | 1x |
| **Lightning** | Lightning flashes during storms | On |

**Current report** shows the airport's flight category, visibility and cloud layers.

### Camera & input Tab

**Camera**

| Setting | Description | Default |
|---------|-------------|---------|
| **Mouse sensitivity** | Right-click drag rotation speed (0.1-2) | 1 |
| **Joystick sensitivity** | Virtual joystick speed on touch devices (1-10) | 5 |
| **Orbit camera lag** | How slowly the orbit camera follows the aircraft's heading and altitude changes; higher feels like a chase camera | 50% |

**Invert axes**: each row but the last has a **Left-right** and an **Up-down** switch.

| Setting | Description | Default |
|---------|-------------|---------|
| **Mouse** | Mouse drag rotation | Off |
| **Mouse, orbit mode** | Mouse drag rotation while orbiting an aircraft | Off |
| **Touch** | Single-finger drag on touch devices | Off |
| **Touch, orbit mode** | Single-finger drag while orbiting an aircraft | Off |
| **Arrow keys** | Arrow-key heading and pitch | Off |
| **Arrow keys, orbit mode** | Arrow keys while orbiting an aircraft | Off |
| **Invert wheel zoom** | Scroll-wheel zoom direction | Off |

**Keyboard**: **Show keyboard shortcuts** opens the sheet of all keys and mouse controls, the same one `?` opens.

### Storage & replay Tab

**Storage**

| Setting | Description | Default |
|---------|-------------|---------|
| **Map tiles in memory** | Terrain and imagery tiles kept in memory, with a Main view and an Insets column; Graphics quality on the Scene tab sets it too | 2000 tiles (iPad 500, phone 200); insets Same as main view |
| **Clear terrain cache** | **Clear cache** empties the terrain tile caches in memory and on disk; use it after changing Flattened airport runways or if terrain looks corrupted | - |

The main view takes 50 to 5000 tiles. Insets take Same as main view, 50 tiles or 200 tiles; a change applies at once. An inset drops tiles beyond its size, while the main view keeps up to ten times its size before dropping any.

**Replay**

| Setting | Description | Default |
|---------|-------------|---------|
| **Replay length** | How far back you can scrub (1-60 min) | 15 min (iPad 5, phone 3) |
| **Replay file** | Export the recording, or import a saved one; see [Export and Import Replays](#export-and-import-replays) | - |

**Performance Tips:**
- Lower terrain quality for smoother performance on older hardware
- Disable 3D buildings if experiencing frame drops
- Reduce Traffic range to show fewer datablocks
- Close unused insets
- Turn off Building shadows for better performance

### Developer Tab

| Setting | Description | Default |
|---------|-------------|---------|
| **Interpolation logs** | Log interpolation data for the followed aircraft to the browser console | Off |
| **Coordinate overlay** | Show camera coordinates; click to copy terrain coordinates | Off |
| **Import diagnostic file** | Load a `.tc3d-diag` file of raw timeline data (a file that cannot be used is explained in a red line under the button); while it is shown, **Close diagnostic file** returns to live traffic | - |

### About Tab

The last icon in the column. It shows the app version, on the desktop and in remote browsers alike.

Then comes **Map data**: the Cesium ion logo, "© OpenStreetMap contributors", the licence line for the building types, lakes and rivers near airports, the Copernicus DEM notice for runway heights, the X-Plane (GNU GPL) line for taxiways and aprons, and any source credits that come with the building-type data (plain text).

After those comes every credit Cesium collected for the terrain and imagery in use when the tab opened (for the default imagery and terrain, Microsoft/Bing, Maxar, Airbus, Earthstar, USGS and others; Google when Google imagery is selected), duplicates removed.

The main view shows credits in a strip above the controls bar, one line at the bottom right where it fits and wrapped onto more lines where it does not (on touch screens it starts at the bottom left, beside the touch button): the Cesium ion logo, ion's own on-screen notices (such as "Upgrade for commercial use." on a free-tier token), "© OpenStreetMap contributors" while **3D buildings** is **All**, with Google imagery the Google logo and Google's copyright line for what is in view, and a "Data attribution" link that opens Cesium's full list.

Remote browsers show the same strip; insets and the model preview show none. A band above the controls bar, as tall as the strip, stays clear for it, so the Nearby aircraft panel, the magnification readout and the hints sit above it, and the fourth inset opens higher than the other bottom one.

Links (in the strip, its full list and this tab) open in your system browser, or in a new tab in a remote browser. If Cesium's credits cannot be read, the tab shows the OpenStreetMap and building-type lines and "Imagery and terrain credits are unavailable." If the building-type data's index cannot be loaded, the tab says "Building type credits are unavailable."

---

## MSFS Model Support

TowerCab 3D can use aircraft models from FSLTL (FS Live Traffic Liveries) and AIG (AI Ground) add-ons for Microsoft Flight Simulator. Models are converted on-demand when first needed.

### How It Works

1. **Automatic Detection**: TowerCab 3D scans your MSFS Community folder for FSLTL and AIG installations. If the folder cannot be reached (gone, such as a network drive that is away, or not readable), the models already converted are still drawn for the sources that are on; other liveries are left out, nothing new is converted, and an aircraft with no converted model to use gets a built-in one

   With a source switched on, a message on the view says so for 8 seconds once the app has loaded, after any message that RealTraffic failed to sign in. The desktop app names the folder; a browser does not

   In **Settings > Aircraft models**, a red line under the folder says so while it lasts, and both sources read **Converted models only**, with switches that still work. The app looks at the folder only when it starts and when you choose one, so connect the drive and restart the app, or choose another folder
2. **On-Demand Conversion**: Models are converted automatically when an aircraft with that livery first has to be drawn; a datablock alone does not start a conversion
3. **Smart Matching**: Aircraft are matched by type code and airline ICAO (e.g., UAL123 → United B738)
4. **Caching**: Converted models are cached to disk for instant loading on subsequent uses, and are still there after a restart. **Clear cache** deletes the models TowerCab 3D converted, leaving any other files in the folder. If some are in use and cannot be deleted, a line says how many.

   Aircraft drawn with a converted model go back to the built-in one at once, in the main view, insets and remote browsers, and get their livery again once it is converted anew. Liveries that failed to convert are tried again. After an update that changes the conversion, each one is converted again, once, when it is next needed

### Setup

1. Open **Settings > Aircraft models** (desktop app)
2. Set your **MSFS Community folder** (auto-detected if MSFS is installed)
3. Enable **FSLTL** and/or **AIG** models as desired
4. Order the sources under **Model sources** to choose which takes precedence when both have a livery
5. Optionally choose a **Model cache folder** to keep them somewhere other than the app data folder; any `.vmr` files in the folder you choose are added to your VMR files. The `.tc3d-staging` folder in it is where models are written while they convert. Changing the folder takes effect at once, in remote browsers too: aircraft switch to the models already in the new folder, and draw the built-in model until theirs is found or converted there

While the window that reads the models is open, camera keys and shortcuts wait.

### Model matching

TowerCab 3D takes the first of these that it finds among your FSLTL and AIG models:

1. **Registration**: A livery made for the aircraft's own registration and type
2. **Exact Match**: An installed livery of the exact type and airline (e.g., B738 + UAL → United B738). When a VMR rule names one of several such liveries, that one is used. Otherwise, where one source has both the airline's plain livery and a special one named after it (the same name plus " - " and more), the plain one is tried first
3. **VMR Rule**: A model that one of your imported VMR files names for the type and airline
4. **Airline Fallback**: The airline's model nearest in size, scaled to fit
5. **Plain Livery**: The type's livery with no airline (ZZZZ)
6. **Same Type**: For an aircraft without an airline code, the type's livery with neither an airline nor a registration, then another private aircraft's livery, whose registration can be read on it. For a type whose size TowerCab 3D does not know, any installed model of that type
7. **Dimension Match**: The model of any airline nearest in size, scaled to fit

When none of these fits, VMR files in the `mods/` folder are tried, then the built-in models.

If a livery fails to convert, another livery or the next best match is drawn in its place, and TowerCab 3D tries the failed one again later. An aircraft already drawn keeps its model while a better livery converts.

### Features

- **Landing Gear Animation**: Gear is down on the ground and extends when descending below 2,000ft AGL; it retracts shortly after liftoff once the aircraft is climbing
- **Spoilers, Thrust Reversers and Wheels**: On models that have the matching animations, spoilers deploy at touchdown and stay out through the rollout, thrust reversers deploy while the aircraft decelerates and stay out until the rollout ends. On a takeoff rejected from 60 kt or more, both open together if the aircraft is still above 50 kt when the reports show it slowing, and close at 40 kt; with reports far apart, as on VATSIM alone, a rejection can go unseen. The wheels spin with the aircraft's groundspeed (backwards in a pushback) and coast to a stop after liftoff. A touch-and-go ends the rollout. A replay sought into a rollout or a rejected takeoff shows the spoilers and reversers stowed.

  For VATSIM and RealTraffic aircraft, which report no height, the surfaces wait until the aircraft is drawn fully on the ground
- **Pushback Tugs**: A tug appears hitched at the nose of an airliner being pushed back, and turns with it: one with a tow bar up to the size of the 757-200, a wide, low one without a bar for longer aircraft such as wide-bodies. Aircraft under 19.5 m long get none. It stays about 25 seconds after the push, then drives off and fades

  Tugs need vNAS or RealTraffic data, since VATSIM's reports come too seldom. On models that can steer, the nose wheels turn with the tug. At night, with **Day and night light** on, a beacon flashes on it
- **Multiple Engine Variants**: Supports aircraft with GE, PW, or RR engine variants
- **Missing Textures**: A solid part whose texture file is missing is drawn grey; a see-through part is not drawn
- **Texture Scaling**: Choose texture resolution (Full 4K, 2K, 1K, or 512) to balance quality and storage
- **LRU Cache**: Outdated and damaged converted models are deleted when TowerCab 3D first reads the model cache folder. When the converted models take more than the cache size limit, those unused for longest are deleted. Models on screen in the desktop app and those just converted or used stay, even if that leaves the folder over the limit
- **3D Preview**: Press F3 to open the Model matching window and preview any aircraft's 3D model

### Custom VMR Rules

For advanced model matching control, you can add custom VMR (Visual Model Rules) files. These are XML files that map specific airlines and aircraft types to model folders. To have a rule choose among your FSLTL and AIG models, import the file under **Settings > Aircraft models > VMR files**. A `.vmr` file in your `mods/` folder is used only when no FSLTL or AIG model matches the aircraft.

See [MODDING.md](MODDING.md) for VMR file format documentation.

---

## Modding

TowerCab 3D supports custom 3D models for aircraft and airport scenery.

### Installing Custom Mods

1. Place mod folders in the `mods/` directory:
   - Aircraft: `mods/aircraft/{TYPE}/`
   - Scenery: `mods/scenery/{ICAO}/`
2. Each mod needs a `manifest.json` and its model files
3. Restart the application to load new mods

### Mods and Scenery Screen

The **Mods and Scenery** button in the controls bar and the replay bar opens this screen. A menu on its left has three pages in the desktop app, which opens on **Official scenery**, and two in a remote browser, which has no such page. When official scenery has updates, their number shows on the button and beside **Official scenery** in the menu.

**Official scenery** (desktop app only) has a card for each airport with its picture, size and installed version, and says when it includes the tower cab, naming the cab's author where given. The app fetches the list of airports at each start and again when you open the screen.

- **Download** installs an airport's scenery, and **Download all** every airport you do not have. One download runs at a time and the others wait; **Cancel** stops one, and downloads go on if you close the screen
- **Update** installs a newer version; nothing updates by itself
- **Remove** deletes an installed airport's scenery, and **Try again** repeats a download that failed
- A card that needs a newer TowerCab 3D offers no download
- If the list cannot be fetched, the page says so and offers **Try again**; installed scenery still works
- The arrow keys move between cards, and **Enter** goes to the card's button

**Your mods** lists what is installed: scenery (your own scenery mods with a tower cab have **Reposition**, desktop app only), aircraft models, VMR files, git repositories (desktop app only, when a mod comes from one) and tower positions.

**Scenery** shows each scenery mod's airport, name, author, version, model count and tower cab, with the cab's author where given (a mod holding only a cab shows no count). The desktop app lists only your own here; a remote browser also lists official scenery, with an **Official** badge, no checkbox and no way to disable it. To disable any other mod, uncheck it, click **Save changes** and restart the application.

**Errors**, with a count in the menu, lists what did not load: mods that failed to load, two scenery mods of your own for one airport that clash, a cab-only scenery mod that is not used, a scenery model that fails to load (`Model "<id>" failed to load: <reason>`), an old tower mod, and a load that failed as a whole. Each entry gives the **Problem** and, where they are known, **Where** it is and **To fix it**.

An old tower mod is no longer drawn. Its entry, there whether it is switched off or not, says so, asks you to turn it into a scenery mod that holds only a tower cab, and links to [the recipe](MODDING.md#turn-an-old-tower-mod-into-a-scenery-mod). Camera views you saved at its airport while the mod's camera was the default shift without it; a mod made by the recipe keeps that camera, and with it their place.

**Escape** or the X closes the screen and returns the focus to the **Mods and Scenery** button, and so does a click beside it unless a switch is unsaved. It fills a narrow window. The screen and Settings are never open together, and the command line does not open over it. See [MODDING.md](MODDING.md) for the manifest formats.

### Official Scenery Offers

These appear in the desktop app only, never in a remote browser. All of them wait until the first-start prompts are done, and hide while a dialog, a screen, the airport picker, the command input or the tower positioning wizard is open.

When you select an airport whose official TowerCab 3D scenery is not installed, a banner offers it. There is no offer while **3D buildings** is **Off**, for an airport you have your own scenery mod for (one holding only a tower cab does not count), or while the app's update banner is showing.

- **Download** installs it: the banner shows the progress with **Cancel** and closes by itself when done. If the download fails, it says why, with **Try again** and a close button
- **Not now** hides the offer for that airport until you restart the app
- **Don't ask again** stops the offer for that airport

A splash is shown once, after the list of airports is fetched, if official scenery is offered and you have none installed. It comes back as **New official scenery** when the list names airports the app has not told you about, naming up to five and counting the rest. **Choose airports** opens the [Mods and Scenery screen](#mods-and-scenery-screen).

Resetting or importing settings keeps your **Don't ask again** answers and which airports you have been told about.

### Aircraft Mods

Add custom aircraft models with airline-specific liveries. Mods match by ICAO aircraft type code (e.g., B738, A320).

### Scenery Mods

A scenery mod holds many models for one airport, or only its tower cab, which then joins your other scenery mod or the official scenery (see [MODDING.md](MODDING.md#precedence)). With **3D buildings** at **All**, they are drawn in the main view, and in inset windows while **Buildings in insets** is on. At **Tower cab only**, only the tower and the tower cab are drawn, in the main view alone, and no OpenStreetMap buildings.

The OpenStreetMap buildings they replace or remove are hidden, and a replaced building stays until its model can draw.

When official scenery is first installed for the airport on screen, the main 3D view also turns to the scenery's heading if you have not moved the camera since selecting the airport (during the flight there, this is decided on arrival); updates and removals turn nothing, and insets keep their heading.

Parts of a model made to glow come on after dusk (with Day and night light on), when the sky light on scenery models also turns grey with the ground's bluish colour, so unlit walls and roofs do not look as blue as under a day sky. A scenery tower cab is drawn while the camera is inside it, and its glowing parts can show by day too. Inset windows draw no scenery cab.

With **Tower cab from outside** on, the cab is also drawn when you look from outside, while the scenery's tower can be drawn (a mod holding only a cab, drawn alone, needs no tower). A tower made with see-through window glass then shows the cab through its windows; any other tower keeps its opaque glass.

In the desktop app, **Reposition** moves the tower cab of your own scenery mod and sets the mod's camera. It is on **Your mods**, under **Scenery**, for each of your own scenery mods that holds a cab, never for official scenery. It is off while the mod is switched off or its cab is not the one in use, and its tooltip says why.

The tool moves the cab and the camera, never the tower or other models. While it is open, the cab shows from everywhere, also with **3D buildings** at **Off**; your settings stay as they were.

Step 1 moves the cab. When you press **Enter**, it settles on the ground at its new place. Its height counts from the ground under it, so a height you set by eye can shift by some metres at that moment.

Step 2 sets the camera; pitch is not saved. **Enter** saves the cab's position and the camera into the mod's `manifest.json`, and the change applies at once, without a restart. In a mod without a tower, a save while the ground is still loading is refused with a message; press **Enter** again.

If the mod's folder cannot be written, the new manifest goes to `temp-manifests` in the app's data folder, a message names the path, and the mod stays as it was. The keys are under [Tower Positioning Mode](#tower-positioning-mode-when-repositioning-a-tower-cab).

If you make scenery, a checker for your mod folder comes with the app: see [Making a scenery mod, step by step](MODDING.md#making-a-scenery-mod-step-by-step).

### Bundled Tower Positions

TowerCab 3D includes accurate tower positions for **US airports**, based on FAA obstruction data and, at the towers that public laser scans show clearly, on measurements of the cab itself. These provide correct tower cab locations, heights, and default headings pointing toward primary runway approaches.

Where a bundled position is corrected, a view you have not moved stands at the new position, while bookmarks and saved views that were moved from the tower stay where they were. Inset windows keep their height.

### Custom Tower Positions

You can override bundled positions or add new ones for airports not included:
1. Create JSON files in `mods/tower-positions/{ICAO}.json`
2. Specify 3D view (lat/lon/aglHeight/heading) and top-down view (lat/lon/altitude/heading) positions
3. Or open the **Defaults** menu, hold **Shift** and click **Save tower position** to save your current view, 3D or top-down. The app asks before it replaces a saved position
4. User positions in `mods/tower-positions/` take priority over bundled data, view by view: a file with one view keeps the bundled other one

### Full Documentation

See [MODDING.md](MODDING.md) for complete modding instructions including:
- Manifest file format
- Model requirements and guidelines
- VMR file format and examples
- Tower position file format
- Blender export settings
- Troubleshooting tips

---

## Keyboard shortcuts Reference

### Camera Movement

| Key | Action |
|-----|--------|
| W | Move forward |
| S | Move backward |
| A | Strafe left |
| D | Strafe right |
| Q | Move down (3D view, not in orbit mode) |
| E | Move up (3D view, not in orbit mode) |
| Shift + WASD | Sprint (3x speed) |
| Ctrl + WASD | Fine control (0.2x speed) |

### Camera Rotation

| Key | Action |
|-----|--------|
| Arrow Left | Rotate left |
| Arrow Right | Rotate right |
| Arrow Up | Tilt up |
| Arrow Down | Tilt down |

### Zoom

| Key | Action |
|-----|--------|
| + or = | Zoom in |
| - | Zoom out |
| Mouse Wheel | Smooth zoom |
| B | [Binoculars](#binoculars): hold, or tap to keep |

### View Controls

| Key | Action |
|-----|--------|
| T | 3D or top-down view |
| R | Reset position offset only |
| Shift+R or Home | Go to your default view, like Home |
| Shift+Home | Go to the app default view, ignoring your saved view |

### Following

| Key | Action |
|-----|--------|
| O | Switch between tower and orbit |
| W/A/S/D (orbit mode) | Leave orbit mode and look at the aircraft |
| Escape | Close the binoculars if open, else stop following |

### Tools

| Key | Action |
|-----|--------|
| ? | Show the keyboard shortcuts sheet; closing it returns the focus to where it was |
| M | Measuring tool |
| Ctrl+K | Search all VATSIM aircraft |
| Ctrl+B | Open bookmarks |
| Ctrl+0-9 | Load bookmarks 0-9 instantly |
| Ctrl+M | METAR |
| F1 | Performance monitor |
| F3 | Model matching |
| F4 | Aircraft timeline |

### Replay (when in Replay mode)

| Key | Action |
|-----|--------|
| Space | Play/Pause |
| Left Arrow | Step backward 15 seconds |
| Right Arrow | Step forward 15 seconds |

### Tower Positioning Mode (when repositioning a tower cab)

**Step 1 - Cab Positioning (Cab mode):**

| Key | Action |
|-----|--------|
| W/S or Up/Down Arrow | Move the cab forward/back, relative to the camera |
| A/D or Left/Right Arrow | Move the cab left/right, relative to the camera |
| Q/E | Move the cab down/up |
| Z/X | Rotate the cab (CCW/CW) |
| Tab | Switch to Camera mode |
| Shift | Fast movement (10m, 45°) |
| Ctrl | Fine movement (0.1m, 1°) |
| R | Reset the cab to its original position and rotation |
| Enter | Proceed to Step 2 (Camera) |
| Escape | Cancel and exit wizard |

**Step 1 - Cab Positioning (Camera mode):**

| Key | Action |
|-----|--------|
| Tab | Switch back to Cab mode |
| WASD/QE | Normal camera controls |
| Enter | Proceed to Step 2 (Camera) |
| Escape | Cancel and exit wizard |

**Step 2 - Camera Positioning:**

| Key | Action |
|-----|--------|
| WASD/QE | Normal camera controls to position viewpoint |
| Enter | Save the cab and camera positions and exit |
| Escape | Go back to Step 1 |

### Global

| Key | Action |
|-----|--------|
| Ctrl+, (Cmd+, on Mac) | Open Settings and focus its icon column |
| Escape | Close modals or the Settings drawer, close the binoculars, stop following, exit measuring mode |

---

## Troubleshooting

### Globe Not Loading

**Symptom:** Black screen or no terrain/imagery

**Solutions:**
1. Check that your Cesium Ion token is entered correctly in Settings
2. Ensure the token has default permissions (terrain, imagery)
3. Check your internet connection
4. Try refreshing (Ctrl+R in dev mode)

### No Aircraft Visible

**Symptom:** Globe loads but no aircraft appear

**Solutions:**
1. Ensure you've selected an airport
2. Check the "Connected" status in the top bar
3. Increase the Traffic range in settings
4. Verify VATSIM network is online
5. Some airports may have no nearby traffic

### Aircraft Datablocks at Wrong Position

**Symptom:** Datablocks appear in wrong locations initially

**Solutions:**
1. Wait a few seconds for the camera to sync
2. Move the camera slightly to trigger an update
3. This typically resolves after the first camera movement

### Low Frame Rate / Performance Issues

**Symptom:** Choppy movement, slow response

**Solutions:**
1. Reduce Terrain quality in settings
2. Disable 3D buildings
3. Reduce Traffic range
4. Close other GPU-intensive applications
5. Ensure your graphics drivers are up to date

**Reporting it:** while the app is slow, press **F1** to open the performance monitor (without a keyboard, open **Show tools** and tap the performance monitor button), click **Copy text** and paste the result into your report. It copies in a remote browser too.

The monitor shows the **Average** and **Slow 5%** figures (the 95th percentile, which one frame in twenty is worse than) over the last 300 frames, and **Details** adds lines on your setup, the scene, the settings and memory. The copied text has all of it, whether **Details** is open or not. Safari and Firefox cannot measure two of the figures, which show a dash there.

### Camera Stuck or Unresponsive

**Symptom:** Camera controls don't work

**Solutions:**
1. Click on the 3D view to ensure it has focus
2. Press Escape to clear any active states
3. Press R to reset the camera
4. Check if a modal, an input field or the Settings drawer has focus

### "Settings could not be read" at Start

**Symptom:** The loading screen stays, with a card about the settings

**Solutions:**
1. "Settings could not be read": another program holds the file. Click **Try again**
2. "The settings file is damaged": click **Start over with defaults**. Your settings are reset, the Cesium Ion token included; saved views stay, and the damaged file is kept beside the new one with `.corrupt-` in its name
3. In a remote browser: check that the host PC is on and reachable, then click **Try again**

### Mods Not Loading

**Symptom:** Custom models don't appear

**Solutions:**
1. Verify folder structure: `mods/aircraft/{TYPE}/manifest.json`
2. Check that `manifest.json` is valid JSON
3. Ensure `modelFile` path is correct
4. Verify the model file is a valid GLB/glTF
5. Restart the application after adding mods
6. Check browser console for loading errors

### Search Not Finding Aircraft

**Symptom:** Aircraft search returns no results

**Solutions:**
1. Try searching by full or partial callsign
2. Try searching by aircraft type (e.g., "B738")
3. Try searching by airport code in the route
4. Ensure you're connected (check top bar status)

---

## Tips and Best Practices

### For Beginners

1. Start with a busy airport (KJFK, EGLL, KLAX) to see traffic
2. Use the aircraft panel to find and follow aircraft
3. Experiment with both Tower and Orbit follow modes
4. Save your preferred views as bookmarks

### For Controllers

1. Set up bookmarks for each runway approach view
2. Use top-down view for overall traffic awareness
3. Follow aircraft in Tower mode to monitor approaches
4. Use Search aircraft (Ctrl+K) to find specific callsigns

### For Performance

1. Use terrain quality "Medium" or "High" for best balance
2. Disable 3D buildings unless needed
3. Keep Traffic range at 30 nm or less
4. The application caches tiles, so revisited areas load faster

---

## Getting Help

- Check the [README.md](README.md) for quick reference
- See [MODDING.md](MODDING.md) for custom model creation
- Report issues on the project's GitHub page
- Join VATSIM community forums for discussion

---

*TowerCab 3D - Bringing the tower view to life*
