import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Plus,
  Search,
  Printer,
  Download,
  Trash2,
  Pencil,
  X,
  QrCode,
  Briefcase,
  RefreshCw,
  PencilLine,
  Upload,
} from 'lucide-react';
import type {
  AttendanceStatus,
  Gender,
  Madrasah,
  Teacher,
  TeacherAttendanceRecord,
  TeacherStatus,
} from '../types';
import { FIELD_LIMITS } from '../types';
import {
  exportTeacherAttendanceCSV,
  formatIndonesianDate,
  STATUS_META,
} from '../utils/attendance';
import { isValidParentPhone, normalizeParentPhoneInput } from '../utils/whatsapp';
import type { ParsedTeacherImportRow } from '../utils/teacherImport';
import { ImportTeachersModal } from './ImportTeachersModal';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'G';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

const EMBLEM_SRC = '/src/assets/images/madrasah_card_emblem_1798607109731.jpg';
const ALL_STATUSES: AttendanceStatus[] = ['hadir', 'terlambat', 'izin', 'sakit', 'alfa'];

interface TeachersViewProps {
  madrasah: Madrasah;
  teachers: Teacher[];
  records: TeacherAttendanceRecord[];
  selectedDate: string;
  onChangeDate: (date: string) => void;
  isAdmin: boolean;
  onSaveTeacher: (payload: {
    id?: string;
    nip: string;
    name: string;
    gender: Gender;
    subject: string;
    phone: string;
    status: TeacherStatus;
  }) => Promise<void>;
  onDeleteTeacher: (teacher: Teacher) => Promise<void>;
  onBulkImport: (rows: ParsedTeacherImportRow[], updateExisting: boolean) => Promise<void>;
  onManualAttendance: (payload: {
    teacher: Teacher;
    date: string;
    status: AttendanceStatus;
    checkInTime: string;
    checkOutTime: string;
    note: string;
  }) => Promise<void>;
  onSeedTeachers: () => Promise<void>;
  seeding: boolean;
  onRefreshCatalog?: () => Promise<void>;
  catalogRefreshing?: boolean;
  onRefreshRecords?: () => Promise<void>;
  recordsRefreshing?: boolean;
}

