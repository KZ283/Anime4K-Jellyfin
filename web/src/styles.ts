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

/* The menu does not make the video dark, because the user must see the effect of a change. */
.anime4kSheetLayer {
  position: fixed;
  inset: 0;
}

.anime4kSheet {
  position: fixed;
  margin: 0;
  min-width: 17em;
  max-width: calc(100vw - 20px);
  max-height: calc(100vh - 20px);
  animation: scaleup 140ms ease-out;
}

.anime4kSheet .secondary {
  font-size: 90%;
  opacity: 0.7;
  white-space: normal;
}

.anime4kSheet .actionSheetMenuItem:disabled {
  opacity: 1;
}

.anime4kSheet .actionSheetMenuItem:disabled .actionSheetItemText {
  opacity: 0.45;
}

.anime4kSheetLink .actionSheetItemText {
  color: #00a4dc;
  color: var(--jf-palette-primary-main, #00a4dc);
}

.anime4kSheetHeader {
  display: flex;
  align-items: center;
  padding: 0.3em 0.5em;
}

.anime4kSheetHeader h2 {
  margin: 0 0 0 0.35em;
  font-size: 1.2em;
  font-weight: 400;
}

.anime4kStatus {
  margin-top: 0.4em;
  padding: 0.6em 1.1em;
  border-top: 1px solid rgba(255, 255, 255, 0.12);
  line-height: 1.45;
}

.anime4kHelp {
  max-width: 30em;
  padding: 0.2em 1.1em 0.6em;
  line-height: 1.5;
}

.anime4kHelp p {
  margin: 0;
}

.anime4kHelp ol {
  margin: 0.8em 0;
  padding-left: 1.3em;
}

.anime4kHelp li + li {
  margin-top: 0.7em;
}

.anime4kCopyField {
  display: flex;
  align-items: center;
  margin-top: 0.35em;
  padding-left: 0.6em;
  background: rgba(255, 255, 255, 0.07);
}

.anime4kCopyField code {
  flex: 1;
  padding: 0.4em 0;
  overflow-wrap: anywhere;
  user-select: text;
}

@media (prefers-reduced-motion: reduce) {
  .anime4kSheet {
    animation: none;
  }
}
`;

export function addStyles(): void {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.append(style);
}
