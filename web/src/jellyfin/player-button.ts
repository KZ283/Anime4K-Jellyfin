const SETTINGS_BUTTON_SELECTOR = '#videoOsdPage:not(.hide) .btnVideoOsdSettings';

/** The button in the control bar of the player that opens the menu. It uses the classes of Jellyfin, so it follows the theme. */
export class PlayerButton {
  readonly element = document.createElement('button');
  readonly #events = new AbortController();

  constructor(onClick: () => void) {
    this.element.type = 'button';
    this.element.setAttribute('aria-haspopup', 'dialog');
    this.element.className = 'btnAnime4k autoSize paper-icon-button-light';
    this.element.innerHTML = '<span class="xlargePaperIconButton material-icons auto_awesome" aria-hidden="true"></span>';
    this.element.addEventListener('click', onClick);

    // Jellyfin can show the control bar after it adds the video.
    document.addEventListener('viewshow', () => this.#insert(), { signal: this.#events.signal });
    this.#insert();
  }

  update({ isActive, title }: { isActive: boolean; title: string }): void {
    this.element.classList.toggle('buttonActive', isActive);
    this.element.setAttribute('aria-label', title);
    this.element.title = title;
  }

  remove(): void {
    this.#events.abort();
    this.element.remove();
  }

  #insert(): void {
    document.querySelector(SETTINGS_BUTTON_SELECTOR)?.before(this.element);
  }
}
