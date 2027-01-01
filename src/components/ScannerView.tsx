import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  AlertCircle,
  Upload,
  RefreshCw,
  Search,
  Volume2,
  VolumeX,
  MessageCircle,
} from 'lucide-react';
import type { AttendanceRecord, Madrasah, Student, Teacher, TeacherAttendanceRecord } from '../types';
import {
  formatIndonesianDate,
  getCurrentTimeHHMM,
  playScanBeep,
  STATUS_META,
} from '../utils/attendance';
import { buildParentAttendanceWaUrl } from '../utils/whatsapp';

export type ScanMode = 'masuk' | 'pulang';

interface ScanOutcome {
  kind: 'success' | 'warning' | 'error';
  title: string;
  subtitle: string;
  time: string;
  badge?: 'GURU' | 'SISWA';
  waUrl?: string | null;
}

interface ScannerViewProps {
  madrasah: Madrasah;
  students: Student[];
  teachers: Teacher[];
  todayRecords: AttendanceRecord[];
  todayTeacherRecords: TeacherAttendanceRecord[];
  todayDate: string;
  onRecordScan: (student: Student, mode: ScanMode) => Promise<{ outcome: 'created' | 'checked_out' | 'already_in' | 'already_out'; statusLabel: string; time: string }>;
  onRecordTeacherScan: (teacher: Teacher, mode: ScanMode) => Promise<{ outcome: 'created' | 'checked_out' | 'already_in' | 'already_out'; statusLabel: string; time: string }>;
}

const READER_ELEMENT_ID = 'hm-qr-reader-container';

