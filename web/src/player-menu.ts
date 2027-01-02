import { ActionSheet, type SheetPage, type SheetRow } from './jellyfin/action-sheet.ts';
import { labelOf, type LineEffectSettings, MAX_HEIGHTS, type Option, PRESETS, RENDERER_CHOICES } from './options.ts';
import type { Settings } from './settings.ts';
import type { UpscalerState } from './upscaler.ts';
import { createWebGpuHelp } from './webgpu-help.ts';
import { insecureOriginSettingUrl, webGpuProblem } from './webgpu-support.ts';

export interface PlayerMenuOptions {
  readonly anchor: HTMLElement;
  readonly getSettings: () => Settings;
  readonly onChange: (changes: Partial<Settings>) => void;
  readonly onClose: () => void;
}

/** The numbers of the rows in the main page. The focus returns to a row after its list closes. */
const ROW = { enabled: 0, preset: 1, lineEffects: 2, renderer: 3, maxHeight: 4, webGpuHelp: 5 };

/** The menu that opens with the button in the player. */
export class PlayerMenu {
  readonly #options: PlayerMenuOptions;
  readonly #sheet: ActionSheet;
  readonly #status = document.createElement('div');
  #activeRenderer: string | undefined;

  constructor(options: PlayerMenuOptions) {
    this.#options = options;
    this.#status.className = 'anime4kStatus';
    this.#sheet = new ActionSheet(options.anchor, 'Anime4K', options.onClose);
    this.#showMain(ROW.enabled);
  }

  close(): void {
    this.#sheet.close();
  }

  showStatus(state: UpscalerState, framesPerSecond: number | undefined): void {
    this.#activeRenderer = state.status === 'active' ? state.renderer : undefined;
    const [text, detail] = describeStatus(state, framesPerSecond);
    const detailElement = document.createElement('div');
    detailElement.className = 'secondary';
    detailElement.textContent = detail ?? '';
    this.#status.replaceChildren(text, ...(detail ? [detailElement] : []));
  }

  #showMain(focus: number): void {
    const settings = this.#options.getSettings();
    const { enabled, preset, renderer, maxHeight } = settings;
    const helpUrl = insecureOriginSettingUrl();
    this.#sheet.show({
      content: [
        { text: 'Upscale', value: onOrOff(enabled), onSelect: () => this.#change({ enabled: !enabled }, ROW.enabled) },
        { text: 'Preset', value: labelOf(PRESETS, preset), onSelect: () => this.#showPresets() },
        { text: 'Line effects', value: describeLineEffects(settings), onSelect: () => this.#showLineEffects() },
        { text: 'Renderer', value: labelOf(RENDERER_CHOICES, renderer), onSelect: () => this.#showRenderers() },
        { text: 'Maximum height', value: labelOf(MAX_HEIGHTS, maxHeight), onSelect: () => this.#showMaxHeights() },
        this.#status,
        ...(helpUrl ? [{ text: 'Enable WebGPU', isLink: true, onSelect: () => this.#showWebGpuHelp(helpUrl) }] : []),
      ],
    }, focus);
  }

  #change(changes: Partial<Settings>, focus: number): void {
    this.#options.onChange(changes);
    this.#showMain(focus);
  }

  #showPresets(): void {
    this.#showChoices('Preset', 'preset', PRESETS);
  }

  /** The page stays open after a change, so that the user can compare the results. */
  #showLineEffects(focus = 0): void {
    const { darkenLines, thinLines, renderer } = this.#options.getSettings();
    const problem = webGpuProblem();
    // With WebGL, the user must be able to switch the effects off: they can be the reason why WebGPU was too slow.
    const hint = problem ?? ([renderer, this.#activeRenderer].includes('WebGL') ? 'Only the WebGPU renderer shows this effect' : undefined);
    const change = (changes: Partial<Settings>, row: number): void => {
      this.#options.onChange(changes);
      this.#showLineEffects(row);
    };
    this.#sheet.show(this.#subPage('Line effects', [
      {
        text: 'Darken lines',
        value: onOrOff(darkenLines),
        description: hint ?? 'Gives the lines a darker edge',
        disabled: problem !== undefined,
        onSelect: () => change({ darkenLines: !darkenLines }, 0),
      },
      {
        text: 'Thin lines',
        value: onOrOff(thinLines),
        description: hint ?? 'Makes thick lines a little thinner',
        disabled: problem !== undefined,
        onSelect: () => change({ thinLines: !thinLines }, 1),
      },
    ], ROW.lineEffects), problem ? undefined : focus); // A disabled row cannot have the focus.
  }

  #showRenderers(): void {
    const problem = webGpuProblem();
    const choices = RENDERER_CHOICES.map((choice) => (
      choice.value === 'WebGPU' && problem ? { ...choice, description: problem, disabled: true } : choice
    ));
    this.#showChoices('Renderer', 'renderer', choices);
  }

  #showMaxHeights(): void {
    this.#showChoices('Maximum height', 'maxHeight', MAX_HEIGHTS);
  }

  /** The list stays open after a selection, so that the user can compare the results. */
  #showChoices<Name extends 'preset' | 'renderer' | 'maxHeight'>(
    title: string,
    name: Name,
    choices: readonly (Option<Settings[Name]> & { disabled?: boolean })[],
  ): void {
    const current = this.#options.getSettings()[name];
    const rows = choices.map(({ value, label, description, disabled = false }): SheetRow => ({
      text: label,
      description,
      disabled,
      checked: value === current,
      onSelect: () => {
        this.#options.onChange({ [name]: value });
        this.#showChoices(title, name, choices);
      },
    }));
    this.#sheet.show(this.#subPage(title, rows, ROW[name]));
  }

  #showWebGpuHelp(settingUrl: string): void {
    this.#sheet.show(this.#subPage('Enable WebGPU', [createWebGpuHelp(settingUrl)], ROW.webGpuHelp));
  }

  #subPage(title: string, content: SheetPage['content'], rowInMain: number): SheetPage {
    return { title, content, onBack: () => this.#showMain(rowInMain) };
  }
}

function onOrOff(isOn: boolean): string {
  return isOn ? 'On' : 'Off';
}

function describeLineEffects({ darkenLines, thinLines }: LineEffectSettings): string {
  if (darkenLines && thinLines) return 'Darken, thin';
  if (darkenLines) return 'Darken';
  return thinLines ? 'Thin' : 'Off';
}

/** Returns the status in one line, and the reason if the plugin does not use the best renderer. */
function describeStatus(state: UpscalerState, framesPerSecond: number | undefined): [text: string, detail?: string | undefined] {
  switch (state.status) {
    case 'stopped': return ['Normal video'];
    case 'starting': return ['Starting'];
    case 'active': {
      const speed = framesPerSecond === undefined ? '' : `, ${Math.round(framesPerSecond)} fps`;
      return [state.renderer + speed, state.problem];
    }
    case 'unavailable': return ['Normal video', state.reason];
  }
}
