export interface FrameLoopOptions {
  readonly video: HTMLVideoElement;
  readonly render: () => Promise<void> | void;
  readonly onFirstFrame: () => void;
  readonly onError: (error: unknown) => void;
  /** Stops the loop. */
  readonly signal: AbortSignal;
}

/** Renders each new video frame. It skips frames if the GPU is too slow, but it always renders the newest one. */
export function startFrameLoop({ video, render, onFirstFrame, onError, signal }: FrameLoopOptions): void {
  let rendering = false;
  let hasNewFrame = false;
  let isFirstFrame = true;

  const renderNewestFrame = async (): Promise<void> => {
    hasNewFrame = true;
    if (rendering) return;
    rendering = true;
    try {
      while (hasNewFrame && !signal.aborted) {
        hasNewFrame = false;
        await render();
      }
      if (isFirstFrame && !signal.aborted) {
        isFirstFrame = false;
        onFirstFrame();
      }
    } catch (error) {
      if (!signal.aborted) onError(error);
    } finally {
      rendering = false;
    }
  };

  let request = 0;
  const waitForFrame = (): void => {
    request = video.requestVideoFrameCallback(() => {
      waitForFrame();
      void renderNewestFrame();
    });
  };
  signal.addEventListener('abort', () => video.cancelVideoFrameCallback(request));

  waitForFrame();
  // A paused video sends no new frame, so render the frame that is already visible.
  if (video.readyState >= video.HAVE_CURRENT_DATA) void renderNewestFrame();
}