export function ScannerView({
  madrasah,
  students,
  teachers,
  todayRecords,
  todayTeacherRecords,
  todayDate,
  onRecordScan,
  onRecordTeacherScan,
}: ScannerViewProps) {
  const [scanMode, setScanMode] = useState<ScanMode>('masuk');
  const [recentTab, setRecentTab] = useState<'all' | 'siswa' | 'guru'>('all');
  const [cameraActive, setCameraActive] = useState(false);
  const [startingCamera, setStartingCamera] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualInput, setManualInput] = useState('');
  const [processing, setProcessing] = useState(false);
  const [lastOutcome, setLastOutcome] = useState<ScanOutcome | null>(null);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastDecodedRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const processingRef = useRef(false);

  const activeStudents = useMemo(
    () => students.filter((s) => s.status === 'aktif'),
    [students]
  );

  const activeTeachers = useMemo(
    () => teachers.filter((t) => t.status === 'aktif'),
    [teachers]
  );

  const findStudentByCode = useCallback(
    (rawText: string): Student | undefined => {
      const normalized = rawText.trim();
      if (!normalized) return undefined;
      return activeStudents.find(
        (s) =>
          s.qrCode.toLowerCase() === normalized.toLowerCase() ||
          s.nisn.toLowerCase() === normalized.toLowerCase() ||
          s.id.toLowerCase() === normalized.toLowerCase()
      );
    },
    [activeStudents]
  );

  const findTeacherByCode = useCallback(
    (rawText: string): Teacher | undefined => {
      const normalized = rawText.trim();
      if (!normalized) return undefined;
      return activeTeachers.find(
        (t) =>
          t.qrCode.toLowerCase() === normalized.toLowerCase() ||
          (t.nip && t.nip.toLowerCase() === normalized.toLowerCase()) ||
          t.id.toLowerCase() === normalized.toLowerCase()
      );
    },
    [activeTeachers]
  );

  const handleDecodedValue = useCallback(
    async (rawCode: string) => {
      const code = rawCode.trim();
      if (!code || processingRef.current) return;

      const nowMs = Date.now();
      if (
        lastDecodedRef.current.code === code &&
        nowMs - lastDecodedRef.current.at < 3500
      ) {
        return;
      }
      lastDecodedRef.current = { code, at: nowMs };

      // Check teacher QR (HMG:...) first, then student QR (HM:...)
      const teacher = code.toUpperCase().startsWith('HMG:')
        ? findTeacherByCode(code)
        : findTeacherByCode(code);
      const student = teacher ? undefined : findStudentByCode(code);

      if (!teacher && !student) {
        if (soundEnabled) playScanBeep('error');
        setLastOutcome({
          kind: 'error',
          title: 'QR code tidak dikenali',
          subtitle: `Kode "${code.slice(0, 48)}" tidak cocok dengan siswa maupun guru aktif di ${madrasah.name}.`,
          time: getCurrentTimeHHMM(),
        });
        return;
      }

      processingRef.current = true;
      setProcessing(true);
      try {
        if (teacher) {
          const res = await onRecordTeacherScan(teacher, scanMode);
          const roleSub = teacher.subject ? `${teacher.subject}` : 'Guru';
          const nipSub = teacher.nip ? ` · NIP ${teacher.nip}` : '';
          if (res.outcome === 'created') {
            if (soundEnabled) playScanBeep('success');
            setLastOutcome({
              kind: 'success',
              badge: 'GURU',
              title: `${teacher.name} — ${res.statusLabel}`,
              subtitle: `${roleSub}${nipSub} · Absen masuk guru tercatat.`,
              time: res.time,
            });
          } else if (res.outcome === 'checked_out') {
            if (soundEnabled) playScanBeep('success');
            setLastOutcome({
              kind: 'success',
              badge: 'GURU',
              title: `${teacher.name} — Pulang Tercatat`,
              subtitle: `${roleSub}${nipSub} · Absen pulang guru berhasil.`,
              time: res.time,
            });
          } else if (res.outcome === 'already_in') {
            if (soundEnabled) playScanBeep('warning');
            setLastOutcome({
              kind: 'warning',
              badge: 'GURU',
              title: `${teacher.name} sudah absen masuk`,
              subtitle: `${roleSub} · Tercatat pukul ${res.time} (${res.statusLabel}).`,
              time: res.time,
            });
          } else {
            if (soundEnabled) playScanBeep('warning');
            setLastOutcome({
              kind: 'warning',
              badge: 'GURU',
              title: `${teacher.name} sudah absen pulang`,
              subtitle: `${roleSub} · Tercatat pulang pukul ${res.time}.`,
              time: res.time,
            });
          }
          return;
        }

        if (!student) return;
        const res = await onRecordScan(student, scanMode);
        if (res.outcome === 'created') {
          if (soundEnabled) playScanBeep('success');
          setLastOutcome({
            kind: 'success',
            badge: 'SISWA',
            title: `${student.name} — ${res.statusLabel}`,
            subtitle: `Kelas ${student.className} · NISN ${student.nisn} · Absen masuk tercatat.`,
            time: res.time,
            waUrl: buildParentAttendanceWaUrl({
              phone: student.parentPhone,
              madrasahName: madrasah.name,
              studentName: student.name,
              className: student.className,
              date: todayDate,
              eventType: 'masuk',
              statusLabel: `${res.statusLabel} (Masuk)`,
              time: res.time,
            }),
          });
        } else if (res.outcome === 'checked_out') {
          if (soundEnabled) playScanBeep('success');
          setLastOutcome({
            kind: 'success',
            badge: 'SISWA',
            title: `${student.name} — Pulang Tercatat`,
            subtitle: `Kelas ${student.className} · NISN ${student.nisn} · Absen pulang berhasil.`,
            time: res.time,
            waUrl: buildParentAttendanceWaUrl({
              phone: student.parentPhone,
              madrasahName: madrasah.name,
              studentName: student.name,
              className: student.className,
              date: todayDate,
              eventType: 'pulang',
              statusLabel: 'Pulang',
              time: res.time,
            }),
          });
        } else if (res.outcome === 'already_in') {
          if (soundEnabled) playScanBeep('warning');
          setLastOutcome({
            kind: 'warning',
            badge: 'SISWA',
            title: `${student.name} sudah absen masuk`,
            subtitle: `Kelas ${student.className} · Tercatat pukul ${res.time} (${res.statusLabel}).`,
            time: res.time,
            waUrl: buildParentAttendanceWaUrl({
              phone: student.parentPhone,
              madrasahName: madrasah.name,
              studentName: student.name,
              className: student.className,
              date: todayDate,
              eventType: 'masuk',
              statusLabel: `${res.statusLabel} (Masuk)`,
              time: res.time,
            }),
          });
        } else {
          if (soundEnabled) playScanBeep('warning');
          setLastOutcome({
            kind: 'warning',
            badge: 'SISWA',
            title: `${student.name} sudah absen pulang`,
            subtitle: `Kelas ${student.className} · Tercatat pulang pukul ${res.time}.`,
            time: res.time,
            waUrl: buildParentAttendanceWaUrl({
              phone: student.parentPhone,
              madrasahName: madrasah.name,
              studentName: student.name,
              className: student.className,
              date: todayDate,
              eventType: 'pulang',
              statusLabel: 'Pulang',
              time: res.time,
            }),
          });
        }
      } catch (err) {
        if (soundEnabled) playScanBeep('error');
        setLastOutcome({
          kind: 'error',
          title: 'Gagal menyimpan absensi',
          subtitle: err instanceof Error ? err.message : 'Terjadi kesalahan saat menyimpan ke server.',
          time: getCurrentTimeHHMM(),
        });
      } finally {
        processingRef.current = false;
        setProcessing(false);
      }
    },
    [
      findStudentByCode,
      findTeacherByCode,
      madrasah.name,
      onRecordScan,
      onRecordTeacherScan,
      scanMode,
      soundEnabled,
      todayDate,
    ]
  );

  const decodedCallbackRef = useRef(handleDecodedValue);
  useEffect(() => {
    decodedCallbackRef.current = handleDecodedValue;
  }, [handleDecodedValue]);

  const stopCamera = useCallback(async () => {
    const instance = scannerRef.current;
    if (instance) {
      try {
        if (instance.isScanning) {
          await instance.stop();
        }
        instance.clear();
      } catch {
        // Ignore teardown errors
      }
      scannerRef.current = null;
    }
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(
    async (desiredFacing: 'environment' | 'user' = facingMode) => {
      setCameraError(null);
      setStartingCamera(true);
      await stopCamera();

      try {
        const html5Qr = new Html5Qrcode(READER_ELEMENT_ID);
        scannerRef.current = html5Qr;
        await html5Qr.start(
          { facingMode: desiredFacing },
          {
            fps: 12,
            qrbox: (viewfinderWidth, viewfinderHeight) => {
              const minEdge = Math.min(viewfinderWidth, viewfinderHeight);
              const size = Math.max(180, Math.min(280, Math.floor(minEdge * 0.72)));
              return { width: size, height: size };
            },
            aspectRatio: 1.0,
          },
          (decodedText) => {
            void decodedCallbackRef.current(decodedText);
          },
          () => {
            // Frame had no QR code; ignore noise
          }
        );
        setCameraActive(true);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('notallowed')) {
          setCameraError(
            'Izin kamera ditolak oleh browser. Aktifkan izin kamera pada bilah alamat atau gunakan unggah gambar QR / input NISN manual.'
          );
        } else {
          setCameraError(
            'Kamera tidak ditemukan atau sedang dipakai aplikasi lain. Anda tetap dapat mengunggah foto QR code atau mencari NISN di sebelah kanan.'
          );
        }
        setCameraActive(false);
      } finally {
        setStartingCamera(false);
      }
    },
    [facingMode, stopCamera]
  );

  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, [stopCamera]);

  const handleToggleFacing = async () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    if (cameraActive) {
      await startCamera(next);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCameraError(null);
    try {
      const tempId = READER_ELEMENT_ID;
      const instance = scannerRef.current ?? new Html5Qrcode(tempId);
      const wasScanning = scannerRef.current?.isScanning ?? false;
      if (wasScanning) {
        await stopCamera();
      }
      const decoded = await instance.scanFile(file, false);
      if (!wasScanning) {
        instance.clear();
      }
      await handleDecodedValue(decoded);
    } catch {
      if (soundEnabled) playScanBeep('error');
      setLastOutcome({
        kind: 'error',
        title: 'Tidak dapat membaca QR dari gambar',
        subtitle: 'Pastikan foto kode QR jelas, fokus, dan tidak terpotong.',
        time: getCurrentTimeHHMM(),
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualInput.trim()) return;
    await handleDecodedValue(manualInput.trim());
    setManualInput('');
  };

  const matchingManualTargets = useMemo(() => {
    const q = manualInput.trim().toLowerCase();
    if (q.length < 2) return [];
    const matchedTeachers = activeTeachers
      .filter(
        (t) =>
          t.name.toLowerCase().includes(q) ||
          (t.nip || '').toLowerCase().includes(q) ||
          t.qrCode.toLowerCase().includes(q)
      )
      .slice(0, 3)
      .map((t) => ({
        key: `t-${t.id}`,
        kind: 'guru' as const,
        name: t.name,
        meta: `${t.subject || 'Guru'}${t.nip ? ` · ${t.nip}` : ''}`,
        qrCode: t.qrCode,
      }));
    const matchedStudents = activeStudents
      .filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.nisn.toLowerCase().includes(q) ||
          s.qrCode.toLowerCase().includes(q)
      )
      .slice(0, 4)
      .map((s) => ({
        key: `s-${s.id}`,
        kind: 'siswa' as const,
        name: s.name,
        meta: `${s.className} · ${s.nisn}`,
        qrCode: s.qrCode,
      }));
    return [...matchedTeachers, ...matchedStudents].slice(0, 6);
  }, [activeStudents, activeTeachers, manualInput]);

  const recentFeed = useMemo(() => {
    const studentItems = todayRecords.map((r) => ({
      key: `s-${r.id}`,
      kind: 'siswa' as const,
      name: r.studentName,
      subtitle: `${r.className} · ${r.method === 'qr' ? 'Scan QR' : 'Manual'}${r.checkOutTime ? ` · Pulang ${r.checkOutTime}` : ''}`,
      status: r.status,
      checkInTime: r.checkInTime,
      checkOutTime: r.checkOutTime,
      sortAt: r.updatedAt?.toMillis?.() ?? 0,
      studentId: r.studentId,
      className: r.className,
    }));
    const teacherItems = todayTeacherRecords.map((r) => ({
      key: `t-${r.id}`,
      kind: 'guru' as const,
      name: r.teacherName,
      subtitle: `Guru · ${r.subject || 'Pengajar'} · ${r.method === 'qr' ? 'Scan QR' : 'Manual'}${r.checkOutTime ? ` · Pulang ${r.checkOutTime}` : ''}`,
      status: r.status,
      checkInTime: r.checkInTime,
      checkOutTime: r.checkOutTime,
      sortAt: r.updatedAt?.toMillis?.() ?? 0,
      studentId: '',
      className: '',
    }));
    const combined =
      recentTab === 'siswa'
        ? studentItems
        : recentTab === 'guru'
        ? teacherItems
        : [...studentItems, ...teacherItems];
    return combined.sort((a, b) => b.sortAt - a.sortAt).slice(0, 14);
  }, [todayRecords, todayTeacherRecords, recentTab]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">
            Scan QR Absensi
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {formatIndonesianDate(todayDate)} · Batas terlambat {madrasah.lateAfterTime} · Pulang {madrasah.checkoutTime}
          </p>
        </div>

        {/* Mode Toggle: Masuk / Pulang */}
        <div className="flex items-center gap-2">
          <div className="inline-flex p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setScanMode('masuk')}
              className={`min-h-[40px] px-4 py-1.5 rounded-md text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                scanMode === 'masuk'
                  ? 'bg-white text-emerald-800 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Absen Masuk
            </button>
            <button
              type="button"
              onClick={() => setScanMode('pulang')}
              className={`min-h-[40px] px-4 py-1.5 rounded-md text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                scanMode === 'pulang'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Absen Pulang
            </button>
          </div>
          <button
            type="button"
            onClick={() => setSoundEnabled((v) => !v)}
            aria-label={soundEnabled ? 'Matikan suara bip' : 'Aktifkan suara bip'}
            title={soundEnabled ? 'Suara aktif' : 'Suara nonaktif'}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4 text-slate-400" />}
          </button>
        </div>
      </div>

      {/* Main Split: Scanner Camera + Result / Manual */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-slate-900">
                Kamera Pemindai ({scanMode === 'masuk' ? 'Mode Masuk' : 'Mode Pulang'})
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                Arahkan kartu QR siswa maupun guru ke dalam kotak bidik — otomatis terdeteksi.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {cameraActive && (
                <button
                  type="button"
                  onClick={() => void handleToggleFacing()}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Balik Kamera
                </button>
              )}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5" />
                Unggah QR
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handleFileUpload(e)}
                className="hidden"
              />
            </div>
          </div>

          <div className="p-4 sm:p-6">
            {/* html5-qrcode mount container */}
            <div className="relative mx-auto max-w-md rounded-xl overflow-hidden bg-slate-900 min-h-[280px] sm:min-h-[320px] flex items-center justify-center">
              <div id={READER_ELEMENT_ID} className="w-full" />
              {!cameraActive && !startingCamera && (
                <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-slate-900 text-slate-100">
                  <Camera className="h-10 w-10 text-emerald-400" />
                  <p className="mt-3 text-sm font-medium">Kamera belum diaktifkan</p>
                  <p className="mt-1 text-xs text-slate-400 max-w-xs">
                    Tekan tombol di bawah untuk mengaktifkan kamera dan memindai kartu QR siswa.
                  </p>
                  <button
                    type="button"
                    onClick={() => void startCamera(facingMode)}
                    className="mt-5 min-h-[46px] inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 transition-colors cursor-pointer"
                  >
                    <Camera className="h-4 w-4" />
                    Aktifkan Kamera QR
                  </button>
                </div>
              )}
              {startingCamera && (
                <div className="absolute inset-0 flex items-center justify-center bg-slate-900/90 text-white text-sm">
                  Menyiapkan kamera...
                </div>
              )}
            </div>

            {cameraActive && (
              <div className="mt-4 flex justify-center">
                <button
                  type="button"
                  onClick={() => void stopCamera()}
                  className="min-h-[42px] inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <CameraOff className="h-4 w-4" />
                  Hentikan Kamera
                </button>
              </div>
            )}

            {cameraError && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 leading-relaxed"
              >
                {cameraError}
              </div>
            )}

            {/* Instant Feedback Banner */}
            {lastOutcome && (
              <div
                role="status"
                className={`mt-5 rounded-xl border p-4 flex items-start gap-3 ${
                  lastOutcome.kind === 'success'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                    : lastOutcome.kind === 'warning'
                    ? 'border-amber-200 bg-amber-50 text-amber-950'
                    : 'border-rose-200 bg-rose-50 text-rose-950'
                }`}
              >
                {lastOutcome.kind === 'success' ? (
                  <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle
                    className={`h-5 w-5 shrink-0 mt-0.5 ${
                      lastOutcome.kind === 'warning' ? 'text-amber-700' : 'text-rose-700'
                    }`}
                  />
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {lastOutcome.badge && (
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold tracking-wide shrink-0 ${
                            lastOutcome.badge === 'GURU'
                              ? 'bg-slate-900 text-emerald-200'
                              : 'bg-emerald-700/15 text-emerald-900'
                          }`}
                        >
                          {lastOutcome.badge}
                        </span>
                      )}
                      <p className="text-sm font-semibold truncate">{lastOutcome.title}</p>
                    </div>
                    <span className="text-xs font-mono tabular-nums shrink-0">{lastOutcome.time}</span>
                  </div>
                  <p className="text-xs opacity-85 mt-0.5">{lastOutcome.subtitle}</p>
                  {lastOutcome.waUrl && (
                    <a
                      href={lastOutcome.waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2.5 min-h-[34px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 transition-colors"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      Kirim Notifikasi WA Ortu
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Right: Input Manual & Riwayat Scan Hari Ini */}
        <div className="lg:col-span-5 space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-5">
            <h3 className="text-sm font-semibold text-slate-900">
              Input Manual / Cari Siswa &amp; Guru
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Ketik nama, NISN/NIP, atau kode QR jika kartu tidak terbaca.
            </p>

            <form onSubmit={(e) => void handleManualSubmit(e)} className="mt-4 flex gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={manualInput}
                  onChange={(e) => setManualInput(e.target.value)}
                  placeholder="Nama, NISN, NIP, atau kode QR..."
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>
              <button
                type="submit"
                disabled={processing || !manualInput.trim()}
                className="min-h-[44px] rounded-lg bg-emerald-700 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Catat
              </button>
            </form>

            {matchingManualTargets.length > 0 && (
              <div className="mt-3 divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                {matchingManualTargets.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    disabled={processing}
                    onClick={() => {
                      void handleDecodedValue(item.qrCode);
                      setManualInput('');
                    }}
                    className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-emerald-50 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase shrink-0 ${
                            item.kind === 'guru'
                              ? 'bg-slate-900 text-emerald-200'
                              : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          }`}
                        >
                          {item.kind}
                        </span>
                        <p className="text-sm font-medium text-slate-900 truncate">{item.name}</p>
                      </div>
                      <p className="text-xs text-slate-500 font-mono truncate mt-0.5">
                        {item.meta}
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0">
                      {scanMode === 'masuk' ? 'Catat Masuk' : 'Catat Pulang'}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Scan Terbaru Hari Ini
                </h3>
                <p className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
                  {todayRecords.length} siswa · {todayTeacherRecords.length} guru
                </p>
              </div>
              <div className="inline-flex p-0.5 bg-slate-100 rounded-lg text-[11px] font-medium">
                {(['all', 'siswa', 'guru'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setRecentTab(tab)}
                    className={`px-2.5 py-1 rounded-md capitalize transition-colors cursor-pointer ${
                      recentTab === tab ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    {tab === 'all' ? 'Semua' : tab === 'siswa' ? 'Siswa' : 'Guru'}
                  </button>
                ))}
              </div>
            </div>
            {recentFeed.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-slate-500">
                Belum ada scan {recentTab === 'guru' ? 'guru' : recentTab === 'siswa' ? 'siswa' : ''} tercatat hari ini.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-[380px] overflow-y-auto">
                {recentFeed.map((rec) => {
                  const meta = STATUS_META[rec.status];
                  const isPulangView = scanMode === 'pulang' && Boolean(rec.checkOutTime);
                  const student = rec.kind === 'siswa' ? students.find((s) => s.id === rec.studentId) : undefined;
                  const waUrl =
                    rec.kind === 'siswa'
                      ? buildParentAttendanceWaUrl({
                          phone: student?.parentPhone,
                          madrasahName: madrasah.name,
                          studentName: rec.name,
                          className: rec.className,
                          date: todayDate,
                          eventType: isPulangView ? 'pulang' : 'masuk',
                          statusLabel: isPulangView ? 'Pulang' : `${meta.label} (Masuk)`,
                          time: isPulangView ? rec.checkOutTime : rec.checkInTime || undefined,
                        })
                      : null;
                  return (
                    <div key={rec.key} className="px-5 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {rec.kind === 'guru' && (
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-slate-900 text-emerald-200 shrink-0">
                              GURU
                            </span>
                          )}
                          <p className="text-sm font-medium text-slate-900 truncate">{rec.name}</p>
                        </div>
                        <p className="text-xs text-slate-500 truncate tabular-nums mt-0.5">
                          {rec.subtitle}
                        </p>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Kirim notifikasi ke WhatsApp orang tua"
                            aria-label={`Kirim WA ke orang tua ${rec.name}`}
                            className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition-colors"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                          </a>
                        )}
                        <div className="text-right">
                          <span className={`text-xs font-semibold ${meta.textClass}`}>
                            {meta.label}
                          </span>
                          <p className="text-xs font-mono tabular-nums text-slate-500">
                            {isPulangView ? rec.checkOutTime : rec.checkInTime || '--:--'}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
