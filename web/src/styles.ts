const CSS = `
.anime4kCanvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  background: #000;
  pointer-events: none;
}

/* Jellyfin gives this layer "order: -1", which puts it below the canvas. */
.videoPlayerContainer .libassjs-canvas-parent {
  z-index: 1;
}

/* The size and the width are the same as those of the native cues in Jellyfin. */
.anime4kCues {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  font-size: 170%;
  line-height: normal;
  pointer-events: none;
}

.anime4kCues-top {
  justify-content: flex-start;
}

.anime4kCue {
  max-width: 70%;
  text-align: center;
  white-space: pre-line;
}
`;

export function addStyles(): void {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.append(style);
}
