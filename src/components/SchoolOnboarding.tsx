import { useState, type FormEvent } from 'react';
import { Building2, LogOut, UserCheck } from 'lucide-react';
import type { Jenjang, Semester } from '../types/erapor';
import { validateSchoolInput } from '../utils/eraporLogic';

interface SchoolOnboardingProps {
  userName: string;
  userEmail: string;
  initialSchoolId?: string;
  initialJoinCode?: string;
  onCreateSchool: (payload: {
    schoolName: string;
    npsn: string;
    jenjang: Jenjang;
    semester: Semester;
    tahunAjaran: string;
    kepalaSekolah: string;
    nipKepalaSekolah: string;
    joinCode: string;
  }) => Promise<void>;
  onJoinSchool: (payload: { schoolId: string; joinCode: string; nip: string }) => Promise<void>;
  onEnterDemo: () => void;
  onLogout: () => void;
}

export function SchoolOnboarding({
  userName,
  userEmail,
  initialSchoolId = '',
  initialJoinCode = '',
  onCreateSchool,
  onJoinSchool,
  onEnterDemo,
  onLogout,
}: SchoolOnboardingProps) {
  // Operator form state
  const [schoolName, setSchoolName] = useState('');
  const [npsn, setNpsn] = useState('');
  const [jenjang, setJenjang] = useState<Jenjang>('SD');
  const [semester, setSemester] = useState<Semester>('Ganjil');
  const [tahunAjaran, setTahunAjaran] = useState('2026/2027');
  const [kepalaSekolah, setKepalaSekolah] = useState('');
  const [nipKepalaSekolah, setNipKepalaSekolah] = useState('');
  const [createJoinCode, setCreateJoinCode] = useState('SEKOLAH-2026');
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // Teacher join form state
  const [joinSchoolId, setJoinSchoolId] = useState(initialSchoolId);
  const [joinCode, setJoinCode] = useState(initialJoinCode);
  const [teacherNip, setTeacherNip] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  async function handleCreateSubmit(e: FormEvent) {
    e.preventDefault();
    const validationErr = validateSchoolInput({
      name: schoolName,
      npsn,
      jenjang,
      semester,
      tahunAjaran,
      joinCode: createJoinCode,
    });
    if (validationErr) {
      setCreateError(validationErr);
      return;
    }
    setCreateError(null);
    setCreating(true);
    try {
      await onCreateSchool({
        schoolName,
        npsn,
        jenjang,
        semester,
        tahunAjaran,
        kepalaSekolah,
        nipKepalaSekolah,
        joinCode: createJoinCode,
      });
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Gagal membuat ruang sekolah.');
    } finally {
      setCreating(false);
    }
  }

  async function handleJoinSubmit(e: FormEvent) {
    e.preventDefault();
    if (!joinSchoolId.trim() || !joinCode.trim()) {
      setJoinError('ID Sekolah dan Kode Gabung wajib diisi.');
      return;
    }
    setJoinError(null);
    setJoining(true);
    try {
      await onJoinSchool({
        schoolId: joinSchoolId.trim(),
        joinCode: joinCode.trim(),
        nip: teacherNip.trim(),
      });
    } catch {
      setJoinError('ID Sekolah atau Kode Gabung tidak cocok. Pastikan tautan atau kode dari Operator sekolah sudah benar.');
    } finally {
      setJoining(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200 px-6 h-16 flex items-center justify-between gap-4">
        <span className="text-lg font-bold text-slate-900 whitespace-nowrap">RaporHub Sekolah</span>
        <div className="flex items-center gap-4 text-sm">
          <span className="text-slate-600 hidden sm:inline">
            {userName} · {userEmail}
          </span>
          <button
            type="button"
            onClick={onEnterDemo}
            className="px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 transition-colors whitespace-nowrap"
          >
            Buka Simulasi Demo
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Keluar</span>
          </button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-12">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-bold text-slate-900">Pilih Peran Anda di Sekolah</h1>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            Jika Anda adalah Operator yang memegang aplikasi e-Rapor lokal, buat ruang sekolah baru untuk mendapatkan ID &amp; Kode Gabung. Jika Anda adalah Guru, masukkan ID &amp; Kode Sekolah yang dibagikan Operator.
          </p>
        </div>

        <div className="mt-8 grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Operator: Buat Sekolah */}
          <form onSubmit={handleCreateSubmit} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
              <Building2 className="w-5 h-5 text-teal-700" aria-hidden="true" />
              <div>
                <h2 className="text-base font-semibold text-slate-900">Buat Ruang Sekolah Baru</h2>
                <p className="text-xs text-slate-500">Khusus Operator / Admin e-Rapor Sekolah</p>
              </div>
            </div>

            {createError && (
              <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {createError}
              </div>
            )}

            <div>
              <label htmlFor="create-school-name" className="block text-xs font-medium text-slate-700 mb-1">
                Nama Sekolah
              </label>
              <input
                id="create-school-name"
                type="text"
                required
                placeholder="Contoh: UPT SD Negeri Bentenna"
                value={schoolName}
                onChange={(e) => setSchoolName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="create-npsn" className="block text-xs font-medium text-slate-700 mb-1">
                  NPSN
                </label>
                <input
                  id="create-npsn"
                  type="text"
                  placeholder="40307128"
                  value={npsn}
                  onChange={(e) => setNpsn(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div>
                <label htmlFor="create-jenjang" className="block text-xs font-medium text-slate-700 mb-1">
                  Jenjang
                </label>
                <select
                  id="create-jenjang"
                  value={jenjang}
                  onChange={(e) => setJenjang(e.target.value as Jenjang)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  <option value="SD">SD / MI</option>
                  <option value="SMP">SMP / MTs</option>
                  <option value="SMA">SMA / MA</option>
                  <option value="SMK">SMK</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="create-semester" className="block text-xs font-medium text-slate-700 mb-1">
                  Semester
                </label>
                <select
                  id="create-semester"
                  value={semester}
                  onChange={(e) => setSemester(e.target.value as Semester)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  <option value="Ganjil">Ganjil</option>
                  <option value="Genap">Genap</option>
                </select>
              </div>
              <div>
                <label htmlFor="create-tahun" className="block text-xs font-medium text-slate-700 mb-1">
                  Tahun Ajaran
                </label>
                <input
                  id="create-tahun"
                  type="text"
                  required
                  value={tahunAjaran}
                  onChange={(e) => setTahunAjaran(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="create-kepsek" className="block text-xs font-medium text-slate-700 mb-1">
                  Kepala Sekolah
                </label>
                <input
                  id="create-kepsek"
                  type="text"
                  placeholder="Nama & gelar"
                  value={kepalaSekolah}
                  onChange={(e) => setKepalaSekolah(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div>
                <label htmlFor="create-joincode" className="block text-xs font-medium text-slate-700 mb-1">
                  Kode Gabung Guru
                </label>
                <input
                  id="create-joincode"
                  type="text"
                  required
                  value={createJoinCode}
                  onChange={(e) => setCreateJoinCode(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={creating}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60 transition-colors"
            >
              {creating ? 'Membuat Ruang Sekolah...' : 'Buat Ruang Sekolah'}
            </button>
          </form>

          {/* Guru: Gabung Sekolah */}
          <form onSubmit={handleJoinSubmit} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
                <UserCheck className="w-5 h-5 text-teal-700" aria-hidden="true" />
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Gabung Sebagai Guru</h2>
                  <p className="text-xs text-slate-500">Masukkan ID &amp; Kode Sekolah dari Operator Anda</p>
                </div>
              </div>

              {joinError && (
                <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {joinError}
                </div>
              )}

              <div>
                <label htmlFor="join-school-id" className="block text-xs font-medium text-slate-700 mb-1">
                  ID Sekolah
                </label>
                <input
                  id="join-school-id"
                  type="text"
                  required
                  placeholder="Contoh: UPT_SD_Negeri_Benter_1a2b"
                  value={joinSchoolId}
                  onChange={(e) => setJoinSchoolId(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div>
                <label htmlFor="join-code" className="block text-xs font-medium text-slate-700 mb-1">
                  Kode Gabung Sekolah
                </label>
                <input
                  id="join-code"
                  type="text"
                  required
                  placeholder="Contoh: BENTENNA-2026"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div>
                <label htmlFor="join-nip" className="block text-xs font-medium text-slate-700 mb-1">
                  NIP / NUPTK (Opsional)
                </label>
                <input
                  id="join-nip"
                  type="text"
                  placeholder="198608172010012014"
                  value={teacherNip}
                  onChange={(e) => setTeacherNip(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={joining}
              className="w-full py-2.5 px-4 text-sm font-semibold text-slate-900 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 disabled:opacity-60 transition-colors"
            >
              {joining ? 'Memverifikasi Kode...' : 'Gabung ke Sekolah'}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
