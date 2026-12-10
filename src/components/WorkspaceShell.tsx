import { useState, type ReactNode } from 'react';
import {
  BookOpenCheck,
  Download,
  ExternalLink,
  FolderSync,
  LayoutDashboard,
  LogOut,
  Menu,
  Radio,
  Settings,
  Users,
  X,
} from 'lucide-react';
import type { BridgeConfig, School, WorkspaceTab } from '../types/erapor';

interface WorkspaceShellProps {
  school: School;
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  isDemoMode: boolean;
  isOperator: boolean;
  userName: string;
  bridgeConfig: BridgeConfig;
  onExportFullExcel: () => void;
  onGoogleLogin: () => void;
  onLogout: () => void;
  children: ReactNode;
}

const NAV_ITEMS: Array<{ id: WorkspaceTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'tunnel', label: 'Server Tunnel (8535)', icon: Radio },
  { id: 'dashboard', label: 'Ringkasan & Progres', icon: LayoutDashboard },
  { id: 'gradebook', label: 'Input Nilai & TP', icon: BookOpenCheck },
  { id: 'homeroom', label: 'Wali Kelas & Ekskul', icon: Users },
  { id: 'sync', label: 'Sinkronisasi e-Rapor', icon: FolderSync },
  { id: 'settings', label: 'Kelola Guru & Sekolah', icon: Settings },
];

export function WorkspaceShell({
  school,
  activeTab,
  onSelectTab,
  isDemoMode,
  isOperator,
  userName,
  bridgeConfig,
  onExportFullExcel,
  onGoogleLogin,
  onLogout,
  children,
}: WorkspaceShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const activeLabel = NAV_ITEMS.find((n) => n.id === activeTab)?.label ?? 'Ringkasan';

  function handleTabClick(tab: WorkspaceTab) {
    onSelectTab(tab);
    setMobileMenuOpen(false);
  }

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar (260px) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 bg-white border-r border-slate-200 shrink-0">
        <div className="h-16 px-5 border-b border-slate-200 flex items-center">
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            RaporHub Sekolah
          </span>
        </div>

        <nav aria-label="Menu workspace" className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleTabClick(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors text-left ${
                  isActive
                    ? 'bg-teal-50 text-teal-800'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Active Tunnel Quick Link if Operator enabled it */}
        {bridgeConfig.isActive && bridgeConfig.publicUrl && (
          <div className="mx-3 mb-3 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
            <div className="font-semibold text-slate-800">e-Rapor Lokal Aktif</div>
            <p className="text-slate-500 mt-0.5 line-clamp-2">{bridgeConfig.notes || bridgeConfig.appVariant}</p>
            <a
              href={bridgeConfig.publicUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline"
            >
              <span>Buka e-Rapor Laptop</span>
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          </div>
        )}

        <div className="p-4 border-t border-slate-200 text-xs">
          <div className="font-semibold text-slate-900 truncate">{userName}</div>
          <div className="text-slate-500 mt-0.5">
            {isDemoMode ? 'Mode Simulasi Lokal' : isOperator ? 'Operator Sekolah' : 'Guru Kolaborator'}
          </div>
          {isDemoMode ? (
            <button
              type="button"
              onClick={onGoogleLogin}
              className="mt-3 w-full py-1.5 px-3 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors"
            >
              Masuk Google (Cloud)
            </button>
          ) : (
            <button
              type="button"
              onClick={onLogout}
              className="mt-3 w-full py-1.5 px-3 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors inline-flex items-center justify-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Keluar Akun</span>
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-full bg-white h-full flex flex-col border-r border-slate-200 z-10">
            <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between">
              <span className="text-base font-bold text-slate-900">RaporHub Sekolah</span>
              <button
                type="button"
                aria-label="Tutup menu navigasi"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <nav aria-label="Menu workspace seluler" className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleTabClick(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors text-left ${
                      isActive ? 'bg-teal-50 text-teal-800' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200">
              {isDemoMode ? (
                <button
                  type="button"
                  onClick={onGoogleLogin}
                  className="w-full py-2 px-3 text-xs font-semibold text-white bg-teal-700 rounded-lg"
                >
                  Masuk Google (Cloud)
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onLogout}
                  className="w-full py-2 px-3 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg"
                >
                  Keluar Akun
                </button>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Buka menu navigasi"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            <div className="text-sm text-slate-500 truncate">
              <span className="hidden sm:inline">{school.name}</span>
              <span className="hidden sm:inline mx-2 text-slate-300">/</span>
              <span className="font-semibold text-slate-900">{activeLabel}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onExportFullExcel}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Ekspor Rekap .xlsx</span>
          </button>
        </header>

        {isDemoMode && activeTab !== 'tunnel' && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 sm:px-6 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-900">
            <span>
              Anda sedang menggunakan <strong>Mode Simulasi Lokal</strong> untuk tab rekap nilai. Perubahan tersimpan sementara di browser. Masuk dengan Google untuk sinkronisasi cloud antar laptop guru.
            </span>
            <button
              type="button"
              onClick={onGoogleLogin}
              className="font-semibold underline text-amber-950 whitespace-nowrap self-start sm:self-auto"
            >
              Aktifkan Sinkronisasi Cloud
            </button>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
