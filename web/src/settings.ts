import { MAX_HEIGHTS, type Option, type Preset, PRESETS, RENDERER_CHOICES, type RendererChoice } from './options.ts';

export interface Settings {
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
  readonly Renderer: RendererChoice;
  readonly MaxHeight: number;
}

const STORAGE_PREFIX = 'anime4k-jellyfin.';

let defaults: Settings = { enabled: false, preset: 'A', renderer: 'Auto', maxHeight: 0 };

/** Loads the values that the administrator selected. They apply until the user selects a different value. */
export async function loadDefaults(): Promise<void> {
  const response = await fetch(new URL('../defaults', import.meta.url));
  if (!response.ok) throw new Error(`The server answered with ${response.status}`);
  const { Enabled, Preset, Renderer, MaxHeight } = await response.json() as ServerDefaults;
  defaults = { enabled: Enabled, preset: Preset, renderer: Renderer, maxHeight: MaxHeight };
}

export function getSettings(): Settings {
  const enabled = localStorage.getItem(`${STORAGE_PREFIX}enabled`);
  return {
    enabled: enabled === null ? defaults.enabled : enabled === 'true',
    preset: readOption('preset', PRESETS) ?? defaults.preset,
    renderer: readOption('renderer', RENDERER_CHOICES) ?? defaults.renderer,
    maxHeight: readOption('maxHeight', MAX_HEIGHTS) ?? defaults.maxHeight,
  };
}

/** Saves the changed values in this browser. */
export function saveSettings(changes: Partial<Settings>): void {
  for (const [name, value] of Object.entries(changes)) localStorage.setItem(STORAGE_PREFIX + name, String(value));
}

/** Returns the saved value, or `undefined` if there is no value or if this version does not know it. */
function readOption<Value>(name: keyof Settings, options: readonly Option<Value>[]): Value | undefined {
  const saved = localStorage.getItem(STORAGE_PREFIX + name);
  return options.find(({ value }) => String(value) === saved)?.value;
}
