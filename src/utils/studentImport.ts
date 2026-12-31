import * as XLSX from 'xlsx';
import type { Gender, StudentStatus } from '../types';
import { clipString, FIELD_LIMITS, sanitizeSlugId } from '../types';

export interface ParsedImportRow {
  rowNumber: number;
  nisn: string;
  name: string;
  gender: Gender;
  className: string;
  classId: string;
  status: StudentStatus;
  parentPhone?: string;
  error: string | null;
}

export interface ImportParseResult {
  rows: ParsedImportRow[];
  validRows: ParsedImportRow[];
  invalidRows: ParsedImportRow[];
  missingHeaders: string[];
}

function normalizeHeader(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ');
}

function mapGender(raw: string): Gender | null {
  const val = raw.toLowerCase().trim();
  if (val === 'l' || val === 'lk' || val === 'laki-laki' || val === 'laki laki' || val === 'pria' || val === 'male') {
    return 'L';
  }
  if (val === 'p' || val === 'pr' || val === 'perempuan' || val === 'wanita' || val === 'female') {
    return 'P';
  }
  return null;
}

function mapStatus(raw: string): StudentStatus {
  const val = raw.toLowerCase().trim();
  if (val === 'lulus') return 'lulus';
  if (val === 'pindah') return 'pindah';
  return 'aktif';
}

function extractGradeFromClassName(className: string): string {
  const match = className.trim().match(/^([IVX]+|\d+)/i);
  if (match) return match[1].toUpperCase().slice(0, FIELD_LIMITS.maxGrade);
  return className.trim().slice(0, FIELD_LIMITS.maxGrade) || 'VII';
}

export { extractGradeFromClassName };

function findColumnValue(record: Record<string, unknown>, aliases: string[]): string {
  for (const key of Object.keys(record)) {
    const norm = normalizeHeader(key);
    if (aliases.includes(norm)) {
      const value = record[key];
      if (value === null || value === undefined) return '';
      return String(value).trim();
    }
  }
  return '';
}

function hasAnyHeader(headers: string[], aliases: string[]): boolean {
  return headers.some((h) => aliases.includes(normalizeHeader(h)));
}

