import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { QrCode, Users, FileBarChart2, ArrowRight, RefreshCw, Briefcase, BookOpen } from 'lucide-react';
import type {
  AppView,
  AttendanceRecord,
  ClassRoom,
  Madrasah,
  Student,
} from '../types';
import {
  formatIndonesianDate,
  formatShortDate,
  STATUS_META,
} from '../utils/attendance';

interface DashboardViewProps {
  madrasah: Madrasah;
  classes: ClassRoom[];
  students: Student[];
  todayRecords: AttendanceRecord[];
  weeklyRecords: AttendanceRecord[];
  weeklyDates: string[];
  weeklyRefreshing?: boolean;
  onRefreshWeekly?: () => Promise<void>;
  todayDate: string;
  teacherCount?: number;
  teacherPresentCount?: number;
  isAdmin: boolean;
  pendingAccessCount?: number;
  onNavigate: (view: AppView) => void;
  onSeedDemo: () => Promise<void>;
  seeding: boolean;
}

export function DashboardView({
  madrasah,
  classes,
  students,
  todayRecords,
  weeklyRecords,
  weeklyDates,
  weeklyRefreshing = false,
  onRefreshWeekly,
  todayDate,
  teacherCount = 0,
  teacherPresentCount = 0,
  isAdmin,
  pendingAccessCount = 0,
  onNavigate,
  onSeedDemo,
  seeding,
}: DashboardViewProps) {
  const [selectedClassId, setSelectedClassId] = useState<string>('all');

  const activeStudents = useMemo(
    () => students.filter((s) => s.status === 'aktif'),
    [students]
  );

  const filteredStudents = useMemo(
    () =>
      selectedClassId === 'all'
        ? activeStudents
        : activeStudents.filter((s) => s.classId === selectedClassId),
    [activeStudents, selectedClassId]
  );

  const filteredRecords = useMemo(
    () =>
      selectedClassId === 'all'
        ? todayRecords
        : todayRecords.filter((r) => r.classId === selectedClassId),
    [todayRecords, selectedClassId]
  );

  const stats = useMemo(() => {
    const total = filteredStudents.length;
    const hadir = filteredRecords.filter((r) => r.status === 'hadir').length;
    const terlambat = filteredRecords.filter((r) => r.status === 'terlambat').length;
    const izin = filteredRecords.filter((r) => r.status === 'izin').length;
    const sakit = filteredRecords.filter((r) => r.status === 'sakit').length;
    const alfa = filteredRecords.filter((r) => r.status === 'alfa').length;
    const attended = hadir + terlambat;
    const unrecorded = Math.max(0, total - (hadir + terlambat + izin + sakit + alfa));
    const rate = total > 0 ? Math.round((attended / total) * 100) : 0;
    return { total, hadir, terlambat, izin, sakit, alfa, attended, unrecorded, rate };
  }, [filteredStudents, filteredRecords]);

  const classBreakdown = useMemo(() => {
    return classes.map((cls) => {
      const clsStudents = activeStudents.filter((s) => s.classId === cls.id);
      const clsRecords = todayRecords.filter((r) => r.classId === cls.id);
      const hadirCount = clsRecords.filter((r) => r.status === 'hadir').length;
      const lateCount = clsRecords.filter((r) => r.status === 'terlambat').length;
      const absentCount = clsRecords.filter((r) => r.status === 'izin' || r.status === 'sakit' || r.status === 'alfa').length;
      const pct = clsStudents.length > 0 ? Math.round(((hadirCount + lateCount) / clsStudents.length) * 100) : 0;
      return {
        ...cls,
        totalStudents: clsStudents.length,
        hadirCount,
        lateCount,
        absentCount,
        pct,
      };
    });
  }, [classes, activeStudents, todayRecords]);

  const recentFeed = useMemo(() => {
    return [...filteredRecords]
      .sort((a, b) => {
        const ta = a.updatedAt?.toMillis?.() ?? 0;
        const tb = b.updatedAt?.toMillis?.() ?? 0;
        if (tb !== ta) return tb - ta;
        return (b.checkInTime || '').localeCompare(a.checkInTime || '');
      })
      .slice(0, 10);
  }, [filteredRecords]);

  const weeklySummary = useMemo(() => {
    const data = weeklyDates.map((d) => {
      const dayRecs = weeklyRecords.filter(
        (r) => r.date === d && (selectedClassId === 'all' || r.classId === selectedClassId)
      );
      return {
        date: d,
        label: formatShortDate(d),
        Hadir: dayRecs.filter((r) => r.status === 'hadir').length,
        Terlambat: dayRecs.filter((r) => r.status === 'terlambat').length,
        Izin: dayRecs.filter((r) => r.status === 'izin').length,
        Sakit: dayRecs.filter((r) => r.status === 'sakit').length,
        Alfa: dayRecs.filter((r) => r.status === 'alfa').length,
      };
    });
    let totalLogged = 0;
    let totalPresent = 0;
    for (const day of data) {
      const daySum = day.Hadir + day.Terlambat + day.Izin + day.Sakit + day.Alfa;
      totalLogged += daySum;
      totalPresent += day.Hadir + day.Terlambat;
    }
    const avgRate = totalLogged > 0 ? Math.round((totalPresent / totalLogged) * 100) : null;
    return { data, totalLogged, avgRate };
  }, [weeklyDates, weeklyRecords, selectedClassId]);

  // Empty state before any classes/students exist
  if (classes.length === 0 && students.length === 0) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              {madrasah.name}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              {formatIndonesianDate(todayDate)} · Tahun Ajaran {madrasah.academicYear} ({madrasah.semester})
            </p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-8 sm:p-12 text-center max-w-2xl">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
            <Users className="h-6 w-6" />
          </div>
          <h3 className="mt-5 text-lg font-semibold text-slate-900">
            Belum ada kelas dan data siswa
          </h3>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed max-w-md mx-auto">
            Tambahkan kelas dan siswa pertama Anda untuk mencetak kartu QR code serta mulai mencatat kehadiran secara real-time.
          </p>
          <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('students')}
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 transition-colors cursor-pointer"
            >
              <span>Kelola Siswa &amp; Kelas</span>
              <ArrowRight className="h-4 w-4" />
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => void onSeedDemo()}
                disabled={seeding}
                className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 transition-colors cursor-pointer"
              >
                {seeding ? 'Mengisi data contoh...' : 'Isi Data Contoh (2 Kelas, 8 Siswa)'}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {pendingAccessCount > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs sm:text-sm text-amber-950">
            Ada <span className="font-bold font-mono tabular-nums">{pendingAccessCount}</span> permintaan akses akun baru menunggu izin Anda.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="min-h-[38px] self-start sm:self-auto rounded-lg bg-amber-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            Tinjau Permintaan
          </button>
        </div>
      )}

      {/* Header & Class Filter */}
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            {madrasah.name}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            {formatIndonesianDate(todayDate)} · Masuk {madrasah.startTime} · Batas telat {madrasah.lateAfterTime} · Pulang {madrasah.checkoutTime}
          </p>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedClassId('all')}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              selectedClassId === 'all'
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            Semua Kelas
          </button>
          {classes.map((cls) => (
            <button
              key={cls.id}
              type="button"
              onClick={() => setSelectedClassId(cls.id)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedClassId === cls.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {cls.name}
            </button>
          ))}
        </div>
      </div>

      {/* Primary KPI Row — Flat, Single-Elevation, Tabular Numerals */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4" aria-label="Ringkasan statistik kehadiran hari ini">
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Persentase Hadir</p>
          <p className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900 font-mono tabular-nums">
            {stats.rate}%
          </p>
          <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
            {stats.attended} dari {stats.total} siswa aktif
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Hadir Tepat Waktu</p>
          <p className="mt-2 text-2xl sm:text-3xl font-bold text-emerald-700 font-mono tabular-nums">
            {stats.hadir}
          </p>
          <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
            Terlambat: <span className="font-semibold text-amber-700">{stats.terlambat}</span>
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Izin &amp; Sakit</p>
          <p className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900 font-mono tabular-nums">
            {stats.izin + stats.sakit}
          </p>
          <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
            Izin: {stats.izin} · Sakit: {stats.sakit}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Belum Tercatat</p>
          <p className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900 font-mono tabular-nums">
            {stats.unrecorded}
          </p>
          <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
            Alfa: <span className="font-semibold text-rose-700">{stats.alfa}</span>
          </p>
        </div>
      </section>

      {/* Weekly Attendance Trend Chart (Recharts, cached 6 past days + live today) */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Rekapitulasi Kehadiran Mingguan
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {weeklyDates.length > 0
                ? `${formatShortDate(weeklyDates[0])} – ${formatShortDate(weeklyDates[weeklyDates.length - 1])}`
                : '7 hari terakhir'}
              {selectedClassId !== 'all'
                ? ` · Kelas ${classes.find((c) => c.id === selectedClassId)?.name || ''}`
                : ' · Semua Kelas'}
              {weeklySummary.avgRate !== null
                ? ` · Rata-rata hadir ${weeklySummary.avgRate}%`
                : ''}
            </p>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            {onRefreshWeekly && (
              <button
                type="button"
                onClick={() => void onRefreshWeekly()}
                disabled={weeklyRefreshing}
                title="Muat ulang data mingguan terbaru"
                className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${weeklyRefreshing ? 'animate-spin' : ''}`} />
                <span>{weeklyRefreshing ? 'Memuat...' : 'Segarkan'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="min-h-[36px] inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>Detail Laporan</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {weeklySummary.totalLogged === 0 ? (
          <div className="mt-5 h-56 rounded-lg border border-dashed border-slate-200 bg-slate-50/70 flex flex-col items-center justify-center px-4 text-center">
            {weeklyRefreshing ? (
              <>
                <div className="h-6 w-6 rounded-full border-2 border-emerald-700 border-t-transparent animate-spin" />
                <p className="mt-2.5 text-xs text-slate-500">Memuat grafik kehadiran mingguan...</p>
              </>
            ) : (
              <>
                <FileBarChart2 className="h-7 w-7 text-slate-300" />
                <p className="mt-2 text-sm font-medium text-slate-700">
                  Belum ada data kehadiran dalam 7 hari terakhir
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Grafik batang mingguan akan tampil otomatis begitu ada absensi tercatat.
                </p>
              </>
            )}
          </div>
        ) : (
          <div className="mt-5 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={weeklySummary.data}
                margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#475569' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#475569' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderColor: '#e2e8f0',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="Hadir" stackId="a" fill="#047857" />
                <Bar dataKey="Terlambat" stackId="a" fill="#B45309" />
                <Bar dataKey="Izin" stackId="a" fill="#0369A1" />
                <Bar dataKey="Sakit" stackId="a" fill="#475569" />
                <Bar dataKey="Alfa" stackId="a" fill="#BE123C" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Main Split: Class Breakdown & Live Scan Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Rekap Per Kelas */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">Capaian per Kelas Hari Ini</h3>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-medium text-emerald-700 hover:text-emerald-800 whitespace-nowrap cursor-pointer"
            >
              Lihat Laporan
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {classBreakdown.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-500">
                Belum ada kelas terdaftar.
              </div>
            ) : (
              classBreakdown.map((cls) => (
                <div key={cls.id} className="px-5 py-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        Kelas {cls.name}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5 truncate">
                        {cls.homeroomTeacher ? `Wali: ${cls.homeroomTeacher}` : `Tingkat ${cls.grade}`}
                      </p>
                    </div>
                    <span className="text-sm font-semibold font-mono tabular-nums text-slate-900 shrink-0">
                      {cls.pct}%
                    </span>
                  </div>
                  <div className="mt-2.5 h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-600 transition-transform origin-left"
                      style={{ width: `${Math.min(100, cls.pct)}%` }}
                    />
                  </div>
                  <p className="mt-2 text-xs text-slate-500 tabular-nums">
                    Hadir {cls.hadirCount} · Telat {cls.lateCount} · Tidak hadir {cls.absentCount} · Total {cls.totalStudents} siswa
                  </p>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Right: Aktivitas Absensi Real-Time */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Aktivitas Kehadiran Terbaru</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Tersinkron otomatis saat guru memindai QR code atau mencatat absensi
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('scanner')}
              className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <QrCode className="h-3.5 w-3.5" />
              Scan
            </button>
          </div>

          {recentFeed.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-medium text-slate-900">Belum ada scan masuk hari ini</p>
              <p className="mt-1 text-xs text-slate-500">
                Buka pemindai QR code untuk mencatat kehadiran siswa pertama hari ini.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('scanner')}
                className="mt-5 min-h-[42px] inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 transition-colors cursor-pointer"
              >
                <QrCode className="h-4 w-4" />
                Mulai Scan QR
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentFeed.map((rec) => {
                const meta = STATUS_META[rec.status];
                return (
                  <div
                    key={rec.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {rec.studentName}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5 tabular-nums truncate">
                        Kelas {rec.className} · NISN {rec.nisn} · {rec.method === 'qr' ? 'Scan QR' : 'Manual'}
                        {rec.checkOutTime ? ` · Pulang ${rec.checkOutTime}` : ''}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className={`text-xs font-semibold ${meta.textClass}`}>
                        {meta.label}
                      </span>
                      <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                        {rec.checkInTime || '--:--'}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Quick Action Row */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => onNavigate('scanner')}
          className="text-left bg-white border border-slate-200 rounded-xl p-4 sm:p-5 hover:border-emerald-300 transition-colors cursor-pointer"
        >
          <QrCode className="h-5 w-5 text-emerald-700" />
          <p className="mt-3 text-sm font-semibold text-slate-900">Scan QR Masuk &amp; Pulang</p>
          <p className="mt-1 text-xs text-slate-500">
            Pindai kartu QR siswa &amp; guru lewat kamera ponsel atau webcam.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('journal')}
          className="text-left bg-white border border-emerald-200 rounded-xl p-4 sm:p-5 hover:border-emerald-400 transition-colors cursor-pointer"
        >
          <BookOpen className="h-5 w-5 text-emerald-700" />
          <p className="mt-3 text-sm font-semibold text-slate-900">Mapel &amp; Jurnal Guru</p>
          <p className="mt-1 text-xs text-slate-500">
            Ceklis absen per mapel tersinkron otomatis ke kelas &amp; jurnal mengajar.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('students')}
          className="text-left bg-white border border-slate-200 rounded-xl p-4 sm:p-5 hover:border-emerald-300 transition-colors cursor-pointer"
        >
          <Users className="h-5 w-5 text-emerald-700" />
          <p className="mt-3 text-sm font-semibold text-slate-900">Cetak Kartu QR Siswa</p>
          <p className="mt-1 text-xs text-slate-500">
            Kelola data rombel dan unduh kartu QR siap cetak.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('teachers')}
          className="text-left bg-white border border-slate-200 rounded-xl p-4 sm:p-5 hover:border-emerald-300 transition-colors cursor-pointer"
        >
          <Briefcase className="h-5 w-5 text-emerald-700" />
          <p className="mt-3 text-sm font-semibold text-slate-900">Absen QR Guru</p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {teacherCount > 0
              ? `Hadir hari ini: ${teacherPresentCount} dari ${teacherCount} guru aktif.`
              : 'Kelola data guru dan cetak kartu QR absensi guru.'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('reports')}
          className="text-left bg-white border border-slate-200 rounded-xl p-4 sm:p-5 hover:border-emerald-300 transition-colors cursor-pointer"
        >
          <FileBarChart2 className="h-5 w-5 text-emerald-700" />
          <p className="mt-3 text-sm font-semibold text-slate-900">Rekap &amp; Ekspor Laporan</p>
          <p className="mt-1 text-xs text-slate-500">
            Pantau tren kehadiran mingguan dan unduh file CSV.
          </p>
        </button>
      </section>
    </div>
  );
}
