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
import { Download, Search, X, PencilLine, RefreshCw, MessageCircle } from 'lucide-react';
import type {
  AttendanceRecord,
  AttendanceStatus,
  ClassRoom,
  Madrasah,
  Student,
} from '../types';
import { FIELD_LIMITS } from '../types';
import {
  exportAttendanceCSV,
  formatIndonesianDate,
  formatShortDate,
  getPastNDates,
  STATUS_META,
} from '../utils/attendance';
import { buildParentAttendanceWaUrl } from '../utils/whatsapp';

interface ReportsViewProps {
  madrasah: Madrasah;
  classes: ClassRoom[];
  students: Student[];
  records: AttendanceRecord[];
  selectedDate: string;
  onChangeDate: (date: string) => void;
  onManualAttendance: (payload: {
    student: Student;
    date: string;
    status: AttendanceStatus;
    checkInTime: string;
    checkOutTime: string;
    note: string;
  }) => Promise<void>;
  isAdmin: boolean;
  onRefresh?: () => Promise<void>;
  refreshing?: boolean;
}

const ALL_STATUSES: AttendanceStatus[] = ['hadir', 'terlambat', 'izin', 'sakit', 'alfa'];

export function ReportsView({
  madrasah,
  classes,
  students,
  records,
  selectedDate,
  onChangeDate,
  onManualAttendance,
  onRefresh,
  refreshing = false,
}: ReportsViewProps) {
  const [subTab, setSubTab] = useState<'daily' | 'weekly'>('daily');
  const [classFilter, setClassFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'belum' | AttendanceStatus>('all');
  const [search, setSearch] = useState('');

  // Edit / Manual Attendance Modal
  const [editingTarget, setEditingTarget] = useState<{
    student: Student;
    existing: AttendanceRecord | null;
  } | null>(null);
  const [editStatus, setEditStatus] = useState<AttendanceStatus>('hadir');
  const [editCheckIn, setEditCheckIn] = useState('');
  const [editCheckOut, setEditCheckOut] = useState('');
  const [editNote, setEditNote] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const activeStudents = useMemo(
    () => students.filter((s) => s.status === 'aktif'),
    [students]
  );

  // Records for selected date mapped by studentId
  const dailyMap = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    for (const r of records) {
      if (r.date === selectedDate) {
        map.set(r.studentId, r);
      }
    }
    return map;
  }, [records, selectedDate]);

  const dailyRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeStudents
      .filter((s) => {
        if (classFilter !== 'all' && s.classId !== classFilter) return false;
        if (q && !s.name.toLowerCase().includes(q) && !s.nisn.toLowerCase().includes(q)) {
          return false;
        }
        const rec = dailyMap.get(s.id);
        if (statusFilter === 'belum') return !rec;
        if (statusFilter !== 'all') return rec?.status === statusFilter;
        return true;
      })
      .map((student) => ({
        student,
        record: dailyMap.get(student.id) || null,
      }))
      .sort((a, b) => {
        if (a.student.className !== b.student.className) {
          return a.student.className.localeCompare(b.student.className);
        }
        return a.student.name.localeCompare(b.student.name);
      });
  }, [activeStudents, classFilter, search, dailyMap, statusFilter]);

  const dailySummary = useMemo(() => {
    const scopedStudents =
      classFilter === 'all'
        ? activeStudents
        : activeStudents.filter((s) => s.classId === classFilter);
    const counts = { hadir: 0, terlambat: 0, izin: 0, sakit: 0, alfa: 0, belum: 0 };
    for (const s of scopedStudents) {
      const rec = dailyMap.get(s.id);
      if (!rec) counts.belum += 1;
      else counts[rec.status] += 1;
    }
    return { total: scopedStudents.length, ...counts };
  }, [activeStudents, classFilter, dailyMap]);

  // 7-day trend ending on selectedDate
  const last7Dates = useMemo(() => getPastNDates(7, selectedDate), [selectedDate]);

  const chartData = useMemo(() => {
    return last7Dates.map((d) => {
      const dayRecs = records.filter(
        (r) => r.date === d && (classFilter === 'all' || r.classId === classFilter)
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
  }, [last7Dates, records, classFilter]);

  const studentWeeklyStats = useMemo(() => {
    const dateSet = new Set(last7Dates);
    const q = search.trim().toLowerCase();
    return activeStudents
      .filter((s) => {
        if (classFilter !== 'all' && s.classId !== classFilter) return false;
        if (q && !s.name.toLowerCase().includes(q) && !s.nisn.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .map((s) => {
        const sRecs = records.filter((r) => r.studentId === s.id && dateSet.has(r.date));
        const hadir = sRecs.filter((r) => r.status === 'hadir').length;
        const terlambat = sRecs.filter((r) => r.status === 'terlambat').length;
        const izin = sRecs.filter((r) => r.status === 'izin').length;
        const sakit = sRecs.filter((r) => r.status === 'sakit').length;
        const alfa = sRecs.filter((r) => r.status === 'alfa').length;
        const totalLogged = hadir + terlambat + izin + sakit + alfa;
        const pct = totalLogged > 0 ? Math.round(((hadir + terlambat) / totalLogged) * 100) : 0;
        return { student: s, hadir, terlambat, izin, sakit, alfa, totalLogged, pct };
      })
      .sort((a, b) => a.student.className.localeCompare(b.student.className) || a.student.name.localeCompare(b.student.name));
  }, [activeStudents, classFilter, last7Dates, records, search]);

  const openEditor = (student: Student, existing: AttendanceRecord | null) => {
    setEditingTarget({ student, existing });
    setEditStatus(existing?.status || 'hadir');
    setEditCheckIn(existing?.checkInTime || madrasah.startTime);
    setEditCheckOut(existing?.checkOutTime || '');
    setEditNote(existing?.note || '');
  };

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTarget) return;
    setSavingEdit(true);
    try {
      const needsTime = editStatus === 'hadir' || editStatus === 'terlambat';
      await onManualAttendance({
        student: editingTarget.student,
        date: selectedDate,
        status: editStatus,
        checkInTime: needsTime ? editCheckIn || madrasah.startTime : '',
        checkOutTime: needsTime ? editCheckOut : '',
        note: editNote.trim().slice(0, FIELD_LIMITS.maxNote),
      });
      setEditingTarget(null);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleExportCsv = () => {
    if (subTab === 'daily') {
      const dayRecords = records.filter(
        (r) =>
          r.date === selectedDate &&
          (classFilter === 'all' || r.classId === classFilter)
      );
      exportAttendanceCSV(dayRecords, `absensi-${selectedDate}.csv`);
    } else {
      const dateSet = new Set(last7Dates);
      const periodRecords = records
        .filter((r) => dateSet.has(r.date) && (classFilter === 'all' || r.classId === classFilter))
        .sort((a, b) => a.date.localeCompare(b.date) || a.className.localeCompare(b.className));
      exportAttendanceCSV(periodRecords, `rekap-absensi-7-hari-${selectedDate}.csv`);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="inline-flex p-1 bg-slate-100 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setSubTab('daily')}
            className={`min-h-[40px] px-4 py-1.5 rounded-md text-xs sm:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'daily' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Laporan Harian
          </button>
          <button
            type="button"
            onClick={() => setSubTab('weekly')}
            className={`min-h-[40px] px-4 py-1.5 rounded-md text-xs sm:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'weekly' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Rekap 7 Hari
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => onChangeDate(e.target.value)}
            className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-mono text-slate-900 focus:border-emerald-600 focus:outline-none"
          />
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
          >
            <option value="all">Semua Kelas</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                Kelas {c.name}
              </option>
            ))}
          </select>
          {onRefresh && (
            <button
              type="button"
              onClick={() => void onRefresh()}
              disabled={refreshing}
              title="Muat ulang riwayat absensi terbaru dari server"
              className="min-h-[42px] inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{refreshing ? 'Memuat...' : 'Segarkan'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleExportCsv}
            className="min-h-[42px] inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            Unduh CSV
          </button>
        </div>
      </div>

      {/* DAILY REPORT TAB */}
      {subTab === 'daily' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-slate-900">
                {formatIndonesianDate(selectedDate)}
              </p>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                Total {dailySummary.total} siswa · Hadir {dailySummary.hadir} · Terlambat {dailySummary.terlambat} · Izin {dailySummary.izin} · Sakit {dailySummary.sakit} · Alfa {dailySummary.alfa} · Belum {dailySummary.belum}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari nama/NISN..."
                  className="min-h-[40px] w-48 sm:w-56 rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-1.5 text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | 'belum' | AttendanceStatus)}
                className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-emerald-600 focus:outline-none"
              >
                <option value="all">Semua Status</option>
                <option value="hadir">Hadir</option>
                <option value="terlambat">Terlambat</option>
                <option value="izin">Izin</option>
                <option value="sakit">Sakit</option>
                <option value="alfa">Alfa</option>
                <option value="belum">Belum Tercatat</option>
              </select>
            </div>
          </div>

          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {dailyRows.length === 0 ? (
              <div className="px-6 py-12 text-center text-sm text-slate-500">
                Tidak ada data siswa untuk filter yang dipilih.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4">Siswa</th>
                      <th className="py-3 px-4">Kelas</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 hidden sm:table-cell">Masuk</th>
                      <th className="py-3 px-4 hidden sm:table-cell">Pulang</th>
                      <th className="py-3 px-4 hidden md:table-cell">Metode / Catatan</th>
                      <th className="py-3 px-4 text-right">Ubah</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {dailyRows.map(({ student, record }) => {
                      const meta = record ? STATUS_META[record.status] : null;
                      return (
                        <tr key={student.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3 px-4">
                            <p className="font-medium text-slate-900">{student.name}</p>
                            <p className="text-xs font-mono tabular-nums text-slate-500">{student.nisn}</p>
                          </td>
                          <td className="py-3 px-4 text-xs font-medium text-slate-700 whitespace-nowrap">
                            {student.className}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            {meta ? (
                              <span className={`text-xs font-semibold ${meta.textClass}`}>
                                {meta.label}
                              </span>
                            ) : (
                              <span className="text-xs text-slate-400">Belum Tercatat</span>
                            )}
                          </td>
                          <td className="py-3 px-4 hidden sm:table-cell font-mono tabular-nums text-xs text-slate-700">
                            {record?.checkInTime || '-'}
                          </td>
                          <td className="py-3 px-4 hidden sm:table-cell font-mono tabular-nums text-xs text-slate-700">
                            {record?.checkOutTime || '-'}
                          </td>
                          <td className="py-3 px-4 hidden md:table-cell text-xs text-slate-600 max-w-[240px] truncate">
                            {record ? (
                              <>
                                {record.method === 'qr' ? 'Scan QR' : 'Manual'}
                                {record.note ? ` · ${record.note}` : ''}
                              </>
                            ) : (
                              '-'
                            )}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {record && (() => {
                                const hasPulang = Boolean(record.checkOutTime);
                                const waUrl = buildParentAttendanceWaUrl({
                                  phone: student.parentPhone,
                                  madrasahName: madrasah.name,
                                  studentName: student.name,
                                  className: student.className,
                                  date: selectedDate,
                                  eventType: hasPulang ? 'pulang' : record.status === 'hadir' || record.status === 'terlambat' ? 'masuk' : 'status',
                                  statusLabel: hasPulang && record.checkInTime
                                    ? `${meta?.label || record.status} (Masuk ${record.checkInTime}, Pulang ${record.checkOutTime})`
                                    : hasPulang
                                    ? 'Pulang'
                                    : meta?.label || record.status,
                                  time: hasPulang ? record.checkOutTime : record.checkInTime || undefined,
                                  note: record.note,
                                });
                                return waUrl ? (
                                  <a
                                    href={waUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title="Kirim notifikasi WA ke orang tua"
                                    aria-label={`Kirim WA ke orang tua ${student.name}`}
                                    className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition-colors"
                                  >
                                    <MessageCircle className="h-3.5 w-3.5" />
                                  </a>
                                ) : null;
                              })()}
                              <button
                                type="button"
                                onClick={() => openEditor(student, record)}
                                className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                              >
                                <PencilLine className="h-3.5 w-3.5" />
                                Catat
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* WEEKLY SUMMARY TAB */}
      {subTab === 'weekly' && (
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-5">
            <h3 className="text-sm font-semibold text-slate-900">
              Tren Kehadiran 7 Hari Terakhir
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Periode {formatShortDate(last7Dates[0])} – {formatShortDate(last7Dates[last7Dates.length - 1])}
            </p>
            <div className="mt-5 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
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
                  <Bar dataKey="Hadir" stackId="a" fill="#047857" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="Terlambat" stackId="a" fill="#B45309" />
                  <Bar dataKey="Izin" stackId="a" fill="#0369A1" />
                  <Bar dataKey="Sakit" stackId="a" fill="#475569" />
                  <Bar dataKey="Alfa" stackId="a" fill="#BE123C" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900">
                Rekapitulasi per Siswa (7 Hari)
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Nama Siswa</th>
                    <th className="py-3 px-4">Kelas</th>
                    <th className="py-3 px-4 text-right">H</th>
                    <th className="py-3 px-4 text-right">T</th>
                    <th className="py-3 px-4 text-right">I</th>
                    <th className="py-3 px-4 text-right">S</th>
                    <th className="py-3 px-4 text-right">A</th>
                    <th className="py-3 px-4 text-right">Kehadiran</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {studentWeeklyStats.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-sm text-slate-500">
                        Belum ada data siswa aktif.
                      </td>
                    </tr>
                  ) : (
                    studentWeeklyStats.map((row) => (
                      <tr key={row.student.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-medium text-slate-900">{row.student.name}</td>
                        <td className="py-3 px-4 text-xs text-slate-600">{row.student.className}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">{row.hadir}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-700">{row.terlambat}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-sky-700">{row.izin}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">{row.sakit}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-rose-700">{row.alfa}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {row.totalLogged > 0 ? `${row.pct}%` : '-'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* Manual Attendance Edit Modal */}
      {editingTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-slate-900 truncate">
                  {editingTarget.student.name}
                </h3>
                <p className="text-xs text-slate-500">
                  Kelas {editingTarget.student.className} · {selectedDate}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingTarget(null)}
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveManual(e)} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-2">Status Kehadiran</label>
                <div className="grid grid-cols-5 gap-1.5">
                  {ALL_STATUSES.map((st) => {
                    const meta = STATUS_META[st];
                    const active = editStatus === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setEditStatus(st)}
                        className={`min-h-[42px] rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                          active
                            ? `${meta.bgClass} ${meta.textClass} border-current`
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {meta.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {(editStatus === 'hadir' || editStatus === 'terlambat') && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Jam Masuk</label>
                    <input
                      type="time"
                      value={editCheckIn}
                      onChange={(e) => setEditCheckIn(e.target.value)}
                      className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Jam Pulang</label>
                    <input
                      type="time"
                      value={editCheckOut}
                      onChange={(e) => setEditCheckOut(e.target.value)}
                      className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Catatan / Keterangan (Opsional)
                </label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.maxNote}
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  placeholder="Contoh: Surat dokter, izin acara keluarga..."
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setEditingTarget(null)}
                  className="flex-1 min-h-[44px] rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="flex-1 min-h-[44px] rounded-lg bg-emerald-700 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
                >
                  {savingEdit ? 'Menyimpan...' : 'Simpan Status'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
