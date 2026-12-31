import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, UploadCloud, CheckCircle2, AlertTriangle, Images, Trash2 } from 'lucide-react';
import type { Student } from '../types';
import { matchPhotoFilenameToStudent, processStudentPhotoFile } from '../utils/studentPhoto';

interface BulkPhotoItem {
  id: string;
  file: File;
  previewUrl: string;
  studentId: string;
  matchReason: 'nisn' | 'name' | 'manual' | null;
  error?: string;
}

interface BulkPhotoModalProps {
  open: boolean;
  onClose: () => void;
  students: Student[];
  onUploadPhotos: (items: { studentId: string; photoUrl: string }[]) => Promise<void>;
}

const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

export function BulkPhotoModal({
  open,
  onClose,
  students,
  onUploadPhotos,
}: BulkPhotoModalProps) {
  const [items, setItems] = useState<BulkPhotoItem[]>([]);
  const [dragging, setDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const itemsRef = useRef<BulkPhotoItem[]>([]);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  // Revoke object URLs on unmount
  useEffect(() => {
    return () => {
      for (const item of itemsRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, []);

  const sortedStudents = useMemo(
    () =>
      [...students].sort((a, b) => {
        const clsCmp = a.className.localeCompare(b.className);
        if (clsCmp !== 0) return clsCmp;
        return a.name.localeCompare(b.name);
      }),
    [students]
  );

  const duplicateStudentIds = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) {
      if (!item.studentId) continue;
      counts.set(item.studentId, (counts.get(item.studentId) || 0) + 1);
    }
    const dups = new Set<string>();
    for (const [id, count] of counts.entries()) {
      if (count > 1) dups.add(id);
    }
    return dups;
  }, [items]);

  const matchedItems = useMemo(() => {
    // Keep last occurrence per studentId if duplicates exist
    const map = new Map<string, BulkPhotoItem>();
    for (const item of items) {
      if (item.studentId && !item.error) {
        map.set(item.studentId, item);
      }
    }
    return Array.from(map.values());
  }, [items]);

  const clearAll = () => {
    for (const item of items) {
      URL.revokeObjectURL(item.previewUrl);
    }
    setItems([]);
    setErrorMsg(null);
    setProgress(null);
  };

  const handleClose = () => {
    if (submitting) return;
    clearAll();
    onClose();
  };

  const addFiles = (fileList: FileList | File[]) => {
    setErrorMsg(null);
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const newItems: BulkPhotoItem[] = files.map((file, idx) => {
      const invalidType = !ALLOWED_TYPES.includes(file.type);
      const tooLarge = file.size > 5 * 1024 * 1024;
      const match =
        invalidType || tooLarge
          ? { student: null, reason: null as 'nisn' | 'name' | null }
          : matchPhotoFilenameToStudent(file.name, students);

      return {
        id: `${Date.now()}-${idx}-${file.name}`,
        file,
        previewUrl: URL.createObjectURL(file),
        studentId: match.student?.id || '',
        matchReason: match.reason,
        error: invalidType
          ? 'Format tidak didukung (gunakan PNG/JPG/WebP)'
          : tooLarge
          ? 'Ukuran file melebihi 5 MB'
          : undefined,
      };
    });

    setItems((prev) => [...prev, ...newItems]);
  };

  const handleRemoveItem = (id: string) => {
    setItems((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((i) => i.id !== id);
    });
  };

  const handleAssignStudent = (itemId: string, studentId: string) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === itemId
          ? { ...item, studentId, matchReason: studentId ? 'manual' : null }
          : item
      )
    );
  };

  const handleUpload = async () => {
    if (matchedItems.length === 0) {
      setErrorMsg('Pilih minimal satu foto yang sudah dicocokkan ke siswa.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    setProgress({ done: 0, total: matchedItems.length });

    try {
      const prepared: { studentId: string; photoUrl: string }[] = [];
      const failedNames: string[] = [];

      for (let i = 0; i < matchedItems.length; i++) {
        const item = matchedItems[i];
        try {
          const photoUrl = await processStudentPhotoFile(item.file);
          prepared.push({ studentId: item.studentId, photoUrl });
        } catch {
          failedNames.push(item.file.name);
        }
        setProgress({ done: i + 1, total: matchedItems.length });
      }

      if (prepared.length === 0) {
        setErrorMsg('Semua foto gagal diproses. Pastikan file berupa PNG, JPG, atau WebP yang valid.');
        return;
      }

      await onUploadPhotos(prepared);

      if (failedNames.length > 0) {
        setErrorMsg(`${prepared.length} foto berhasil diunggah. Gagal: ${failedNames.slice(0, 3).join(', ')}.`);
        setItems((prev) => prev.filter((it) => failedNames.includes(it.file.name)));
      } else {
        clearAll();
        onClose();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan foto kolektif.');
    } finally {
      setSubmitting(false);
      setProgress(null);
    }
  };

  if (!open) return null;

  return (
    <div className="no-print fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-3xl max-h-[92vh] bg-white rounded-t-2xl sm:rounded-xl border border-slate-200 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <Images className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-slate-900 truncate">
                Upload Foto Siswa Kolektif
              </h3>
              <p className="text-xs text-slate-500 truncate">
                Pilih banyak foto sekaligus — otomatis dicocokkan berdasarkan NISN atau nama siswa.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={handleClose}
            aria-label="Tutup"
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              if (e.dataTransfer.files.length > 0) {
                addFiles(e.dataTransfer.files);
              }
            }}
            onClick={() => !submitting && fileInputRef.current?.click()}
            className={`rounded-xl border-2 border-dashed px-5 py-7 text-center transition-colors cursor-pointer ${
              dragging
                ? 'border-emerald-600 bg-emerald-50/70'
                : 'border-slate-300 bg-slate-50 hover:border-emerald-500 hover:bg-emerald-50/30'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              onChange={(e) => {
                if (e.target.files) addFiles(e.target.files);
                e.target.value = '';
              }}
              className="hidden"
            />
            <UploadCloud className="mx-auto h-8 w-8 text-emerald-700" />
            <p className="mt-2 text-sm font-semibold text-slate-900">
              Klik untuk memilih banyak foto atau tarik ke sini
            </p>
            <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
              Format PNG, JPG, atau WebP (otomatis dipotong persegi &amp; dikompresi). Contoh nama file agar cocok otomatis:{' '}
              <span className="font-mono text-slate-700">0091234567.jpg</span>,{' '}
              <span className="font-mono text-slate-700">0091234567_ahmad.png</span>, atau{' '}
              <span className="font-mono text-slate-700">Ahmad Fauzan.jpg</span>.
            </p>
          </div>

          {errorMsg && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
              {errorMsg}
            </div>
          )}

          {progress && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-emerald-900">
                <span>Mengompresi &amp; menyimpan foto...</span>
                <span className="font-mono tabular-nums">
                  {progress.done} / {progress.total}
                </span>
              </div>
              <div className="h-2 rounded-full bg-emerald-200 overflow-hidden">
                <div
                  className="h-full bg-emerald-700 transition-all duration-150"
                  style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }}
                />
              </div>
            </div>
          )}

          {/* Preview list */}
          {items.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-slate-700 tabular-nums">
                  {items.length} file dipilih · {matchedItems.length} siap diunggah
                </p>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={clearAll}
                  className="inline-flex items-center gap-1 text-xs font-medium text-rose-700 hover:text-rose-800 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Hapus Semua
                </button>
              </div>

              <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-[320px] overflow-y-auto">
                {items.map((item) => {
                  const isDup = Boolean(item.studentId && duplicateStudentIds.has(item.studentId));
                  return (
                    <div
                      key={item.id}
                      className="p-3 flex flex-col sm:flex-row sm:items-center gap-3 bg-white"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <img
                          src={item.previewUrl}
                          alt={item.file.name}
                          className="h-11 w-11 rounded-lg object-cover object-top border border-slate-200 shrink-0 bg-slate-100"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-slate-900 truncate">
                            {item.file.name}
                          </p>
                          {item.error ? (
                            <p className="text-[11px] text-rose-700 flex items-center gap-1 mt-0.5">
                              <AlertTriangle className="h-3 w-3 shrink-0" />
                              {item.error}
                            </p>
                          ) : item.studentId ? (
                            <p
                              className={`text-[11px] flex items-center gap-1 mt-0.5 ${
                                isDup ? 'text-amber-700' : 'text-emerald-700'
                              }`}
                            >
                              {isDup ? (
                                <AlertTriangle className="h-3 w-3 shrink-0" />
                              ) : (
                                <CheckCircle2 className="h-3 w-3 shrink-0" />
                              )}
                              {isDup
                                ? 'Duplikat — foto terakhir yang dipakai'
                                : item.matchReason === 'nisn'
                                ? 'Cocok otomatis (NISN)'
                                : item.matchReason === 'name'
                                ? 'Cocok otomatis (Nama)'
                                : 'Dipilih manual'}
                            </p>
                          ) : (
                            <p className="text-[11px] text-amber-700 flex items-center gap-1 mt-0.5">
                              <AlertTriangle className="h-3 w-3 shrink-0" />
                              Belum cocok — pilih siswa di samping
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <select
                          disabled={Boolean(item.error) || submitting}
                          value={item.studentId}
                          onChange={(e) => handleAssignStudent(item.id, e.target.value)}
                          className="min-h-[38px] w-full sm:w-56 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 disabled:bg-slate-50 focus:border-emerald-600 focus:outline-none"
                        >
                          <option value="">-- Lewati / Pilih Siswa --</option>
                          {sortedStudents.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} ({s.className} · {s.nisn})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleRemoveItem(item.id)}
                          aria-label={`Hapus ${item.file.name}`}
                          className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer disabled:opacity-50"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-4 border-t border-slate-100 bg-slate-50 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 shrink-0">
          <button
            type="button"
            disabled={submitting}
            onClick={handleClose}
            className="min-h-[42px] px-4 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={submitting || matchedItems.length === 0}
            onClick={() => void handleUpload()}
            className="min-h-[42px] px-5 rounded-lg bg-emerald-700 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer tabular-nums"
          >
            {submitting
              ? 'Mengunggah...'
              : `Unggah ${matchedItems.length} Foto Siswa`}
          </button>
        </div>
      </div>
    </div>
  );
}
