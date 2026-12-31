import React, { useEffect, useRef, useState } from 'react';
import {
  ShieldCheck,
  UserX,
  UserCheck,
  MailCheck,
  DatabaseBackup,
  ArrowRight,
  ImagePlus,
  Trash2,
  QrCode,
  Clock,
} from 'lucide-react';
import { BOOTSTRAPPED_ADMIN_EMAIL } from '../firebase';
import { processMadrasahLogoFile } from '../utils/logoImage';
import type {
  AccessStatus,
  Madrasah,
  MadrasahMember,
  MemberStatus,
  UserProfile,
  UserRole,
} from '../types';
import { FIELD_LIMITS } from '../types';

const DEFAULT_EMBLEM_SRC = '/src/assets/images/madrasah_card_emblem_1798607109731.jpg';

const DAY_MS = 86_400_000;

function getDaysSince(ms: number): number {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const target = new Date(ms);
  const startOfTarget = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
  return Math.max(0, Math.floor((startOfToday - startOfTarget) / DAY_MS));
}

function formatShortIndoDate(ms: number): string {
  return new Date(ms).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function getUserAccessDuration(u: UserProfile): {
  label: string;
  dateLabel: string;
  isEstimated: boolean;
  toneClass: string;
} | null {
  const status = u.accessStatus || 'pending';
  if (status === 'approved') {
    const exactMs = u.approvedAt?.toMillis?.() ?? null;
    const fallbackMs = u.updatedAt?.toMillis?.() ?? u.createdAt?.toMillis?.() ?? null;
    const ms = exactMs ?? fallbackMs;
    if (!ms) return null;
    const days = getDaysSince(ms);
    return {
      label: days === 0 ? 'Akses hari ini (0 hari)' : `Diberi akses ${days} hari`,
      dateLabel: `sejak ${formatShortIndoDate(ms)}`,
      isEstimated: exactMs === null,
      toneClass: 'text-emerald-800 bg-emerald-50 border-emerald-200',
    };
  }
  if (status === 'pending') {
    const ms = u.createdAt?.toMillis?.() ?? null;
    if (!ms) return null;
    const days = getDaysSince(ms);
    return {
      label: days === 0 ? 'Mengajukan hari ini' : `Menunggu ${days} hari`,
      dateLabel: `sejak ${formatShortIndoDate(ms)}`,
      isEstimated: false,
      toneClass: 'text-amber-800 bg-amber-50 border-amber-200',
    };
  }
  const ms = u.updatedAt?.toMillis?.() ?? u.createdAt?.toMillis?.() ?? null;
  if (!ms) return null;
  return {
    label: `Diperbarui ${formatShortIndoDate(ms)}`,
    dateLabel: '',
    isEstimated: false,
    toneClass: 'text-slate-600 bg-slate-50 border-slate-200',
  };
}

interface SettingsViewProps {
  madrasah: Madrasah;
  membership: MadrasahMember;
  members: MadrasahMember[];
  allUsers: UserProfile[];
  isAdmin: boolean;
  isSuperAdmin: boolean;
  onUpdateMadrasah: (
    payload: Partial<
      Pick<
        Madrasah,
        | 'name'
        | 'nsm'
        | 'academicYear'
        | 'semester'
        | 'address'
        | 'startTime'
        | 'lateAfterTime'
        | 'checkoutTime'
        | 'headmasterName'
        | 'logoUrl'
      >
    >
  ) => Promise<void>;
  onUpdateMember: (
    member: MadrasahMember,
    updates: { role: UserRole; status: MemberStatus }
  ) => Promise<void>;
  onSetUserAccess: (
    targetUser: UserProfile,
    accessStatus: AccessStatus,
    role: UserRole
  ) => Promise<void>;
  onOpenBackup: () => void;
}

export function SettingsView({
  madrasah,
  membership,
  members,
  allUsers,
  isAdmin,
  isSuperAdmin,
  onUpdateMadrasah,
  onUpdateMember,
  onSetUserAccess,
  onOpenBackup,
}: SettingsViewProps) {
  const [name, setName] = useState(madrasah.name);
  const [nsm, setNsm] = useState(madrasah.nsm || '');
  const [academicYear, setAcademicYear] = useState(madrasah.academicYear);
  const [semester, setSemester] = useState<'Ganjil' | 'Genap'>(madrasah.semester);
  const [headmasterName, setHeadmasterName] = useState(madrasah.headmasterName || '');
  const [address, setAddress] = useState(madrasah.address || '');
  const [startTime, setStartTime] = useState(madrasah.startTime);
  const [lateAfterTime, setLateAfterTime] = useState(madrasah.lateAfterTime);
  const [checkoutTime, setCheckoutTime] = useState(madrasah.checkoutTime);
  const [saving, setSaving] = useState(false);
  const [logoUploading, setLogoUploading] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [logoPreviewFailed, setLogoPreviewFailed] = useState(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  const currentLogoSrc = madrasah.logoUrl || DEFAULT_EMBLEM_SRC;

  useEffect(() => {
    setLogoPreviewFailed(false);
  }, [currentLogoSrc]);

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !isAdmin) return;
    setLogoError(null);
    setLogoUploading(true);
    try {
      const compressedDataUrl = await processMadrasahLogoFile(file);
      await onUpdateMadrasah({ logoUrl: compressedDataUrl });
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : 'Gagal mengunggah logo.');
    } finally {
      setLogoUploading(false);
    }
  };

  const handleRemoveLogo = async () => {
    if (!isAdmin || !madrasah.logoUrl) return;
    setLogoError(null);
    setLogoUploading(true);
    try {
      await onUpdateMadrasah({ logoUrl: '' });
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : 'Gagal menghapus logo.');
    } finally {
      setLogoUploading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setSaving(true);
    try {
      await onUpdateMadrasah({
        name: name.trim(),
        nsm: nsm.trim(),
        academicYear: academicYear.trim(),
        semester,
        headmasterName: headmasterName.trim(),
        address: address.trim(),
        startTime,
        lateAfterTime,
        checkoutTime,
      });
    } finally {
      setSaving(false);
    }
  };

  const pendingUsers = allUsers.filter(
    (u) =>
      u.uid !== madrasah.adminUid &&
      u.email.toLowerCase() !== BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() &&
      (u.accessStatus === 'pending' || !u.accessStatus)
  );
  const managedUsers = allUsers.filter(
    (u) =>
      u.uid !== madrasah.adminUid &&
      u.email.toLowerCase() !== BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() &&
      u.accessStatus &&
      u.accessStatus !== 'pending'
  );

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Shortcut ke Backup Data (praktis di layar ponsel) */}
      <button
        type="button"
        onClick={onOpenBackup}
        className="w-full text-left bg-white border border-slate-200 rounded-xl px-5 py-4 flex items-center justify-between gap-4 hover:border-emerald-300 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-10 w-10 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <DatabaseBackup className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900">Backup &amp; Pulihkan Data</p>
            <p className="text-xs text-slate-500 truncate">
              Unduh cadangan JSON / Excel multi-sheet atau pulihkan data
            </p>
          </div>
        </div>
        <ArrowRight className="h-4 w-4 text-slate-400 shrink-0" />
      </button>

      {/* Upload Logo Madrasah */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center gap-5">
          <div className="h-20 w-20 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
            {!logoPreviewFailed ? (
              <img
                src={currentLogoSrc}
                alt={`Logo ${madrasah.name}`}
                referrerPolicy="no-referrer"
                onError={() => setLogoPreviewFailed(true)}
                className="h-full w-full object-contain p-1.5"
              />
            ) : (
              <QrCode className="h-8 w-8 text-emerald-700" />
            )}
          </div>

          <div className="flex-1 min-w-0">
            <h2 className="text-base font-semibold text-slate-900">Logo Sekolah</h2>
            <p className="mt-1 text-xs sm:text-sm text-slate-600">
              Logo tampil otomatis di navigasi aplikasi dan kartu QR siswa saat dicetak atau diunduh.
              Format PNG, JPG, atau WebP (otomatis dioptimalkan).
            </p>

            {isAdmin && (
              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => void handleLogoFileChange(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={logoUploading}
                  onClick={() => logoInputRef.current?.click()}
                  className="min-h-[42px] inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  <ImagePlus className="h-4 w-4" />
                  {logoUploading
                    ? 'Memproses Logo...'
                    : madrasah.logoUrl
                    ? 'Ganti Logo'
                    : 'Unggah Logo'}
                </button>

                {madrasah.logoUrl && (
                  <button
                    type="button"
                    disabled={logoUploading}
                    onClick={() => void handleRemoveLogo()}
                    className="min-h-[42px] inline-flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs sm:text-sm font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                    Hapus Logo
                  </button>
                )}
              </div>
            )}

            {logoError && (
              <p className="mt-2.5 text-xs font-medium text-rose-700">{logoError}</p>
            )}
          </div>
        </div>
      </section>

      {/* Super Admin Centralized Access Approval */}
      {isSuperAdmin && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Persetujuan Akses Akun Pengguna
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Hanya <span className="font-mono">{BOOTSTRAPPED_ADMIN_EMAIL}</span> yang dapat mengizinkan atau mencabut akses akun baru.
              </p>
            </div>
            <MailCheck className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
          </div>

          {pendingUsers.length === 0 && managedUsers.length === 0 ? (
            <div className="px-5 sm:px-6 py-8 text-sm text-slate-500">
              Belum ada akun lain yang mengajukan izin akses. Saat guru masuk dengan email Google lain, permintaan mereka akan otomatis muncul di sini.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {[...pendingUsers, ...managedUsers].map((u) => {
                const status = u.accessStatus || 'pending';
                const duration = getUserAccessDuration(u);
                return (
                  <div
                    key={u.uid}
                    className="px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {u.displayName}
                      </p>
                      <p className="text-xs font-mono text-slate-600 truncate mt-0.5">
                        {u.email}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Peran: {u.role === 'admin' ? 'Admin' : 'Guru'} · Status:{' '}
                        <span
                          className={
                            status === 'approved'
                              ? 'text-emerald-700 font-semibold'
                              : status === 'pending'
                              ? 'text-amber-700 font-semibold'
                              : 'text-rose-700 font-semibold'
                          }
                        >
                          {status === 'approved'
                            ? 'Diizinkan'
                            : status === 'pending'
                            ? 'Menunggu Izin'
                            : 'Ditolak / Dicabut'}
                        </span>
                        {u.nip ? ` · NIP ${u.nip}` : ''}
                      </p>
                      {duration && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <span
                            title={
                              duration.isEstimated
                                ? 'Dihitung dari waktu pembaruan terakhir karena akses diberikan sebelum tanggal persetujuan dicatat otomatis.'
                                : undefined
                            }
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium tabular-nums ${duration.toneClass}`}
                          >
                            <Clock className="h-3 w-3 shrink-0" />
                            <span>
                              {duration.label}
                              {duration.dateLabel ? ` · ${duration.dateLabel}` : ''}
                              {duration.isEstimated ? ' (perkiraan)' : ''}
                            </span>
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {status !== 'approved' && (
                        <>
                          <button
                            type="button"
                            onClick={() => void onSetUserAccess(u, 'approved', 'guru')}
                            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
                          >
                            <UserCheck className="h-3.5 w-3.5" />
                            Izinkan Guru
                          </button>
                          <button
                            type="button"
                            onClick={() => void onSetUserAccess(u, 'approved', 'admin')}
                            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                          >
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Izinkan Admin
                          </button>
                        </>
                      )}

                      {status === 'approved' && (
                        <button
                          type="button"
                          onClick={() =>
                            void onSetUserAccess(
                              u,
                              'approved',
                              u.role === 'admin' ? 'guru' : 'admin'
                            )
                          }
                          className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                          {u.role === 'admin' ? 'Ubah ke Guru' : 'Jadikan Admin'}
                        </button>
                      )}

                      {status !== 'rejected' && (
                        <button
                          type="button"
                          onClick={() => void onSetUserAccess(u, 'rejected', u.role)}
                          className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                        >
                          <UserX className="h-3.5 w-3.5" />
                          {status === 'pending' ? 'Tolak' : 'Cabut Akses'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Identitas & Jadwal Jam Absensi */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <h2 className="text-base font-semibold text-slate-900">
          Profil &amp; Jadwal Jam Absensi
        </h2>
        <p className="mt-1 text-xs sm:text-sm text-slate-600">
          Scan masuk melewati batas terlambat otomatis tercatat sebagai Terlambat.
        </p>

        <form onSubmit={(e) => void handleSave(e)} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Nama Sekolah</label>
              <input
                type="text"
                disabled={!isAdmin}
                required
                maxLength={FIELD_LIMITS.maxMadrasahName}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-500 focus:border-emerald-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">NSM</label>
              <input
                type="text"
                disabled={!isAdmin}
                maxLength={FIELD_LIMITS.maxNsm}
                value={nsm}
                onChange={(e) => setNsm(e.target.value)}
                className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-mono disabled:bg-slate-50 disabled:text-slate-500 focus:border-emerald-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tahun Ajaran</label>
              <input
                type="text"
                disabled={!isAdmin}
                required
                maxLength={FIELD_LIMITS.maxAcademicYear}
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono disabled:bg-slate-50 disabled:text-slate-500 focus:border-emerald-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Semester</label>
              <select
                disabled={!isAdmin}
                value={semester}
                onChange={(e) => setSemester(e.target.value as 'Ganjil' | 'Genap')}
                className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-500 focus:border-emerald-600 focus:outline-none"
              >
                <option value="Ganjil">Ganjil</option>
                <option value="Genap">Genap</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Kepala Sekolah</label>
              <input
                type="text"
                disabled={!isAdmin}
                maxLength={FIELD_LIMITS.maxDisplayName}
                value={headmasterName}
                onChange={(e) => setHeadmasterName(e.target.value)}
                className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-500 focus:border-emerald-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Alamat Sekolah</label>
            <input
              type="text"
              disabled={!isAdmin}
              maxLength={FIELD_LIMITS.maxAddress}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-500 focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Jam Masuk</label>
              <input
                type="time"
                disabled={!isAdmin}
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono disabled:bg-slate-50 focus:border-emerald-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Batas Terlambat</label>
              <input
                type="time"
                disabled={!isAdmin}
                required
                value={lateAfterTime}
                onChange={(e) => setLateAfterTime(e.target.value)}
                className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono disabled:bg-slate-50 focus:border-emerald-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Jam Pulang</label>
              <input
                type="time"
                disabled={!isAdmin}
                required
                value={checkoutTime}
                onChange={(e) => setCheckoutTime(e.target.value)}
                className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono disabled:bg-slate-50 focus:border-emerald-600 focus:outline-none"
              />
            </div>
          </div>

          {isAdmin && (
            <div className="pt-2">
              <button
                type="submit"
                disabled={saving}
                className="min-h-[44px] rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 transition-colors cursor-pointer"
              >
                {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
              </button>
            </div>
          )}
        </form>
      </section>
    </div>
  );
}
