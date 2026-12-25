# catcursor Architecture (`v1`)

> Original concept & visual inspiration attributed to **Bitan Paul** ([https://www.behance.net/bitanpaul](https://www.behance.net/bitanpaul)).

---

## 1. Design Principles

1. **Zero-Latency Hardware Cursor Hybrid UX**
   - Default `companion` mode preserves the OS hardware cursor plane so clicks and drags suffer **0 ms** extra latency and **0 px** hit-test ambiguity.
   - Optional `avatar` mode hides the native pointer and renders a fixed 1 px high-contrast reticle at the exact hotspot while pairing with **Smart Yield** on precision targets (`text`, `crosshair`, rapid flicks).
2. **Tight Bounding-Box Surface (`144×144` logical px)**
   - Never allocate or repaint a full-screen transparent surface (`3840×2160` software/compositor overdraw kills battery and frame pacing).
   - Every platform mounts a tiny click-through `144×144` surface translated to `(petX - 72, petY - 72)` via compositor transforms (`translate3d` on Web/Extension, `St.DrawingArea.set_position` on GNOME Wayland, `DirectComposition` offset on Windows, `NSPanel.setFrameOrigin` on macOS).
3. **Procedural 3D→2D Projected Sticker Skeleton**
   - Zero heavyweight sprite sheets or WebGL context overhead.
   - Local 3D pet rig (`+X` forward, `+Y` right, `+Z` up) applies squash/stretch, roll/pitch/yaw, and an elevated top-3/4 projection, then draws back-to-front in three unified passes:
     1. Subtle dark outer contrast rim (legibility on bright `#FFFFFF` documents)
     2. Unified die-cut sticker border (`#F6F6F3`) across all limbs, ears, torso, and tail (no internal seams)
     3. Full-color species anatomy, markings, eye-tracking gaze toward the hotspot, and micro-FX
4. **Adaptive FPS Scheduling**
   - Moving / Swatting / Waiting / Tumbling: `60–120 fps` (display-capped)
   - Settled active (`< 20 s` idle): `30 fps`
   - Sitting / grooming (`>= 20 s` idle): `24 fps`
   - Sleeping (`>= 60 s` idle): `10 fps`
   - Hidden (`Alt+Shift+P` or `document.hidden`): `0 fps` (zero redraws / timer suspended)

---

## 2. System Topology

```mermaid
flowchart LR
  subgraph Core["@catcursor/pet-core (Zero-Dep TS)"]
    Schema[".petpack v1 & UserSettings Schema"]
    Phys["PetController (Spring-Damper + Smart Yield + Adaptive FPS)"]
    Proj["3D->2D Oblique Projection"]
    R2D["renderPet2D (Canvas2DLike Sticker Renderer)"]
    Schema --> Phys --> Proj --> R2D
  end

  subgraph Targets["Platform Adapters (Tight 144x144 Click-Through Overlay)"]
    Web["apps/web (Vite Playground)"]
    Ext["packages/extension (Chrome/Edge MV3 + Shadow DOM)"]
    Gnome["packages/gnome-extension (GNOME Shell 45-50 Wayland + Cairo)"]
    Win["Windows Planned (DirectComposition + GetCursorInfo)"]
    Mac["macOS Planned (NSPanel + CGEventTap)"]
  end

  Core --> Web
  Core --> Ext
  Schema -. "JSON Sync (~/.config/catcursor/settings.json)" .-> Gnome
  Schema -. "JSON Sync" .-> Win
  Schema -. "JSON Sync" .-> Mac
```

---

## 3. OS & DOM Cursor Semantic Mapping

| Semantic State | Web / CSS Cursor | Linux (Wayland / X11) | Windows (`GetCursorInfo`) | macOS (`NSCursor`) | Pet Behavior |
| --- | --- | --- | --- | --- | --- |
| `default` | `auto`, `default` | `default`, `left_ptr` | `IDC_ARROW` | `arrowCursor` | Trotting / alert stand, heading follows velocity |
| `pointer` | `pointer`, `alias` | `pointer`, `hand2` | `IDC_HAND` | `pointingHandCursor` | Crouched ready + raised paw; click triggers `<=120ms` swat |
| `text` | `text`, `vertical-text` | `text`, `xterm` | `IDC_IBEAM` | `IBeamCursor` | Shrinks ~25%, offsets cleanly bottom-right, subtle ear twitch |
| `wait` | `wait`, `progress` | `wait`, `watch` | `IDC_WAIT`, `IDC_APPSTARTING` | Spinning busy | Chasing own tail + tiny sticker spinner arc |
| `grab` | `grab`, `move` | `grab`, `fleur` | `IDC_SIZEALL` | `openHandCursor` | Outstretched poised paws |
| `grabbing` | `grabbing` | `grabbing` | Drag active | `closedHandCursor` | Clinging to cursor with acceleration squash-and-stretch |
| `resize` | `ew-resize`, `ns-resize`, `nesw-resize`, `nwse-resize` | `ew-resize`, `ns-resize`, ... | `IDC_SIZEWE`, `IDC_SIZENS`, `IDC_SIZENESW`, `IDC_SIZENWSE` | `resizeLeftRight`, `resizeUpDown` | Body elongates along exact resize axis + subtle chevrons |
| `not-allowed` | `not-allowed`, `no-drop` | `not-allowed` | `IDC_NO` | `operationNotAllowedCursor` | Puffed silhouette, paws over eyes, rapid head shake |
| `crosshair` | `crosshair`, `cell` | `crosshair` | `IDC_CROSS` | `crosshairCursor` | Fades to ~25% opacity & backs off 32 px |

---

## 4. `.petpack` & Cross-Device Sync Schema

All targets share the versioned `UserSettings` JSON schema (`schemaVersion: 1`):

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

### Storage Backends
- **Web Playground**: `localStorage` + clipboard/textarea JSON Export & Import
- **Chrome / Edge MV3 Extension**: `chrome.storage.sync` (automatic cross-device sync)
- **Ubuntu GNOME Shell Wayland**: `~/.config/catcursor/settings.json` (XDG config dir)
- **Future Windows / macOS Native Shells**: `%APPDATA%\catcursor\settings.json` / `~/Library/Application Support/catcursor/settings.json`

---

## 5. Native Platform Shell Notes

### Linux Wayland (Implemented — GNOME Shell 45–50)
- Runs directly inside GNOME Shell's compositor process as an ESM extension (`catcursor@xianxianxianyu.github.io`) so it can position an arbitrary click-through `St.DrawingArea` (`reactive: false`) at exact global pointer coordinates (`global.get_pointer()`) without violating Wayland client-window isolation.
- Uses native `Cairo` vector paths with the exact same 3D→2D projected skeleton math and 6 species definitions.

### Windows Native Shell (Planned)
- Create a `144×144` borderless topmost window with `WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE`.
- Present premultiplied BGRA frames via `DirectComposition` + Direct2D/Skia.
- Poll `GetCursorInfo` + `GetCursorPos` on a display-synced timer to resolve OS cursor handles (`HCURSOR`) into the 9 semantic states.

### macOS Native Shell (Planned)
- Create a borderless non-activating `NSPanel` (`level = .screenSaver`, `ignoresMouseEvents = true`, `collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]`).
- Observe pointer location & clicks via passive `CGEventTap` / global `NSEvent` monitor and map `NSCursor.currentSystem` to semantic states.
