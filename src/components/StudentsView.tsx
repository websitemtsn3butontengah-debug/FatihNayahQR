import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  Users,
  FileSpreadsheet,
  Camera,
  Images,
} from 'lucide-react';
import type { ClassRoom, Gender, Madrasah, Student, StudentStatus } from '../types';
import { FIELD_LIMITS } from '../types';
import type { ParsedImportRow } from '../utils/studentImport';
import { getStudentInitials, processStudentPhotoFile } from '../utils/studentPhoto';
import { ImportStudentsModal } from './ImportStudentsModal';
import { BulkPhotoModal } from './BulkPhotoModal';

interface StudentsViewProps {
  madrasah: Madrasah;
  classes: ClassRoom[];
  students: Student[];
  isAdmin: boolean;
  onSaveClass: (
    payload: { id?: string; name: string; grade: string; homeroomTeacher: string; academicYear: string }
  ) => Promise<void>;
  onDeleteClass: (cls: ClassRoom) => Promise<void>;
  onSaveStudent: (
    payload: {
      id?: string;
      nisn: string;
      name: string;
      gender: Gender;
      classId: string;
      className: string;
      status: StudentStatus;
      photoUrl?: string;
    }
  ) => Promise<void>;
  onSaveStudentPhoto: (student: Student, photoUrl: string) => Promise<void>;
  onBulkUploadPhotos: (items: { studentId: string; photoUrl: string }[]) => Promise<void>;
  onDeleteStudent: (student: Student) => Promise<void>;
  onBulkImport: (rows: ParsedImportRow[], updateExisting: boolean) => Promise<void>;
  onSeedDemo: () => Promise<void>;
  seeding: boolean;
}

const EMBLEM_SRC = '/src/assets/images/madrasah_card_emblem_1798607109731.jpg';

