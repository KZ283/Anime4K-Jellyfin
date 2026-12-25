/** Returns why WebGPU is not available, or `undefined` if the browser offers it. */
export function webGpuProblem(): string | undefined {
  if ('gpu' in navigator) return undefined;
  return isSecureContext ? 'This browser does not support WebGPU' : 'This address does not permit WebGPU';
}

/**
 * Returns the address of the browser setting that permits WebGPU on this plain HTTP address.
 * Only Chromium browsers have this setting.
 */
export function insecureOriginSettingUrl(): string | undefined {
  if (isSecureContext || !('chrome' in window)) return undefined;
  return `${browserScheme()}://flags/#unsafely-treat-insecure-origin-as-secure`;
}

function browserScheme(): string {
  if ('brave' in navigator) return 'brave';
  return navigator.userAgent.includes('Edg/') ? 'edge' : 'chrome';
}
