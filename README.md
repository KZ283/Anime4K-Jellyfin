# Anime4K for Jellyfin

A Jellyfin plugin that upscales anime in real time in the web player. It uses [Anime4K](https://github.com/bloc97/Anime4K) on the GPU of the viewer, so the server needs no GPU.

![The menu in the player and the list of presets](docs/images/player-menu.png)

- **Two renderers:** WebGPU gives the best quality. WebGL also works on plain HTTP addresses.
- **Automatic fallback:** if the GPU is too slow or fails, the plugin changes to the next renderer, or to normal video. The playback continues.
- **Subtitles stay visible:** SRT and ASS subtitles are above the upscaled picture.
- **No change to Jellyfin files:** the plugin adds its script in memory. It uses no external services.

## Requirements

- Jellyfin 12.4 or a later 12.x version
- A browser that uses the Jellyfin web player. Native TV and mobile apps do not run the plugin.

The tests use a Chromium browser. Firefox and Safari are not tested yet.

## Install

1. In Jellyfin, open **Dashboard > Plugins** and then the repository settings.
2. Add a repository with this address:
   ```text
   https://github.com/KZ283/Anime4K-Jellyfin/releases/latest/download/manifest.json
   ```
3. Open the plugin catalog, select **Anime4K** and install it.
4. Restart Jellyfin and reload the page in the browser.

Jellyfin also installs new versions from this address. If you copied an older version by hand, Jellyfin replaces it.

## Use

Play a video and select the star button in the player controls.

| Setting | Values |
|---|---|
| Upscale | On or off. The browser saves this and all other values |
| Preset | See the table below |
| Line effects | "Darken lines" gives the lines a darker edge. "Thin lines" makes thick lines a little thinner. Both need WebGPU |
| Renderer | "Auto" tries WebGPU first and then WebGL |
| Maximum height | A smaller picture needs less GPU power |

| Preset | Use it for |
|---|---|
| A | Blurry video, such as most 1080p anime |
| B | Video with hard edges, such as most 720p anime |
| C | Sharp video and old 480p anime |
| A+A, B+B, C+A | A stronger effect. Use these only if the picture becomes two times larger or more |

An administrator can set the values for all users in **Dashboard > Plugins > Anime4K**.

## Problems

**The menu shows WebGL and not WebGPU.** Browsers permit WebGPU only on HTTPS addresses. Select **Enable WebGPU** in the menu, or read [docs/https.md](docs/https.md).

**The menu shows "Normal video".** The reason is in the next line. The plugin does not upscale HDR video, video with more than 1440 lines, and picture-in-picture.

**The star button is not visible.** Reload the page with Ctrl+F5. In the dashboard, the plugin must have the status "Active".

## Development

You need Node.js 24.2 or later, the .NET 10 SDK, and ffmpeg for the test videos.

```sh
npm install
npm run package
```

This creates the package in `artifacts/`.

| Folder | Content |
|---|---|
| `src/Jellyfin.Plugin.Anime4K` | Server part (C#). It adds the script to the start page, serves the browser files and contains the dashboard page |
| `web` | Browser part (TypeScript) and its tests |
| `tests/e2e` | Tests of the complete plugin in real Jellyfin servers |
| `release` | Creates the repository file for Jellyfin |
| `docs` | [Test results](docs/phase-0.md) that control the design, and the [HTTPS guide](docs/https.md) |

[PLAN.md](PLAN.md) describes the design.

### Tests

Set `BROWSER_PATH` to a Chromium browser. The end-to-end tests also need a computer with a GPU and a Jellyfin 12.4 program folder. Set `JELLYFIN_DIR` if it is not in the default Windows location. The tests start their own servers with empty data, so they do not change an installed server.

```sh
npm run typecheck
npm test
node experiments/phase-0/make-test-media.mjs
npm run test:e2e
```

### Release

1. Set the version in `Jellyfin.Plugin.Anime4K.csproj` and describe the changes in `CHANGELOG.md`.
2. Run all tests.
3. Push a tag with the same version, for example `v0.4.0`. GitHub then builds the package and creates the release.

## Credits

- [Anime4K](https://github.com/bloc97/Anime4K) by bloc97
- [Anime4K-WebGPU](https://github.com/Anime4KWebBoost/Anime4K-WebGPU) by the Anime4KWebBoost team
- [Anime4K.js](https://github.com/monyone/Anime4K.js) by monyone
- [jellyfin4k](https://github.com/NotJuu/jellyfin4k) by NotJuu, for ideas about script injection and subtitles

This project is not part of Jellyfin or Anime4K.

## License

[GPL-3.0](LICENSE). The [third-party notices](THIRD-PARTY-NOTICES.md) contain the licenses of the included projects.
