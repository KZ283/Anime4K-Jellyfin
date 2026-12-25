// Runs in the test page. Imitates how Jellyfin 12.4 opens and closes its video player.
import { PlayerMonitor, type Player } from '../src/jellyfin/player-monitor.ts';

const reports: string[] = [];
const canvas = document.createElement('canvas');
const context = canvas.getContext('2d')!;

function currentVideo(): HTMLVideoElement {
  return document.querySelector<HTMLVideoElement>('video.htmlvideoplayer')!;
}

function record(event: string, { container, video }: Player): void {
  const isPair = container.className === 'videoPlayerContainer' && video.className === 'htmlvideoplayer';
  reports.push(isPair ? event : `${event} with wrong elements`);
}

const monitor = new PlayerMonitor({
  onAttached: (player) => record('attached', player),
  onVideoReady: (player) => record(`ready ${player.video.videoWidth}x${player.video.videoHeight}`, player),
  onRemoved: (player) => record('removed', player),
});

function openPlayer(): void {
  const container = document.createElement('div');
  container.className = 'videoPlayerContainer';
  container.innerHTML = '<video class="htmlvideoplayer" autoplay muted playsinline></video>';
  document.body.insertBefore(container, document.body.firstChild);
}

function closePlayer(): void {
  const video = currentVideo();
  const container = video.parentElement!;
  video.srcObject = null;
  video.remove();
  container.remove();
}

function resizeVideo(width: number, height: number): void {
  canvas.width = width;
  canvas.height = height;
}

function playSource(width: number, height: number): void {
  resizeVideo(width, height);
  currentVideo().srcObject = canvas.captureStream();
}

// A canvas stream sends a frame only after the canvas changes.
setInterval(() => {
  context.fillStyle = `hsl(${performance.now() % 360} 50% 50%)`;
  context.fillRect(0, 0, canvas.width, canvas.height);
}, 20);

const fakeJellyfin = { reports, monitor, currentVideo, openPlayer, closePlayer, playSource, resizeVideo };

declare global {
  var jellyfin: typeof fakeJellyfin;
}
globalThis.jellyfin = fakeJellyfin;
