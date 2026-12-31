import React, { useMemo, useRef, useState } from 'react';
import {
  X,
  Download,
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import type { ClassRoom } from '../types';
import {
  downloadStudentTemplateCsv,
  downloadStudentTemplateXlsx,
  parseStudentImportFile,
  type ImportParseResult,
  type ParsedImportRow,
} from '../utils/studentImport';

interface ImportStudentsModalProps {
  open: boolean;
  onClose: () => void;
  classes: ClassRoom[];
  onImport: (rows: ParsedImportRow[], updateExisting: boolean) => Promise<void>;
}

export function ImportStudentsModal({
  open,
  onClose,
  classes,
  onImport,
}: ImportStudentsModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [parseResult, setParseResult] = useState<ImportParseResult | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [updateExisting, setUpdateExisting] = useState(true);
  const [dragActive, setDragActive] = useState(false);
  const [importing, setImporting] = useState(false);

  const existingClassesByName = useMemo(() => {
    const map = new Map<string, { id: string; name: string }>();
    for (const c of classes) {
      map.set(c.name.toLowerCase().trim(), { id: c.id, name: c.name });
    }
    return map;
  }, [classes]);

  const newClassesToCreate = useMemo(() => {
    if (!parseResult) return [];
    const seen = new Map<string, string>();
    for (const r of parseResult.validRows) {
      const key = r.className.toLowerCase().trim();
      if (!existingClassesByName.has(key) && !seen.has(key)) {
        seen.set(key, r.className);
      }
    }
    return Array.from(seen.values());
  }, [parseResult, existingClassesByName]);

  if (!open) return null;

  const resetState = () => {
    setFileName(null);
    setParseResult(null);
    setParseError(null);
    setDragActive(false);
  };

  const handleClose = () => {
    if (importing) return;
    resetState();
    onClose();
  };

  const processFile = async (file: File) => {
    setParseError(null);
    setFileName(file.name);
    try {
      const res = await parseStudentImportFile(file, existingClassesByName);
      if (res.missingHeaders.length > 0) {
        setParseResult(null);
        setParseError(
          `Format kolom belum sesuai. Kolom wajib tidak ditemukan: ${res.missingHeaders.join(', ')}. Silakan gunakan template resmi.`
        );
        return;
      }
      if (res.rows.length === 0) {
        setParseResult(null);
        setParseError('Tidak ada baris data siswa di dalam file tersebut.');
        return;
      }
      setParseResult(res);
    } catch {
      setParseResult(null);
      setParseError('Gagal membaca file. Pastikan file berformat Excel (.xlsx/.xls) atau CSV yang valid.');
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void processFile(file);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processFile(file);
  };

  const handleConfirmImport = async () => {
    if (!parseResult || parseResult.validRows.length === 0) return;
    setImporting(true);
    try {
      await onImport(parseResult.validRows, updateExisting);
      resetState();
      onClose();
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Gagal mengimpor data siswa.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="no-print fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-2xl bg-white rounded-t-2xl sm:rounded-xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileSpreadsheet className="h-5 w-5 text-emerald-700 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-slate-900 truncate">
                Impor Siswa dari Template
              </h3>
              <p className="text-xs text-slate-500 truncate">
                Unggah Excel (.xlsx) atau CSV untuk menambahkan banyak siswa sekaligus
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={importing}
            aria-label="Tutup"
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 space-y-5 overflow-y-auto flex-1">
          {/* Step 1: Unduh Template */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs font-semibold text-slate-900">
              1. Unduh template data siswa
            </p>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              Isi kolom <span className="font-medium text-slate-900">NISN · Nama Lengkap · Jenis Kelamin (L/P) · Kelas · Status · No. WA Orang Tua (opsional)</span>. Kelas baru akan dibuat otomatis saat impor.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={downloadStudentTemplateXlsx}
                className="min-h-[40px] inline-flex items-center gap-2 rounded-lg bg-white border border-slate-300 px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <Download className="h-3.5 w-3.5 text-emerald-700" />
                Template Excel (.xlsx)
              </button>
              <button
                type="button"
                onClick={downloadStudentTemplateCsv}
                className="min-h-[40px] inline-flex items-center gap-2 rounded-lg bg-white border border-slate-300 px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <Download className="h-3.5 w-3.5 text-slate-500" />
                Template CSV (.csv)
              </button>
            </div>
          </div>

          {/* Step 2: Unggah File */}
          <div>
            <p className="text-xs font-semibold text-slate-900 mb-2">
              2. Unggah file yang sudah diisi
            </p>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`rounded-xl border border-dashed px-5 py-7 text-center transition-colors cursor-pointer ${
                dragActive
                  ? 'border-emerald-600 bg-emerald-50'
                  : 'border-slate-300 bg-white hover:border-emerald-500 hover:bg-slate-50/70'
              }`}
            >
              <Upload className="mx-auto h-7 w-7 text-emerald-700" />
              <p className="mt-2 text-sm font-medium text-slate-900">
                {fileName ? fileName : 'Klik untuk memilih file atau seret ke sini'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Mendukung format .xlsx, .xls, dan .csv
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>
          </div>

          {parseError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 flex items-start gap-2.5"
            >
              <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{parseError}</span>
            </div>
          )}

          {/* Step 3: Preview Hasil Baca */}
          {parseResult && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {parseResult.validRows.length} siap diimpor
                  </span>
                  {parseResult.invalidRows.length > 0 && (
                    <span className="inline-flex items-center gap-1.5 font-semibold text-rose-700">
                      <AlertCircle className="h-3.5 w-3.5" />
                      {parseResult.invalidRows.length} dilewati (error)
                    </span>
                  )}
                </div>
                {newClassesToCreate.length > 0 && (
                  <span className="text-slate-600">
                    Kelas baru: <span className="font-semibold text-slate-900">{newClassesToCreate.join(', ')}</span>
                  </span>
                )}
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={updateExisting}
                  onChange={(e) => setUpdateExisting(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                />
                Perbarui data siswa jika NISN sudah ada di sistem
              </label>

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="max-h-56 overflow-y-auto overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                      <tr>
                        <th className="py-2 px-3">Baris</th>
                        <th className="py-2 px-3">NISN</th>
                        <th className="py-2 px-3">Nama Siswa</th>
                        <th className="py-2 px-3">JK</th>
                        <th className="py-2 px-3">Kelas</th>
                        <th className="py-2 px-3">WA Ortu</th>
                        <th className="py-2 px-3">Status Baca</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {parseResult.rows.slice(0, 100).map((row) => (
                        <tr
                          key={`${row.rowNumber}-${row.nisn}`}
                          className={row.error ? 'bg-rose-50/50' : ''}
                        >
                          <td className="py-2 px-3 font-mono tabular-nums text-slate-500">
                            {row.rowNumber}
                          </td>
                          <td className="py-2 px-3 font-mono tabular-nums text-slate-800">
                            {row.nisn || '-'}
                          </td>
                          <td className="py-2 px-3 font-medium text-slate-900">
                            {row.name || '-'}
                          </td>
                          <td className="py-2 px-3 text-slate-700">{row.gender}</td>
                          <td className="py-2 px-3 text-slate-700">{row.className || '-'}</td>
                          <td className="py-2 px-3 font-mono tabular-nums text-slate-600">{row.parentPhone || '-'}</td>
                          <td className="py-2 px-3">
                            {row.error ? (
                              <span className="text-rose-700 font-medium">{row.error}</span>
                            ) : (
                              <span className="text-emerald-700 font-medium">Siap</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {parseResult.rows.length > 100 && (
                  <div className="px-3 py-2 bg-slate-50 border-t border-slate-100 text-[11px] text-slate-500">
                    Menampilkan 100 baris pertama dari total {parseResult.rows.length} baris. Semua baris valid akan tetap diimpor.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-4 border-t border-slate-100 bg-slate-50 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleClose}
            disabled={importing}
            className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={!parseResult || parseResult.validRows.length === 0 || importing}
            onClick={() => void handleConfirmImport()}
            className="min-h-[44px] rounded-lg bg-emerald-700 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 transition-colors cursor-pointer"
          >
            {importing
              ? 'Mengimpor data siswa...'
              : parseResult && parseResult.validRows.length > 0
              ? `Impor ${parseResult.validRows.length} Siswa`
              : 'Impor Siswa'}
          </button>
        </div>
      </div>
    </div>
  );
}
