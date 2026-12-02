/**
 * Generación local de códigos QR.
 *
 * Antes el sistema enviaba el contenido a `api.qrserver.com`, exponiendo datos de
 * pacientes y de facturación a un tercero. Ahora el QR se codifica en el propio
 * cliente y se devuelve como SVG embebible (`data:` URI), sin ninguna petición de red.
 *
 * Se usa `QR.create` (síncrono) y se dibuja la matriz de módulos a mano para no
 * depender de `<canvas>`: así la misma función sirve en navegador, en tests y en
 * cualquier entorno Node.
 */

import { create as createQrCode } from 'qrcode';

export interface QrSvgOptions {
  /** Margen en módulos alrededor del código. */
  margin?: number;
  /** Ancho en píxeles del SVG resultante. */
  width?: number;
  /** Color de los módulos. */
  dark?: string;
  /** Color de fondo. */
  light?: string;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** Genera un SVG (string) con el QR del contenido indicado. */
export function buildQrSvg(text: string, options: QrSvgOptions = {}): string {
  const content = String(text ?? '');
  if (!content.trim()) {
    throw new Error('El contenido del código QR no puede estar vacío.');
  }

  const margin = Math.max(0, Math.floor(options.margin ?? 1));
  const width = Math.max(1, Math.floor(options.width ?? 160));
  const dark = options.dark ?? '#000000';
  const light = options.light ?? '#FFFFFF';

  const qr = createQrCode(content, { errorCorrectionLevel: 'M' });
  const moduleCount = qr.modules.size;
  const totalModules = moduleCount + margin * 2;
  const moduleSize = width / totalModules;

  const rects: string[] = [];
  for (let row = 0; row < moduleCount; row += 1) {
    for (let col = 0; col < moduleCount; col += 1) {
      if (!qr.modules.data[row * moduleCount + col]) continue;
      const x = ((col + margin) * moduleSize).toFixed(3);
      const y = ((row + margin) * moduleSize).toFixed(3);
      const size = (moduleSize + 0.02).toFixed(3);
      rects.push(`<rect x="${x}" y="${y}" width="${size}" height="${size}"/>`);
    }
  }

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${width}" viewBox="0 0 ${width} ${width}" role="img">`,
    `<rect width="${width}" height="${width}" fill="${escapeXml(light)}"/>`,
    `<g fill="${escapeXml(dark)}">`,
    rects.join(''),
    `</g>`,
    `</svg>`
  ].join('');
}

/**
 * Devuelve un `data:` URI listo para usar en `<img src>`.
 * No realiza ninguna petición externa.
 */
export function buildQrDataUrl(text: string, options: QrSvgOptions = {}): string {
  const svg = buildQrSvg(text, options);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
