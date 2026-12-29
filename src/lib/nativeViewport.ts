/** Lock page magnification only inside the installed Android app.
 * Keep the ordinary web site zoomable for accessibility; use the device's CSS
 * viewport rather than absolute pixels, and never intercept scrolling or touch events.
 */
type NativeWindow = {
  Capacitor?: { getPlatform?: () => string };
  SfogliaNative?: { getInstalledAppVersion?: () => string };
};
export const RESPONSIVE_ANDROID_VIEWPORT = 'width=device-width, initial-scale=1.0, minimum-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover';
export function configureNativeViewport(
  nativeWindow: NativeWindow,
  doc: Pick<Document,'querySelector'>
): boolean {
  let isAndroid = typeof nativeWindow.SfogliaNative?.getInstalledAppVersion === 'function';
  try { isAndroid ||= nativeWindow.Capacitor?.getPlatform?.() === 'android'; } catch { /* Native bridge still suffices. */ }
  if (!isAndroid) return false;
  const viewport = doc.querySelector('meta[name="viewport"]');
  if (!viewport) return false;
  viewport.setAttribute('content', RESPONSIVE_ANDROID_VIEWPORT);
  return true;
}
