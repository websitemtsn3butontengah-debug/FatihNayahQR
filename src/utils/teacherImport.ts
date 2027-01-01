import * as XLSX from 'xlsx';
import type { Gender, TeacherStatus } from '../types';
import { clipString, FIELD_LIMITS } from '../types';

export interface ParsedTeacherImportRow {
  rowNumber: number;
  nip: string;
  name: string;
  gender: Gender;
  subject: string;
  phone: string;
  status: TeacherStatus;
  error: string | null;
}

export interface TeacherImportParseResult {
  rows: ParsedTeacherImportRow[];
  validRows: ParsedTeacherImportRow[];
  invalidRows: ParsedTeacherImportRow[];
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
  if (
    val === 'l' ||
    val === 'lk' ||
    val === 'laki-laki' ||
    val === 'laki laki' ||
    val === 'pria' ||
    val === 'male'
  ) {
    return 'L';
  }
  if (
    val === 'p' ||
    val === 'pr' ||
    val === 'perempuan' ||
    val === 'wanita' ||
    val === 'female'
  ) {
    return 'P';
  }
  return null;
}

function mapStatus(raw: string): TeacherStatus {
  const val = raw.toLowerCase().trim();
  if (val === 'cuti') return 'cuti';
  if (val === 'nonaktif' || val === 'non aktif' || val === 'tidak aktif') return 'nonaktif';
  return 'aktif';
}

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

