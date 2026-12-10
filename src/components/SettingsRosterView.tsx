import { useState, type FormEvent } from 'react';
import { Check, Copy, Plus, Trash2, UserPlus } from 'lucide-react';
import type {
  Jenjang,
  School,
  SchoolMember,
  Semester,
  Student,
  StudentGender,
  SubjectAssignment,
  TeacherInvite,
} from '../types/erapor';
import { validateSchoolInput } from '../utils/eraporLogic';

interface SettingsRosterViewProps {
  school: School;
  joinCode: string;
  isOperator: boolean;
  students: Student[];
  assignments: SubjectAssignment[];
  members: SchoolMember[];
  invites: TeacherInvite[];
  onUpdateSchool: (nextSchool: School, nextJoinCode: string) => Promise<void>;
  onAddStudent: (row: {
    nis: string;
    nisn: string;
    name: string;
    className: string;
    gender: StudentGender;
  }) => Promise<void>;
  onDeleteStudent: (studentId: string) => Promise<void>;
  onAddAssignment: (input: {
    className: string;
    subjectName: string;
    teacherName: string;
    tps: string[];
  }) => Promise<void>;
  onDeleteAssignment: (assignmentId: string) => Promise<void>;
  onInviteTeacher: (input: { email: string; teacherName: string; nip: string }) => Promise<void>;
  onDeleteInvite: (inviteId: string) => Promise<void>;
}

