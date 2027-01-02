import {
  type LineEffectSettings,
  MAX_HEIGHTS,
  type Option,
  type Preset,
  PRESETS,
  RENDERER_CHOICES,
  type RendererChoice,
} from './options.ts';

export interface Settings extends LineEffectSettings {
  readonly enabled: boolean;
  readonly preset: Preset;
  readonly renderer: RendererChoice;
  /** The value 0 means the height of the screen. */
  readonly maxHeight: number;
}

/** The answer of the server. Jellyfin writes the first letter of each name as a capital letter. */
interface ServerDefaults {
  readonly Enabled: boolean;
  readonly Preset: Preset;
  readonly DarkenLines: boolean;
  readonly ThinLines: boolean;
  readonly Renderer: RendererChoice;
  readonly MaxHeight: number;
}

const STORAGE_PREFIX = 'anime4k-jellyfin.';

let defaults: Settings = {
  enabled: false,
  preset: 'A',
  darkenLines: false,
  thinLines: false,
  renderer: 'Auto',
  maxHeight: 0,
};

/** Loads the values that the administrator selected. They apply until the user selects a different value. */
export async function loadDefaults(): Promise<void> {
  const response = await fetch(new URL('../defaults', import.meta.url));
  if (!response.ok) throw new Error(`The server answered with ${response.status}`);
  const values = await response.json() as ServerDefaults;
  defaults = {
    enabled: values.Enabled,
    preset: values.Preset,
    darkenLines: values.DarkenLines,
    thinLines: values.ThinLines,
    renderer: values.Renderer,
    maxHeight: values.MaxHeight,
  };
}

export function getSettings(): Settings {
  return {
    enabled: readSwitch('enabled') ?? defaults.enabled,
    preset: readOption('preset', PRESETS) ?? defaults.preset,
    darkenLines: readSwitch('darkenLines') ?? defaults.darkenLines,
    thinLines: readSwitch('thinLines') ?? defaults.thinLines,
    renderer: readOption('renderer', RENDERER_CHOICES) ?? defaults.renderer,
    maxHeight: readOption('maxHeight', MAX_HEIGHTS) ?? defaults.maxHeight,
  };
}

/** Saves the changed values in this browser. */
export function saveSettings(changes: Partial<Settings>): void {
  for (const [name, value] of Object.entries(changes)) localStorage.setItem(STORAGE_PREFIX + name, String(value));
}

/** Returns the saved value, or `undefined` if there is no value. */
function readSwitch(name: keyof Settings): boolean | undefined {
  const saved = localStorage.getItem(STORAGE_PREFIX + name);
  return saved === null ? undefined : saved === 'true';
}

/** Returns the saved value, or `undefined` if there is no value or if this version does not know it. */
function readOption<Value>(name: keyof Settings, options: readonly Option<Value>[]): Value | undefined {
  const saved = localStorage.getItem(STORAGE_PREFIX + name);
  return options.find(({ value }) => String(value) === saved)?.value;
}
