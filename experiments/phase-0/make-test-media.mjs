/**
 * Creates the test videos in .local/media-src and one episode for each subtitle type in .local/media.
 *
 *   node experiments/phase-0/make-test-media.mjs
 *
 * Needs ffmpeg in the PATH. All pictures are generated, so the files contain no copyrighted material.
 */
import { execFile } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const local = path.resolve(import.meta.dirname, '../../.local');
const sources = path.join(local, 'media-src');
const season = path.join(local, 'media/Shows/Upscale Test/Season 01');
const DURATION = 120;

const ffmpeg = (...args) => run('ffmpeg', ['-v', 'error', '-y', ...args], { cwd: sources });

const srt = `1
00:00:00,500 --> 00:01:55,000
SUBTITLE-TEST srt
`;

const ass = `[Script Info]
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, OutlineColour, Bold, BorderStyle, Outline, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Arial,90,&H0000FFFF,&H00000000,1,1,4,2,60,60,80,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:00.50,0:01:55.00,Default,,0,0,0,,SUBTITLE-TEST ass
`;

const u16 = (value) => [(value >> 8) & 0xff, value & 0xff];
const u24 = (value) => [(value >> 16) & 0xff, ...u16(value)];

/** Creates a minimal PGS (Blu-ray) subtitle file that shows one white box near the bottom of a 1080p picture. */
function pgsWithWhiteBox({ start, end }) {
  const [x, y, width, height] = [660, 880, 600, 100];
  const WHITE = 1;
  const segment = (seconds, type, body) => {
    const pts = Buffer.alloc(8);
    pts.writeUInt32BE(seconds * 90000);
    return Buffer.concat([Buffer.from('PG'), pts, Buffer.from([type, ...u16(body.length), ...body])]);
  };
  const composition = (number, objects) => [...u16(1920), ...u16(1080), 0x10, ...u16(number), 0x80, 0, 0, objects.length, ...objects.flat()];
  const windows = [1, 0, ...u16(x), ...u16(y), ...u16(width), ...u16(height)];
  const palette = [0, 0, WHITE, 235, 128, 128, 255];
  const line = [0, 0xc0 | (width >> 8), width & 0xff, WHITE, 0, 0];
  const pixels = Array.from({ length: height }, () => line).flat();
  const object = [...u16(0), 0, 0xc0, ...u24(pixels.length + 4), ...u16(width), ...u16(height), ...pixels];

  return Buffer.concat([
    segment(start, 0x16, composition(0, [[...u16(0), 0, 0, ...u16(x), ...u16(y)]])),
    segment(start, 0x17, windows),
    segment(start, 0x14, palette),
    segment(start, 0x15, object),
    segment(start, 0x80, []),
    segment(end, 0x16, composition(1, [])),
    segment(end, 0x17, windows),
    segment(end, 0x80, []),
  ]);
}

await mkdir(sources, { recursive: true });
await mkdir(season, { recursive: true });
await writeFile(path.join(sources, 'text.srt'), srt);
await writeFile(path.join(sources, 'styled.ass'), ass);
await writeFile(path.join(sources, 'bitmap.sup'), pgsWithWhiteBox({ start: 1, end: 115 }));

await Promise.all([[854, 480], [1280, 720], [1920, 1080]].map(([width, height]) => ffmpeg(
  '-f', 'lavfi', '-i', `testsrc2=s=${width}x${height}:r=24:d=${DURATION}`,
  '-f', 'lavfi', '-i', `sine=f=330:d=${DURATION}`,
  '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-g', '48', '-c:a', 'aac',
  `v${height}.mp4`,
)));

await Promise.all(['text.srt', 'styled.ass', 'bitmap.sup'].map((subtitles, index) => ffmpeg(
  '-i', 'v1080.mp4', '-i', subtitles, '-map', '0', '-map', '1', '-c', 'copy',
  path.join(season, `Upscale Test S01E0${index + 1}.mkv`),
)));