export function downloadTeacherTemplateXlsx(): void {
  const headers = [
    'NIP / ID',
    'Nama Lengkap',
    'Jenis Kelamin (L/P)',
    'Mapel / Jabatan',
    'No. WA',
    'Status',
  ];
  const sampleRows = [
    ['198504122010011005', 'Ahmad Fauzi, S.Pd.', 'L', 'Matematika', '085187900011', 'aktif'],
    ['199008172015022003', 'Siti Aminah, M.Pd.', 'P', 'Bahasa Indonesia', '085187900012', 'aktif'],
    ['', 'Nurul Hidayah, S.Pd.', 'P', 'Guru Honorer / IPA', '085187900013', 'aktif'],
  ];

  const ws = XLSX.utils.aoa_to_sheet([headers, ...sampleRows]);

  // Force NIP/ID and phone columns as text format so Excel preserves leading zeros
  for (let r = 1; r <= 200; r += 1) {
    for (const colIdx of [0, 4]) {
      const cellRef = XLSX.utils.encode_cell({ r, c: colIdx });
      if (ws[cellRef]) {
        ws[cellRef].t = 's';
        ws[cellRef].z = '@';
      }
    }
  }

  ws['!cols'] = [
    { wch: 24 },
    { wch: 30 },
    { wch: 22 },
    { wch: 24 },
    { wch: 18 },
    { wch: 12 },
  ];

  const guideSheet = XLSX.utils.aoa_to_sheet([
    ['Petunjuk Pengisian Template Guru FatihNayahQR'],
    ['1. Kolom NIP / ID bersifat opsional (boleh kosong untuk guru honorer). Jika diisi: maksimal 32 karakter (huruf, angka, spasi, -, atau _).'],
    ['2. Kolom Nama Lengkap wajib diisi (2–100 karakter).'],
    ['3. Kolom Jenis Kelamin wajib diisi L (Laki-laki) atau P (Perempuan).'],
    ['4. Kolom Mapel / Jabatan bersifat opsional (maksimal 60 karakter).'],
    ['5. Kolom No. WA bersifat opsional (format teks, contoh: 085187905259).'],
    ['6. Kolom Status bersifat opsional (aktif, cuti, atau nonaktif). Jika kosong otomatis aktif.'],
    ['7. Simpan kolom NIP / ID dan No. WA sebagai format Teks agar angka 0 di depan tidak hilang dan tidak berubah menjadi notasi ilmiah.'],
    ['8. Anda boleh menghapus baris contoh sebelum mengunggah file ini.'],
  ]);
  guideSheet['!cols'] = [{ wch: 100 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Data Guru');
  XLSX.utils.book_append_sheet(wb, guideSheet, 'Petunjuk');

  XLSX.writeFile(wb, 'template-import-guru.xlsx');
}

export function downloadTeacherTemplateCsv(): void {
  const lines = [
    'NIP / ID,Nama Lengkap,Jenis Kelamin (L/P),Mapel / Jabatan,No. WA,Status',
    '198504122010011005,"Ahmad Fauzi, S.Pd.",L,Matematika,085187900011,aktif',
    '199008172015022003,"Siti Aminah, M.Pd.",P,Bahasa Indonesia,085187900012,aktif',
    ',"Nurul Hidayah, S.Pd.",P,Guru Honorer / IPA,085187900013,aktif',
  ];
  const blob = new Blob(['\uFEFF' + lines.join('\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'template-import-guru.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const NIP_ALIASES = ['nip / id', 'nip/id', 'nip', 'nuptk', 'id guru', 'no induk', 'nip id', 'kode guru'];
const NAME_ALIASES = ['nama lengkap', 'nama', 'nama guru', 'teacher name'];
const GENDER_ALIASES = ['jenis kelamin (l/p)', 'jenis kelamin', 'jk', 'gender', 'kelamin', 'l/p'];
const SUBJECT_ALIASES = [
  'mapel / jabatan',
  'mapel/jabatan',
  'mapel',
  'mata pelajaran',
  'jabatan',
  'bidang studi',
  'subject',
];
const PHONE_ALIASES = [
  'no. wa',
  'no wa',
  'wa',
  'whatsapp',
  'no hp',
  'no. hp',
  'telepon',
  'no telp',
  'hp',
  'phone',
];
const STATUS_ALIASES = ['status', 'status guru'];

export async function parseTeacherImportFile(file: File): Promise<TeacherImportParseResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', raw: false });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    return {
      rows: [],
      validRows: [],
      invalidRows: [],
      missingHeaders: ['Sheet tidak ditemukan'],
    };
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
  if (!hasAnyHeader(headers, NAME_ALIASES)) missingHeaders.push('Nama Lengkap');
  if (!hasAnyHeader(headers, GENDER_ALIASES)) missingHeaders.push('Jenis Kelamin');

  if (missingHeaders.length > 0) {
    return { rows: [], validRows: [], invalidRows: [], missingHeaders };
  }

  const rawRecords = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: '',
    raw: false,
  });

  const seenNip = new Set<string>();
  const seenNameNoNip = new Set<string>();
  const rows: ParsedTeacherImportRow[] = [];

  rawRecords.forEach((record, index) => {
    const rawNip = findColumnValue(record, NIP_ALIASES);
    const rawName = findColumnValue(record, NAME_ALIASES);
    const rawGender = findColumnValue(record, GENDER_ALIASES);
    const rawSubject = findColumnValue(record, SUBJECT_ALIASES);
    const rawPhone = findColumnValue(record, PHONE_ALIASES);
    const rawStatus = findColumnValue(record, STATUS_ALIASES);

    // Skip completely empty rows
    if (!rawNip && !rawName && !rawGender && !rawSubject && !rawPhone) {
      return;
    }

    const rowNumber = index + 2; // 1-indexed header at row 1
    const cleanNip = rawNip
      .replace(/^'+/, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, FIELD_LIMITS.maxTeacherNip);
    const cleanName = clipString(rawName, FIELD_LIMITS.maxDisplayName);
    const mappedGender = mapGender(rawGender);
    const cleanSubject = clipString(rawSubject, FIELD_LIMITS.maxSubject);
    const cleanPhone = rawPhone
      .replace(/^'+/, '')
      .trim()
      .replace(/[^\d+\-\s()]/g, '')
      .slice(0, FIELD_LIMITS.maxParentPhone);
    const mappedStatus = mapStatus(rawStatus);

    const nipKey = cleanNip.replace(/\s+/g, '').toLowerCase();
    const nameKey = cleanName.toLowerCase();

    let error: string | null = null;
    if (cleanName.length < 2) {
      error = 'Nama lengkap minimal 2 karakter';
    } else if (!mappedGender) {
      error = 'Jenis kelamin harus L atau P';
    } else if (cleanNip && !FIELD_LIMITS.teacherNipPattern.test(cleanNip)) {
      error = 'NIP / ID hanya boleh huruf, angka, spasi, -, atau _';
    } else if (cleanNip && seenNip.has(nipKey)) {
      error = 'NIP / ID duplikat di dalam file';
    } else if (!cleanNip && seenNameNoNip.has(nameKey)) {
      error = 'Nama guru duplikat di dalam file (tanpa NIP)';
    } else if (cleanPhone && !FIELD_LIMITS.parentPhonePattern.test(cleanPhone)) {
      error = 'Format No. WA tidak valid (7–20 karakter angka)';
    }

    if (!error) {
      if (cleanNip) seenNip.add(nipKey);
      else seenNameNoNip.add(nameKey);
    }

    rows.push({
      rowNumber,
      nip: cleanNip,
      name: cleanName,
      gender: mappedGender || 'L',
      subject: cleanSubject,
      phone: cleanPhone,
      status: mappedStatus,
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