export function SettingsRosterView({
  school,
  joinCode,
  isOperator,
  students,
  assignments,
  members,
  invites,
  onUpdateSchool,
  onAddStudent,
  onDeleteStudent,
  onAddAssignment,
  onDeleteAssignment,
  onInviteTeacher,
  onDeleteInvite,
}: SettingsRosterViewProps) {
  // School metadata state
  const [schoolName, setSchoolName] = useState(school.name);
  const [npsn, setNpsn] = useState(school.npsn);
  const [jenjang, setJenjang] = useState<Jenjang>(school.jenjang);
  const [semester, setSemester] = useState<Semester>(school.semester);
  const [tahunAjaran, setTahunAjaran] = useState(school.tahunAjaran);
  const [kepalaSekolah, setKepalaSekolah] = useState(school.kepalaSekolah);
  const [nipKepala, setNipKepala] = useState(school.nipKepalaSekolah);
  const [codeDraft, setCodeDraft] = useState(joinCode);
  const [schoolMsg, setSchoolMsg] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Add student state
  const [stuNis, setStuNis] = useState('');
  const [stuNisn, setStuNisn] = useState('');
  const [stuName, setStuName] = useState('');
  const [stuClass, setStuClass] = useState('5A');
  const [stuGender, setStuGender] = useState<StudentGender>('L');
  const [studentMsg, setStudentMsg] = useState<string | null>(null);

  // Add assignment state
  const [asgClass, setAsgClass] = useState('5A');
  const [asgSubject, setAsgSubject] = useState('');
  const [asgTeacher, setAsgTeacher] = useState('');
  const [asgTp, setAsgTp] = useState('');
  const [asgMsg, setAsgMsg] = useState<string | null>(null);

  // Invite teacher state
  const [invEmail, setInvEmail] = useState('');
  const [invName, setInvName] = useState('');
  const [invNip, setInvNip] = useState('');
  const [invMsg, setInvMsg] = useState<string | null>(null);

  async function handleSaveSchool(e: FormEvent) {
    e.preventDefault();
    const err = validateSchoolInput({
      name: schoolName,
      npsn,
      jenjang,
      semester,
      tahunAjaran,
      joinCode: codeDraft || 'SEKOLAH-2026',
    });
    if (err) {
      setSchoolMsg(err);
      return;
    }
    try {
      await onUpdateSchool(
        {
          ...school,
          name: schoolName,
          npsn,
          jenjang,
          semester,
          tahunAjaran,
          kepalaSekolah,
          nipKepalaSekolah: nipKepala,
        },
        codeDraft,
      );
      setSchoolMsg('Profil sekolah dan kode gabung berhasil diperbarui.');
    } catch (error) {
      setSchoolMsg(error instanceof Error ? error.message : 'Gagal memperbarui profil sekolah.');
    }
  }

  async function handleCopyInviteLink() {
    const baseUrl = window.location.origin;
    const shareUrl = `${baseUrl}/?school=${encodeURIComponent(school.id)}&code=${encodeURIComponent(codeDraft)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setSchoolMsg(`Bagikan tautan ini ke guru: ${shareUrl}`);
    }
  }

  async function handleAddStudentSubmit(e: FormEvent) {
    e.preventDefault();
    if (stuName.trim().length < 2 || !stuClass.trim()) {
      setStudentMsg('Nama siswa dan kelas wajib diisi.');
      return;
    }
    try {
      await onAddStudent({
        nis: stuNis,
        nisn: stuNisn,
        name: stuName,
        className: stuClass,
        gender: stuGender,
      });
      setStuNis('');
      setStuNisn('');
      setStuName('');
      setStudentMsg('Siswa baru berhasil ditambahkan.');
    } catch (error) {
      setStudentMsg(error instanceof Error ? error.message : 'Gagal menambah siswa.');
    }
  }

  async function handleAddAssignmentSubmit(e: FormEvent) {
    e.preventDefault();
    if (!asgClass.trim() || asgSubject.trim().length < 2) {
      setAsgMsg('Kelas dan nama mata pelajaran wajib diisi.');
      return;
    }
    try {
      await onAddAssignment({
        className: asgClass,
        subjectName: asgSubject,
        teacherName: asgTeacher || 'Guru Pengampu',
        tps: asgTp.trim() ? [asgTp.trim()] : [],
      });
      setAsgSubject('');
      setAsgTp('');
      setAsgMsg('Mata pelajaran & penugasan guru berhasil ditambahkan.');
    } catch (error) {
      setAsgMsg(error instanceof Error ? error.message : 'Gagal menambah mata pelajaran.');
    }
  }

  async function handleInviteSubmit(e: FormEvent) {
    e.preventDefault();
    if (!invEmail.includes('@') || invName.trim().length < 2) {
      setInvMsg('Masukkan nama lengkap dan email Google guru yang valid.');
      return;
    }
    try {
      await onInviteTeacher({
        email: invEmail,
        teacherName: invName,
        nip: invNip,
      });
      setInvEmail('');
      setInvName('');
      setInvNip('');
      setInvMsg('Daftar undangan guru tersimpan.');
    } catch (error) {
      setInvMsg(error instanceof Error ? error.message : 'Gagal menyimpan undangan.');
    }
  }

  return (
    <div className="space-y-8">
      {/* School Profile & Shareable Access Link */}
      <form onSubmit={handleSaveSchool} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Identitas Sekolah &amp; Akses Guru</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Bagikan ID Sekolah &amp; Kode Gabung agar guru dapat masuk dari laptop masing-masing di luar jaringan lokal.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void handleCopyInviteLink()}
            className="px-3.5 py-2 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedLink ? 'Tautan Akses Tersalin' : 'Salin Tautan Gabung Guru'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2">
            <label htmlFor="cfg-school-name" className="block text-xs font-medium text-slate-700 mb-1">
              Nama Sekolah
            </label>
            <input
              id="cfg-school-name"
              type="text"
              disabled={!isOperator}
              value={schoolName}
              onChange={(e) => setSchoolName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 disabled:bg-slate-50"
            />
          </div>
          <div>
            <label htmlFor="cfg-npsn" className="block text-xs font-medium text-slate-700 mb-1">
              NPSN
            </label>
            <input
              id="cfg-npsn"
              type="text"
              disabled={!isOperator}
              value={npsn}
              onChange={(e) => setNpsn(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 disabled:bg-slate-50"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div>
            <label htmlFor="cfg-jenjang" className="block text-xs font-medium text-slate-700 mb-1">
              Jenjang
            </label>
            <select
              id="cfg-jenjang"
              disabled={!isOperator}
              value={jenjang}
              onChange={(e) => setJenjang(e.target.value as Jenjang)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-50"
            >
              <option value="SD">SD</option>
              <option value="SMP">SMP</option>
              <option value="SMA">SMA</option>
              <option value="SMK">SMK</option>
            </select>
          </div>
          <div>
            <label htmlFor="cfg-semester" className="block text-xs font-medium text-slate-700 mb-1">
              Semester
            </label>
            <select
              id="cfg-semester"
              disabled={!isOperator}
              value={semester}
              onChange={(e) => setSemester(e.target.value as Semester)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-50"
            >
              <option value="Ganjil">Ganjil</option>
              <option value="Genap">Genap</option>
            </select>
          </div>
          <div>
            <label htmlFor="cfg-tahun" className="block text-xs font-medium text-slate-700 mb-1">
              Tahun Ajaran
            </label>
            <input
              id="cfg-tahun"
              type="text"
              disabled={!isOperator}
              value={tahunAjaran}
              onChange={(e) => setTahunAjaran(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg disabled:bg-slate-50"
            />
          </div>
          <div>
            <label htmlFor="cfg-joincode" className="block text-xs font-medium text-slate-700 mb-1">
              Kode Gabung Guru
            </label>
            <input
              id="cfg-joincode"
              type="text"
              disabled={!isOperator}
              value={codeDraft}
              onChange={(e) => setCodeDraft(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg disabled:bg-slate-50"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
          <div>
            <label htmlFor="cfg-kepsek" className="block text-xs font-medium text-slate-700 mb-1">
              Kepala Sekolah
            </label>
            <input
              id="cfg-kepsek"
              type="text"
              disabled={!isOperator}
              value={kepalaSekolah}
              onChange={(e) => setKepalaSekolah(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
            />
          </div>
          <div>
            <label htmlFor="cfg-nip-kepsek" className="block text-xs font-medium text-slate-700 mb-1">
              NIP Kepala Sekolah
            </label>
            <input
              id="cfg-nip-kepsek"
              type="text"
              disabled={!isOperator}
              value={nipKepala}
              onChange={(e) => setNipKepala(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg disabled:bg-slate-50"
            />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500 mb-1">ID Sekolah</div>
            <div className="px-3 py-2 text-xs font-mono bg-slate-100 border border-slate-200 rounded-lg text-slate-700 truncate">
              {school.id}
            </div>
          </div>
        </div>

        {schoolMsg && (
          <div role="status" className="p-3 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-900">
            {schoolMsg}
          </div>
        )}

        {isOperator && (
          <button
            type="submit"
            className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors"
          >
            Simpan Pengaturan Sekolah
          </button>
        )}
      </form>

      {/* Two-Column CRUD: Assignments & Students */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Class & Subject Assignments */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="pb-3 border-b border-slate-100">
            <h3 className="text-base font-semibold text-slate-900">Daftar Kelas &amp; Mata Pelajaran</h3>
            <p className="text-xs text-slate-500 mt-0.5">Tambahkan mapel yang akan diisi nilainya oleh guru</p>
          </div>

          {isOperator && (
            <form onSubmit={handleAddAssignmentSubmit} className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  aria-label="Kelas mapel baru"
                  placeholder="Kelas (5A)"
                  value={asgClass}
                  onChange={(e) => setAsgClass(e.target.value)}
                  className="px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
                <input
                  type="text"
                  aria-label="Nama mata pelajaran baru"
                  placeholder="Mata Pelajaran"
                  value={asgSubject}
                  onChange={(e) => setAsgSubject(e.target.value)}
                  className="col-span-2 px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  aria-label="Nama guru pengampu"
                  placeholder="Nama Guru Pengampu"
                  value={asgTeacher}
                  onChange={(e) => setAsgTeacher(e.target.value)}
                  className="px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
                <input
                  type="text"
                  aria-label="Tujuan Pembelajaran awal"
                  placeholder="TP awal (opsional)"
                  value={asgTp}
                  onChange={(e) => setAsgTp(e.target.value)}
                  className="px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              {asgMsg && <div className="text-xs text-teal-800">{asgMsg}</div>}
              <button
                type="submit"
                className="px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Tambah Penugasan Mapel</span>
              </button>
            </form>
          )}

          <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
            {assignments.map((a) => (
              <div key={a.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <div>
                  <span className="font-mono font-semibold text-slate-800">{a.className}</span>
                  <span className="mx-1.5 text-slate-400">·</span>
                  <span className="font-medium text-slate-900">{a.subjectName}</span>
                  <div className="text-slate-500 mt-0.5">{a.teacherName || 'Belum ditentukan'}</div>
                </div>
                {isOperator && (
                  <button
                    type="button"
                    onClick={() => void onDeleteAssignment(a.id)}
                    aria-label={`Hapus penugasan ${a.subjectName} kelas ${a.className}`}
                    className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Manual Student Roster */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="pb-3 border-b border-slate-100">
            <h3 className="text-base font-semibold text-slate-900">Daftar Siswa ({students.length})</h3>
            <p className="text-xs text-slate-500 mt-0.5">Tambah manual atau gunakan impor Excel di menu Sinkronisasi</p>
          </div>

          {isOperator && (
            <form onSubmit={handleAddStudentSubmit} className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  aria-label="Nama lengkap siswa"
                  placeholder="Nama Lengkap Siswa"
                  value={stuName}
                  onChange={(e) => setStuName(e.target.value)}
                  className="col-span-2 px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
                <input
                  type="text"
                  aria-label="Kelas siswa"
                  placeholder="Kelas (5A)"
                  value={stuClass}
                  onChange={(e) => setStuClass(e.target.value)}
                  className="px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  aria-label="NIS siswa"
                  placeholder="NIS"
                  value={stuNis}
                  onChange={(e) => setStuNis(e.target.value)}
                  className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  aria-label="NISN siswa"
                  placeholder="NISN"
                  value={stuNisn}
                  onChange={(e) => setStuNisn(e.target.value)}
                  className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                />
                <select
                  aria-label="Jenis kelamin siswa"
                  value={stuGender}
                  onChange={(e) => setStuGender(e.target.value as StudentGender)}
                  className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="L">Laki-laki (L)</option>
                  <option value="P">Perempuan (P)</option>
                </select>
              </div>
              {studentMsg && <div className="text-xs text-teal-800">{studentMsg}</div>}
              <button
                type="submit"
                className="px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors inline-flex items-center gap-1.5"
              >
                <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Tambah Siswa</span>
              </button>
            </form>
          )}

          <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
            {students.map((s) => (
              <div key={s.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                <div>
                  <span className="font-medium text-slate-900">{s.name}</span>
                  <div className="text-slate-500 font-mono mt-0.5">
                    Kelas {s.className} · NISN {s.nisn || '-'} · {s.gender}
                  </div>
                </div>
                {isOperator && (
                  <button
                    type="button"
                    onClick={() => void onDeleteStudent(s.id)}
                    aria-label={`Hapus siswa ${s.name}`}
                    className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Teacher Roster & Email Invites (Operator view) */}
      {isOperator && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="pb-3 border-b border-slate-100">
            <h3 className="text-base font-semibold text-slate-900">Guru &amp; Anggota Sekolah Terdaftar</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Catat daftar email guru untuk koordinasi atau bagikan langsung Kode Gabung di atas
            </p>
          </div>

          <form onSubmit={handleInviteSubmit} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input
              type="text"
              aria-label="Nama guru"
              placeholder="Nama Guru & Gelar"
              value={invName}
              onChange={(e) => setInvName(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            <input
              type="email"
              aria-label="Email Google guru"
              placeholder="email.guru@belajar.id"
              value={invEmail}
              onChange={(e) => setInvEmail(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              aria-label="NIP guru"
              placeholder="NIP (opsional)"
              value={invNip}
              onChange={(e) => setInvNip(e.target.value)}
              className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
            />
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap"
            >
              Catat Guru
            </button>
          </form>

          {invMsg && <div className="text-xs text-teal-800">{invMsg}</div>}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            <div>
              <h4 className="text-xs font-semibold text-slate-700 mb-2">Anggota Aktif ({members.length})</h4>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg px-3">
                {members.map((m) => (
                  <div key={m.uid} className="py-2 text-xs flex items-center justify-between">
                    <div>
                      <div className="font-medium text-slate-900">{m.name}</div>
                      <div className="text-slate-500">{m.email}</div>
                    </div>
                    <span className="font-mono text-slate-600">{m.role === 'operator' ? 'Operator' : 'Guru'}</span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h4 className="text-xs font-semibold text-slate-700 mb-2">Daftar Undangan ({invites.length})</h4>
              {invites.length === 0 ? (
                <div className="p-3 text-xs text-slate-500 border border-slate-200 rounded-lg">
                  Belum ada catatan undangan email.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg px-3">
                  {invites.map((inv) => (
                    <div key={inv.id} className="py-2 text-xs flex items-center justify-between gap-2">
                      <div>
                        <div className="font-medium text-slate-900">{inv.teacherName}</div>
                        <div className="text-slate-500">{inv.email}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onDeleteInvite(inv.id)}
                        aria-label={`Hapus undangan ${inv.teacherName}`}
                        className="p-1 text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
