# Changes

## 0.5.0

- New: the switches "Darken lines" and "Thin lines" in the player menu and in the dashboard. Only the WebGPU renderer shows these effects.

## 0.4.1

- Corrected: after a short GPU load, or after a lost GPU connection, the player could show normal video until the user switched the upscale off and on. The plugin now tries again by itself, and it does not save a slow renderer permanently.

## 0.4.0

First version that you can install from a repository address.

- Upscales video with Anime4K in the Jellyfin web player, with WebGPU or WebGL.
- Changes to the next renderer, or to normal video, when the GPU is too slow or fails.
- Player menu with six presets, the renderer and the maximum height.
- Dashboard page with the values for all users.
- Keeps SRT and ASS subtitles visible above the upscaled picture.
