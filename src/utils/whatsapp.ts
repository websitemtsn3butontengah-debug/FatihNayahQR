import { FIELD_LIMITS } from '../types';
import { formatIndonesianDate } from './attendance';

export function normalizeParentPhoneInput(raw: string): string {
  const cleaned = raw.replace(/^'+/, '').trim().replace(/[^\d+\-\s()]/g, '');
  return cleaned.slice(0, FIELD_LIMITS.maxParentPhone);
}

export function isValidParentPhone(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  return FIELD_LIMITS.parentPhonePattern.test(trimmed) && toWhatsAppDigits(trimmed) !== null;
}

export function toWhatsAppDigits(raw?: string): string | null {
  if (!raw) return null;
  let digits = raw.replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('0062')) {
    digits = digits.slice(2);
  } else if (digits.startsWith('0')) {
    digits = `62${digits.slice(1)}`;
  } else if (digits.startsWith('8')) {
    digits = `62${digits}`;
  }
  if (digits.length < 9 || digits.length > 16) {
    return null;
  }
  return digits;
}

export interface ParentWaMessageParams {
  phone?: string;
  madrasahName: string;
  studentName: string;
  className: string;
  date: string;
  eventType: 'masuk' | 'pulang' | 'status';
  statusLabel: string;
  time?: string;
  note?: string;
}

export function buildParentAttendanceWaUrl(params: ParentWaMessageParams): string | null {
  const digits = toWhatsAppDigits(params.phone);
  if (!digits) return null;

  const heading =
    params.eventType === 'pulang'
      ? 'Pemberitahuan Kepulangan Siswa'
      : 'Pemberitahuan Kehadiran Siswa';

  const lines = [
    "Assalamu'alaikum Wr. Wb.",
    `${heading} *${params.madrasahName}*`,
    '',
    `Nama    : ${params.studentName}`,
    `Kelas   : ${params.className}`,
    `Tanggal : ${formatIndonesianDate(params.date)}`,
    `Status  : ${params.statusLabel}`,
  ];

  if (params.time) {
    lines.push(`Jam     : ${params.time}`);
  }
  if (params.note && params.note.trim()) {
    lines.push(`Catatan : ${params.note.trim()}`);
  }
  lines.push('', 'Terima kasih atas perhatian Bapak/Ibu.');

  return `https://wa.me/${digits}?text=${encodeURIComponent(lines.join('\n'))}`;
}
