import type { jsPDF } from 'jspdf';

export const CLINIC_BRAND_NAME = '+ Ortodoncia';
export const CLINIC_LOGO_PATH = '/assets/aistudio/WhatsApp_Image_2026-10-19_at_17.26.28_e86d9714.jpeg';
export const CLINIC_IG_HANDLE = '@MAS_ORTODONCIA';
export const CLINIC_EMAIL = 'contacto@masortodoncia.com';

let cachedLogoSrc = '';
let cachedLogoDataUrl: string | null = null;

export function resolveClinicLogoSrc(logoUrl?: string): string {
  const trimmed = (logoUrl || '').trim();
  return trimmed || CLINIC_LOGO_PATH;
}

export function getCachedClinicLogoDataUrl(preferredUrl?: string): string | null {
  const trimmed = (preferredUrl || '').trim();
  if (trimmed.startsWith('data:image/')) {
    return trimmed;
  }
  return cachedLogoDataUrl;
}

export function preloadClinicLogoDataUrl(src: string = CLINIC_LOGO_PATH): Promise<string | null> {
  const resolved = resolveClinicLogoSrc(src);
  if (resolved.startsWith('data:image/')) {
    cachedLogoSrc = resolved;
    cachedLogoDataUrl = resolved;
    return Promise.resolve(resolved);
  }
  if (cachedLogoDataUrl && cachedLogoSrc === resolved) {
    return Promise.resolve(cachedLogoDataUrl);
  }
  if (typeof window === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 400;
        canvas.height = img.naturalHeight || 225;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = '#efefef';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
        cachedLogoSrc = resolved;
        cachedLogoDataUrl = dataUrl;
        resolve(dataUrl);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = resolved;
  });
}

export function drawPdfClinicLogo(
  doc: jsPDF,
  opts: {
    x: number;
    y: number;
    w: number;
    h: number;
    logoDataUrl?: string | null;
    clinicName?: string;
  }
): void {
  const dataUrl = opts.logoDataUrl ?? getCachedClinicLogoDataUrl();
  if (
    dataUrl &&
    dataUrl.startsWith('data:image/') &&
    typeof (doc as unknown as { addImage?: unknown }).addImage === 'function'
  ) {
    const isPng = dataUrl.startsWith('data:image/png');
    try {
      doc.addImage(dataUrl, isPng ? 'PNG' : 'JPEG', opts.x, opts.y, opts.w, opts.h);
      return;
    } catch {
      // Fall through to vector emblem if image encoding is unsupported
    }
  }

  // Fallback vector emblem in gold/slate when running headless/Node.js tests
  const centerX = opts.x + opts.w / 2;
  doc.setDrawColor(184, 146, 66);
  doc.setLineWidth(0.95);
  doc.roundedRect(centerX - 8.5, opts.y, 17, 17, 4.5, 4.5, 'S');
  doc.setDrawColor(161, 121, 46);
  doc.line(centerX - 3, opts.y + 7, centerX + 3, opts.y + 7);
  doc.line(centerX, opts.y + 4, centerX, opts.y + 10);
  doc.line(centerX - 7, opts.y + 12.5, centerX + 7, opts.y + 12.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(120, 90, 34);
  doc.text((opts.clinicName || CLINIC_BRAND_NAME).toUpperCase(), centerX, opts.y + 22, {
    align: 'center'
  });
}
