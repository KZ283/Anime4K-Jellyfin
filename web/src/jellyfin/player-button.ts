const SETTINGS_BUTTON_SELECTOR = '#videoOsdPage:not(.hide) .btnVideoOsdSettings';

/** The on/off button in the control bar of the player. It uses the classes of Jellyfin, so it follows the theme. */
export class PlayerButton {
  readonly #button = document.createElement('button');
  readonly #events = new AbortController();

  constructor(onClick: () => void) {
    this.#button.type = 'button';
    this.#button.className = 'btnAnime4k autoSize paper-icon-button-light';
    this.#button.innerHTML = '<span class="xlargePaperIconButton material-icons auto_awesome" aria-hidden="true"></span>';
    this.#button.addEventListener('click', onClick);

    // Jellyfin can show the control bar after it adds the video.
    document.addEventListener('viewshow', () => this.#insert(), { signal: this.#events.signal });
    this.#insert();
  }

  update({ pressed, title }: { pressed: boolean; title: string }): void {
    this.#button.classList.toggle('buttonActive', pressed);
    this.#button.setAttribute('aria-pressed', String(pressed));
    this.#button.setAttribute('aria-label', 'Anime4K');
    this.#button.title = title;
  }

  remove(): void {
    this.#events.abort();
    this.#button.remove();
  }

  #insert(): void {
    document.querySelector(SETTINGS_BUTTON_SELECTOR)?.before(this.#button);
  }
}
