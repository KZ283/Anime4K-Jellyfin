# Phase 0 results

Date: 2026-12-25. Tested with Jellyfin 12.4.0 on Windows, a Chromium browser and an RX 9070.

## Decisions

| Question | Result | Decision |
|---|---|---|
| Can the canvas be below the subtitles? | Yes, with one CSS rule and a copy of the native cues | Continue with a canvas above the video |
| Can WebGPU start and stop without a memory increase? | Only if all starts use the same GPU device | Keep one shared device |
| Can WebGL start and stop without a memory increase? | Yes | Release the context at each stop |
| Do the libraries accept a new video size? | WebGL: yes. WebGPU: no | Rebuild the WebGPU renderer when the size changes |
| Does WebGPU operate on plain HTTP? | No, `navigator.gpu` does not exist | Use WebGL there, and show the reason |

## Subtitles

A canvas directly after the `<video>` element covers it. The player controls stay visible.

| Subtitle | How Jellyfin 12.4 shows it | Visible above the canvas? |
|---|---|---|
| SRT, "Auto" style (the default on a desktop browser) | Native cues, inside the `<video>` element | **No.** Copy the cue text to an element above the canvas |
| SRT, "Custom" style | `.videoSubtitles` element | Yes |
| ASS | `.libassjs-canvas-parent` with `order: -1` | Only with `z-index: 1` on that element |
| PGS, default | The server burns it into the video | Yes, it is part of the picture |
| PGS, drawn by the browser (optional setting) | Canvas with `z-index: 10` | Not verified. The generated PGS file was not visible without our canvas either |

### Jellyfin 10.11

These points come from the 10.11.11 source code. A playback test is still necessary.

- SRT and ASS use the same rules as in 12.4, so the same solution applies.
- PGS uses `libpgs` and not `libbitsub`. It adds its canvas at the end of the container, so it is above our canvas.

The copy must use the subtitle position and style settings of the user. The simple copy in the experiment does not.

## Memory

GPU memory of the browser after a number of starts and stops, with 720p video:

| Renderer | 0 | 2 | 10 | 20 | 40 |
|---|---|---|---|---|---|
| WebGPU A, new device each time | 67 MB | 148 MB | 181 MB | 213 MB | **287 MB** |
| WebGPU A, shared device | 68 MB | 508 MB | 505 MB | 506 MB | 506 MB |
| WebGL A, high | 72 MB | 1312 MB | 1308 MB | 1310 MB | 1308 MB |
| WebGL A, low | 71 MB | 768 MB | 765 MB | 766 MB | 766 MB |

A new device leaks about 4 MB at each start. The other values are constant, but the browser keeps the memory after a stop.

`anime4k-webgpu` has no method to release textures. The experiment collects them while the library creates them, and then destroys them.

## Speed

One frame from 1080p to 2160p, median of 30 renders:

| Renderer | Networks | Time |
|---|---|---|
| WebGPU A | VL | 9.7 ms |
| WebGPU C | VL | 6.5 ms |
| WebGL A, high | VL, then M | 8.3 ms |
| WebGL A, low | M, then S | 3.4 ms |

With VL networks, WebGL was not slower than WebGPU on this GPU. So a change from WebGPU to WebGL gives more speed only if the networks are also smaller. **The fallback must change to the low WebGL presets.**

The first frame needs 0.5 to 2.4 seconds, mostly for shader compilation. The canvas must stay hidden during this time.

## Library notes

- `anime4k.js` uses WebGL 1. By default it always upscales 4×, so 1080p becomes 7680×4320. Use its display mode, which follows the size of the video element.
- The `render` function of `anime4k-webgpu` has no stop method. Use only its presets, with our own render loop.
- `anime4k-webgpu` has one large file that a bundler cannot reduce.

| Compressed bundle with presets A, B and C | Size |
|---|---|
| WebGPU (all presets) | 927 KB |
| WebGL, high | 271 KB |
| WebGL, low | 89 KB |

## Good ideas from jellyfin4k

- Middleware that adds the script to `index.html` in memory, with a version in the address.
- A copy of the native cues above the canvas.
- A render loop that draws only when there is a new frame, a seek or a new size.
- An end-to-end test against a real Jellyfin server.

## Open checks

- Playback with all subtitle types on Jellyfin 10.11.
- A real PGS file, drawn by the browser.
- Firefox, Safari and a slow integrated GPU.
