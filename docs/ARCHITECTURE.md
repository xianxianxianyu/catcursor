# catcursor Desktop Architecture (`v1`)

> Original concept & visual inspiration attributed to **Bitan Paul** ([https://www.behance.net/bitanpaul](https://www.behance.net/bitanpaul)).

---

## 1. Design Principles

1. **Native Desktop First — Zero-Latency Hardware Cursor Hybrid UX**
   - `catcursor` is built as an OS-level native desktop cursor experience (not a browser extension), paired with a local interactive desktop-simulator preview (`apps/web`) for instant browser testing of all pets, physics, and cursor semantics.
   - Default `companion` mode preserves the OS hardware cursor plane so clicks and drags suffer **0 ms** extra latency and **0 px** hit-test ambiguity.
   - Optional `avatar` mode draws a fixed 1 px high-contrast reticle at the exact hotspot while pairing with **Smart Yield** on precision targets (`text`, `crosshair`, rapid flicks).
2. **Tight Bounding-Box Surface (`144×144` logical px)**
   - Never allocate or repaint a full-screen transparent surface (`3840×2160` software/compositor overdraw hurts battery and frame pacing).
   - Every desktop backend mounts a tiny click-through `144×144` logical surface translated to `(petX - 72, petY - 72)` via native compositor positioning (`St.DrawingArea.set_position` on GNOME Wayland, ARGB32 override-redirect window on Linux X11, `DirectComposition` offset on Windows, `NSPanel.setFrameOrigin` on macOS).
3. **Procedural 3D→2D Projected Sticker Skeleton**
   - Zero heavyweight sprite sheets or GPU context overhead.
   - Local 3D pet rig (`+X` forward, `+Y` right, `+Z` up) applies squash/stretch, roll/pitch/yaw, and an elevated top-3/4 projection, then draws back-to-front in three unified passes:
     1. Subtle dark outer contrast rim (legibility on bright `#FFFFFF` documents)
     2. Unified die-cut sticker border (`#F6F6F3`) across all limbs, ears, torso, and tail (no internal seams)
     3. Full-color species anatomy, markings, eye-tracking gaze toward the hotspot, and micro-FX
4. **Adaptive FPS Scheduling**
   - Moving / Swatting / Waiting / Tumbling: `60 fps` (or display-synced)
   - Settled active (`< 20 s` idle): `30 fps`
   - Sitting / grooming (`>= 20 s` idle): `24 fps`
   - Sleeping (`>= 60 s` idle): `10 fps`
   - Paused / Hidden: `0 fps` (zero redraws, timer completely removed)

---

## 2. System Topology

```mermaid
flowchart LR
  subgraph Core["@catcursor/pet-core (Zero-Dep TS)"]
    Schema[".petpack v1 & UserSettings Schema"]
    Phys["PetController (Spring-Damper + Smart Yield + Adaptive FPS)"]
    Proj["3D->2D Oblique Projection"]
    R2D["renderPet2D (Vector Sticker Renderer Reference)"]
    Schema --> Phys --> Proj --> R2D
  end

  subgraph Desktop["Native Desktop Adapters & Local Preview (Tight 144x144 Click-Through Overlay)"]
    Gnome["packages/gnome-extension (Linux GNOME Shell 45-50 Wayland + Cairo)"]
    WebPreview["apps/web (Localhost Interactive Desktop-Simulator Preview)"]
    X11["Linux X11 Planned (XComposite ARGB32 + XFixes)"]
    Win["Windows Planned (DirectComposition + GetCursorInfo)"]
    Mac["macOS Planned (NSPanel + CGEventTap)"]
  end

  R2D --> WebPreview

  Schema -. "JSON Config (~/.config/catcursor/settings.json)" .-> Gnome
  Schema -. "JSON Config (~/.config/catcursor/settings.json)" .-> X11
  Schema -. "JSON Config (%APPDATA%/catcursor/settings.json)" .-> Win
  Schema -. "JSON Config (~/Library/Application Support/catcursor/settings.json)" .-> Mac
```

---

## 3. Native OS Cursor Semantic Mapping

| Semantic State | Linux Wayland / X11 | Windows (`GetCursorInfo`) | macOS (`NSCursor`) | Pet Behavior |
| --- | --- | --- | --- | --- |
| `default` | `default`, `left_ptr` | `IDC_ARROW` | `arrowCursor` | Trotting / alert stand, heading follows velocity |
| `pointer` | `pointer`, `hand2` | `IDC_HAND` | `pointingHandCursor` | Crouched ready + raised paw; click triggers `<=120ms` swat |
| `text` | `text`, `xterm` | `IDC_IBEAM` | `IBeamCursor` | Shrinks ~25%, offsets cleanly bottom-right, subtle ear twitch |
| `wait` | `wait`, `watch` | `IDC_WAIT`, `IDC_APPSTARTING` | Spinning busy | Chasing own tail + tiny sticker spinner arc |
| `grab` | `grab`, `fleur` | `IDC_SIZEALL` | `openHandCursor` | Outstretched poised paws |
| `grabbing` | `grabbing` | Drag active | `closedHandCursor` | Clinging to cursor with acceleration squash-and-stretch |
| `resize` | `ew-resize`, `ns-resize`, `nesw-resize`, `nwse-resize` | `IDC_SIZEWE`, `IDC_SIZENS`, `IDC_SIZENESW`, `IDC_SIZENWSE` | `resizeLeftRight`, `resizeUpDown` | Body elongates along exact resize axis + subtle chevrons |
| `not-allowed` | `not-allowed` | `IDC_NO` | `operationNotAllowedCursor` | Puffed silhouette, paws over eyes, rapid head shake |
| `crosshair` | `crosshair` | `IDC_CROSS` | `crosshairCursor` | Fades to ~25% opacity & backs off 32 px |

---

## 4. `.petpack` & Local Config Schema

All desktop backends share the versioned `UserSettings` JSON schema (`schemaVersion: 1`):

```json
{
  "schemaVersion": 1,
  "activePetId": "black-cat",
  "mode": "companion",
  "size": "M",
  "stiffness": 1.0,
  "smartYield": {
    "yieldOnText": true,
    "yieldOnCrosshair": true,
    "yieldOnRapidMotion": true,
    "rapidMotionThresholdPxPerSec": 1650
  },
  "panicHotkey": "Alt+Shift+P",
  "hidden": false,
  "reducedMotion": false,
  "surfaceTheme": "auto"
}
```

### Native Storage Paths
- **Linux (GNOME Wayland / X11)**: `~/.config/catcursor/settings.json` (`$XDG_CONFIG_HOME/catcursor/settings.json`)
- **Windows (Planned)**: `%APPDATA%\catcursor\settings.json`
- **macOS (Planned)**: `~/Library/Application Support/catcursor/settings.json`

---

## 5. Desktop Platform Implementation Notes

### Linux GNOME Shell Wayland (Implemented — GNOME Shell 45–50)
- Runs directly inside GNOME Shell's compositor process as an ESM extension (`catcursor@xianxianxianyu.github.io`) so it can position an arbitrary click-through `St.DrawingArea` (`reactive: false`, `can_focus: false`) on `Main.layoutManager.uiGroup` at exact global pointer coordinates (`global.get_pointer()`) without violating Wayland client-window isolation.
- Automatically scales Cairo vector coordinates using `area.get_surface_size()` so rendering remains razor-sharp on 100%, 125%, 150%, and 200% Wayland HiDPI displays.
- Uses native `Cairo` vector paths with the exact same 3D→2D projected skeleton math and 6 species definitions (`black-cat`, `orange-tabby`, `shiba-corgi`, `lop-bunny`, `red-fox`, `capybara`).
- Cleans up every `GLib.Source` timeout, signal handler, `St.DrawingArea` actor, and `PanelMenu.Button` indicator on `disable()`.

### Linux X11 Native Overlay (Planned)
- Create a `144×144` 32-bit ARGB override-redirect window with `XShapeCombineRectangles(..., ShapeInput, ...)` empty input region for zero-latency click-through.
- Poll pointer coordinates and XFixes cursor image serials (`XFixesGetCursorImage`) to drive the shared `@catcursor/pet-core` physics and render via Cairo/Skia.

### Windows Native Shell (Planned)
- Create a `144×144` borderless topmost window with `WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE`.
- Present premultiplied BGRA frames via `DirectComposition` + Direct2D/Skia.
- Poll `GetCursorInfo` + `GetCursorPos` on a display-synced timer to resolve OS cursor handles (`HCURSOR`) into the 9 semantic states.

### macOS Native Shell (Planned)
- Create a borderless non-activating `NSPanel` (`level = .screenSaver`, `ignoresMouseEvents = true`, `collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]`).
- Observe pointer location & clicks via passive `CGEventTap` / global `NSEvent` monitor and map `NSCursor.currentSystem` to semantic states.
