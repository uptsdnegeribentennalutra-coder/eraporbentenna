import { ArrowRight, BookOpenCheck, CloudUpload, FileSpreadsheet, Globe, ShieldCheck } from 'lucide-react';

interface LandingPortalProps {
  onGoogleLogin: () => void;
  onStartDemo: () => void;
  authLoading: boolean;
  authError: string | null;
}

export function LandingPortal({
  onGoogleLogin,
  onStartDemo,
  authLoading,
  authError,
}: LandingPortalProps) {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            RaporHub Sekolah
          </a>

          <nav aria-label="Navigasi utama" className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#alur-kerja" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Alur Kerja
            </a>
            <a href="#fitur-guru" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Fitur Guru
            </a>
            <a href="#sinkronisasi" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Sinkronisasi
            </a>
            <a href="#keamanan" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Keamanan
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onGoogleLogin}
              disabled={authLoading}
              className="px-4 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              {authLoading ? 'Menghubungkan...' : 'Masuk Google'}
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero Section */}
        <section className="max-w-7xl mx-auto px-6 pt-14 pb-16 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-center">
              <p className="text-sm font-medium text-teal-700">
                Tunnel e-Rapor Online · Dari Localhost:8535 ke Semua Laptop Guru
              </p>
              <h1 className="mt-3 text-4xl sm:text-5xl font-bold tracking-tight text-slate-900 leading-[1.15] text-balance">
                Jadikan e-Rapor localhost Anda online lewat satu tautan untuk semua guru.
              </h1>
              <p className="mt-5 text-base sm:text-lg text-slate-600 leading-relaxed max-w-2xl">
                Terjemahkan aplikasi e-Rapor SD yang terpasang di laptop Admin (<code className="font-mono text-sm text-slate-800">http://localhost:8535</code>) menjadi 1 URL publik yang aman. Guru cukup klik link tersebut dari rumah atau sekolah tanpa instalasi aplikasi dan tanpa harus satu Wi-Fi, sementara Admin memantau siapa saja yang sedang mengakses secara langsung.
              </p>

              {authError && (
                <div role="alert" className="mt-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
                  {authError}
                </div>
              )}

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={onStartDemo}
                  className="px-6 py-3 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <span>Buka Konsol Tunnel (localhost:8535)</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={onGoogleLogin}
                  disabled={authLoading}
                  className="px-6 py-3 text-sm font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                >
                  {authLoading ? 'Membuka Google Login...' : 'Masuk dengan Akun Google'}
                </button>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500">
                <span>Kompatibel e-Rapor SD Port 8535 &amp; Port Lain</span>
                <span aria-hidden="true">·</span>
                <span>Monitor Guru Aktif Real-Time</span>
                <span aria-hidden="true">·</span>
                <span>Tanpa Instalasi di Laptop Guru</span>
              </div>
            </div>

            {/* Right Column: Clean Editorial Preview Panel */}
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">Cara Kerja Server Tunnel RaporHub</h2>
                    <p className="text-xs text-slate-500 mt-0.5">Laptop Admin (:8535) · Relay Aman · Browser Guru</p>
                  </div>
                  <Globe className="w-5 h-5 text-teal-700" aria-hidden="true" />
                </div>

                <div className="mt-4 divide-y divide-slate-100">
                  <div className="py-4">
                    <div className="text-xs font-medium text-teal-800">01. Laptop Admin (Terpasang e-Rapor SD)</div>
                    <div className="mt-1 text-sm font-semibold text-slate-900">Klik 1 File Penghubung (.bat)</div>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                      Tidak perlu instal ngrok atau ubah router Wi-Fi. Jalankan 1 file otomatis untuk menyambungkan <code className="font-mono">localhost:8535</code> ke server relay.
                    </p>
                  </div>

                  <div className="py-4">
                    <div className="text-xs font-medium text-slate-500">02. Laptop / HP Guru (Di Mana Saja)</div>
                    <div className="mt-1 text-sm font-semibold text-slate-900">Klik 1 URL &amp; Isi Nama Guru</div>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                      Guru langsung masuk ke aplikasi e-Rapor SD melalui browser tanpa instalasi aplikasi tambahan, dari jaringan mana pun.
                    </p>
                  </div>

                  <div className="pt-4">
                    <div className="text-xs font-medium text-slate-500">03. Monitor Kehadiran Real-Time Admin</div>
                    <div className="mt-1 text-sm font-semibold text-slate-900">Pantau Siapa &amp; Berapa Guru Aktif</div>
                    <p className="mt-1 text-xs text-slate-700 leading-relaxed">
                      Lihat daftar nama guru, kelas/mapel, perangkat, halaman terakhir, serta tombol putuskan akses sesi kapan saja.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Workflow Section */}
        <section id="alur-kerja" className="bg-white border-y border-slate-200 py-16">
          <div className="max-w-7xl mx-auto px-6">
            <div className="max-w-2xl">
              <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                Tiga langkah kerja kolaboratif tanpa satu jaringan lokal
              </h2>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Dirancang khusus agar laptop operator tidak perlu menyala 24 jam saat guru-guru mengerjakan nilai rapor dari rumah masing-masing.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-8">
              <div>
                <CloudUpload className="w-5 h-5 text-teal-700" aria-hidden="true" />
                <h3 className="mt-3 text-base font-semibold text-slate-900">
                  01. Impor Daftar Siswa &amp; Bagi Kode
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Operator mengimpor data siswa dari file Excel e-Rapor/Dapodik, membuat daftar mapel per kelas, dan membagikan Kode Sekolah ke grup guru.
                </p>
              </div>

              <div id="fitur-guru">
                <BookOpenCheck className="w-5 h-5 text-teal-700" aria-hidden="true" />
                <h3 className="mt-3 text-base font-semibold text-slate-900">
                  02. Guru Isi Nilai &amp; Deskripsi Otomatis
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Setiap guru mengisi nilai per Tujuan Pembelajaran (TP). Sistem otomatis merangkai deskripsi capaian tertinggi dan kompetensi yang perlu pendampingan.
                </p>
              </div>

              <div id="sinkronisasi">
                <FileSpreadsheet className="w-5 h-5 text-teal-700" aria-hidden="true" />
                <h3 className="mt-3 text-base font-semibold text-slate-900">
                  03. Ekspor Siap Impor ke e-Rapor Lokal
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Setelah semua guru menandai selesai, Operator mengunduh lembar Excel terstruktur untuk dimasukkan ke aplikasi e-Rapor di laptop Operator.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Security & Architecture Summary */}
        <section id="keamanan" className="max-w-7xl mx-auto px-6 py-16">
          <div className="bg-white border border-slate-200 rounded-xl p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="max-w-2xl">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <ShieldCheck className="w-5 h-5 text-teal-700" aria-hidden="true" />
                <span>Akses Terproteksi Akun Google &amp; Kode Sekolah</span>
              </div>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Data siswa dan nilai hanya dapat diakses oleh operator serta guru terdaftar di sekolah Anda. Email pribadi guru tetap terisolasi dan tidak ditampilkan ke sembarang pengguna.
              </p>
            </div>
            <button
              type="button"
              onClick={onStartDemo}
              className="px-5 py-2.5 text-sm font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 transition-colors whitespace-nowrap shrink-0"
            >
              Lihat Contoh Workspace
            </button>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white py-8">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <span>RaporHub Sekolah · Sarana Kerja Kolaboratif e-Rapor Indonesia</span>
          <span>Kompatibel dengan Kurikulum Merdeka &amp; K13</span>
        </div>
      </footer>
    </div>
  );
}
