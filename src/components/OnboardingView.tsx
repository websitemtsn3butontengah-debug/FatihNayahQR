import React, { useState } from 'react';
import { LogOut, Clock, ShieldAlert, Send, MessageCircle } from 'lucide-react';
import {
  ADMIN_DISPLAY_NAME,
  ADMIN_WHATSAPP_DISPLAY,
  ADMIN_WHATSAPP_URL,
  BOOTSTRAPPED_ADMIN_EMAIL,
  DEFAULT_MADRASAH_ID,
} from '../firebase';
import type { UserProfile } from '../types';
import { sanitizeSlugId } from '../types';

interface OnboardingViewProps {
  userEmail: string;
  userDisplayName: string;
  profile: UserProfile | null;
  onCreateMadrasah: (payload: {
    madrasahId: string;
    name: string;
    nsm: string;
    academicYear: string;
    semester: 'Ganjil' | 'Genap';
    startTime: string;
    lateAfterTime: string;
    checkoutTime: string;
  }) => Promise<void>;
  onRequestAccess: (payload: {
    displayName: string;
    nip: string;
  }) => Promise<void>;
  onSignOut: () => Promise<void>;
  submitting: boolean;
  error: string | null;
}

export function OnboardingView({
  userEmail,
  userDisplayName,
  profile,
  onCreateMadrasah,
  onRequestAccess,
  onSignOut,
  submitting,
  error,
}: OnboardingViewProps) {
  const isBootstrappedAdmin =
    userEmail.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

  const [name, setName] = useState('MTsN 3 Buton Tengah');
  const [nsm, setNsm] = useState('');
  const [academicYear, setAcademicYear] = useState('2026/2027');
  const [semester, setSemester] = useState<'Ganjil' | 'Genap'>('Genap');
  const [startTime, setStartTime] = useState('07:00');
  const [lateAfterTime, setLateAfterTime] = useState('07:15');
  const [checkoutTime, setCheckoutTime] = useState('14:00');

  const [reqDisplayName, setReqDisplayName] = useState(
    profile?.displayName || userDisplayName || ''
  );
  const [reqNip, setReqNip] = useState(profile?.nip || '');

  const computedSlug = isBootstrappedAdmin
    ? DEFAULT_MADRASAH_ID
    : sanitizeSlugId(name || 'madrasah', 'mdr');

  // Non-owner account awaiting or denied approval from mtsn3butontengahmawasangka@gmail.com
  if (!isBootstrappedAdmin && profile) {
    const isRejected = profile.accessStatus === 'rejected';
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-4">
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            FatihNayahQR
          </span>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Keluar
          </button>
        </header>

        <main className="flex-1 flex items-center justify-center px-4 py-12">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-7 sm:p-8">
            <div
              className={`flex h-12 w-12 items-center justify-center rounded-lg ${
                isRejected ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700'
              }`}
            >
              {isRejected ? <ShieldAlert className="h-6 w-6" /> : <Clock className="h-6 w-6" />}
            </div>

            <h1 className="mt-5 text-xl font-bold text-slate-900">
              {isRejected
                ? 'Akses akun tidak diizinkan'
                : 'Menunggu izin dari admin madrasah'}
            </h1>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              {isRejected ? (
                <>
                  Permintaan akses Anda telah ditolak atau dinonaktifkan oleh admin utama{' '}
                  <span className="font-mono text-xs font-semibold text-slate-900">
                    {BOOTSTRAPPED_ADMIN_EMAIL}
                  </span>
                  . Hubungi pengelola madrasah jika ini adalah kekeliruan.
                </>
              ) : (
                <>
                  Untuk menjaga keamanan data absensi, setiap akun yang ingin menggunakan aplikasi ini harus disetujui terlebih dahulu oleh{' '}
                  <span className="font-mono text-xs font-semibold text-slate-900">
                    {BOOTSTRAPPED_ADMIN_EMAIL}
                  </span>
                  . Setelah disetujui, halaman ini otomatis terbuka.
                </>
              )}
            </p>

            <div className="mt-6 rounded-lg bg-slate-50 border border-slate-200 px-4 py-3 text-xs text-slate-700 space-y-1.5">
              <div>
                Nama: <span className="font-semibold text-slate-900">{profile.displayName}</span>
              </div>
              <div className="truncate">
                Email: <span className="font-mono text-slate-900">{profile.email}</span>
              </div>
              {profile.nip && (
                <div>
                  NIP: <span className="font-mono text-slate-900">{profile.nip}</span>
                </div>
              )}
              <div>
                Status:{' '}
                <span className={isRejected ? 'font-semibold text-rose-700' : 'font-semibold text-amber-700'}>
                  {isRejected ? 'Ditolak / Dinonaktifkan' : 'Menunggu Persetujuan'}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void onSignOut()}
              className="mt-6 w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              Keluar / Ganti Akun
            </button>
          </div>
        </main>
        <footer className="bg-white border-t border-slate-200 px-6 py-4 text-center text-xs text-slate-600 space-y-1">
          <p>
            Untuk pengaktifan akun, hubungi Admin Utama:{' '}
            <span className="font-semibold text-slate-900">{ADMIN_DISPLAY_NAME}</span>
          </p>
          <p>
            <a
              href={ADMIN_WHATSAPP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 hover:text-emerald-800"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              <span>WhatsApp: {ADMIN_WHATSAPP_DISPLAY}</span>
            </a>
          </p>
        </footer>
      </div>
    );
  }

  // Non-owner first-time login -> submit access request to mtsn3butontengahmawasangka@gmail.com
  if (!isBootstrappedAdmin && !profile) {
    const handleSubmitRequest = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!reqDisplayName.trim()) return;
      await onRequestAccess({
        displayName: reqDisplayName.trim(),
        nip: reqNip.trim(),
      });
    };

    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-4">
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            FatihNayahQR
          </span>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Keluar
          </button>
        </header>

        <main className="flex-1 flex items-center justify-center px-4 py-12">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-7 sm:p-8">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Ajukan Izin Akses
            </h1>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Aplikasi ini dikelola secara terpusat. Kirim permintaan akses agar akun{' '}
              <span className="font-mono text-xs font-semibold text-slate-900">{userEmail}</span>{' '}
              dapat diizinkan oleh admin utama{' '}
              <span className="font-mono text-xs font-semibold text-slate-900">
                {BOOTSTRAPPED_ADMIN_EMAIL}
              </span>
              .
            </p>

            {error && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
              >
                {error}
              </div>
            )}

            <form onSubmit={(e) => void handleSubmitRequest(e)} className="mt-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Nama Lengkap
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={reqDisplayName}
                  onChange={(e) => setReqDisplayName(e.target.value)}
                  placeholder="Contoh: Drs. Rahman Hidayat"
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  NIP / ID Guru (Opsional)
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={reqNip}
                  onChange={(e) => setReqNip(e.target.value)}
                  placeholder="198501012010011001"
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-mono text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <Send className="h-4 w-4" />
                <span>{submitting ? 'Mengirim permintaan...' : 'Kirim Permintaan Izin'}</span>
              </button>
            </form>
          </div>
        </main>
        <footer className="bg-white border-t border-slate-200 px-6 py-4 text-center text-xs text-slate-600 space-y-1">
          <p>
            Untuk pengaktifan akun, hubungi Admin Utama:{' '}
            <span className="font-semibold text-slate-900">{ADMIN_DISPLAY_NAME}</span>
          </p>
          <p>
            <a
              href={ADMIN_WHATSAPP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 hover:text-emerald-800"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              <span>WhatsApp: {ADMIN_WHATSAPP_DISPLAY}</span>
            </a>
          </p>
        </footer>
      </div>
    );
  }

  // Bootstrapped admin (mtsn3butontengahmawasangka@gmail.com) workspace setup
  const handleSubmitCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await onCreateMadrasah({
      madrasahId: computedSlug,
      name: name.trim(),
      nsm: nsm.trim(),
      academicYear: academicYear.trim() || '2026/2027',
      semester,
      startTime,
      lateAfterTime,
      checkoutTime,
    });
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-4">
        <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
          FatihNayahQR
        </span>
        <div className="flex items-center gap-4 min-w-0">
          <span className="hidden sm:inline text-xs text-slate-600 truncate max-w-[240px]">
            {userEmail}
          </span>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Keluar
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-xl bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Siapkan Ruang Madrasah Anda
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Lengkapi identitas madrasah dan jadwal jam absensi. Anda adalah admin utama yang berwenang mengizinkan akun guru lain.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
            >
              {error}
            </div>
          )}

          <form onSubmit={(e) => void handleSubmitCreate(e)} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Nama Madrasah
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contoh: MTsN 3 Buton Tengah"
                className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
              <p className="mt-1 text-xs text-slate-500">
                ID Ruang: <span className="font-mono">{computedSlug}</span>
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  NSM (Opsional)
                </label>
                <input
                  type="text"
                  maxLength={32}
                  value={nsm}
                  onChange={(e) => setNsm(e.target.value)}
                  placeholder="121174140003"
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Tahun Ajaran
                </label>
                <input
                  type="text"
                  required
                  maxLength={20}
                  value={academicYear}
                  onChange={(e) => setAcademicYear(e.target.value)}
                  placeholder="2026/2027"
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Semester
                </label>
                <select
                  value={semester}
                  onChange={(e) => setSemester(e.target.value as 'Ganjil' | 'Genap')}
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                >
                  <option value="Ganjil">Ganjil</option>
                  <option value="Genap">Genap</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Jam Masuk
                </label>
                <input
                  type="time"
                  required
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Batas Telat
                </label>
                <input
                  type="time"
                  required
                  value={lateAfterTime}
                  onChange={(e) => setLateAfterTime(e.target.value)}
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Jam Pulang
                </label>
                <input
                  type="time"
                  required
                  value={checkoutTime}
                  onChange={(e) => setCheckoutTime(e.target.value)}
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] mt-2 rounded-lg bg-emerald-700 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 transition-colors cursor-pointer"
            >
              {submitting ? 'Menyiapkan ruang...' : 'Aktifkan Ruang Madrasah'}
            </button>
          </form>
        </div>
      </main>
      <footer className="bg-white border-t border-slate-200 px-6 py-4 text-center text-xs text-slate-600 space-y-1">
        <p>
          Admin Utama:{' '}
          <span className="font-semibold text-slate-900">{ADMIN_DISPLAY_NAME}</span>
        </p>
        <p>
          <a
            href={ADMIN_WHATSAPP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 hover:text-emerald-800"
          >
            <MessageCircle className="h-3.5 w-3.5" />
            <span>WhatsApp: {ADMIN_WHATSAPP_DISPLAY}</span>
          </a>
        </p>
      </footer>
    </div>
  );
}
