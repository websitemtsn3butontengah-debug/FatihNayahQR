import { FIELD_LIMITS } from '../types';

const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_RAW_BYTES = 5 * 1024 * 1024; // 5 MB raw upload cap
const TARGET_MAX_CHARS = 140000; // safely below 150000 Firestore rule limit

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('File gambar tidak dapat dibaca.'));
    img.src = src;
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Gagal membaca file gambar.'));
      }
    };
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Resize and compress a selected madrasah logo into a safe base64 data URL
 * (PNG/JPEG/WebP only; SVG is rejected) sized to fit cleanly within Firestore limits.
 */
export async function processMadrasahLogoFile(file: File): Promise<string> {
  if (!ALLOWED_TYPES.includes(file.type)) {
    throw new Error('Format logo harus PNG, JPG, atau WebP.');
  }
  if (file.size > MAX_RAW_BYTES) {
    throw new Error('Ukuran file logo maksimal 5 MB.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImage(rawDataUrl);

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser tidak mendukung pemrosesan gambar.');
  }

  const sizes = [220, 180, 144, 112];
  const qualities = [0.88, 0.78, 0.65];

  for (const size of sizes) {
    const scale = Math.min(size / img.width, size / img.height, 1);
    const drawW = Math.max(1, Math.round(img.width * scale));
    const drawH = Math.max(1, Math.round(img.height * scale));

    canvas.width = drawW;
    canvas.height = drawH;
    ctx.clearRect(0, 0, drawW, drawH);
    ctx.drawImage(img, 0, 0, drawW, drawH);

    // Try WebP first (supports transparency and compact size)
    for (const q of qualities) {
      const webpUrl = canvas.toDataURL('image/webp', q);
      if (
        webpUrl.startsWith('data:image/webp;base64,') &&
        webpUrl.length <= TARGET_MAX_CHARS &&
        FIELD_LIMITS.logoUrlPattern.test(webpUrl)
      ) {
        return webpUrl;
      }
    }

    // Fallback to PNG if compact enough (preserves transparency everywhere)
    const pngUrl = canvas.toDataURL('image/png');
    if (
      pngUrl.startsWith('data:image/png;base64,') &&
      pngUrl.length <= TARGET_MAX_CHARS &&
      FIELD_LIMITS.logoUrlPattern.test(pngUrl)
    ) {
      return pngUrl;
    }

    // Final fallback to JPEG on white background
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, drawW, drawH);
    ctx.globalCompositeOperation = 'source-over';
    for (const q of qualities) {
      const jpegUrl = canvas.toDataURL('image/jpeg', q);
      if (
        jpegUrl.startsWith('data:image/jpeg;base64,') &&
        jpegUrl.length <= TARGET_MAX_CHARS &&
        FIELD_LIMITS.logoUrlPattern.test(jpegUrl)
      ) {
        return jpegUrl;
      }
    }
  }

  throw new Error('Logo terlalu besar setelah dikompresi. Gunakan gambar yang lebih sederhana.');
}
