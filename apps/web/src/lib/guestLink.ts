/**
 * The guest link of the greeting wall and its QR code. The QR code may point to an own short link
 * instead (it must lead to the guest link).
 */
import QRCode from 'qrcode';
import type { SessionState } from '@spectrastage/shared';

export function guestUrl(code: string): string {
  return `${location.origin}/g/${code}`;
}

/** The address the QR code encodes (own short link or the guest link). */
export function qrTarget(gw: NonNullable<SessionState['guestWall']>): string {
  return gw.qrUrl || guestUrl(gw.code);
}

const cache = new Map<string, { size: number; dark(x: number, y: number): boolean }>();

/** QR modules of a text (cached). */
export function qrMatrix(text: string): { size: number; dark(x: number, y: number): boolean } {
  let m = cache.get(text);
  if (!m) {
    const q = QRCode.create(text, { errorCorrectionLevel: 'M' });
    const size = q.modules.size;
    const data = q.modules.data;
    m = { size, dark: (x, y) => !!data[y * size + x] };
    cache.set(text, m);
  }
  return m;
}

/** QR code as an SVG data URL (controller: to show and print). */
export function qrSvg(text: string): Promise<string> {
  return QRCode.toString(text, { type: 'svg', errorCorrectionLevel: 'M', margin: 2 }).then(
    (svg) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
  );
}