function StudentQrCard({
  student,
  madrasah,
}: {
  student: Student;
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
    QRCode.toDataURL(student.qrCode, {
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
  }, [student.qrCode]);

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

    // White card background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Emerald header band
    ctx.fillStyle = '#047857';
    ctx.fillRect(0, 0, canvas.width, 82);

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
    ctx.font = 'bold 26px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(madrasah.name.slice(0, 30), textX, 42);
    ctx.fillStyle = '#d1fae5';
    ctx.font = '15px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`Kartu Absensi Siswa · TA ${madrasah.academicYear}`, textX, 66);

    // Student photo & info
    const photoImg = student.photoUrl ? await loadCanvasImage(student.photoUrl) : null;
    const infoX = photoImg ? 152 : 28;
    if (photoImg) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(28, 128, 108, 108);
      ctx.clip();
      ctx.drawImage(photoImg, 28, 128, 108, 108);
      ctx.restore();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.strokeRect(28, 128, 108, 108);
    }

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 26px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(student.name.slice(0, photoImg ? 18 : 26), infoX, 154);

    ctx.fillStyle = '#475569';
    ctx.font = '17px "JetBrains Mono", monospace';
    ctx.fillText(`NISN  : ${student.nisn}`, infoX, 198);
    ctx.fillText(`Kelas : ${student.className}`, infoX, 230);
    ctx.fillText(`JK    : ${student.gender === 'L' ? 'Laki-laki' : 'Perempuan'}`, infoX, 262);

    ctx.fillStyle = '#64748b';
    ctx.font = '13px "JetBrains Mono", monospace';
    ctx.fillText(student.qrCode, 28, 356);

    if (qrUrl) {
      const qrImg = await loadCanvasImage(qrUrl);
      if (qrImg) {
        ctx.drawImage(qrImg, 408, 128, 196, 196);
      }
    }
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, canvas.width - 2, canvas.height - 2);
    const link = document.createElement('a');
    link.href = canvas.toDataURL('image/png');
    link.download = `kartu-qr-${student.nisn}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="print-card bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
      <div className="bg-emerald-700 px-4 py-3 text-white flex items-center gap-3">
        {!emblemFailed ? (
          <img
            src={logoSrc}
            alt="Lambang Madrasah"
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
          <p className="text-[11px] text-emerald-100 truncate">
            Kartu Absensi · TA {madrasah.academicYear}
          </p>
        </div>
      </div>

      <div className="p-4 flex items-center justify-between gap-3 flex-1">
        <div className="flex items-start gap-3 min-w-0 flex-1">
          {student.photoUrl ? (
            <img
              src={student.photoUrl}
              alt={`Foto ${student.name}`}
              className="h-14 w-14 rounded-lg object-cover object-top border border-slate-200 shrink-0 bg-slate-100"
            />
          ) : null}
          <div className="min-w-0 space-y-1">
            <p className="text-sm sm:text-base font-bold text-slate-900 leading-snug line-clamp-2">
              {student.name}
            </p>
            <p className="text-xs text-slate-600 font-mono tabular-nums">
              NISN: {student.nisn}
            </p>
            <p className="text-xs text-slate-600">
              Kelas {student.className} · {student.gender === 'L' ? 'L' : 'P'}
            </p>
            <p className="pt-1.5 text-[10px] font-mono text-slate-400 break-all">
              {student.qrCode}
            </p>
          </div>
        </div>

        <div className="shrink-0 bg-white border border-slate-200 rounded-lg p-1.5">
          {qrUrl ? (
            <img src={qrUrl} alt={`QR Code ${student.name}`} className="h-24 w-24 object-contain" />
          ) : (
            <div className="h-24 w-24 bg-slate-100 rounded animate-pulse" />
          )}
        </div>
      </div>

      <div className="no-print px-4 py-2.5 border-t border-slate-100 bg-slate-50 flex justify-end">
        <button
          type="button"
          onClick={() => void handleDownloadPng()}
          className="min-h-[34px] inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" />
          Unduh Kartu PNG
        </button>
      </div>
    </div>
  );
}

export function StudentsView({
  madrasah,
  classes,
  students,
  isAdmin,
  onSaveClass,
  onDeleteClass,
  onSaveStudent,
  onSaveStudentPhoto,
  onBulkUploadPhotos,
  onDeleteStudent,
  onBulkImport,
  onSeedDemo,
  seeding,
}: StudentsViewProps) {
  const [subTab, setSubTab] = useState<'list' | 'cards' | 'classes'>('list');
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('all');
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [bulkPhotoModalOpen, setBulkPhotoModalOpen] = useState(false);

  // Quick single-student photo upload from table row
  const quickPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const [quickPhotoTarget, setQuickPhotoTarget] = useState<Student | null>(null);
  const [quickPhotoUploadingId, setQuickPhotoUploadingId] = useState<string | null>(null);
  const [quickPhotoError, setQuickPhotoError] = useState<string | null>(null);

  // Student Modal
  const [studentModalOpen, setStudentModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [sNisn, setSNisn] = useState('');
  const [sName, setSName] = useState('');
  const [sGender, setSGender] = useState<Gender>('L');
  const [sClassId, setSClassId] = useState('');
  const [sStatus, setSStatus] = useState<StudentStatus>('aktif');
  const [sPhotoUrl, setSPhotoUrl] = useState<string | undefined>(undefined);
  const [sPhotoProcessing, setSPhotoProcessing] = useState(false);
  const modalPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const [savingStudent, setSavingStudent] = useState(false);
  const [studentFormError, setStudentFormError] = useState<string | null>(null);

  // Class Modal
  const [classModalOpen, setClassModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<ClassRoom | null>(null);
  const [cName, setCName] = useState('');
  const [cGrade, setCGrade] = useState('VII');
  const [cTeacher, setCTeacher] = useState('');
  const [savingClass, setSavingClass] = useState(false);
  const [classFormError, setClassFormError] = useState<string | null>(null);

  const [confirmDeleteStudent, setConfirmDeleteStudent] = useState<Student | null>(null);
  const [confirmDeleteClass, setConfirmDeleteClass] = useState<ClassRoom | null>(null);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (classFilter !== 'all' && s.classId !== classFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.nisn.toLowerCase().includes(q) ||
        s.className.toLowerCase().includes(q)
      );
    });
  }, [students, classFilter, search]);

  const cardStudents = useMemo(
    () => filteredStudents.filter((s) => s.status === 'aktif'),
    [filteredStudents]
  );

  const openAddStudent = () => {
    setEditingStudent(null);
    setSNisn('');
    setSName('');
    setSGender('L');
    setSClassId(classes[0]?.id || '');
    setSStatus('aktif');
    setSPhotoUrl(undefined);
    setStudentFormError(null);
    setStudentModalOpen(true);
  };

  const openEditStudent = (s: Student) => {
    setEditingStudent(s);
    setSNisn(s.nisn);
    setSName(s.name);
    setSGender(s.gender);
    setSClassId(s.classId);
    setSStatus(s.status);
    setSPhotoUrl(s.photoUrl || undefined);
    setStudentFormError(null);
    setStudentModalOpen(true);
  };

  const handleModalPhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSPhotoProcessing(true);
    setStudentFormError(null);
    try {
      const dataUrl = await processStudentPhotoFile(file);
      setSPhotoUrl(dataUrl);
    } catch (err) {
      setStudentFormError(err instanceof Error ? err.message : 'Gagal memproses foto siswa.');
    } finally {
      setSPhotoProcessing(false);
    }
  };

  const triggerQuickPhoto = (student: Student) => {
    if (!isAdmin) return;
    setQuickPhotoTarget(student);
    quickPhotoInputRef.current?.click();
  };

  const handleQuickPhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const target = quickPhotoTarget;
    setQuickPhotoTarget(null);
    if (!file || !target || !isAdmin) return;
    setQuickPhotoError(null);
    setQuickPhotoUploadingId(target.id);
    try {
      const dataUrl = await processStudentPhotoFile(file);
      await onSaveStudentPhoto(target, dataUrl);
    } catch (err) {
      setQuickPhotoError(err instanceof Error ? err.message : 'Gagal memproses foto siswa.');
    } finally {
      setQuickPhotoUploadingId(null);
    }
  };

  const openAddClass = () => {
    setEditingClass(null);
    setCName('');
    setCGrade('VII');
    setCTeacher('');
    setClassFormError(null);
    setClassModalOpen(true);
  };

  const openEditClass = (c: ClassRoom) => {
    setEditingClass(c);
    setCName(c.name);
    setCGrade(c.grade);
    setCTeacher(c.homeroomTeacher || '');
    setClassFormError(null);
    setClassModalOpen(true);
  };

  const handleSubmitStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNisn = sNisn.trim();
    if (!FIELD_LIMITS.nisnPattern.test(cleanNisn) || cleanNisn.length < 4) {
      setStudentFormError('NISN minimal 4 karakter dan hanya boleh huruf, angka, garis bawah, atau tanda hubung.');
      return;
    }
    const cls = classes.find((c) => c.id === sClassId);
    if (!cls) {
      setStudentFormError('Pilih kelas terlebih dahulu. Buat kelas jika belum tersedia.');
      return;
    }
    setSavingStudent(true);
    setStudentFormError(null);
    try {
      await onSaveStudent({
        id: editingStudent?.id,
        nisn: cleanNisn,
        name: sName.trim(),
        gender: sGender,
        classId: cls.id,
        className: cls.name,
        status: sStatus,
        ...(sPhotoUrl !== undefined ? { photoUrl: sPhotoUrl } : {}),
      });
      setStudentModalOpen(false);
    } catch (err) {
      setStudentFormError(err instanceof Error ? err.message : 'Gagal menyimpan siswa.');
    } finally {
      setSavingStudent(false);
    }
  };

  const handleSubmitClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cName.trim() || !cGrade.trim()) {
      setClassFormError('Nama kelas dan tingkat wajib diisi.');
      return;
    }
    setSavingClass(true);
    setClassFormError(null);
    try {
      await onSaveClass({
        id: editingClass?.id,
        name: cName.trim(),
        grade: cGrade.trim(),
        homeroomTeacher: cTeacher.trim(),
        academicYear: madrasah.academicYear,
      });
      setClassModalOpen(false);
    } catch (err) {
      setClassFormError(err instanceof Error ? err.message : 'Gagal menyimpan kelas.');
    } finally {
      setSavingClass(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Tabs */}
      <div className="no-print flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="inline-flex p-1 bg-slate-100 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setSubTab('list')}
            className={`min-h-[40px] px-4 py-1.5 rounded-md text-xs sm:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'list' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Data Siswa ({students.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('cards')}
            className={`min-h-[40px] px-4 py-1.5 rounded-md text-xs sm:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'cards' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Kartu QR Code
          </button>
          <button
            type="button"
            onClick={() => setSubTab('classes')}
            className={`min-h-[40px] px-4 py-1.5 rounded-md text-xs sm:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'classes' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Kelas ({classes.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {subTab === 'cards' && cardStudents.length > 0 && (
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[42px] inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Printer className="h-4 w-4" />
              Cetak Semua Kartu
            </button>
          )}
          {isAdmin && subTab === 'classes' && (
            <button
              type="button"
              onClick={openAddClass}
              className="min-h-[42px] inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-emerald-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              Tambah Kelas
            </button>
          )}
          {isAdmin && subTab === 'list' && (
            <>
              <button
                type="button"
                onClick={() => setBulkPhotoModalOpen(true)}
                disabled={students.length === 0}
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Images className="h-4 w-4 text-emerald-700" />
                Foto Kolektif
              </button>
              <button
                type="button"
                onClick={() => setImportModalOpen(true)}
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs sm:text-sm font-semibold text-emerald-800 hover:bg-emerald-100 transition-colors cursor-pointer whitespace-nowrap"
              >
                <FileSpreadsheet className="h-4 w-4" />
                Impor Excel / CSV
              </button>
              <button
                type="button"
                onClick={openAddClass}
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                Kelas
              </button>
              <button
                type="button"
                onClick={openAddStudent}
                disabled={classes.length === 0}
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                Tambah Siswa
              </button>
            </>
          )}
        </div>
      </div>

      {/* Filter Toolbar (for list and cards tabs) */}
      {(subTab === 'list' || subTab === 'cards') && (
        <div className="no-print flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama siswa atau NISN..."
              className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
          >
            <option value="all">Semua Kelas</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                Kelas {c.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* TAB: Daftar Siswa */}
      {subTab === 'list' && (
        <div className="space-y-3">
          {quickPhotoError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800 flex items-center justify-between gap-3">
              <span>{quickPhotoError}</span>
              <button
                type="button"
                onClick={() => setQuickPhotoError(null)}
                aria-label="Tutup pesan"
                className="text-rose-700 hover:text-rose-900 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {filteredStudents.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <Users className="mx-auto h-9 w-9 text-slate-300" />
              <p className="mt-3 text-sm font-semibold text-slate-900">
                {students.length === 0 ? 'Belum ada data siswa' : 'Tidak ada siswa yang cocok dengan filter'}
              </p>
              <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
                {classes.length === 0
                  ? 'Buat minimal satu kelas terlebih dahulu atau gunakan data contoh untuk mencoba fitur scan QR.'
                  : 'Tambahkan siswa baru agar kartu QR code dapat langsung dicetak.'}
              </p>
              {isAdmin && students.length === 0 && (
                <div className="mt-6 flex flex-wrap justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => setImportModalOpen(true)}
                    className="min-h-[42px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-emerald-800 cursor-pointer"
                  >
                    <FileSpreadsheet className="h-4 w-4" />
                    Impor Template Excel / CSV
                  </button>
                  {classes.length === 0 && (
                    <button
                      type="button"
                      onClick={() => void onSeedDemo()}
                      disabled={seeding}
                      className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      {seeding ? 'Mengisi...' : 'Isi Data Contoh'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={classes.length === 0 ? openAddClass : openAddStudent}
                    className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    {classes.length === 0 ? 'Tambah Kelas Manual' : 'Tambah Siswa Manual'}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Nama Siswa</th>
                    <th className="py-3 px-4">NISN</th>
                    <th className="py-3 px-4">Kelas</th>
                    <th className="py-3 px-4 hidden sm:table-cell">JK</th>
                    <th className="py-3 px-4 hidden md:table-cell">Status</th>
                    {isAdmin && <th className="py-3 px-4 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredStudents.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-2.5 px-4 font-medium text-slate-900">
                        <div className="flex items-center gap-3">
                          {isAdmin ? (
                            <button
                              type="button"
                              onClick={() => triggerQuickPhoto(s)}
                              disabled={quickPhotoUploadingId === s.id}
                              title="Klik untuk unggah / ganti foto siswa"
                              className="group relative h-9 w-9 rounded-lg overflow-hidden border border-slate-200 bg-emerald-50 text-emerald-800 flex items-center justify-center shrink-0 cursor-pointer"
                            >
                              {s.photoUrl ? (
                                <img
                                  src={s.photoUrl}
                                  alt={`Foto ${s.name}`}
                                  className="h-full w-full object-cover object-top"
                                />
                              ) : (
                                <span className="text-[11px] font-bold">
                                  {getStudentInitials(s.name)}
                                </span>
                              )}
                              <span className="absolute inset-0 bg-slate-900/50 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                                <Camera className="h-3.5 w-3.5" />
                              </span>
                            </button>
                          ) : s.photoUrl ? (
                            <img
                              src={s.photoUrl}
                              alt={`Foto ${s.name}`}
                              className="h-9 w-9 rounded-lg object-cover object-top border border-slate-200 shrink-0 bg-slate-100"
                            />
                          ) : (
                            <div className="h-9 w-9 rounded-lg bg-emerald-50 text-emerald-800 border border-slate-200 flex items-center justify-center text-[11px] font-bold shrink-0">
                              {getStudentInitials(s.name)}
                            </div>
                          )}
                          <span className="truncate">{s.name}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-700">{s.nisn}</td>
                      <td className="py-3 px-4 text-xs font-medium text-slate-700">{s.className}</td>
                      <td className="py-3 px-4 hidden sm:table-cell text-xs text-slate-600">{s.gender}</td>
                      <td className="py-3 px-4 hidden md:table-cell text-xs capitalize text-slate-600">{s.status}</td>
                      {isAdmin && (
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditStudent(s)}
                              aria-label={`Ubah ${s.name}`}
                              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteStudent(s)}
                              aria-label={`Hapus ${s.name}`}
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
        </div>
      )}

      {/* TAB: Kartu QR Code */}
      {subTab === 'cards' && (
        <div>
          {cardStudents.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              Tidak ada siswa aktif untuk ditampilkan kartu QR-nya.
            </div>
          ) : (
            <div className="print-card-grid grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {cardStudents.map((s) => (
                <StudentQrCard key={s.id} student={s} madrasah={madrasah} />
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB: Kelas */}
      {subTab === 'classes' && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {classes.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-semibold text-slate-900">Belum ada kelas terdaftar</p>
              <p className="mt-1 text-xs text-slate-500">
                Tambahkan rombongan belajar seperti VII-A, VIII-A, atau IX-A.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {classes.map((cls) => {
                const count = students.filter((s) => s.classId === cls.id && s.status === 'aktif').length;
                return (
                  <div
                    key={cls.id}
                    className="px-5 py-4 flex items-center justify-between gap-4 hover:bg-slate-50/70"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">
                        Kelas {cls.name}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        Tingkat {cls.grade} · {count} siswa aktif
                        {cls.homeroomTeacher ? ` · Wali: ${cls.homeroomTeacher}` : ''}
                      </p>
                    </div>
                    {isAdmin && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditClass(cls)}
                          aria-label={`Ubah kelas ${cls.name}`}
                          className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteClass(cls)}
                          aria-label={`Hapus kelas ${cls.name}`}
                          className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Modal: Tambah/Edit Siswa */}
      {studentModalOpen && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                {editingStudent ? 'Edit Data Siswa' : 'Tambah Siswa Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setStudentModalOpen(false)}
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSubmitStudent(e)} className="p-5 space-y-4">
              {studentFormError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                  {studentFormError}
                </div>
              )}
              {/* Foto Siswa Perorang */}
              <div className="flex items-center gap-4 pb-1">
                <div className="h-16 w-16 rounded-xl border border-slate-200 bg-emerald-50 text-emerald-800 overflow-hidden flex items-center justify-center shrink-0">
                  {sPhotoUrl ? (
                    <img
                      src={sPhotoUrl}
                      alt="Pratinjau foto siswa"
                      className="h-full w-full object-cover object-top"
                    />
                  ) : (
                    <Camera className="h-6 w-6 text-emerald-700/70" />
                  )}
                </div>
                <div className="space-y-1.5 min-w-0">
                  <p className="text-xs font-medium text-slate-700">Foto Siswa (Opsional)</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={modalPhotoInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => void handleModalPhotoChange(e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={sPhotoProcessing}
                      onClick={() => modalPhotoInputRef.current?.click()}
                      className="min-h-[34px] inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
                    >
                      <Camera className="h-3.5 w-3.5" />
                      {sPhotoProcessing ? 'Memproses...' : sPhotoUrl ? 'Ganti Foto' : 'Pilih Foto'}
                    </button>
                    {sPhotoUrl && (
                      <button
                        type="button"
                        onClick={() => setSPhotoUrl('')}
                        className="min-h-[34px] px-2.5 rounded-lg text-xs font-medium text-rose-700 hover:bg-rose-50 cursor-pointer"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">NISN</label>
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.maxNisn}
                  value={sNisn}
                  onChange={(e) => setSNisn(e.target.value)}
                  placeholder="0091234567"
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nama Lengkap</label>
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.maxDisplayName}
                  value={sName}
                  onChange={(e) => setSName(e.target.value)}
                  placeholder="Nama siswa sesuai absensi"
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Jenis Kelamin</label>
                  <select
                    value={sGender}
                    onChange={(e) => setSGender(e.target.value as Gender)}
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-emerald-600 focus:outline-none"
                  >
                    <option value="L">Laki-laki</option>
                    <option value="P">Perempuan</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Kelas</label>
                  <select
                    value={sClassId}
                    onChange={(e) => setSClassId(e.target.value)}
                    required
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-emerald-600 focus:outline-none"
                  >
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {editingStudent && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                  <select
                    value={sStatus}
                    onChange={(e) => setSStatus(e.target.value as StudentStatus)}
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-emerald-600 focus:outline-none"
                  >
                    <option value="aktif">Aktif</option>
                    <option value="pindah">Pindah</option>
                    <option value="lulus">Lulus</option>
                  </select>
                </div>
              )}
              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setStudentModalOpen(false)}
                  className="flex-1 min-h-[44px] rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingStudent}
                  className="flex-1 min-h-[44px] rounded-lg bg-emerald-700 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
                >
                  {savingStudent ? 'Menyimpan...' : 'Simpan Siswa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Tambah/Edit Kelas */}
      {classModalOpen && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                {editingClass ? 'Edit Kelas' : 'Tambah Kelas Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setClassModalOpen(false)}
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSubmitClass(e)} className="p-5 space-y-4">
              {classFormError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                  {classFormError}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Nama Kelas</label>
                  <input
                    type="text"
                    required
                    maxLength={FIELD_LIMITS.maxClassName}
                    value={cName}
                    onChange={(e) => setCName(e.target.value)}
                    placeholder="VII-A"
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Tingkat</label>
                  <input
                    type="text"
                    required
                    maxLength={FIELD_LIMITS.maxGrade}
                    value={cGrade}
                    onChange={(e) => setCGrade(e.target.value)}
                    placeholder="VII"
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Wali Kelas (Opsional)
                </label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.maxDisplayName}
                  value={cTeacher}
                  onChange={(e) => setCTeacher(e.target.value)}
                  placeholder="Nama wali kelas"
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>
              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setClassModalOpen(false)}
                  className="flex-1 min-h-[44px] rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingClass}
                  className="flex-1 min-h-[44px] rounded-lg bg-emerald-700 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
                >
                  {savingClass ? 'Menyimpan...' : 'Simpan Kelas'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Delete Student */}
      {confirmDeleteStudent && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-xl border border-slate-200 p-6">
            <h3 className="text-base font-semibold text-slate-900">Hapus siswa?</h3>
            <p className="mt-2 text-sm text-slate-600">
              Data <span className="font-semibold">{confirmDeleteStudent.name}</span> ({confirmDeleteStudent.nisn}) akan dihapus dari daftar siswa.
            </p>
            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={() => setConfirmDeleteStudent(null)}
                className="flex-1 min-h-[42px] rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = confirmDeleteStudent;
                  setConfirmDeleteStudent(null);
                  void onDeleteStudent(target);
                }}
                className="flex-1 min-h-[42px] rounded-lg bg-rose-700 text-sm font-semibold text-white hover:bg-rose-800 cursor-pointer"
              >
                Hapus
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete Class */}
      {confirmDeleteClass && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-xl border border-slate-200 p-6">
            <h3 className="text-base font-semibold text-slate-900">Hapus kelas?</h3>
            <p className="mt-2 text-sm text-slate-600">
              Kelas <span className="font-semibold">{confirmDeleteClass.name}</span> akan dihapus. Pastikan tidak ada siswa yang masih terdaftar di kelas ini.
            </p>
            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={() => setConfirmDeleteClass(null)}
                className="flex-1 min-h-[42px] rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = confirmDeleteClass;
                  setConfirmDeleteClass(null);
                  void onDeleteClass(target);
                }}
                className="flex-1 min-h-[42px] rounded-lg bg-rose-700 text-sm font-semibold text-white hover:bg-rose-800 cursor-pointer"
              >
                Hapus
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Hidden input for quick per-row student photo upload */}
      <input
        ref={quickPhotoInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={(e) => void handleQuickPhotoChange(e)}
        className="hidden"
      />
      {/* Modal: Impor Siswa Excel / CSV */}
      <ImportStudentsModal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        classes={classes}
        onImport={onBulkImport}
      />
      {/* Modal: Upload Foto Siswa Kolektif */}
      <BulkPhotoModal
        open={bulkPhotoModalOpen}
        onClose={() => setBulkPhotoModalOpen(false)}
        students={students}
        onUploadPhotos={onBulkUploadPhotos}
      />
    </div>
  );
}
