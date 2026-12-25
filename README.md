# Anime4K for Jellyfin

A Jellyfin plugin that upscales anime in real time in the web player, on the GPU of the viewer.
It uses [Anime4K](https://github.com/bloc97/Anime4K) with two renderers, WebGPU and WebGL, and selects the best one automatically. If a renderer fails, normal video continues.

> **Status:** in development. The upscale works, but there is no release yet.

## Documents

- [PLAN.md](PLAN.md): the design, the fallback rules and the phases
- [docs/phase-0.md](docs/phase-0.md): test results that control the design
- [docs/https.md](docs/https.md): how to give Jellyfin an HTTPS address, which WebGPU needs

## Development

You need Node.js 22.18 or later, the .NET 10 SDK, and ffmpeg for the test videos.

```sh
npm install
npm run build
dotnet build src/Jellyfin.Plugin.Anime4K -c Release
```

| Folder | Content |
|---|---|
| `src/Jellyfin.Plugin.Anime4K` | Server part (C#). It adds the script to the start page and serves the browser files |
| `web` | Browser part (TypeScript) and its tests |
| `tests/e2e` | Tests of the complete plugin in real Jellyfin servers |

### Tests

Set `BROWSER_PATH` to a Chromium browser. The end-to-end tests also need a Jellyfin 12.4 program folder. Set `JELLYFIN_DIR` if it is not in the default Windows location. The tests start their own servers with empty data, so they do not change an installed server.

```sh
npm run typecheck
npm test
node experiments/phase-0/make-test-media.mjs
npm run test:e2e
```

[experiments/phase-0](experiments/phase-0) contains the tests of Phase 0. The comment at the top of each file tells how to run it. All local test data goes into `.local/`, which Git ignores.

## Credits

- [Anime4K](https://github.com/bloc97/Anime4K) by bloc97 (MIT)
- [Anime4K-WebGPU](https://github.com/Anime4KWebBoost/Anime4K-WebGPU) (MIT)
- [Anime4K.js](https://github.com/monyone/Anime4K.js) by monyone (MIT)
- [jellyfin4k](https://github.com/NotJuu/jellyfin4k) by NotJuu (MIT), for ideas about script injection and subtitles

## License

[GPL-3.0](LICENSE)
