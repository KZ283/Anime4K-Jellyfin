import { onAbort } from './abort.ts';

export interface FrameLoopOptions {
  readonly video: HTMLVideoElement;
  readonly render: () => Promise<void> | void;
  readonly onRendered: () => void;
  readonly onError: (error: unknown) => void;
  /** Stops the loop. */
  readonly signal: AbortSignal;
}

/** Renders each new video frame. It skips frames if the GPU is too slow, but it always renders the newest one. */
export function startFrameLoop({ video, render, onRendered, onError, signal }: FrameLoopOptions): void {
  let rendering = false;
  let hasNewFrame = false;

  const renderNewestFrame = async (): Promise<void> => {
    hasNewFrame = true;
    if (rendering) return;
    rendering = true;
    try {
      while (hasNewFrame && !signal.aborted) {
        hasNewFrame = false;
        await render();
        if (!signal.aborted) onRendered();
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
  onAbort(signal, () => video.cancelVideoFrameCallback(request));

  waitForFrame();
  // A paused video sends no new frame, so render the frame that is already visible.
  void renderNewestFrame();
}
