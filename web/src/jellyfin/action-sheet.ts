export interface SheetRow {
  readonly text: string;
  /** The current value. The sheet shows it at the end of the row. */
  readonly value?: string;
  readonly description?: string | undefined;
  /** Set this in a list of choices. The sheet shows a check mark at the selected row. */
  readonly checked?: boolean;
  readonly disabled?: boolean;
  readonly isLink?: boolean;
  readonly onSelect: () => void;
}

export interface SheetPage {
  readonly title?: string;
  /** Shows a back button. The Escape key calls the same function. */
  readonly onBack?: () => void;
  /** Rows and other elements, from top to bottom. */
  readonly content: readonly (SheetRow | HTMLElement)[];
}

const SCREEN_MARGIN = 10;

/**
 * A list menu that looks like the menus of the Jellyfin player. Jellyfin does not give plugins access to its own menus,
 * so this class uses the same CSS classes.
 */
export class ActionSheet {
  readonly #anchor: HTMLElement;
  readonly #onClose: () => void;
  readonly #layer = document.createElement('div');
  readonly #dialog = document.createElement('div');
  readonly #content = document.createElement('div');
  readonly #events = new AbortController();
  #page: SheetPage | undefined;

  constructor(anchor: HTMLElement, label: string, onClose: () => void) {
    this.#anchor = anchor;
    this.#onClose = onClose;

    // Jellyfin keeps the player controls visible while the page has a dialog with these classes.
    this.#layer.className = 'dialogContainer anime4kSheetLayer';
    this.#dialog.className = 'focuscontainer dialog actionsheet-not-fullscreen actionSheet opened anime4kSheet';
    this.#dialog.setAttribute('role', 'dialog');
    this.#dialog.setAttribute('aria-label', label);
    this.#content.className = 'actionSheetScroller scrollY';

    const frame = document.createElement('div');
    frame.className = 'actionSheetContent';
    frame.append(this.#content);
    this.#dialog.append(frame);
    this.#layer.append(this.#dialog);
    document.body.append(this.#layer);

    const { signal } = this.#events;
    this.#layer.addEventListener('click', ({ target }) => {
      if (target === this.#layer) this.close();
    }, { signal });
    this.#layer.addEventListener('keydown', (event) => this.#handleKey(event), { signal });
    window.addEventListener('resize', () => this.#moveToAnchor(), { signal });
  }

  /** Replaces the content. The focus goes to the row with the number `focus`, or to the selected row. */
  show(page: SheetPage, focus?: number): void {
    this.#page = page;
    this.#content.replaceChildren(
      ...(page.title ? [createTitle(page.title, page.onBack)] : []),
      ...page.content.map((entry) => (entry instanceof HTMLElement ? entry : createRow(entry))),
    );
    this.#moveToAnchor();

    const rows = this.#rows();
    const selected = rows.find((row) => row.getAttribute('aria-current') === 'true');
    (rows[focus ?? -1] ?? selected ?? this.#buttons()[0])?.focus();
  }

  close(): void {
    this.#events.abort();
    this.#layer.remove();
    this.#anchor.focus();
    this.#onClose();
  }

  #rows(): HTMLButtonElement[] {
    return [...this.#content.querySelectorAll<HTMLButtonElement>('.actionSheetMenuItem')];
  }

  #buttons(): HTMLButtonElement[] {
    return [...this.#content.querySelectorAll<HTMLButtonElement>('button:enabled')];
  }

  /** Places the sheet above the control bar, with its lower edge at the anchor. */
  #moveToAnchor(): void {
    // The position limits the width, so measure the sheet at the left edge.
    this.#dialog.style.left = '0';
    const width = this.#dialog.offsetWidth;
    const maxLeft = innerWidth - width - SCREEN_MARGIN;

    const anchor = this.#anchor.getBoundingClientRect();
    // Jellyfin can hide the control bar. The anchor then has no position, so use the corner of the screen.
    const isVisible = anchor.width > 0;
    const left = isVisible ? anchor.left + (anchor.width - width) / 2 : maxLeft;
    const bottom = isVisible ? innerHeight - anchor.bottom : SCREEN_MARGIN;
    this.#dialog.style.left = `${Math.max(SCREEN_MARGIN, Math.min(left, maxLeft))}px`;
    this.#dialog.style.bottom = `${Math.max(SCREEN_MARGIN, bottom)}px`;
  }

  #handleKey(event: KeyboardEvent): void {
    // Jellyfin uses the same keys to seek, to pause and to leave the player.
    event.stopPropagation();
    if (event.key === 'ArrowDown' || (event.key === 'Tab' && !event.shiftKey)) this.#moveFocus(1);
    else if (event.key === 'ArrowUp' || event.key === 'Tab') this.#moveFocus(-1);
    else if (['Escape', 'Backspace', 'GoBack', 'BrowserBack', 'ArrowLeft'].includes(event.key)) this.#goBack(event.key);
    else return;
    event.preventDefault();
  }

  #moveFocus(step: 1 | -1): void {
    const buttons = this.#buttons();
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons.at((current + step) % buttons.length)?.focus();
  }

  #goBack(key: string): void {
    if (this.#page?.onBack) this.#page.onBack();
    else if (key !== 'ArrowLeft') this.close();
  }
}

function createTitle(title: string, onBack: (() => void) | undefined): HTMLElement {
  const header = document.createElement('div');
  header.className = 'anime4kSheetHeader';
  if (onBack) header.append(createIconButton('arrow_back', 'Back', onBack));
  const heading = document.createElement('h2');
  heading.textContent = title;
  header.append(heading);
  return header;
}

export function createIconButton(icon: string, label: string, onClick: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'paper-icon-button-light';
  button.title = label;
  button.setAttribute('aria-label', label);
  button.append(createIcon(icon));
  button.addEventListener('click', onClick);
  return button;
}

function createIcon(name: string): HTMLElement {
  const icon = document.createElement('span');
  icon.className = `material-icons ${name}`;
  icon.setAttribute('aria-hidden', 'true');
  return icon;
}

function createRow({ text, value, description, checked, disabled = false, isLink, onSelect }: SheetRow): HTMLElement {
  const row = document.createElement('button');
  row.type = 'button';
  row.className = 'listItem listItem-button actionSheetMenuItem emby-button';
  row.classList.toggle('anime4kSheetLink', isLink === true);
  row.disabled = disabled;
  row.addEventListener('click', onSelect);

  if (checked !== undefined) {
    const icon = createIcon('check');
    icon.classList.add('actionsheetMenuItemIcon', 'listItemIcon', 'listItemIcon-transparent');
    icon.style.visibility = checked ? 'visible' : 'hidden';
    row.setAttribute('aria-current', String(checked));
    row.append(icon);
  }

  const body = createText('listItemBody actionsheetListItemBody');
  body.append(createText('listItemBodyText actionSheetItemText', text));
  if (description) body.append(createText('listItemBodyText secondary', description));
  row.append(body);
  if (value) row.append(createText('listItemAside actionSheetItemAsideText', value));
  return row;
}

function createText(className: string, text = ''): HTMLElement {
  const element = document.createElement('div');
  element.className = className;
  element.textContent = text;
  return element;
}
