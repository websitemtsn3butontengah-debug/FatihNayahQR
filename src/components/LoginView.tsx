import React, { useState } from 'react';
import { QrCode, BookOpenCheck, BarChart3, Smartphone, ArrowRight, MessageCircle } from 'lucide-react';
import {
  ADMIN_DISPLAY_NAME,
  ADMIN_WHATSAPP_DISPLAY,
  ADMIN_WHATSAPP_URL,
} from '../firebase';

interface LoginViewProps {
  onSignIn: () => Promise<void>;
  loading: boolean;
  error: string | null;
}

const LOGIN_HERO_SRC = '/src/assets/images/madrasah_login_hero_1798607109621.jpg';
const EMBLEM_SRC = '/src/assets/images/madrasah_card_emblem_1798607109731.jpg';

export function LoginView({ onSignIn, loading, error }: LoginViewProps) {
  const [heroFailed, setHeroFailed] = useState(false);
  const [emblemFailed, setEmblemFailed] = useState(false);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:grid lg:grid-cols-12 items-stretch">
      {/* Left: Institutional Login Panel */}
      <div className="lg:col-span-6 xl:col-span-5 flex flex-col justify-between px-6 py-8 sm:px-12 lg:px-16 lg:py-12 bg-white border-b lg:border-b-0 lg:border-r border-slate-200">
        <div className="flex items-center gap-3">
          {!emblemFailed ? (
            <img
              src={EMBLEM_SRC}
              alt="Lambang FatihNayahQR"
              referrerPolicy="no-referrer"
              onError={() => setEmblemFailed(true)}
              className="h-9 w-9 rounded-lg object-cover border border-slate-200"
            />
          ) : (
            <div className="h-9 w-9 rounded-lg bg-emerald-700 text-white flex items-center justify-center">
              <QrCode className="h-5 w-5" />
            </div>
          )}
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            FatihNayahQR
          </span>
        </div>

        <div className="my-12 lg:my-0 max-w-md">
          <h1
            className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-[1.15]"
            style={{ textWrap: 'balance' }}
          >
            Absensi digital siswa &amp; guru, daftar hadir kelas, serta jurnal mengajar.
          </h1>
          <p className="mt-4 text-[15px] text-slate-600 leading-relaxed">
            Kelola absen QR datang dan pulang secara cepat, ceklis daftar hadir kelas dan mata pelajaran secara terpisah, hingga catat jurnal mengajar guru dari ponsel maupun komputer.
          </p>

          <div className="mt-8 space-y-4 border-t border-slate-100 pt-6">
            <div className="flex items-start gap-3">
              <QrCode className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-slate-900">Absen QR Datang &amp; Pulang</p>
                <p className="text-xs text-slate-600 mt-0.5">
                  Cetak kartu QR siswa &amp; guru, pindai dari kamera, dan input data manual atau unggah template.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <BookOpenCheck className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-slate-900">Daftar Hadir Kelas, Mapel &amp; Jurnal Guru</p>
                <p className="text-xs text-slate-600 mt-0.5">
                  Ceklis absen per mata pelajaran otomatis tersinkron ke daftar hadir kelas (terpisah total dari absen QR) beserta jurnal mengajar.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <BarChart3 className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-slate-900">Laporan Real-Time &amp; Ekspor CSV</p>
                <p className="text-xs text-slate-600 mt-0.5">
                  Rekap otomatis hadir, terlambat, izin, sakit, dan alfa untuk laporan QR, daftar hadir kelas, serta jurnal mengajar.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Smartphone className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-slate-900">Responsif di Web &amp; Mobile</p>
                <p className="text-xs text-slate-600 mt-0.5">
                  Nyaman digunakan oleh guru piket, guru mata pelajaran, wali kelas, dan admin sekolah.
                </p>
              </div>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="mt-6 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
            >
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={() => void onSignIn()}
            disabled={loading}
            className="mt-8 w-full min-h-[48px] inline-flex items-center justify-center gap-2.5 rounded-lg bg-emerald-700 px-6 py-3 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 transition-colors cursor-pointer"
          >
            <span>{loading ? 'Menghubungkan akun...' : 'Masuk dengan Google'}</span>
            {!loading && <ArrowRight className="h-4 w-4" />}
          </button>
          <p className="mt-3 text-xs text-slate-500">
            Gunakan akun Google resmi sekolah atau akun guru yang telah disetujui admin.
          </p>
        </div>

        <footer className="text-xs text-slate-500 space-y-1.5 border-t border-slate-100 pt-4">
          <p className="font-medium text-slate-600">
            FatihNayahQR · Absensi QR, Daftar Hadir Kelas &amp; Jurnal Guru
          </p>
          <p className="leading-relaxed">
            Pengaktifan akun hubungi Admin Utama:{' '}
            <span className="font-semibold text-slate-800">{ADMIN_DISPLAY_NAME}</span>
          </p>
          <a
            href={ADMIN_WHATSAPP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 hover:text-emerald-800 transition-colors"
          >
            <MessageCircle className="h-3.5 w-3.5" />
            <span>WhatsApp: {ADMIN_WHATSAPP_DISPLAY}</span>
          </a>
        </footer>
      </div>

      {/* Right: Daylight Architectural Madrasah Photography */}
      <div className="relative lg:col-span-6 xl:col-span-7 min-h-[280px] lg:min-h-screen bg-slate-900 overflow-hidden">
        {!heroFailed ? (
          <img
            src={LOGIN_HERO_SRC}
            alt="Halaman sekolah modern pada pagi hari"
            referrerPolicy="no-referrer"
            onError={() => setHeroFailed(true)}
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-emerald-950 via-slate-900 to-slate-800" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/25 to-transparent" />
        <div className="relative z-10 flex h-full flex-col justify-end p-8 sm:p-12 lg:p-16 text-white">
          <div className="max-w-lg">
            <p className="text-xs font-medium tracking-wide text-emerald-200">
              Absen QR · Daftar Hadir Kelas · Jurnal Guru
            </p>
            <p
              className="mt-2 text-2xl sm:text-3xl font-semibold leading-snug tracking-tight"
              style={{ textWrap: 'balance' }}
            >
              Kedisiplinan dan administrasi pembelajaran dimulai dari pencatatan yang cepat, akurat, dan terpisah rapi sesuai kebutuhannya.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
