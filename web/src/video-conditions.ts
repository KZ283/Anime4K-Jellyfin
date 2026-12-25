/** Larger videos need too much GPU time, and Anime4K gives them almost no advantage. */
const MAX_VIDEO_HEIGHT = 1440;

/** The names of the HDR brightness curves. */
const HDR_TRANSFERS: readonly (string | undefined)[] = ['pq', 'hlg'];

/** Resolves when the page can read the current frame of the video. */
export async function waitForFrame(video: HTMLVideoElement, signal: AbortSignal): Promise<void> {
  if (video.readyState < video.HAVE_CURRENT_DATA) {
    await new Promise((resolve) => {
      video.addEventListener('loadeddata', resolve, { once: true, signal });
    });
  }
  // The frame can become readable some milliseconds after `loadeddata`. A paused video sends no callback later.
  if (!readTransfer(video)) await new Promise((resolve) => video.requestVideoFrameCallback(resolve));
}

/** Returns why normal video is better than the upscale, or `undefined` if the upscale is useful. */
export function reasonForNormalVideo(video: HTMLVideoElement): string | undefined {
  if (document.pictureInPictureElement === video) return 'Picture-in-picture is open';
  if (video.videoHeight > MAX_VIDEO_HEIGHT) return 'The video already has a high resolution';
  if (isHdr(video)) return 'The video is HDR';
  return undefined;
}

function isHdr(video: HTMLVideoElement): boolean {
  return HDR_TRANSFERS.includes(readTransfer(video));
}

/** Returns the brightness curve of the current frame, or `undefined` if the frame is not readable. */
function readTransfer(video: HTMLVideoElement): string | undefined {
  try {
    const frame = new VideoFrame(video);
    const { transfer } = frame.colorSpace;
    frame.close();
    return transfer ?? 'unknown';
  } catch {
    return undefined;
  }
}
