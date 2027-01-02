import { format } from 'date-fns';
import { id as idLocale } from 'date-fns/locale';
import type { AttendanceRecord, AttendanceStatus, Student, TeacherAttendanceRecord, TeachingJournal } from '../types';

export function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentTimeHHMM(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatIndonesianDate(ymd: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd;
  const [y, m, d] = ymd.split('-').map(Number);
  return format(new Date(y, m - 1, d), 'EEEE, d MMMM yyyy', { locale: idLocale });
}

export function formatShortDate(ymd: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd;
  const [y, m, d] = ymd.split('-').map(Number);
  return format(new Date(y, m - 1, d), 'd MMM', { locale: idLocale });
}

export function getPastNDates(days: number, anchorYmd?: string): string[] {
  const base = anchorYmd
    ? (() => {
        const [y, m, d] = anchorYmd.split('-').map(Number);
        return new Date(y, m - 1, d);
      })()
    : new Date();
  const result: string[] = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const dt = new Date(base);
    dt.setDate(base.getDate() - i);
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    result.push(`${y}-${m}-${d}`);
  }
  return result;
}

export function determineCheckInStatus(currentHHMM: string, lateAfterTime: string): 'hadir' | 'terlambat' {
  return currentHHMM > lateAfterTime ? 'terlambat' : 'hadir';
}

export const STATUS_META: Record<
  AttendanceStatus,
  {
    label: string;
    shortLabel: string;
    textClass: string;
    bgClass: string;
    chartColor: string;
  }
> = {
  hadir: {
    label: 'Hadir',
    shortLabel: 'H',
    textClass: 'text-emerald-700',
    bgClass: 'bg-emerald-50',
    chartColor: '#047857',
  },
  terlambat: {
    label: 'Terlambat',
    shortLabel: 'T',
    textClass: 'text-amber-700',
    bgClass: 'bg-amber-50',
    chartColor: '#B45309',
  },
  izin: {
    label: 'Izin',
    shortLabel: 'I',
    textClass: 'text-sky-700',
    bgClass: 'bg-sky-50',
    chartColor: '#0369A1',
  },
  sakit: {
    label: 'Sakit',
    shortLabel: 'S',
    textClass: 'text-slate-700',
    bgClass: 'bg-slate-100',
    chartColor: '#475569',
  },
  alfa: {
    label: 'Alfa',
    shortLabel: 'A',
    textClass: 'text-rose-700',
    bgClass: 'bg-rose-50',
    chartColor: '#BE123C',
  },
};

export function playScanBeep(kind: 'success' | 'warning' | 'error'): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (kind === 'success') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(1174, ctx.currentTime + 0.08);
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
      osc.start();
      osc.stop(ctx.currentTime + 0.19);
    } else if (kind === 'warning') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, ctx.currentTime);
      gain.gain.setValueAtTime(0.1, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);
      osc.start();
      osc.stop(ctx.currentTime + 0.21);
    } else {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, ctx.currentTime);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
      osc.start();
      osc.stop(ctx.currentTime + 0.26);
    }
    setTimeout(() => {
      void ctx.close();
    }, 400);
  } catch {
    // Ignore audio errors on muted/restricted browsers
  }
}

export function exportAttendanceCSV(
  records: AttendanceRecord[],
  filename: string
): void {
  const escapeCsv = (val: string | number) => {
    const str = String(val ?? '');
    if (/[",\n;]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const headers = [
    'Tanggal',
    'NISN',
    'Nama Siswa',
    'Kelas',
    'Status',
    'Jam Masuk',
    'Jam Pulang',
    'Metode',
    'Dicatat Oleh',
    'Catatan',
  ];

  const rows = records.map((r) => [
    r.date,
    r.nisn,
    r.studentName,
    r.className,
    STATUS_META[r.status].label,
    r.checkInTime || '-',
    r.checkOutTime || '-',
    r.method === 'qr' ? 'Scan QR' : 'Manual',
    r.recordedByName,
    r.note || '',
  ]);

  // UTF-8 BOM ensures Excel opens Indonesian characters and headers cleanly
  const csvContent =
    '\uFEFF' +
    [headers, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportTeacherAttendanceCSV(
  records: TeacherAttendanceRecord[],
  filename: string
): void {
  const escapeCsv = (val: string | number) => {
    const str = String(val ?? '');
    if (/[",\n;]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const headers = [
    'Tanggal',
    'NIP / ID',
    'Nama Guru',
    'Mapel / Jabatan',
    'Status',
    'Jam Masuk',
    'Jam Pulang',
    'Metode',
    'Dicatat Oleh',
    'Catatan',
  ];

  const rows = records.map((r) => [
    r.date,
    r.nip || '-',
    r.teacherName,
    r.subject || '-',
    STATUS_META[r.status].label,
    r.checkInTime || '-',
    r.checkOutTime || '-',
    r.method === 'qr' ? 'Scan QR' : 'Manual',
    r.recordedByName,
    r.note || '',
  ]);

  const csvContent =
    '\uFEFF' +
    [headers, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportTeachingJournalCSV(
  journals: TeachingJournal[],
  filename: string
): void {
  const escapeCsv = (val: string | number) => {
    const str = String(val ?? '');
    if (/[",\n;]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const headers = [
    'Tanggal',
    'Kelas',
    'Mata Pelajaran',
    'Jam Ke-',
    'Guru Pengajar',
    'Materi / Pokok Bahasan',
    'Kegiatan / Metode',
    'Hadir',
    'Terlambat',
    'Izin',
    'Sakit',
    'Alfa',
    'Total Siswa',
    'Sinkron Kelas',
    'Catatan',
  ];

  const rows = journals.map((j) => [
    j.date,
    j.className,
    j.subject,
    j.lessonHours,
    j.teacherName,
    j.topic,
    j.activity || '',
    j.hadirCount,
    j.terlambatCount,
    j.izinCount,
    j.sakitCount,
    j.alfaCount,
    j.totalStudents,
    j.syncedToClass ? 'Ya' : 'Tidak',
    j.notes || '',
  ]);

  const csvContent =
    '\uFEFF' +
    [headers, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportClassAttendanceSheetCSV(
  rows: { student: Student; status: AttendanceStatus | null; sourceLabel: string }[],
  className: string,
  date: string,
  filename: string
): void {
  const escapeCsv = (val: string | number) => {
    const str = String(val ?? '');
    if (/[",\n;]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const headers = [
    'No',
    'Tanggal',
    'Kelas',
    'NISN',
    'Nama Siswa',
    'L/P',
    'Status',
    'Sumber / Keterangan',
  ];

  const dataRows = rows.map((item, idx) => [
    idx + 1,
    date,
    className,
    item.student.nisn,
    item.student.name,
    item.student.gender,
    item.status ? STATUS_META[item.status].label : 'Belum Tercatat',
    item.sourceLabel || '-',
  ]);

  const csvContent =
    '\uFEFF' +
    [headers, ...dataRows].map((row) => row.map(escapeCsv).join(',')).join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
