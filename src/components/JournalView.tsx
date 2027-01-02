import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCheck,
  ClipboardList,
  Download,
  Pencil,
  Printer,
  RefreshCw,
  Save,
  Search,
  Trash2,
  X,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import type {
  AttendanceStatus,
  ClassAttendanceSheet,
  ClassRoom,
  Madrasah,
  Student,
  Teacher,
  TeachingJournal,
} from '../types';
import { FIELD_LIMITS } from '../types';
import {
  exportClassAttendanceSheetCSV,
  exportTeachingJournalCSV,
  formatIndonesianDate,
  formatShortDate,
  STATUS_META,
} from '../utils/attendance';

export interface SaveJournalPayload {
  id?: string;
  date: string;
  classId: string;
  className: string;
  subject: string;
  lessonHours: string;
  teacherId: string;
  teacherName: string;
  topic: string;
  activity: string;
  notes: string;
  attendanceMap: Record<string, AttendanceStatus>;
  syncToClass: boolean;
}

interface JournalViewProps {
  madrasah: Madrasah;
  classes: ClassRoom[];
  students: Student[];
  teachers: Teacher[];
  journals: TeachingJournal[];
  selectedDate: string;
  onChangeDate: (date: string) => void;
  classSheets: ClassAttendanceSheet[];
  defaultTeacherName: string;
  currentUid: string;
  isAdmin: boolean;
  onSaveJournal: (payload: SaveJournalPayload) => Promise<void>;
  onDeleteJournal: (journal: TeachingJournal) => Promise<void>;
  onSaveClassAttendance: (
    date: string,
    cls: ClassRoom,
    attendanceMap: Record<string, AttendanceStatus>,
    sourceLabel: string
  ) => Promise<void>;
  onRefreshJournals: () => Promise<void>;
  journalsRefreshing: boolean;
  onRefreshClassSheets: () => Promise<void>;
  classSheetsRefreshing: boolean;
}

const ALL_STATUSES: AttendanceStatus[] = ['hadir', 'terlambat', 'izin', 'sakit', 'alfa'];

const STATUS_BUTTON_ACTIVE: Record<AttendanceStatus, string> = {
  hadir: 'bg-emerald-700 text-white border-emerald-700',
  terlambat: 'bg-amber-600 text-white border-amber-600',
  izin: 'bg-sky-700 text-white border-sky-700',
  sakit: 'bg-slate-700 text-white border-slate-700',
  alfa: 'bg-rose-700 text-white border-rose-700',
};

const COMMON_SUBJECTS = [
  'Matematika',
  'Bahasa Indonesia',
  'Bahasa Inggris',
  'IPA',
  'IPS',
  'Pendidikan Agama Islam',
  'PKn',
  'PJOK',
  'Seni Budaya',
  'Informatika',
  'Bahasa Arab',
  'Akidah Akhlak',
  'Fikih',
  'Quran Hadis',
  'SKI',
];

function summarizeMap(
  students: Student[],
  map: Record<string, AttendanceStatus>
): {
  total: number;
  hadir: number;
  terlambat: number;
  izin: number;
  sakit: number;
  alfa: number;
  belum: number;
} {
  const counts = {
    total: students.length,
    hadir: 0,
    terlambat: 0,
    izin: 0,
    sakit: 0,
    alfa: 0,
    belum: 0,
  };
  for (const s of students) {
    const st = map[s.id];
    if (!st) counts.belum += 1;
    else counts[st] += 1;
  }
  return counts;
}

