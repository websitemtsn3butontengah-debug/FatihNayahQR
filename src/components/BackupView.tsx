import React, { useRef, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  FileJson,
  Upload,
  CheckCircle2,
  AlertCircle,
  RotateCcw,
} from 'lucide-react';
import type { ClassRoom, Madrasah, MadrasahMember, Student } from '../types';
import {
  downloadBackupExcel,
  downloadBackupJson,
  fetchAllMadrasahDataForBackup,
  getLastBackupTime,
  parseBackupJsonFile,
  restoreBackupToMadrasah,
  type BackupPayload,
} from '../utils/backup';
import { formatReadableFirestoreError } from '../firebase';

interface BackupViewProps {
  madrasah: Madrasah;
  membership: MadrasahMember;
  classes: ClassRoom[];
  students: Student[];
  todayAttendanceCount: number;
  isAdmin: boolean;
  actorUid: string;
  onNotify: (kind: 'success' | 'error', text: string) => void;
  onRestoreComplete?: () => Promise<void> | void;
}

export function BackupView({
  madrasah,
  membership,
  classes,
  students,
  todayAttendanceCount,
  isAdmin,
  actorUid,
  onNotify,
  onRestoreComplete,
}: BackupViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [downloadingType, setDownloadingType] = useState<'json' | 'xlsx' | null>(null);
  const [lastBackup, setLastBackup] = useState<string | null>(() =>
    getLastBackupTime(madrasah.id)
  );

  // Restore state
  const [restoreFileName, setRestoreFileName] = useState<string | null>(null);
  const [restorePayload, setRestorePayload] = useState<BackupPayload | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [restoreClasses, setRestoreClasses] = useState(true);
  const [restoreStudents, setRestoreStudents] = useState(true);
  const [restoreAttendance, setRestoreAttendance] = useState(true);
  const [restoring, setRestoring] = useState(false);

  const formattedLastBackup = lastBackup
    ? new Date(lastBackup).toLocaleString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Belum pernah dicadangkan di perangkat ini';

  const handleExport = async (type: 'json' | 'xlsx') => {
    setDownloadingType(type);
    try {
      const payload = await fetchAllMadrasahDataForBackup(madrasah);
      const filename =
        type === 'json'
          ? downloadBackupJson(payload)
          : downloadBackupExcel(payload);
      setLastBackup(payload.exportedAt);
      onNotify(
        'success',
        `Backup berhasil diunduh (${filename}) — ${payload.classes.length} kelas, ${payload.students.length} siswa, ${payload.attendance.length} absensi.`
      );
    } catch (err) {
      onNotify('error', formatReadableFirestoreError(err));
    } finally {
      setDownloadingType(null);
    }
  };

  const handlePickRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRestoreError(null);
    setRestoreFileName(file.name);
    try {
      const parsed = await parseBackupJsonFile(file);
      setRestorePayload(parsed);
    } catch (err) {
      setRestorePayload(null);
      setRestoreError(
        err instanceof Error ? err.message : 'Gagal membaca file backup JSON.'
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmRestore = async () => {
    if (!restorePayload || !isAdmin) return;
    if (!restoreClasses && !restoreStudents && !restoreAttendance) {
      setRestoreError('Pilih minimal satu jenis data yang ingin dipulihkan.');
      return;
    }
    setRestoring(true);
    setRestoreError(null);
    try {
      const summary = await restoreBackupToMadrasah(
        madrasah.id,
        madrasah.academicYear,
        actorUid,
        membership.displayName,
        restorePayload,
        { restoreClasses, restoreStudents, restoreAttendance }
      );
      setRestorePayload(null);
      setRestoreFileName(null);
      if (onRestoreComplete) {
        await onRestoreComplete();
      }
      onNotify(
        'success',
        `Pemulihan selesai: ${summary.classesRestored} kelas, ${summary.studentsRestored} siswa, ${summary.attendanceRestored} catatan absensi.`
      );
    } catch (err) {
      const msg = formatReadableFirestoreError(err);
      setRestoreError(msg);
      onNotify('error', msg);
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-slate-900">
          Backup &amp; Pulihkan Data
        </h2>
        <p className="mt-1 text-xs sm:text-sm text-slate-500">
          Simpan cadangan seluruh data kelas, siswa, kode QR, dan riwayat kehadiran secara berkala ke perangkat Anda.
        </p>
      </div>

      {/* Ringkasan Data Saat Ini */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Total Kelas</p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {classes.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Total Siswa</p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {students.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Absensi Hari Ini</p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {todayAttendanceCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Backup Terakhir</p>
          <p className="mt-1.5 text-xs font-medium text-slate-700 leading-snug">
            {formattedLastBackup}
          </p>
        </div>
      </section>

      {/* Unduh Backup */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Unduh Salinan Backup
          </h3>
          <p className="mt-1 text-xs sm:text-sm text-slate-600">
            Pilih format Excel untuk arsip laporan tata usaha, atau format JSON lengkap jika sewaktu-waktu data perlu dipulihkan kembali ke aplikasi.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="rounded-xl border border-slate-200 p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5 text-slate-900">
                <FileJson className="h-5 w-5 text-emerald-700 shrink-0" />
                <p className="text-sm font-semibold">Backup Lengkap (.json)</p>
              </div>
              <p className="mt-2 text-xs text-slate-600 leading-relaxed">
                Berisi profil madrasah, seluruh kelas, data siswa beserta kode QR, dan riwayat absensi (maks. 5.000 catatan terbaru). Dapat dipulihkan kembali ke aplikasi.
              </p>
            </div>
            <button
              type="button"
              disabled={downloadingType !== null}
              onClick={() => void handleExport('json')}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <Download className="h-4 w-4" />
              {downloadingType === 'json' ? 'Menyiapkan JSON...' : 'Unduh Backup JSON'}
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5 text-slate-900">
                <FileSpreadsheet className="h-5 w-5 text-emerald-700 shrink-0" />
                <p className="text-sm font-semibold">Arsip Excel Multi-Sheet (.xlsx)</p>
              </div>
              <p className="mt-2 text-xs text-slate-600 leading-relaxed">
                Satu file Excel berisi 4 lembar terpisah: Profil Madrasah, Data Kelas, Data Siswa, dan Riwayat Absensi. Praktis untuk dibuka di Microsoft Excel atau dicetak.
              </p>
            </div>
            <button
              type="button"
              disabled={downloadingType !== null}
              onClick={() => void handleExport('xlsx')}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <Download className="h-4 w-4" />
              {downloadingType === 'xlsx' ? 'Menyiapkan Excel...' : 'Unduh Backup Excel'}
            </button>
          </div>
        </div>
      </section>

      {/* Pulihkan Data (Khusus Admin) */}
      {isAdmin && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Pulihkan Data dari Backup (.json)
              </h3>
              <p className="mt-1 text-xs sm:text-sm text-slate-600">
                Unggah file backup JSON resmi FatihNayahQR untuk mengembalikan atau memperbarui data kelas, siswa, dan riwayat absensi.
              </p>
            </div>
            <RotateCcw className="h-5 w-5 text-slate-400 shrink-0 mt-0.5" />
          </div>

          <div
            onClick={() => fileInputRef.current?.click()}
            className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-5 py-6 text-center hover:border-emerald-500 hover:bg-emerald-50/40 transition-colors cursor-pointer"
          >
            <Upload className="mx-auto h-6 w-6 text-emerald-700" />
            <p className="mt-2 text-sm font-medium text-slate-900">
              {restoreFileName ? restoreFileName : 'Pilih file backup (.json)'}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              Data dengan ID yang sama akan diperbarui tanpa menghapus data lain yang tidak ada di file backup.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handlePickRestoreFile(e)}
              className="hidden"
            />
          </div>

          {restoreError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 flex items-start gap-2"
            >
              <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{restoreError}</span>
            </div>
          )}

          {restorePayload && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-4">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
                <div className="text-xs text-emerald-950 space-y-0.5">
                  <p className="text-sm font-semibold">
                    File backup valid — {restorePayload.madrasah?.name || 'Madrasah'}
                  </p>
                  <p>
                    Tanggal backup:{' '}
                    {new Date(restorePayload.exportedAt).toLocaleString('id-ID', {
                      day: 'numeric',
                      month: 'long',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </p>
                </div>
              </div>

              <div className="space-y-2 text-xs text-slate-800">
                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={restoreClasses}
                    onChange={(e) => setRestoreClasses(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                  />
                  <span>
                    Pulihkan Data Kelas (<span className="font-mono font-semibold">{restorePayload.classes.length}</span> kelas)
                  </span>
                </label>
                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={restoreStudents}
                    onChange={(e) => setRestoreStudents(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                  />
                  <span>
                    Pulihkan Data Siswa (<span className="font-mono font-semibold">{restorePayload.students.length}</span> siswa)
                  </span>
                </label>
                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={restoreAttendance}
                    onChange={(e) => setRestoreAttendance(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                  />
                  <span>
                    Pulihkan Riwayat Absensi (<span className="font-mono font-semibold">{restorePayload.attendance.length}</span> catatan)
                  </span>
                </label>
              </div>

              <div className="flex flex-wrap gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={restoring}
                  onClick={() => void handleConfirmRestore()}
                  className="min-h-[42px] rounded-lg bg-emerald-700 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
                >
                  {restoring ? 'Memulihkan data...' : 'Mulai Pulihkan Data'}
                </button>
                <button
                  type="button"
                  disabled={restoring}
                  onClick={() => {
                    setRestorePayload(null);
                    setRestoreFileName(null);
                    setRestoreError(null);
                  }}
                  className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
