# Plan: Anime4K plugin for Jellyfin Web

Status: All phases are complete. Version 0.5.0 is public. Date: 2027-01-02.

The test results are in [docs/phase-0.md](docs/phase-0.md).

## 1. Goal

The plugin upscales anime in the Jellyfin web player, on the GPU of the viewer. It has two renderers, WebGPU and WebGL. It selects the best renderer automatically and returns to normal video if a renderer fails.

**The most important rule:** playback must never stop because of the plugin. The original `<video>` element always continues to play below the canvas.

### In version 1
- WebGPU renderer, WebGL renderer and automatic fallback.
- Presets A, B, C, A+A, B+B and C+A.
- A button and a menu in the player, with status and frame rate.
- A dashboard page with server defaults.

### Not in version 1
- Upscale on the server. It uses the server GPU and changes the stream, so it is a different project.
- Native TV and mobile players. They do not run web scripts.
- HDR and Dolby Vision video. The plugin stays off for these.
- Darken lines and thin lines. Phase 7 adds them.

## 2. Similar projects

Three projects have a similar goal. I read their documents, but I did not run them.

| Project | Method | License | Difference from this plan |
|---|---|---|---|
| [NotJuu/jellyfin4k](https://github.com/NotJuu/jellyfin4k) | Full plugin. WebGL2 in the browser, plus upscale on the server | MIT | No WebGPU in its documents |
| [poprox24/Anime4K-for-Jellyfin](https://github.com/poprox24/Anime4K-for-Jellyfin) | One script. WebGPU only | MIT | No WebGL. Needs the JavaScript Injector plugin |
| [chip44/jellyfin-plugin-anime4k](https://github.com/chip44/jellyfin-plugin-anime4k) | One script. WebGL only | GPL-2.0 | No WebGPU. Needs an injector plugin |

None of them describes WebGPU and WebGL together with automatic fallback. That is the reason for this plugin.

**Decision:** build our own plugin. Use the good ideas of `jellyfin4k`, and give credit to it.

## 3. Facts that control the design

| Fact | Result for the design |
|---|---|
| WebGPU operates only on HTTPS or `localhost` | On `http://192.168.x.x`, the plugin must use WebGL. The menu must tell the user why |
| Jellyfin 12.x uses .NET 10 | One build with .NET 10. Older server versions are not supported |
| Jellyfin has no official method to add scripts to the web client | The plugin must add its script when the server sends `index.html` |
| Jellyfin shows subtitles in different ways: a custom element, libass, bitmap renderers or native browser cues | Native cues are the default for SRT. The canvas hides them, so the plugin shows a copy above the canvas |
| The libraries upscale by 2× in each step | Scale the result to the screen size after that |
| Each new WebGPU device leaks memory | Use one shared device |
| With the same networks, WebGL is not faster than WebGPU | The fallback changes to smaller networks |
| Compiled Jellyfin plugins link to GPLv3 packages | Release the plugin under GPLv3 |

### Reference measurements

These values are from the reference player, on an RX 9070, from 1080p to 2160p. A 24 FPS video allows about 41 ms for each frame.

| Preset | WebGPU | WebGL |
|---|---|---|
| A | 10.4 ms | 1.7 ms |
| B | 10.2 ms | 1.6 ms |
| C | 6.6 ms | 1.3 ms |

WebGL is faster there because it uses smaller networks. The two renderers do not give the same quality. This GPU is fast, so tests on a slow GPU are necessary.

## 4. Architecture

### Server part (C#)
1. **Script injection:** middleware adds one script tag to `index.html`. It does not change files on the disk. `jellyfin4k` uses this method for 12.x.
2. **File endpoint:** the plugin serves its own script and shader files. It uses no external CDN, so it also operates without internet.
3. **Settings:** defaults for on/off, renderer, preset and maximum output height.

Alternative: use the File Transformation or JavaScript Injector plugin. This is less work, but the user must install a second plugin.

### Client part (TypeScript)

| Module | Task |
|---|---|
| Player monitor | Finds the Jellyfin `<video>` element. Detects a new video, a new size and the end of playback |
| Capability check | Tests WebGPU and WebGL one time, with a 5 second limit |
| Controller | Owns the state, the fallback and the canvas |
| WebGPU renderer | Uses the presets of `anime4k-webgpu` (MIT), our own line effects, one shared device and our own render loop |
| WebGL renderer | Uses `anime4k.js` (MIT) in display mode |
| Subtitle copy | Shows native cues above the canvas, with the style settings of the user |
| Performance monitor | Measures rendered frames against the video frame rate |
| Menu | Player button, settings and status |

Both renderers have the same small interface: start, render one frame, change size, stop. The controller does not know which renderer is active.

Each renderer is a separate file. The browser downloads it only when the user enables Anime4K. The compressed size is 230 KB for WebGPU and less than 100 KB for WebGL.

## 5. Automatic fallback

### Order
WebGPU (large networks) → WebGL (small networks) → normal video.

### Conditions

| Condition | Action in Auto mode |
|---|---|
| WebGPU is not available, or the page is not secure | Start with WebGL |
| WebGPU does not start in 20 seconds | Change to WebGL |
| The GPU connection is lost, or a render gives an error | Change to WebGL |
| One render takes more than 5 seconds | Change to WebGL |
| Fewer than 75% of the frames are rendered in three measurements in sequence, 1 second each | Change to WebGL |
| WebGL has one of these problems | Change to normal video and show the reason |

### Rules
- **Manual selection:** if the user selects WebGPU or WebGL, do not change the renderer. Show normal video and the reason.
- **No loops:** in one video, the plugin only moves down the order. It does not try a failed renderer again until the user restarts it.
- **Memory:** remember which renderer was too slow for this video size and output size while the player is open. Do not save it, because the cause can be temporary. A change in the menu clears this memory.
- **New attempts:** if all renderers failed, try them again after 10 seconds, 1 minute and 5 minutes.
- **Low performance:** ignore the measurements during seek, buffering and pause.
- **First frame:** keep the canvas hidden until the first frame is ready. The user then sees no black flash.

## 6. Conditions that pause or disable the upscale

| Condition | Action |
|---|---|
| Hidden tab, picture-in-picture or native fullscreen | Pause, and show normal video |
| Source height is more than 1440 | Stay off, because Anime4K gives almost no advantage |
| Source is equal to or larger than the screen | Improve the lines, but do not enlarge the picture |
| HDR or Dolby Vision | Stay off |
| Not sufficient GPU memory for the preset | Tell the user to select preset C |

## 7. Player menu

- **Upscale:** on or off. The default is off.
- **Renderer:** Auto, WebGPU or WebGL. Options that are not available are disabled, with the reason.
- **Line effects:** darken lines and thin lines, each on or off.
- **Preset:** A, B, C, A+A, B+B or C+A, with a short description. The list stays open, so that the user can compare the results.
- **Maximum height:** the screen height, 2160p, 1440p or 1080p.
- **Status:** the active renderer, the frame rate, and the reason for a fallback.

The browser saves the choices of each user. The menu must work with a keyboard and use the Jellyfin theme. Use the design skills before the menu work starts.

## 8. Phases

Each phase ends with a test. Do not start the next phase before the test passes.

### Phase 0: Remove the unknowns (complete)
See [docs/phase-0.md](docs/phase-0.md) for the results and the open checks.

### Phase 1: Plugin base (complete)
Create the server part, the script injection and the player monitor.

**Pass:** the script loads on Jellyfin 12.4. It finds the video again after "next episode". Removal of the plugin leaves no changes.

### Phases 2 and 3: WebGPU and WebGL renderers (complete)
Both phases are one step, because WebGPU has priority. The plugin has preset A, an on/off button and the subtitle copy. It tries WebGPU first, and changes to WebGL when WebGPU does not exist, does not start or stops.

**Moved to later phases:** the change to WebGL because of low performance, the time limits, HDR detection and picture-in-picture (Phase 4). A smaller WebGPU file and more presets (Phase 5).

### Phase 4: Automatic fallback (complete)
The plugin follows the rules in section 5. The tests cause each failure on purpose: WebGPU does not start, stops, does not respond or is too slow, and all renderers fail or are too slow. The upscale also stops for HDR video and picture-in-picture.

**Not tested:** a real slow GPU, and native fullscreen on an iPhone.

### Phase 5: Menu and dashboard (complete)
The star button opens the menu of section 7, in the style of the Jellyfin menus. If a plain HTTP address blocks WebGPU, the menu explains the browser setting. The dashboard page sets the values for users who made no selection. The WebGPU file contains only the necessary shaders: 804 KB with all six presets, not 3.3 MB.

### Phase 6: Release (complete)
The package, the license texts, the install guide and the automatic build are ready. A test installs the package from a repository address on a clean Jellyfin server.

The installation from the public address is tested on a clean server and as an update of a manual installation.

**Not tested:** Firefox, Safari, a TV remote control and a slow GPU.

### Phase 7: Line effects (complete)
Two switches for the lines of the picture: **Darken lines** and **Thin lines**. Both are off by default.

- **Source:** `Anime4K_Darken_HQ` and `Anime4K_Thin_HQ` of Anime4K (MIT), with the official strengths. `anime4k-webgpu` does not contain them.
- **Position:** after the upscale and before the copy to the canvas. Darken lines runs first.
- **Passes:** 4 for each effect. The official versions use 5 and 8, but some of their passes only prepare one value for the next pass.
- **Memory:** the intermediate textures have one channel, and the two effects share them. If both switches are off, the renderer creates nothing.
- **Renderer:** WebGPU only. Without WebGPU, the menu disables the switches and shows the reason. If the plugin changed to WebGL because the GPU is too slow, the switches stay enabled, so that the user can switch the effects off.

**Pass:** the GPU result is equal to a calculation of the official passes on the processor. In the player, each combination shows a different picture, and WebGL continues to operate.

**Not included:** line effects for WebGL, and a control for the strength.

## 9. Test table

| Area | Values |
|---|---|
| Server | 12.4 and later 12.x versions |
| Address | HTTPS, `localhost`, HTTP on the local network |
| Browser | Chrome or Brave, Firefox, Safari |
| GPU | RX 9070 and one slow integrated GPU |
| Source | 480p, 720p, 1080p, 2160p, HDR |
| Delivery | Direct play, remux, transcode with a quality change |
| Subtitles | None, SRT, ASS, PGS, native cues |
| Actions | Seek, pause, speed change, next episode, fullscreen, picture-in-picture, tab change |

## 10. Risks

| Risk | Level | Action |
|---|---|---|
| A Jellyfin update changes the player page | High | Keep all page selectors in one module. If the player is not found, do nothing |
| The canvas hides subtitles | Medium | Solution found in Phase 0. Include each subtitle type in the automatic tests |
| `anime4k-webgpu` had its last release in June 2024 | Medium | Pin the version, and keep a copy that we can correct |
| Slow GPUs drop frames | Medium | Performance monitor and fallback |
| High power use on laptops | Medium | Default is off, and pause when the tab is hidden |
| Another plugin also changes `index.html` | Medium | Test together with File Transformation and JavaScript Injector |

## 11. Licenses

- Anime4K, `anime4k-webgpu` and `anime4k.js` use the MIT license. Include their license texts.
- Release this plugin under GPLv3.
- Do not copy code from the reference player. Use only its general design.

## 12. Decisions

1. **Project:** our own plugin, in a public repository.
2. **Server version:** 12.x only. The project server uses 12.4.0.
3. **Injection method:** our own middleware, so that the user installs one plugin.
4. **Renderer:** always try WebGPU first.
5. **HTTPS:** not necessary. Without HTTPS, browsers do not permit WebGPU, so the plugin uses WebGL. [docs/https.md](docs/https.md) describes a browser setting for one address.
