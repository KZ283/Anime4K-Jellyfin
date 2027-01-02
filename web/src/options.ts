export interface Option<Value> {
  readonly value: Value;
  readonly label: string;
  readonly description?: string;
}

export type Preset = 'A' | 'B' | 'C' | 'AA' | 'BB' | 'CA';
export type RendererChoice = 'Auto' | 'WebGPU' | 'WebGL';

/** The effects that run after the upscale. Only the WebGPU renderer has them. */
export interface LineEffectSettings {
  readonly darkenLines: boolean;
  readonly thinLines: boolean;
}

export const PRESETS: readonly Option<Preset>[] = [
  { value: 'A', label: 'A', description: 'For blurry video, such as most 1080p anime' },
  { value: 'B', label: 'B', description: 'For video with hard edges, such as most 720p anime' },
  { value: 'C', label: 'C', description: 'For sharp video and old 480p anime' },
  // The Anime4K authors recommend the double presets only for an enlargement of two times or more.
  { value: 'AA', label: 'A+A', description: 'Stronger than A. Only for small video on a large screen' },
  { value: 'BB', label: 'B+B', description: 'Stronger than B. Only for small video on a large screen' },
  { value: 'CA', label: 'C+A', description: 'Stronger than C. Only for small video on a large screen' },
];

export const RENDERER_CHOICES: readonly Option<RendererChoice>[] = [
  { value: 'Auto', label: 'Auto', description: 'WebGPU first, then WebGL' },
  { value: 'WebGPU', label: 'WebGPU', description: 'Best quality' },
  { value: 'WebGL', label: 'WebGL', description: 'Less GPU load' },
];

/** The value 0 means the height of the screen. */
export const MAX_HEIGHTS: readonly Option<number>[] = [
  { value: 0, label: 'Screen' },
  { value: 2160, label: '2160p' },
  { value: 1440, label: '1440p' },
  { value: 1080, label: '1080p' },
];

export function labelOf<Value>(options: readonly Option<Value>[], value: Value): string {
  return options.find((option) => option.value === value)?.label ?? String(value);
}
