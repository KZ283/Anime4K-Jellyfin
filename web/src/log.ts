/** Writes a message for developers. Browsers hide these messages by default. */
export function log(message: string, ...details: unknown[]): void {
  console.debug(`[Anime4K] ${message}`, ...details);
}
