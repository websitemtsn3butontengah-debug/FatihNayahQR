import type { Student } from '../types';
import { FIELD_LIMITS } from '../types';

const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_RAW_BYTES = 5 * 1024 * 1024;
const TARGET_MAX_CHARS = 32000; // safely below 35000 Firestore rule limit

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('File foto tidak dapat dibaca.'));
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
        reject(new Error('Gagal membaca file foto.'));
      }
    };
    reader.onerror = () => reject(new Error('Gagal membaca file foto.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Center-crop (slightly top-biased for portraits) and compress a student photo
 * into a compact safe base64 data URL (WebP/JPEG/PNG; SVG rejected).
 */
export async function processStudentPhotoFile(file: File): Promise<string> {
  if (!ALLOWED_TYPES.includes(file.type)) {
    throw new Error('Format foto harus PNG, JPG, atau WebP.');
  }
  if (file.size > MAX_RAW_BYTES) {
    throw new Error('Ukuran file foto maksimal 5 MB.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImage(rawDataUrl);

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser tidak mendukung pemrosesan gambar.');
  }

  // Square portrait crop with gentle top bias so heads are framed well
  const side = Math.min(img.width, img.height);
  const sx = Math.max(0, (img.width - side) / 2);
  const sy = Math.max(0, (img.height - side) * 0.25);

  const sizes = [144, 120, 96];
  const qualities = [0.8, 0.7, 0.58];

  for (const size of sizes) {
    canvas.width = size;
    canvas.height = size;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);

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

  throw new Error('Foto terlalu kompleks untuk dikompresi. Gunakan foto yang lebih sederhana.');
}

function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Automatically match an uploaded photo filename to a student record:
 * 1) Exact NISN (full stem or separated token, e.g. "0091234567.jpg" or "0091234567_ahmad.jpg")
 * 2) Exact normalized name (e.g. "Ahmad_Fauzan.jpg" or "Ahmad Fauzan.png")
 * 3) Unique substring match on student name (min 6 chars)
 */
export function matchPhotoFilenameToStudent(
  filename: string,
  students: Student[]
): { student: Student | null; reason: 'nisn' | 'name' | null } {
  const stem = filename.replace(/\.[^.]+$/, '').trim();
  if (!stem) return { student: null, reason: null };

  const stemLower = stem.toLowerCase();
  const tokens = stem.split(/[^a-zA-Z0-9_-]+/).filter(Boolean);

  // 1. Exact NISN match
  for (const s of students) {
    const nisnLower = s.nisn.toLowerCase();
    if (stemLower === nisnLower) {
      return { student: s, reason: 'nisn' };
    }
    if (tokens.some((t) => t.toLowerCase() === nisnLower)) {
      return { student: s, reason: 'nisn' };
    }
  }

  // Also check if stem contains a long NISN (>= 6 chars) uniquely
  const nisnContains = students.filter(
    (s) => s.nisn.length >= 6 && stemLower.includes(s.nisn.toLowerCase())
  );
  if (nisnContains.length === 1) {
    return { student: nisnContains[0], reason: 'nisn' };
  }

  // 2. Exact normalized name match
  const normStem = normalizeText(stem);
  if (normStem.length >= 2) {
    const exactName = students.filter((s) => normalizeText(s.name) === normStem);
    if (exactName.length === 1) {
      return { student: exactName[0], reason: 'name' };
    }
  }

  // 3. Unique partial name match (only when filename stem is long enough)
  if (normStem.length >= 6) {
    const partial = students.filter((s) => {
      const n = normalizeText(s.name);
      return n.includes(normStem) || (n.length >= 6 && normStem.includes(n));
    });
    if (partial.length === 1) {
      return { student: partial[0], reason: 'name' };
    }
  }

  return { student: null, reason: null };
}

export function getStudentInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'S';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}
