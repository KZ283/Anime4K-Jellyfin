// Jellyfin 12.4 adds the complete container as a direct child of <body>, and removes it as one unit.
const VIDEO_SELECTOR = 'body > .videoPlayerContainer > video.htmlvideoplayer';

export interface Player {
  readonly container: HTMLElement;
  readonly video: HTMLVideoElement;
}

export interface PlayerListener {
  /** Jellyfin opened a player. The video can still be without a source. */
  onAttached(player: Player): void;
  /** A new source is loaded, or the size of the video changed. `videoWidth` is more than 0. */
  onVideoReady(player: Player): void;
  /** Jellyfin removed the player from the page. */
  onRemoved(player: Player): void;
}

/** Finds the Jellyfin video player and reports its changes. */
export class PlayerMonitor {
  readonly #listener: PlayerListener;
  readonly #bodyObserver = new MutationObserver(() => this.#update());
  #player: Player | undefined;
  #videoEvents: AbortController | undefined;

  constructor(listener: PlayerListener) {
    this.#listener = listener;
  }

  /** Starts the monitor. It also reports a player that is already open. */
  start(): void {
    // Without `subtree`, the changes inside the Jellyfin pages cost nothing.
    this.#bodyObserver.observe(document.body, { childList: true });
    this.#update();
  }

  /** Stops all reports and removes all listeners. It does not call `onRemoved`. */
  stop(): void {
    this.#bodyObserver.disconnect();
    this.#forgetPlayer();
  }

  #update(): void {
    const video = document.querySelector<HTMLVideoElement>(VIDEO_SELECTOR);
    if (video === (this.#player?.video ?? null)) return;

    const removedPlayer = this.#player;
    this.#forgetPlayer();
    if (removedPlayer) this.#listener.onRemoved(removedPlayer);
    if (video) this.#attach(video);
  }

  #attach(video: HTMLVideoElement): void {
    const player: Player = { container: video.parentElement!, video };
    this.#player = player;
    this.#videoEvents = new AbortController();

    this.#listener.onAttached(player);
    this.#watchVideo(player, this.#videoEvents.signal);
  }

  #watchVideo(player: Player, signal: AbortSignal): void {
    const { video } = player;
    let reportedSize = '';

    // A new source sends `resize` and `loadedmetadata`. The size comparison makes one report from the two.
    const reportNewSize = (): void => {
      const size = `${video.videoWidth}x${video.videoHeight}`;
      if (video.videoWidth === 0 || size === reportedSize) return;
      reportedSize = size;
      this.#listener.onVideoReady(player);
    };
    // The browser sends `emptied` when the source changes. The next source can have the same size.
    const forgetSize = (): void => {
      reportedSize = '';
    };

    video.addEventListener('loadedmetadata', reportNewSize, { signal });
    video.addEventListener('resize', reportNewSize, { signal });
    video.addEventListener('emptied', forgetSize, { signal });
    reportNewSize();
  }

  #forgetPlayer(): void {
    this.#videoEvents?.abort();
    this.#videoEvents = undefined;
    this.#player = undefined;
  }
}
