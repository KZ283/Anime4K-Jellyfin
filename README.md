# Anime4K for Jellyfin

A Jellyfin plugin that upscales anime in real time in the web player, on the GPU of the viewer.
It uses [Anime4K](https://github.com/bloc97/Anime4K) with two renderers, WebGPU and WebGL, and selects the best one automatically. If a renderer fails, normal video continues.

> **Status:** in development. There is no plugin to install yet.

## Documents

- [PLAN.md](PLAN.md): the design, the fallback rules and the phases
- [docs/phase-0.md](docs/phase-0.md): test results that control the design

## Development

You need Node.js 22 or later, and ffmpeg for the test videos.

```sh
npm install
npm run typecheck
```

[experiments/phase-0](experiments/phase-0) contains the tests of Phase 0. The comment at the top of each file tells how to run it. All local test data goes into `.local/`, which Git ignores.

## Credits

- [Anime4K](https://github.com/bloc97/Anime4K) by bloc97 (MIT)
- [Anime4K-WebGPU](https://github.com/Anime4KWebBoost/Anime4K-WebGPU) (MIT)
- [Anime4K.js](https://github.com/monyone/Anime4K.js) by monyone (MIT)
- [jellyfin4k](https://github.com/NotJuu/jellyfin4k) by NotJuu (MIT), for ideas about script injection and subtitles

## License

[GPL-3.0](LICENSE)