function TeacherQrCard({
  teacher,
  madrasah,
}: {
  teacher: Teacher;
  madrasah: Madrasah;
}) {
  const logoSrc = madrasah.logoUrl || EMBLEM_SRC;
  const [qrUrl, setQrUrl] = useState<string>('');
  const [emblemFailed, setEmblemFailed] = useState(false);

  useEffect(() => {
    setEmblemFailed(false);
  }, [logoSrc]);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(teacher.qrCode, {
      width: 320,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrUrl(url);
      })
      .catch(() => {
        if (active) setQrUrl('');
      });
    return () => {
      active = false;
    };
  }, [teacher.qrCode]);

  const loadCanvasImage = (src: string) =>
    new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });

  const handleDownloadPng = async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 400;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Distinct slate-900 header band with emerald accent strip for teacher cards
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, canvas.width, 82);
    ctx.fillStyle = '#059669';
    ctx.fillRect(0, 82, canvas.width, 6);

    const logoImg = await loadCanvasImage(logoSrc);
    let textX = 28;
    if (logoImg) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(24, 15, 52, 52);
      const scale = Math.min(44 / logoImg.width, 44 / logoImg.height);
      const drawW = logoImg.width * scale;
      const drawH = logoImg.height * scale;
      ctx.drawImage(logoImg, 24 + (52 - drawW) / 2, 15 + (52 - drawH) / 2, drawW, drawH);
      textX = 90;
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 25px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(madrasah.name.slice(0, 30), textX, 42);
    ctx.fillStyle = '#a7f3d0';
    ctx.font = 'bold 14px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`KARTU ABSENSI GURU · TA ${madrasah.academicYear}`, textX, 66);

    const infoX = 28;
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 25px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(teacher.name.slice(0, 28), infoX, 158);

    ctx.fillStyle = '#475569';
    ctx.font = '16px "JetBrains Mono", monospace';
    ctx.fillText(`NIP   : ${teacher.nip || '-'}`, infoX, 202);
    ctx.fillText(`Tugas : ${(teacher.subject || 'Guru').slice(0, 22)}`, infoX, 234);
    ctx.fillText(`JK    : ${teacher.gender === 'L' ? 'Laki-laki' : 'Perempuan'}`, infoX, 266);

    ctx.fillStyle = '#64748b';
    ctx.font = '12px "JetBrains Mono", monospace';
    ctx.fillText(teacher.qrCode, 28, 356);

    if (qrUrl) {
      const qrImg = await loadCanvasImage(qrUrl);
      if (qrImg) {
        ctx.drawImage(qrImg, 408, 130, 196, 196);
      }
    }
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, canvas.width - 2, canvas.height - 2);

    const link = document.createElement('a');
    link.href = canvas.toDataURL('image/png');
    const safeTag = (teacher.nip || teacher.id).replace(/[^a-zA-Z0-9_-]/g, '-');
    link.download = `kartu-qr-guru-${safeTag}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="print-card bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
      <div className="bg-slate-900 border-b-4 border-emerald-600 px-4 py-3 text-white flex items-center gap-3">
        {!emblemFailed ? (
          <img
            src={logoSrc}
            alt="Lambang Sekolah"
            referrerPolicy="no-referrer"
            onError={() => setEmblemFailed(true)}
            className="h-9 w-9 rounded-md object-contain bg-white p-0.5 shrink-0"
          />
        ) : (
          <div className="h-9 w-9 rounded-md bg-white/15 flex items-center justify-center shrink-0">
            <QrCode className="h-5 w-5 text-white" />
          </div>
        )}
        <div className="min-w-0">
          <p className="text-sm font-bold truncate leading-tight">{madrasah.name}</p>
          <p className="text-[11px] font-semibold text-emerald-200 truncate">
            Kartu Absensi Guru · TA {madrasah.academicYear}
          </p>
        </div>
      </div>

      <div className="p-4 flex items-center justify-between gap-3 flex-1">
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-sm sm:text-base font-bold text-slate-900 leading-snug line-clamp-2">
            {teacher.name}
          </p>
          <p className="text-xs text-slate-600 font-mono tabular-nums truncate">
            NIP: {teacher.nip || '-'}
          </p>
          <p className="text-xs text-slate-600 truncate">
            {teacher.subject || 'Guru'} · {teacher.gender === 'L' ? 'L' : 'P'}
          </p>
          <p className="pt-1.5 text-[10px] font-mono text-slate-400 break-all">
            {teacher.qrCode}
          </p>
        </div>

        <div className="shrink-0 bg-white border border-slate-200 rounded-lg p-1.5">
          {qrUrl ? (
            <img src={qrUrl} alt={`QR Code Guru ${teacher.name}`} className="h-24 w-24 object-contain" />
          ) : (
            <div className="h-24 w-24 bg-slate-100 rounded animate-pulse" />
          )}
        </div>
      </div>

      <div className="no-print px-4 py-2.5 border-t border-slate-100 bg-slate-50 flex justify-end">
        <button
          type="button"
          onClick={() => void handleDownloadPng()}
          className="min-h-[34px] inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 hover:text-emerald-700 cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" />
          Unduh Kartu PNG
        </button>
      </div>
    </div>
  );
}

export function TeachersView({
  madrasah,
  teachers,
  records,
  selectedDate,
  onChangeDate,
  isAdmin,
  onSaveTeacher,
  onDeleteTeacher,
  onManualAttendance,
  onSeedTeachers,
  seeding,
  onRefreshCatalog,
  catalogRefreshing = false,
  onRefreshRecords,
  recordsRefreshing = false,
  onBulkImport,
}: TeachersViewProps) {
  const [subTab, setSubTab] = useState<'list' | 'cards' | 'report'>('list');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'belum' | AttendanceStatus>('all');
  const [importModalOpen, setImportModalOpen] = useState(false);

  // Add/Edit Teacher Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTeacher, setEditingTeacher] = useState<Teacher | null>(null);
  const [tNip, setTNip] = useState('');
  const [tName, setTName] = useState('');
  const [tGender, setTGender] = useState<Gender>('L');
  const [tSubject, setTSubject] = useState('');
  const [tPhone, setTPhone] = useState('');
  const [tStatus, setTStatus] = useState<TeacherStatus>('aktif');
  const [savingTeacher, setSavingTeacher] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [confirmDeleteTeacher, setConfirmDeleteTeacher] = useState<Teacher | null>(null);

  // Manual Attendance Edit Modal
  const [editingAttendance, setEditingAttendance] = useState<{
    teacher: Teacher;
    existing: TeacherAttendanceRecord | null;
  } | null>(null);
  const [editStatus, setEditStatus] = useState<AttendanceStatus>('hadir');
  const [editCheckIn, setEditCheckIn] = useState('');
  const [editCheckOut, setEditCheckOut] = useState('');
  const [editNote, setEditNote] = useState('');
  const [savingAttendance, setSavingAttendance] = useState(false);

  const activeTeachers = useMemo(
    () => teachers.filter((t) => t.status === 'aktif'),
    [teachers]
  );

  const filteredTeachers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return teachers.filter((t) => {
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        (t.nip || '').toLowerCase().includes(q) ||
        (t.subject || '').toLowerCase().includes(q)
      );
    });
  }, [teachers, search]);

  const cardTeachers = useMemo(
    () => filteredTeachers.filter((t) => t.status === 'aktif'),
    [filteredTeachers]
  );

  const dailyMap = useMemo(() => {
    const map = new Map<string, TeacherAttendanceRecord>();
    for (const r of records) {
      if (r.date === selectedDate) {
        map.set(r.teacherId, r);
      }
    }
    return map;
  }, [records, selectedDate]);

  const dailyRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeTeachers
      .filter((t) => {
        if (
          q &&
          !t.name.toLowerCase().includes(q) &&
          !(t.nip || '').toLowerCase().includes(q) &&
          !(t.subject || '').toLowerCase().includes(q)
        ) {
          return false;
        }
        const rec = dailyMap.get(t.id);
        if (statusFilter === 'belum') return !rec;
        if (statusFilter !== 'all') return rec?.status === statusFilter;
        return true;
      })
      .map((teacher) => ({
        teacher,
        record: dailyMap.get(teacher.id) || null,
      }))
      .sort((a, b) => a.teacher.name.localeCompare(b.teacher.name));
  }, [activeTeachers, search, dailyMap, statusFilter]);

  const dailySummary = useMemo(() => {
    const counts = { hadir: 0, terlambat: 0, izin: 0, sakit: 0, alfa: 0, belum: 0 };
    for (const t of activeTeachers) {
      const rec = dailyMap.get(t.id);
      if (!rec) counts.belum += 1;
      else counts[rec.status] += 1;
    }
    return { total: activeTeachers.length, ...counts };
  }, [activeTeachers, dailyMap]);

  const openAddTeacher = () => {
    setEditingTeacher(null);
    setTNip('');
    setTName('');
    setTGender('L');
    setTSubject('');
    setTPhone('');
    setTStatus('aktif');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditTeacher = (t: Teacher) => {
    setEditingTeacher(t);
    setTNip(t.nip || '');
    setTName(t.name);
    setTGender(t.gender);
    setTSubject(t.subject || '');
    setTPhone(t.phone || '');
    setTStatus(t.status);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmitTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = tName.trim();
    const cleanNip = tNip.trim();
    const cleanPhone = normalizeParentPhoneInput(tPhone);
    if (cleanName.length < 2) {
      setFormError('Nama guru minimal 2 karakter.');
      return;
    }
    if (cleanNip && !FIELD_LIMITS.teacherNipPattern.test(cleanNip)) {
      setFormError('NIP / ID guru hanya boleh berisi huruf, angka, spasi, garis bawah, atau tanda hubung.');
      return;
    }
    if (cleanPhone && !isValidParentPhone(cleanPhone)) {
      setFormError('Format No. WhatsApp tidak valid (contoh: 085187905259).');
      return;
    }
    setSavingTeacher(true);
    setFormError(null);
    try {
      await onSaveTeacher({
        id: editingTeacher?.id,
        nip: cleanNip,
        name: cleanName,
        gender: tGender,
        subject: tSubject.trim().slice(0, FIELD_LIMITS.maxSubject),
        phone: cleanPhone,
        status: tStatus,
      });
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan data guru.');
    } finally {
      setSavingTeacher(false);
    }
  };

  const openAttendanceEditor = (teacher: Teacher, existing: TeacherAttendanceRecord | null) => {
    setEditingAttendance({ teacher, existing });
    setEditStatus(existing?.status || 'hadir');
    setEditCheckIn(existing?.checkInTime || madrasah.startTime);
    setEditCheckOut(existing?.checkOutTime || '');
    setEditNote(existing?.note || '');
  };

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAttendance) return;
    setSavingAttendance(true);
    try {
      const needsTime = editStatus === 'hadir' || editStatus === 'terlambat';
      await onManualAttendance({
        teacher: editingAttendance.teacher,
        date: selectedDate,
        status: editStatus,
        checkInTime: needsTime ? editCheckIn || madrasah.startTime : '',
        checkOutTime: needsTime ? editCheckOut : '',
        note: editNote.trim().slice(0, FIELD_LIMITS.maxNote),
      });
      setEditingAttendance(null);
    } finally {
      setSavingAttendance(false);
    }
  };

  const handleExportCsv = () => {
    const dayRecords = records
      .filter((r) => r.date === selectedDate)
      .sort((a, b) => a.teacherName.localeCompare(b.teacherName));
    exportTeacherAttendanceCSV(dayRecords, `absensi-guru-${selectedDate}.csv`);
  };

  return (
    <div className="space-y-6">
      {/* Header Tabs & Primary Actions */}
      <div className="no-print flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="inline-flex p-1 bg-slate-100 rounded-lg self-start overflow-x-auto max-w-full">
          <button
            type="button"
            onClick={() => setSubTab('list')}
            className={`min-h-[40px] px-4 py-1.5 rounded-md text-xs sm:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'list' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Data Guru ({teachers.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('cards')}
            className={`min-h-[40px] px-4 py-1.5 rounded-md text-xs sm:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'cards' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Kartu QR Guru
          </button>
          <button
            type="button"
            onClick={() => setSubTab('report')}
            className={`min-h-[40px] px-4 py-1.5 rounded-md text-xs sm:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'report' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Rekap Absensi
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {subTab === 'cards' && cardTeachers.length > 0 && (
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[42px] inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Printer className="h-4 w-4" />
              Cetak Semua Kartu
            </button>
          )}
          {subTab === 'report' && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="min-h-[42px] inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="h-4 w-4" />
              Unduh CSV
            </button>
          )}
          {isAdmin && subTab === 'list' && (
            <>
              <button
                type="button"
                onClick={() => setImportModalOpen(true)}
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Upload className="h-4 w-4 text-emerald-700" />
                Impor Template
              </button>
              <button
                type="button"
                onClick={openAddTeacher}
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-emerald-800 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                Tambah Guru
              </button>
            </>
          )}
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="no-print flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 min-w-0">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama guru, NIP, atau mata pelajaran..."
            className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
          />
        </div>

        {subTab === 'report' && (
          <>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => onChangeDate(e.target.value)}
              className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'belum' | AttendanceStatus)}
              className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
            >
              <option value="all">Semua Status</option>
              <option value="hadir">Hadir</option>
              <option value="terlambat">Terlambat</option>
              <option value="izin">Izin</option>
              <option value="sakit">Sakit</option>
              <option value="alfa">Alfa</option>
              <option value="belum">Belum Tercatat</option>
            </select>
            {onRefreshRecords && (
              <button
                type="button"
                onClick={() => void onRefreshRecords()}
                disabled={recordsRefreshing}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className={`h-4 w-4 ${recordsRefreshing ? 'animate-spin' : ''}`} />
                <span>{recordsRefreshing ? 'Memuat...' : 'Segarkan'}</span>
              </button>
            )}
          </>
        )}

        {(subTab === 'list' || subTab === 'cards') && onRefreshCatalog && (
          <button
            type="button"
            onClick={() => void onRefreshCatalog()}
            disabled={catalogRefreshing}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`h-4 w-4 ${catalogRefreshing ? 'animate-spin' : ''}`} />
            <span>{catalogRefreshing ? 'Memuat...' : 'Segarkan'}</span>
          </button>
        )}
      </div>

      {/* TAB 1: Data Guru */}
      {subTab === 'list' && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {filteredTeachers.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <Briefcase className="mx-auto h-9 w-9 text-slate-300" />
              <p className="mt-3 text-sm font-semibold text-slate-900">
                {teachers.length === 0 ? 'Belum ada data guru' : 'Tidak ada guru yang cocok dengan pencarian'}
              </p>
              <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
                Tambahkan data guru untuk membuat kartu QR code khusus guru yang bisa langsung dipindai di menu Scan QR.
              </p>
              {isAdmin && teachers.length === 0 && (
                <div className="mt-6 flex flex-wrap justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => setImportModalOpen(true)}
                    className="min-h-[42px] inline-flex items-center gap-1.5 rounded-lg border border-emerald-700 bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-emerald-800 hover:bg-emerald-50 cursor-pointer"
                  >
                    <Upload className="h-4 w-4" />
                    Impor Template
                  </button>
                  <button
                    type="button"
                    onClick={openAddTeacher}
                    className="min-h-[42px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-emerald-800 cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    Tambah Guru
                  </button>
                  <button
                    type="button"
                    onClick={() => void onSeedTeachers()}
                    disabled={seeding}
                    className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    {seeding ? 'Mengisi...' : 'Isi Data Contoh (3 Guru)'}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Nama Guru</th>
                    <th className="py-3 px-4">NIP / ID</th>
                    <th className="py-3 px-4 hidden sm:table-cell">Mapel / Jabatan</th>
                    <th className="py-3 px-4 hidden md:table-cell">JK</th>
                    <th className="py-3 px-4 hidden md:table-cell">Status</th>
                    {isAdmin && <th className="py-3 px-4 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredTeachers.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-2.5 px-4 font-medium text-slate-900">
                        <div className="flex items-center gap-3">
                          <div className="h-9 w-9 rounded-lg bg-slate-900 text-emerald-200 flex items-center justify-center text-[11px] font-bold shrink-0">
                            {getInitials(t.name)}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate">{t.name}</p>
                            {t.phone && (
                              <p className="font-mono text-[11px] text-slate-500 mt-0.5 truncate">
                                WA: {t.phone}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-700">
                        {t.nip || '-'}
                      </td>
                      <td className="py-3 px-4 hidden sm:table-cell text-xs text-slate-700">
                        {t.subject || '-'}
                      </td>
                      <td className="py-3 px-4 hidden md:table-cell text-xs text-slate-600">
                        {t.gender}
                      </td>
                      <td className="py-3 px-4 hidden md:table-cell text-xs capitalize text-slate-600">
                        {t.status}
                      </td>
                      {isAdmin && (
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditTeacher(t)}
                              aria-label={`Ubah ${t.name}`}
                              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteTeacher(t)}
                              aria-label={`Hapus ${t.name}`}
                              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* TAB 2: Kartu QR Guru */}
      {subTab === 'cards' && (
        <div>
          {cardTeachers.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              Tidak ada guru aktif untuk ditampilkan kartu QR-nya.
            </div>
          ) : (
            <div className="print-card-grid grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {cardTeachers.map((t) => (
                <TeacherQrCard key={t.id} teacher={t} madrasah={madrasah} />
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Rekap Kehadiran Guru */}
      {subTab === 'report' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl px-5 py-4">
            <p className="text-sm font-semibold text-slate-900">
              Rekap Kehadiran Guru · {formatIndonesianDate(selectedDate)}
            </p>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              Total {dailySummary.total} guru · Hadir {dailySummary.hadir} · Terlambat {dailySummary.terlambat} · Izin {dailySummary.izin} · Sakit {dailySummary.sakit} · Alfa {dailySummary.alfa} · Belum {dailySummary.belum}
            </p>
          </div>

          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {dailyRows.length === 0 ? (
              <div className="px-6 py-12 text-center text-sm text-slate-500">
                Tidak ada data guru untuk filter yang dipilih.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4">Guru</th>
                      <th className="py-3 px-4 hidden sm:table-cell">Mapel / Jabatan</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 hidden sm:table-cell">Masuk</th>
                      <th className="py-3 px-4 hidden sm:table-cell">Pulang</th>
                      <th className="py-3 px-4 hidden md:table-cell">Metode / Catatan</th>
                      <th className="py-3 px-4 text-right">Ubah</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {dailyRows.map(({ teacher, record }) => {
                      const meta = record ? STATUS_META[record.status] : null;
                      return (
                        <tr key={teacher.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3 px-4">
                            <p className="font-medium text-slate-900">{teacher.name}</p>
                            <p className="text-xs font-mono tabular-nums text-slate-500">
                              {teacher.nip || '-'}
                            </p>
                          </td>
                          <td className="py-3 px-4 hidden sm:table-cell text-xs text-slate-700">
                            {teacher.subject || '-'}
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
                          <td className="py-3 px-4 hidden md:table-cell text-xs text-slate-600 max-w-[220px] truncate">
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
                            <button
                              type="button"
                              onClick={() => openAttendanceEditor(teacher, record)}
                              className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                            >
                              <PencilLine className="h-3.5 w-3.5" />
                              Catat
                            </button>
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

      {/* Modal: Tambah/Edit Guru */}
      {modalOpen && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                {editingTeacher ? 'Edit Data Guru' : 'Tambah Guru Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSubmitTeacher(e)} className="p-5 space-y-4">
              {formError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                  {formError}
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nama Lengkap</label>
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.maxDisplayName}
                  value={tName}
                  onChange={(e) => setTName(e.target.value)}
                  placeholder="Contoh: Siti Aminah, S.Pd."
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">NIP / ID (Opsional)</label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.maxTeacherNip}
                    value={tNip}
                    onChange={(e) => setTNip(e.target.value)}
                    placeholder="198504122010011001"
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Jenis Kelamin</label>
                  <select
                    value={tGender}
                    onChange={(e) => setTGender(e.target.value as Gender)}
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-emerald-600 focus:outline-none"
                  >
                    <option value="L">Laki-laki</option>
                    <option value="P">Perempuan</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Mapel / Jabatan (Opsional)</label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.maxSubject}
                    value={tSubject}
                    onChange={(e) => setTSubject(e.target.value)}
                    placeholder="Contoh: Matematika"
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">No. WA (Opsional)</label>
                  <input
                    type="tel"
                    maxLength={FIELD_LIMITS.maxParentPhone}
                    value={tPhone}
                    onChange={(e) => setTPhone(e.target.value)}
                    placeholder="085187905259"
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>
              </div>
              {editingTeacher && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                  <select
                    value={tStatus}
                    onChange={(e) => setTStatus(e.target.value as TeacherStatus)}
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-emerald-600 focus:outline-none"
                  >
                    <option value="aktif">Aktif</option>
                    <option value="cuti">Cuti</option>
                    <option value="nonaktif">Nonaktif</option>
                  </select>
                </div>
              )}
              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="flex-1 min-h-[44px] rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingTeacher}
                  className="flex-1 min-h-[44px] rounded-lg bg-emerald-700 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
                >
                  {savingTeacher ? 'Menyimpan...' : 'Simpan Guru'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Catat Kehadiran Guru Manual */}
      {editingAttendance && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-slate-900 truncate">
                  {editingAttendance.teacher.name}
                </h3>
                <p className="text-xs text-slate-500">
                  {editingAttendance.teacher.subject || 'Guru'} · {selectedDate}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingAttendance(null)}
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
                <label className="block text-xs font-medium text-slate-700 mb-1">Catatan (Opsional)</label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.maxNote}
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  placeholder="Contoh: Dinas luar, izin rapat..."
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>
              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setEditingAttendance(null)}
                  className="flex-1 min-h-[44px] rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingAttendance}
                  className="flex-1 min-h-[44px] rounded-lg bg-emerald-700 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
                >
                  {savingAttendance ? 'Menyimpan...' : 'Simpan Status'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Delete Teacher */}
      {confirmDeleteTeacher && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-xl border border-slate-200 p-6">
            <h3 className="text-base font-semibold text-slate-900">Hapus data guru?</h3>
            <p className="mt-2 text-sm text-slate-600">
              Data <span className="font-semibold">{confirmDeleteTeacher.name}</span> akan dihapus dari daftar guru.
            </p>
            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={() => setConfirmDeleteTeacher(null)}
                className="flex-1 min-h-[42px] rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = confirmDeleteTeacher;
                  setConfirmDeleteTeacher(null);
                  void onDeleteTeacher(target);
                }}
                className="flex-1 min-h-[42px] rounded-lg bg-rose-700 text-sm font-semibold text-white hover:bg-rose-800 cursor-pointer"
              >
                Hapus
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Import Teachers Modal */}
      <ImportTeachersModal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onImport={onBulkImport}
      />
    </div>
  );
}
