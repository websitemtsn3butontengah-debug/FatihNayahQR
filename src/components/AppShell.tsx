import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  QrCode,
  Users,
  FileBarChart2,
  DatabaseBackup,
  Settings,
  LogOut,
  MessageCircle,
  Briefcase,
  BookOpen,
} from 'lucide-react';
import {
  ADMIN_DISPLAY_NAME,
  ADMIN_WHATSAPP_DISPLAY,
  ADMIN_WHATSAPP_URL,
} from '../firebase';
import type { AppView, Madrasah, MadrasahMember } from '../types';

interface AppShellProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  madrasah: Madrasah;
  membership: MadrasahMember;
  userEmail: string;
  onSignOut: () => Promise<void>;
  children: React.ReactNode;
}

const EMBLEM_SRC = '/src/assets/images/madrasah_card_emblem_1798607109731.jpg';

const NAV_ITEMS: { id: AppView; label: string; shortLabel: string; icon: React.ComponentType<{ className?: string }>; mobileVisible: boolean }[] = [
  { id: 'dashboard', label: 'Ringkasan', shortLabel: 'Beranda', icon: LayoutDashboard, mobileVisible: true },
  { id: 'scanner', label: 'Scan QR', shortLabel: 'Scan QR', icon: QrCode, mobileVisible: true },
  { id: 'journal', label: 'Mapel & Jurnal', shortLabel: 'Jurnal', icon: BookOpen, mobileVisible: false },
  { id: 'students', label: 'Siswa & Kartu', shortLabel: 'Siswa', icon: Users, mobileVisible: true },
  { id: 'teachers', label: 'Guru & QR', shortLabel: 'Guru', icon: Briefcase, mobileVisible: true },
  { id: 'reports', label: 'Laporan', shortLabel: 'Laporan', icon: FileBarChart2, mobileVisible: true },
  { id: 'backup', label: 'Backup Data', shortLabel: 'Backup', icon: DatabaseBackup, mobileVisible: false },
  { id: 'settings', label: 'Pengaturan', shortLabel: 'Setelan', icon: Settings, mobileVisible: true },
];

const VIEW_TITLES: Record<AppView, string> = {
  dashboard: 'Ringkasan Kehadiran',
  scanner: 'Pemindai QR Code',
  journal: 'Daftar Hadir Mapel & Jurnal',
  students: 'Siswa & Kartu QR',
  teachers: 'Guru & Kartu QR',
  reports: 'Laporan Kehadiran',
  backup: 'Backup Data',
  settings: 'Pengaturan Sekolah',
};

export function AppShell({
  activeView,
  onNavigate,
  madrasah,
  membership,
  userEmail,
  onSignOut,
  children,
}: AppShellProps) {
  const logoSrc = madrasah.logoUrl || EMBLEM_SRC;
  const [emblemFailed, setEmblemFailed] = useState(false);

  useEffect(() => {
    setEmblemFailed(false);
  }, [logoSrc]);

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar (lg and up) */}
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 lg:left-0 bg-white border-r border-slate-200 z-30">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-slate-100">
          {!emblemFailed ? (
            <img
              src={logoSrc}
              alt={`Logo ${madrasah.name}`}
              referrerPolicy="no-referrer"
              onError={() => setEmblemFailed(true)}
              className="h-8 w-8 rounded-md object-contain bg-white border border-slate-200 p-0.5 shrink-0"
            />
          ) : (
            <div className="h-8 w-8 rounded-md bg-emerald-700 text-white flex items-center justify-center shrink-0">
              <QrCode className="h-4 w-4" />
            </div>
          )}
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap truncate">
            FatihNayahQR
          </span>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto" aria-label="Navigasi utama">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`w-full min-h-[42px] flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-emerald-50 text-emerald-800'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className={`h-[18px] w-[18px] shrink-0 ${isActive ? 'text-emerald-700' : 'text-slate-500'}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-100 p-4 space-y-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-900 truncate">{membership.displayName}</p>
            <p className="text-[11px] text-slate-500 truncate mt-0.5">
              {membership.role === 'admin' ? 'Admin Sekolah' : 'Guru'} · {madrasah.name}
            </p>
            <p className="text-[11px] text-slate-400 truncate mt-0.5">{userEmail}</p>
          </div>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="h-3.5 w-3.5" />
            Keluar Akun
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
        {/* Sticky Top Header (h-14 mobile = 56px, h-16 desktop = 64px) */}
        <header className="no-print sticky top-0 z-20 h-14 lg:h-16 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0 text-sm">
            {!emblemFailed && (
              <img
                src={logoSrc}
                alt={`Logo ${madrasah.name}`}
                referrerPolicy="no-referrer"
                onError={() => setEmblemFailed(true)}
                className="lg:hidden h-7 w-7 rounded-md object-contain bg-white border border-slate-200 p-0.5 shrink-0"
              />
            )}
            <span className="hidden sm:inline text-slate-500 truncate max-w-[200px]">
              {madrasah.name}
            </span>
            <span className="hidden sm:inline text-slate-300" aria-hidden="true">/</span>
            <h1 className="font-semibold text-slate-900 text-base lg:text-sm truncate">
              {VIEW_TITLES[activeView]}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeView !== 'scanner' && (
              <button
                type="button"
                onClick={() => onNavigate('scanner')}
                className="min-h-[38px] lg:min-h-[40px] inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-3.5 lg:px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <QrCode className="h-4 w-4" />
                <span>Mulai Scan QR</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void onSignOut()}
              aria-label="Keluar akun"
              className="lg:hidden min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Scrollable Content Viewport */}
        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6">
          {children}
        </main>

        {/* Subtle Footer: Main Admin Contact */}
        <footer className="no-print border-t border-slate-200 bg-white/70 px-4 sm:px-6 lg:px-8 py-4 pb-24 lg:pb-5">
          <div className="w-full max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-slate-600">
            <p className="leading-relaxed">
              Pengaktifan akun hubungi Admin Utama:{' '}
              <span className="font-semibold text-slate-900">{ADMIN_DISPLAY_NAME}</span>
            </p>
            <a
              href={ADMIN_WHATSAPP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap shrink-0"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              <span>WhatsApp: {ADMIN_WHATSAPP_DISPLAY}</span>
            </a>
          </div>
        </footer>
      </div>

      {/* Mobile Bottom Tab Bar (h-16 = 64px; combined with top bar 56px = 120px < 15% of mobile viewport) */}
      <nav
        aria-label="Navigasi seluler"
        className="no-print lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
      >
        <div className="grid grid-cols-6 h-16 items-center">
          {NAV_ITEMS.filter((i) => i.mobileVisible).map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                  isActive ? 'text-emerald-700' : 'text-slate-500'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span className="text-[10px] font-medium leading-none whitespace-nowrap">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