export function JournalView({
  madrasah,
  classes,
  students,
  teachers,
  journals,
  selectedDate,
  onChangeDate,
  classSheets,
  defaultTeacherName,
  currentUid,
  isAdmin,
  onSaveJournal,
  onDeleteJournal,
  onSaveClassAttendance,
  onRefreshJournals,
  journalsRefreshing,
  onRefreshClassSheets,
  classSheetsRefreshing,
}: JournalViewProps) {
  const [subTab, setSubTab] = useState<'entry' | 'class' | 'history'>('entry');
  const [selectedClassId, setSelectedClassId] = useState<string>(classes[0]?.id || '');

  // Tab 1: Absen Mapel & Jurnal Mengajar
  const [editingJournalId, setEditingJournalId] = useState<string | null>(null);
  const [subject, setSubject] = useState('');
  const [lessonHours, setLessonHours] = useState('1-2');
  const [teacherId, setTeacherId] = useState('');
  const [teacherName, setTeacherName] = useState(defaultTeacherName);
  const [topic, setTopic] = useState('');
  const [activity, setActivity] = useState('');
  const [notes, setNotes] = useState('');
  const [syncToClass, setSyncToClass] = useState(true);
  const [entryMap, setEntryMap] = useState<Record<string, AttendanceStatus>>({});
  const [entryDirty, setEntryDirty] = useState(false);
  const [savingEntry, setSavingEntry] = useState(false);
  const [entryError, setEntryError] = useState<string | null>(null);

  // Tab 2: Daftar Hadir Per Kelas
  const [classDraftMap, setClassDraftMap] = useState<Record<string, AttendanceStatus>>({});
  const [classDirty, setClassDirty] = useState(false);
  const [savingClass, setSavingClass] = useState(false);

  // Tab 3: Riwayat Jurnal
  const [historySearch, setHistorySearch] = useState('');
  const [historyClassFilter, setHistoryClassFilter] = useState('all');
  const [historyDateFilter, setHistoryDateFilter] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<TeachingJournal | null>(null);

  // Keep selectedClassId valid when classes load
  useEffect(() => {
    if (classes.length === 0) {
      setSelectedClassId('');
      return;
    }
    if (!classes.some((c) => c.id === selectedClassId)) {
      setSelectedClassId(classes[0].id);
    }
  }, [classes, selectedClassId]);

  const activeTeachers = useMemo(
    () => teachers.filter((t) => t.status === 'aktif'),
    [teachers]
  );

  const subjectSuggestions = useMemo(() => {
    const set = new Set<string>(COMMON_SUBJECTS);
    for (const t of teachers) {
      if (t.subject && t.subject.trim()) set.add(t.subject.trim());
    }
    for (const j of journals) {
      if (j.subject && j.subject.trim()) set.add(j.subject.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [teachers, journals]);

  const selectedClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId) || null,
    [classes, selectedClassId]
  );

  const classStudents = useMemo(
    () =>
      students
        .filter((s) => s.status === 'aktif' && s.classId === selectedClassId)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [students, selectedClassId]
  );

  const currentClassSheet = useMemo(
    () =>
      classSheets.find(
        (sh) => sh.date === selectedDate && sh.classId === selectedClassId
      ) || null,
    [classSheets, selectedDate, selectedClassId]
  );

  // Pre-fill subject attendance map from existing standalone class sheet (when not editing an existing journal)
  useEffect(() => {
    if (editingJournalId || entryDirty) return;
    const prefilled: Record<string, AttendanceStatus> = {};
    const sheetMap = currentClassSheet?.attendanceMap || {};
    for (const s of classStudents) {
      if (sheetMap[s.id]) {
        prefilled[s.id] = sheetMap[s.id];
      }
    }
    setEntryMap(prefilled);
  }, [classStudents, currentClassSheet, editingJournalId, entryDirty]);

  // Pre-fill Class Attendance tab draft from existing standalone class sheet
  useEffect(() => {
    if (classDirty) return;
    const prefilled: Record<string, AttendanceStatus> = {};
    const sheetMap = currentClassSheet?.attendanceMap || {};
    for (const s of classStudents) {
      if (sheetMap[s.id]) {
        prefilled[s.id] = sheetMap[s.id];
      }
    }
    setClassDraftMap(prefilled);
  }, [classStudents, currentClassSheet, classDirty]);

  const entrySummary = useMemo(
    () => summarizeMap(classStudents, entryMap),
    [classStudents, entryMap]
  );

  const classSummary = useMemo(
    () => summarizeMap(classStudents, classDraftMap),
    [classStudents, classDraftMap]
  );

  const handleMarkAllEntryPresent = () => {
    const next: Record<string, AttendanceStatus> = {};
    for (const s of classStudents) {
      next[s.id] = 'hadir';
    }
    setEntryMap(next);
    setEntryDirty(true);
  };

  const handlePullFromClassSheet = () => {
    const next: Record<string, AttendanceStatus> = {};
    const sheetMap = currentClassSheet?.attendanceMap || {};
    for (const s of classStudents) {
      next[s.id] = sheetMap[s.id] || 'hadir';
    }
    setEntryMap(next);
    setEntryDirty(true);
  };

  const handleSelectTeacher = (nextId: string) => {
    setTeacherId(nextId);
    const matched = activeTeachers.find((t) => t.id === nextId);
    if (matched) {
      setTeacherName(matched.name);
      if (!subject.trim() && matched.subject) {
        setSubject(matched.subject);
      }
    } else if (!nextId) {
      setTeacherName(defaultTeacherName);
    }
  };

  const handleResetEntryForm = () => {
    setEditingJournalId(null);
    setSubject('');
    setLessonHours('1-2');
    setTopic('');
    setActivity('');
    setNotes('');
    setEntryDirty(false);
    setEntryError(null);
    setSyncToClass(true);
  };

  const handleLoadJournalForEdit = (journal: TeachingJournal) => {
    onChangeDate(journal.date);
    setSelectedClassId(journal.classId);
    setEditingJournalId(journal.id);
    setSubject(journal.subject);
    setLessonHours(journal.lessonHours);
    setTeacherId(journal.teacherId || '');
    setTeacherName(journal.teacherName);
    setTopic(journal.topic);
    setActivity(journal.activity || '');
    setNotes(journal.notes || '');
    setSyncToClass(journal.syncedToClass);
    setEntryMap({ ...(journal.attendanceMap || {}) });
    setEntryDirty(true);
    setEntryError(null);
    setSubTab('entry');
  };

  const handleSubmitJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    setEntryError(null);
    if (!selectedClass) {
      setEntryError('Pilih kelas terlebih dahulu.');
      return;
    }
    const cleanSubject = subject.trim();
    const cleanHours = lessonHours.trim();
    const cleanTeacher = teacherName.trim();
    const cleanTopic = topic.trim();

    if (cleanSubject.length < 2) {
      setEntryError('Nama mata pelajaran minimal 2 karakter.');
      return;
    }
    if (!cleanHours) {
      setEntryError('Isi jam pelajaran (contoh: 1-2 atau 07:30-09:00).');
      return;
    }
    if (cleanTeacher.length < 2) {
      setEntryError('Nama guru pengajar wajib diisi.');
      return;
    }
    if (cleanTopic.length < 2) {
      setEntryError('Materi / pokok bahasan wajib diisi.');
      return;
    }
    if (classStudents.length === 0) {
      setEntryError('Belum ada siswa aktif di kelas ini.');
      return;
    }

    // Default any unmarked student to 'hadir' only if user confirms — better: require or warn clearly
    const unmarkedCount = classStudents.filter((s) => !entryMap[s.id]).length;
    if (unmarkedCount > 0) {
      setEntryError(
        `Masih ada ${unmarkedCount} siswa yang belum diceklis. Klik "Hadir Semua" atau lengkapi ceklis tiap siswa.`
      );
      return;
    }

    const filteredMap: Record<string, AttendanceStatus> = {};
    for (const s of classStudents) {
      filteredMap[s.id] = entryMap[s.id];
    }

    setSavingEntry(true);
    try {
      await onSaveJournal({
        id: editingJournalId || undefined,
        date: selectedDate,
        classId: selectedClass.id,
        className: selectedClass.name,
        subject: cleanSubject.slice(0, FIELD_LIMITS.maxJournalSubject),
        lessonHours: cleanHours.slice(0, FIELD_LIMITS.maxLessonHours),
        teacherId,
        teacherName: cleanTeacher.slice(0, FIELD_LIMITS.maxDisplayName),
        topic: cleanTopic.slice(0, FIELD_LIMITS.maxTopic),
        activity: activity.trim().slice(0, FIELD_LIMITS.maxActivity),
        notes: notes.trim().slice(0, FIELD_LIMITS.maxJournalNotes),
        attendanceMap: filteredMap,
        syncToClass,
      });
      setEditingJournalId(null);
      setTopic('');
      setActivity('');
      setNotes('');
      setEntryDirty(false);
    } catch (err) {
      setEntryError(err instanceof Error ? err.message : 'Gagal menyimpan jurnal mengajar.');
    } finally {
      setSavingEntry(false);
    }
  };

  const handleMarkAllClassPresent = () => {
    const next: Record<string, AttendanceStatus> = {};
    for (const s of classStudents) {
      next[s.id] = 'hadir';
    }
    setClassDraftMap(next);
    setClassDirty(true);
  };

  const handleSubmitClassAttendance = async () => {
    if (!selectedClass || classStudents.length === 0) return;
    const filledMap: Record<string, AttendanceStatus> = {};
    for (const s of classStudents) {
      if (classDraftMap[s.id]) {
        filledMap[s.id] = classDraftMap[s.id];
      }
    }
    if (Object.keys(filledMap).length === 0) return;
    setSavingClass(true);
    try {
      await onSaveClassAttendance(
        selectedDate,
        selectedClass,
        filledMap,
        `Daftar Hadir Kelas ${selectedClass.name}`
      );
      setClassDirty(false);
    } finally {
      setSavingClass(false);
    }
  };

  const handleExportClassCsv = () => {
    if (!selectedClass) return;
    const sheetMap = currentClassSheet?.attendanceMap || {};
    const label = currentClassSheet?.sourceLabel || '';
    const rows = classStudents.map((student) => ({
      student,
      status: sheetMap[student.id] || null,
      sourceLabel: sheetMap[student.id] ? label : '',
    }));
    exportClassAttendanceSheetCSV(
      rows,
      selectedClass.name,
      selectedDate,
      `daftar-hadir-${selectedClass.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${selectedDate}.csv`
    );
  };

  const filteredJournals = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return journals
      .filter((j) => {
        if (historyClassFilter !== 'all' && j.classId !== historyClassFilter) return false;
        if (historyDateFilter && j.date !== historyDateFilter) return false;
        if (!q) return true;
        return (
          j.subject.toLowerCase().includes(q) ||
          j.topic.toLowerCase().includes(q) ||
          j.teacherName.toLowerCase().includes(q) ||
          j.className.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return b.lessonHours.localeCompare(a.lessonHours);
      });
  }, [journals, historyClassFilter, historyDateFilter, historySearch]);

  if (classes.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-xl mx-auto">
        <BookOpen className="mx-auto h-9 w-9 text-slate-300" />
        <h2 className="mt-3 text-base font-semibold text-slate-900">Belum ada kelas tersedia</h2>
        <p className="mt-1 text-xs text-slate-500">
          Tambahkan kelas dan siswa terlebih dahulu di menu Siswa &amp; Kartu agar guru bisa mengisi daftar hadir per mapel dan jurnal mengajar.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Tabs */}
      <div className="no-print flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="inline-flex p-1 bg-slate-100 rounded-lg self-start overflow-x-auto max-w-full">
          <button
            type="button"
            onClick={() => setSubTab('entry')}
            className={`min-h-[40px] px-4 py-1.5 rounded-md text-xs sm:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'entry' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Absen Mapel &amp; Jurnal
          </button>
          <button
            type="button"
            onClick={() => setSubTab('class')}
            className={`min-h-[40px] px-4 py-1.5 rounded-md text-xs sm:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'class' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Daftar Hadir Kelas
          </button>
          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`min-h-[40px] px-4 py-1.5 rounded-md text-xs sm:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'history' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Riwayat Jurnal ({journals.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {subTab === 'class' && (
            <>
              <button
                type="button"
                onClick={handleExportClassCsv}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Unduh CSV
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <Printer className="h-3.5 w-3.5" />
                Cetak
              </button>
            </>
          )}
          {subTab === 'history' && (
            <>
              <button
                type="button"
                onClick={() =>
                  exportTeachingJournalCSV(
                    filteredJournals,
                    `jurnal-mengajar-${historyDateFilter || 'terbaru'}.csv`
                  )
                }
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Unduh CSV
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <Printer className="h-3.5 w-3.5" />
                Cetak Jurnal
              </button>
            </>
          )}
        </div>
      </div>

      {/* TAB 1: Absen Mapel & Jurnal Mengajar */}
      {subTab === 'entry' && (
        <form onSubmit={(e) => void handleSubmitJournal(e)} className="space-y-6">
          {editingJournalId && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
              <span>
                Mode ubah jurnal: <span className="font-semibold">{subject} · {selectedClass?.name}</span> ({formatIndonesianDate(selectedDate)})
              </span>
              <button
                type="button"
                onClick={handleResetEntryForm}
                className="inline-flex items-center gap-1 font-semibold text-amber-900 hover:underline cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
                Buat Jurnal Baru
              </button>
            </div>
          )}

          {/* Identitas Sesi Mengajar */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Sesi Mengajar &amp; Mata Pelajaran
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Terpisah total dari absen QR datang &amp; pulang. Ceklis absen per mapel otomatis tersinkron ke Daftar Hadir Kelas.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void onRefreshClassSheets()}
                disabled={classSheetsRefreshing}
                className="min-h-[36px] self-start sm:self-auto inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${classSheetsRefreshing ? 'animate-spin' : ''}`} />
                Segarkan Data Kelas
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Tanggal</label>
                <input
                  type="date"
                  required
                  value={selectedDate}
                  onChange={(e) => {
                    onChangeDate(e.target.value);
                    setEntryDirty(false);
                    setClassDirty(false);
                    setEditingJournalId(null);
                  }}
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Kelas</label>
                <select
                  value={selectedClassId}
                  onChange={(e) => {
                    setSelectedClassId(e.target.value);
                    setEntryDirty(false);
                    setClassDirty(false);
                    setEditingJournalId(null);
                  }}
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-emerald-600 focus:outline-none"
                >
                  {classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Mata Pelajaran</label>
                <input
                  type="text"
                  required
                  list="hm-subject-suggestions"
                  maxLength={FIELD_LIMITS.maxJournalSubject}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Contoh: Matematika"
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                />
                <datalist id="hm-subject-suggestions">
                  {subjectSuggestions.map((item) => (
                    <option key={item} value={item} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Jam Ke-</label>
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.maxLessonHours}
                  value={lessonHours}
                  onChange={(e) => setLessonHours(e.target.value)}
                  placeholder="Contoh: 1-2"
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Guru Pengajar</label>
                {activeTeachers.length > 0 ? (
                  <select
                    value={teacherId}
                    onChange={(e) => handleSelectTeacher(e.target.value)}
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-emerald-600 focus:outline-none"
                  >
                    <option value="">{defaultTeacherName} (Akun ini)</option>
                    {activeTeachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    required
                    maxLength={FIELD_LIMITS.maxDisplayName}
                    value={teacherName}
                    onChange={(e) => setTeacherName(e.target.value)}
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                  />
                )}
              </div>
            </div>
          </section>

          {/* Checklist Kehadiran Siswa Per Mata Pelajaran */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
              <div>
                <h3 className="text-sm sm:text-base font-semibold text-slate-900">
                  Ceklis Kehadiran · {selectedClass?.name || '-'} ({classStudents.length} siswa)
                </h3>
                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs font-mono tabular-nums text-slate-600">
                  <span className="text-emerald-700 font-semibold">H: {entrySummary.hadir}</span>
                  <span className="text-amber-700 font-semibold">T: {entrySummary.terlambat}</span>
                  <span className="text-sky-700 font-semibold">I: {entrySummary.izin}</span>
                  <span className="text-slate-700 font-semibold">S: {entrySummary.sakit}</span>
                  <span className="text-rose-700 font-semibold">A: {entrySummary.alfa}</span>
                  {entrySummary.belum > 0 && (
                    <span className="text-slate-400">Belum: {entrySummary.belum}</span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handlePullFromClassSheet}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <ClipboardList className="h-3.5 w-3.5 text-slate-500" />
                  Ambil Status Kelas
                </button>
                <button
                  type="button"
                  onClick={handleMarkAllEntryPresent}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Hadir Semua
                </button>
              </div>
            </div>

            {classStudents.length === 0 ? (
              <div className="px-6 py-10 text-center text-sm text-slate-500">
                Belum ada siswa aktif di kelas {selectedClass?.name}.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {classStudents.map((student, idx) => {
                  const currentStatus = entryMap[student.id];
                  const savedClassStatus = currentClassSheet?.attendanceMap?.[student.id];
                  return (
                    <div
                      key={student.id}
                      className="px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/60"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-6 text-xs font-mono tabular-nums text-slate-400 shrink-0">
                          {idx + 1}.
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">
                            {student.name}
                          </p>
                          <p className="text-[11px] font-mono text-slate-500 flex flex-wrap items-center gap-x-2">
                            <span>{student.nisn}</span>
                            {savedClassStatus && (
                              <span className="font-sans text-slate-500">
                                · Kelas: {STATUS_META[savedClassStatus].label}
                              </span>
                            )}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-5 gap-1.5 sm:flex sm:items-center shrink-0">
                        {ALL_STATUSES.map((st) => {
                          const active = currentStatus === st;
                          return (
                            <button
                              key={st}
                              type="button"
                              onClick={() => {
                                setEntryMap((prev) => ({ ...prev, [student.id]: st }));
                                setEntryDirty(true);
                              }}
                              title={STATUS_META[st].label}
                              className={`min-h-[40px] min-w-[40px] sm:min-w-[58px] px-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                                active
                                  ? STATUS_BUTTON_ACTIVE[st]
                                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                              }`}
                            >
                              <span className="sm:hidden">{STATUS_META[st].shortLabel}</span>
                              <span className="hidden sm:inline">{STATUS_META[st].shortLabel} · {STATUS_META[st].label.slice(0, 4)}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Form Jurnal Mengajar Guru */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Jurnal Mengajar Guru</h3>
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Materi / Pokok Bahasan <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.maxTopic}
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="Contoh: Persamaan Linear Satu Variabel & Latihan Soal"
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Kegiatan / Metode Pembelajaran (Opsional)
                  </label>
                  <textarea
                    rows={3}
                    maxLength={FIELD_LIMITS.maxActivity}
                    value={activity}
                    onChange={(e) => setActivity(e.target.value)}
                    placeholder="Contoh: Ceramah singkat, diskusi kelompok, dan pengerjaan LKPD."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Catatan / Kendala / Tindak Lanjut (Opsional)
                  </label>
                  <textarea
                    rows={3}
                    maxLength={FIELD_LIMITS.maxJournalNotes}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Contoh: 2 siswa perlu pendampingan tambahan pada pertemuan berikutnya."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <label className="flex items-start gap-2.5 pt-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={syncToClass}
                onChange={(e) => setSyncToClass(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
              />
              <span className="text-xs sm:text-sm text-slate-700 leading-snug">
                <span className="font-semibold text-slate-900">
                  Sinkronkan otomatis ke Daftar Hadir Kelas
                </span>
                <span className="block text-xs text-slate-500 mt-0.5">
                  Tersimpan khusus di Daftar Hadir Kelas tanpa perlu diisi ulang. Tidak terhubung dan tidak mengubah data Scan QR datang &amp; pulang.
                </span>
              </span>
            </label>

            {entryError && (
              <div
                role="alert"
                className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 flex items-start gap-2"
              >
                <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{entryError}</span>
              </div>
            )}

            <div className="pt-2 flex flex-col sm:flex-row sm:items-center sm:justify-end gap-3">
              {editingJournalId && (
                <button
                  type="button"
                  onClick={handleResetEntryForm}
                  className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal Ubah
                </button>
              )}
              <button
                type="submit"
                disabled={savingEntry || classStudents.length === 0}
                className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Save className="h-4 w-4" />
                <span>
                  {savingEntry
                    ? 'Menyimpan & menyinkronkan...'
                    : editingJournalId
                    ? 'Simpan Perubahan Jurnal'
                    : 'Simpan Absen & Jurnal'}
                </span>
              </button>
            </div>
          </section>
        </form>
      )}

      {/* TAB 2: Daftar Hadir Per Kelas */}
      {subTab === 'class' && (
        <div className="space-y-5">
          {/* Print header */}
          <div className="hidden print:block text-center border-b-2 border-slate-900 pb-4 mb-4">
            <h2 className="text-lg font-bold uppercase tracking-wide">{madrasah.name}</h2>
            <p className="text-sm font-semibold mt-0.5">
              DAFTAR HADIR SISWA KELAS {selectedClass?.name || ''}
            </p>
            <p className="text-xs text-slate-600 mt-1">
              {formatIndonesianDate(selectedDate)} · Tahun Ajaran {madrasah.academicYear} ({madrasah.semester})
              {selectedClass?.homeroomTeacher ? ` · Wali Kelas: ${selectedClass.homeroomTeacher}` : ''}
            </p>
          </div>

          <div className="no-print bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 max-w-lg">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Tanggal</label>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => {
                    onChangeDate(e.target.value);
                    setClassDirty(false);
                    setEntryDirty(false);
                  }}
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-emerald-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Kelas</label>
                <select
                  value={selectedClassId}
                  onChange={(e) => {
                    setSelectedClassId(e.target.value);
                    setClassDirty(false);
                    setEntryDirty(false);
                  }}
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-emerald-600 focus:outline-none"
                >
                  {classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void onRefreshClassSheets()}
                disabled={classSheetsRefreshing}
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${classSheetsRefreshing ? 'animate-spin' : ''}`} />
                Segarkan
              </button>
              <button
                type="button"
                onClick={handleMarkAllClassPresent}
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 border border-emerald-200 px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Hadir Semua
              </button>
              <button
                type="button"
                onClick={() => void handleSubmitClassAttendance()}
                disabled={savingClass || Object.keys(classDraftMap).length === 0}
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                {savingClass ? 'Menyimpan...' : 'Simpan Daftar Kelas'}
              </button>
            </div>
          </div>

          <section className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
            {[
              { label: 'Total', value: classSummary.total, cls: 'text-slate-900' },
              { label: 'Hadir', value: classSummary.hadir, cls: 'text-emerald-700' },
              { label: 'Terlambat', value: classSummary.terlambat, cls: 'text-amber-700' },
              { label: 'Izin', value: classSummary.izin, cls: 'text-sky-700' },
              { label: 'Sakit', value: classSummary.sakit, cls: 'text-slate-700' },
              { label: 'Alfa', value: classSummary.alfa, cls: 'text-rose-700' },
            ].map((item) => (
              <div key={item.label} className="bg-white border border-slate-200 rounded-xl p-3 text-center">
                <p className={`text-xl font-bold font-mono tabular-nums ${item.cls}`}>{item.value}</p>
                <p className="text-[11px] text-slate-500 mt-0.5">{item.label}</p>
              </div>
            ))}
          </section>

          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {classStudents.length === 0 ? (
              <div className="px-6 py-12 text-center text-sm text-slate-500">
                Belum ada siswa aktif di kelas {selectedClass?.name}.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-3 w-10">No</th>
                      <th className="py-3 px-3">Nama Siswa</th>
                      <th className="py-3 px-3 hidden sm:table-cell">NISN</th>
                      <th className="py-3 px-3 hidden md:table-cell">Sumber</th>
                      <th className="py-3 px-3 text-right no-print">Status Kehadiran</th>
                      <th className="py-3 px-3 hidden print:table-cell text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {classStudents.map((student, idx) => {
                      const savedStatus = currentClassSheet?.attendanceMap?.[student.id];
                      const status = classDraftMap[student.id];
                      return (
                        <tr key={student.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3 font-mono tabular-nums text-xs text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-3">
                            <p className="font-medium text-slate-900">{student.name}</p>
                            <p className="text-[11px] text-slate-500 sm:hidden font-mono">
                              {student.nisn}
                            </p>
                          </td>
                          <td className="py-2.5 px-3 hidden sm:table-cell font-mono text-xs text-slate-600">
                            {student.nisn}
                          </td>
                          <td className="py-2.5 px-3 hidden md:table-cell text-xs text-slate-600">
                            {savedStatus ? (
                              <span className="truncate max-w-[200px] block" title={currentClassSheet?.sourceLabel || ''}>
                                {currentClassSheet?.sourceLabel || 'Tercatat'}
                              </span>
                            ) : (
                              <span className="text-slate-400">Belum tercatat</span>
                            )}
                          </td>
                          <td className="py-2 px-3 no-print">
                            <div className="flex items-center justify-end gap-1">
                              {ALL_STATUSES.map((st) => {
                                const active = status === st;
                                return (
                                  <button
                                    key={st}
                                    type="button"
                                    title={STATUS_META[st].label}
                                    onClick={() => {
                                      setClassDraftMap((prev) => ({ ...prev, [student.id]: st }));
                                      setClassDirty(true);
                                    }}
                                    className={`min-h-[36px] min-w-[34px] px-2 rounded-md border text-xs font-semibold transition-colors cursor-pointer ${
                                      active
                                        ? STATUS_BUTTON_ACTIVE[st]
                                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                                    }`}
                                  >
                                    {STATUS_META[st].shortLabel}
                                  </button>
                                );
                              })}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 hidden print:table-cell text-center font-semibold text-xs">
                            {status ? STATUS_META[status].label : '-'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Print signature block */}
          <div className="hidden print:flex justify-between pt-8 text-xs text-slate-800 px-4">
            <div>
              <p>Mengetahui,</p>
              <p>Kepala Sekolah</p>
              <div className="h-14" />
              <p className="font-semibold underline">{madrasah.headmasterName || '________________'}</p>
            </div>
            <div className="text-right">
              <p>{formatIndonesianDate(selectedDate)}</p>
              <p>Wali Kelas {selectedClass?.name || ''}</p>
              <div className="h-14" />
              <p className="font-semibold underline">{selectedClass?.homeroomTeacher || '________________'}</p>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Riwayat Jurnal Mengajar */}
      {subTab === 'history' && (
        <div className="space-y-5">
          {/* Print header */}
          <div className="hidden print:block text-center border-b-2 border-slate-900 pb-4 mb-4">
            <h2 className="text-lg font-bold uppercase tracking-wide">{madrasah.name}</h2>
            <p className="text-sm font-semibold mt-0.5">JURNAL MENGAJAR GURU</p>
            <p className="text-xs text-slate-600 mt-1">
              Tahun Ajaran {madrasah.academicYear} ({madrasah.semester})
              {historyDateFilter ? ` · Tanggal ${formatIndonesianDate(historyDateFilter)}` : ''}
            </p>
          </div>

          <div className="no-print flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1 min-w-0">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Cari mapel, materi, guru, atau kelas..."
                className="w-full min-h-[42px] rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>
            <select
              value={historyClassFilter}
              onChange={(e) => setHistoryClassFilter(e.target.value)}
              className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
            >
              <option value="all">Semua Kelas</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={historyDateFilter}
              onChange={(e) => setHistoryDateFilter(e.target.value)}
              aria-label="Filter tanggal jurnal"
              className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono focus:border-emerald-600 focus:outline-none"
            />
            {historyDateFilter && (
              <button
                type="button"
                onClick={() => setHistoryDateFilter('')}
                className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                Reset Tanggal
              </button>
            )}
            <button
              type="button"
              onClick={() => void onRefreshJournals()}
              disabled={journalsRefreshing}
              className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${journalsRefreshing ? 'animate-spin' : ''}`} />
              Segarkan
            </button>
          </div>

          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {filteredJournals.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <BookOpen className="mx-auto h-9 w-9 text-slate-300" />
                <p className="mt-3 text-sm font-semibold text-slate-900">
                  Belum ada jurnal mengajar
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Isi tab &ldquo;Absen Mapel &amp; Jurnal&rdquo; untuk mulai mencatat materi ajar sekaligus menyinkronkan kehadiran siswa.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4">Tanggal / Jam</th>
                      <th className="py-3 px-4">Kelas &amp; Mapel</th>
                      <th className="py-3 px-4">Guru</th>
                      <th className="py-3 px-4">Materi / Kegiatan</th>
                      <th className="py-3 px-4">Kehadiran</th>
                      <th className="py-3 px-4 no-print text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm align-top">
                    {filteredJournals.map((j) => {
                      const canDelete = isAdmin || j.recordedBy === currentUid;
                      return (
                        <tr key={j.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 whitespace-nowrap">
                            <p className="font-mono text-xs font-semibold text-slate-900">
                              {formatShortDate(j.date)}
                            </p>
                            <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                              Jam {j.lessonHours}
                            </p>
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-semibold text-slate-900">{j.subject}</p>
                            <p className="text-xs text-slate-600 mt-0.5">Kelas {j.className}</p>
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-800 whitespace-nowrap">
                            {j.teacherName}
                          </td>
                          <td className="py-3 px-4 max-w-xs">
                            <p className="text-xs font-medium text-slate-900">{j.topic}</p>
                            {j.activity && (
                              <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">
                                {j.activity}
                              </p>
                            )}
                            {j.notes && (
                              <p className="text-[11px] text-amber-800 mt-0.5">
                                Catatan: {j.notes}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="flex flex-wrap gap-x-2 gap-y-0.5 text-[11px] font-mono tabular-nums">
                              <span className="text-emerald-700 font-semibold">H:{j.hadirCount}</span>
                              <span className="text-amber-700 font-semibold">T:{j.terlambatCount}</span>
                              <span className="text-sky-700 font-semibold">I:{j.izinCount}</span>
                              <span className="text-slate-700 font-semibold">S:{j.sakitCount}</span>
                              <span className="text-rose-700 font-semibold">A:{j.alfaCount}</span>
                            </div>
                            {j.syncedToClass && (
                              <p className="mt-1 inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700">
                                <CheckCircle2 className="h-3 w-3" />
                                Tersinkron ke kelas
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-4 no-print text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleLoadJournalForEdit(j)}
                                title="Ubah jurnal"
                                className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 cursor-pointer"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDelete(j)}
                                  title="Hapus jurnal"
                                  className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-md text-rose-600 hover:bg-rose-50 cursor-pointer"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              )}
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

      {/* Confirm Delete Modal */}
      {confirmDelete && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-xl border border-slate-200 p-6">
            <h3 className="text-base font-semibold text-slate-900">Hapus jurnal mengajar?</h3>
            <p className="mt-2 text-xs text-slate-600 leading-relaxed">
              Jurnal <span className="font-semibold text-slate-900">{confirmDelete.subject}</span> kelas{' '}
              <span className="font-semibold text-slate-900">{confirmDelete.className}</span> ({confirmDelete.date}) akan dihapus. Catatan absen kelas yang sudah tersinkron tetap tersimpan.
            </p>
            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="flex-1 min-h-[42px] rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = confirmDelete;
                  setConfirmDelete(null);
                  void onDeleteJournal(target);
                }}
                className="flex-1 min-h-[42px] rounded-lg bg-rose-700 text-sm font-semibold text-white hover:bg-rose-800 cursor-pointer"
              >
                Hapus
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