export function downloadStudentTemplateXlsx(): void {
  const headers = ['NISN', 'Nama Lengkap', 'Jenis Kelamin (L/P)', 'Kelas', 'Status', 'No. WA Orang Tua'];
  const sampleRows = [
    ['0091234001', 'Aisyah Rahmadani', 'P', 'VII-A', 'aktif', '085187900001'],
    ['0091234002', 'Muhammad Fadil Pratama', 'L', 'VII-A', 'aktif', '085187900002'],
    ['0081234003', 'Hafiz Maulana', 'L', 'VIII-A', 'aktif', ''],
  ];

  const ws = XLSX.utils.aoa_to_sheet([headers, ...sampleRows]);

  // Force NISN and phone columns as text format so Excel preserves leading zeros
  for (let r = 1; r <= 200; r += 1) {
    for (const colIdx of [0, 5]) {
      const cellRef = XLSX.utils.encode_cell({ r, c: colIdx });
      if (ws[cellRef]) {
        ws[cellRef].t = 's';
        ws[cellRef].z = '@';
      }
    }
  }

  ws['!cols'] = [
    { wch: 18 },
    { wch: 30 },
    { wch: 22 },
    { wch: 12 },
    { wch: 12 },
    { wch: 20 },
  ];

  const guideSheet = XLSX.utils.aoa_to_sheet([
    ['Petunjuk Pengisian Template Siswa FatihNayahQR'],
    ['1. Kolom NISN wajib diisi (4–24 karakter, angka/huruf tanpa spasi). Gunakan format teks agar angka 0 di depan tidak hilang.'],
    ['2. Kolom Nama Lengkap wajib diisi (2–100 karakter).'],
    ['3. Kolom Jenis Kelamin diisi L (Laki-laki) atau P (Perempuan).'],
    ['4. Kolom Kelas diisi nama rombel (contoh: VII-A, VIII-B, IX-A). Kelas baru otomatis dibuat saat impor.'],
    ['5. Kolom Status bersifat opsional (aktif, lulus, atau pindah). Jika kosong otomatis aktif.'],
    ['6. Kolom No. WA Orang Tua bersifat opsional (format teks, contoh: 085187905259 atau 6285187905259).'],
    ['7. Anda boleh menghapus baris contoh sebelum mengunggah file ini.'],
  ]);
  guideSheet['!cols'] = [{ wch: 95 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Data Siswa');
  XLSX.utils.book_append_sheet(wb, guideSheet, 'Petunjuk');

  XLSX.writeFile(wb, 'template-import-siswa.xlsx');
}

export function downloadStudentTemplateCsv(): void {
  const lines = [
    'NISN,Nama Lengkap,Jenis Kelamin (L/P),Kelas,Status,No. WA Orang Tua',
    '0091234001,Aisyah Rahmadani,P,VII-A,aktif,085187900001',
    '0091234002,Muhammad Fadil Pratama,L,VII-A,aktif,085187900002',
    '0081234003,Hafiz Maulana,L,VIII-A,aktif,',
  ];
  const blob = new Blob(['\uFEFF' + lines.join('\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'template-import-siswa.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const NISN_ALIASES = ['nisn', 'nis', 'no induk', 'nomor induk', 'id siswa'];
const NAME_ALIASES = ['nama lengkap', 'nama', 'nama siswa', 'student name'];
const GENDER_ALIASES = ['jenis kelamin (l/p)', 'jenis kelamin', 'jk', 'gender', 'kelamin', 'l/p'];
const CLASS_ALIASES = ['kelas', 'rombel', 'nama kelas', 'class'];
const STATUS_ALIASES = ['status', 'status siswa'];
const PHONE_ALIASES = [
  'no. wa orang tua',
  'no wa orang tua',
  'no wa ortu',
  'wa orang tua',
  'wa ortu',
  'no hp ortu',
  'no hp orang tua',
  'no hp',
  'telepon ortu',
  'whatsapp',
  'phone',
];

export async function parseStudentImportFile(
  file: File,
  existingClassesByName: Map<string, { id: string; name: string }>
): Promise<ImportParseResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', raw: false });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    return { rows: [], validRows: [], invalidRows: [], missingHeaders: ['Sheet tidak ditemukan'] };
  }

  const sheet = workbook.Sheets[firstSheetName];
  const headerMatrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: false,
  });

  if (headerMatrix.length === 0) {
    return { rows: [], validRows: [], invalidRows: [], missingHeaders: ['File kosong'] };
  }

  const headers = (headerMatrix[0] || []).map((cell) => String(cell ?? '').trim());
  const missingHeaders: string[] = [];
  if (!hasAnyHeader(headers, NISN_ALIASES)) missingHeaders.push('NISN');
  if (!hasAnyHeader(headers, NAME_ALIASES)) missingHeaders.push('Nama Lengkap');
  if (!hasAnyHeader(headers, GENDER_ALIASES)) missingHeaders.push('Jenis Kelamin');
  if (!hasAnyHeader(headers, CLASS_ALIASES)) missingHeaders.push('Kelas');

  if (missingHeaders.length > 0) {
    return { rows: [], validRows: [], invalidRows: [], missingHeaders };
  }

  const rawRecords = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: '',
    raw: false,
  });

  const seenNisn = new Set<string>();
  const rows: ParsedImportRow[] = [];

  rawRecords.forEach((record, index) => {
    const rawNisn = findColumnValue(record, NISN_ALIASES);
    const rawName = findColumnValue(record, NAME_ALIASES);
    const rawGender = findColumnValue(record, GENDER_ALIASES);
    const rawClass = findColumnValue(record, CLASS_ALIASES);
    const rawStatus = findColumnValue(record, STATUS_ALIASES);
    const rawPhone = findColumnValue(record, PHONE_ALIASES);

    // Skip completely empty rows
    if (!rawNisn && !rawName && !rawGender && !rawClass) {
      return;
    }

    const rowNumber = index + 2; // 1-indexed header at row 1
    const cleanNisn = rawNisn.replace(/^'+/, '').replace(/\s+/g, '');
    const cleanName = clipString(rawName, FIELD_LIMITS.maxDisplayName);
    const mappedGender = mapGender(rawGender);
    const cleanClassName = clipString(rawClass, FIELD_LIMITS.maxClassName);
    const mappedStatus = mapStatus(rawStatus);
    const cleanPhone = rawPhone
      .replace(/^'+/, '')
      .trim()
      .replace(/[^\d+\-\s()]/g, '')
      .slice(0, FIELD_LIMITS.maxParentPhone);

    const matchedExisting = existingClassesByName.get(cleanClassName.toLowerCase());
    const classId = matchedExisting
      ? matchedExisting.id
      : sanitizeSlugId(`kelas-${cleanClassName || 'baru'}`, 'kls').slice(0, FIELD_LIMITS.maxId);
    const finalClassName = matchedExisting ? matchedExisting.name : cleanClassName;

    let error: string | null = null;
    if (cleanNisn.length < 4 || cleanNisn.length > FIELD_LIMITS.maxNisn || !FIELD_LIMITS.nisnPattern.test(cleanNisn)) {
      error = 'NISN tidak valid (4–24 karakter, tanpa spasi/simbol khusus)';
    } else if (seenNisn.has(cleanNisn.toLowerCase())) {
      error = 'NISN duplikat di dalam file';
    } else if (cleanName.length < 2) {
      error = 'Nama lengkap minimal 2 karakter';
    } else if (!mappedGender) {
      error = 'Jenis kelamin harus L atau P';
    } else if (!cleanClassName) {
      error = 'Kolom kelas wajib diisi';
    } else if (cleanPhone && !FIELD_LIMITS.parentPhonePattern.test(cleanPhone)) {
      error = 'Format No. WA Ortu tidak valid (7–20 karakter angka)';
    }

    if (!error) {
      seenNisn.add(cleanNisn.toLowerCase());
    }

    rows.push({
      rowNumber,
      nisn: cleanNisn,
      name: cleanName,
      gender: mappedGender || 'L',
      className: finalClassName,
      classId,
      status: mappedStatus,
      ...(cleanPhone ? { parentPhone: cleanPhone } : {}),
      error,
    });
  });

  return {
    rows,
    validRows: rows.filter((r) => !r.error),
    invalidRows: rows.filter((r) => Boolean(r.error)),
    missingHeaders: [],
  };
}
