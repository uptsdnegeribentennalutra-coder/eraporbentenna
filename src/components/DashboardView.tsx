import { useMemo, useState } from 'react';
import { ArrowUpRight, CheckCircle2, Clock3, CircleAlert, Search } from 'lucide-react';
import type { AssignmentStatus, GradeRecord, School, SchoolMember, Student, SubjectAssignment } from '../types/erapor';

interface DashboardViewProps {
  school: School;
  students: Student[];
  assignments: SubjectAssignment[];
  grades: GradeRecord[];
  members: SchoolMember[];
  onOpenAssignment: (assignmentId: string) => void;
  onGoToSettings: () => void;
}

export function DashboardView({
  school,
  students,
  assignments,
  grades,
  members,
  onOpenAssignment,
  onGoToSettings,
}: DashboardViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | AssignmentStatus>('all');

  const stats = useMemo(() => {
    const totalStudents = students.length;
    const completedAssignments = assignments.filter((a) => a.status === 'selesai').length;
    const totalAssignments = assignments.length;
    const filledGradesCount = grades.filter((g) => g.finalScore > 0).length;
    const uniqueTeacherCount = new Set([
      ...members.map((m) => m.name),
      ...assignments.map((a) => a.teacherName).filter(Boolean),
    ]).size;

    return {
      totalStudents,
      completedAssignments,
      totalAssignments,
      filledGradesCount,
      uniqueTeacherCount,
    };
  }, [students, assignments, grades, members]);

  const filteredAssignments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return assignments.filter((a) => {
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (!q) return true;
      return (
        a.className.toLowerCase().includes(q) ||
        a.subjectName.toLowerCase().includes(q) ||
        a.teacherName.toLowerCase().includes(q)
      );
    });
  }, [assignments, searchQuery, statusFilter]);

  function renderStatusLabel(status: AssignmentStatus) {
    if (status === 'selesai') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Selesai</span>
        </span>
      );
    }
    if (status === 'proses') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
          <Clock3 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Proses</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
        <CircleAlert className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Belum Diisi</span>
      </span>
    );
  }

  return (
    <div className="space-y-6">
      {/* School Identity Strip */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{school.name}</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Jenjang {school.jenjang} · NPSN {school.npsn || '-'} · Semester {school.semester} {school.tahunAjaran}
          </p>
        </div>
        <button
          type="button"
          onClick={onGoToSettings}
          className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
        >
          Kelola Penugasan &amp; Kode Sekolah
        </button>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Total Peserta Didik</div>
          <div className="mt-2 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {stats.totalStudents}
          </div>
          <div className="mt-1 text-xs text-slate-500">Terdaftar di semua kelas</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Mapel Selesai</div>
          <div className="mt-2 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {stats.completedAssignments} / {stats.totalAssignments}
          </div>
          <div className="mt-1 text-xs text-slate-500">Siap tarik ke e-Rapor lokal</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Nilai Siswa Terisi</div>
          <div className="mt-2 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {stats.filledGradesCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">Rekaman nilai tervalidasi</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Guru Kolaborator</div>
          <div className="mt-2 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {stats.uniqueTeacherCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">Pengampu mapel &amp; wali kelas</div>
        </div>
      </div>

      {/* Progress Table Section */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Progres Pengisian Nilai Guru</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Pantau status pengerjaan tiap kelas dan mata pelajaran secara langsung
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="search"
                aria-label="Cari kelas, mapel, atau guru"
                placeholder="Cari kelas, mapel, guru..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg w-full sm:w-56 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg" role="group" aria-label="Filter status pengisian">
              {(
                [
                  { id: 'all', label: 'Semua' },
                  { id: 'selesai', label: 'Selesai' },
                  { id: 'proses', label: 'Proses' },
                  { id: 'belum', label: 'Belum' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    statusFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredAssignments.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-700">
              {assignments.length === 0
                ? 'Belum ada penugasan kelas dan mata pelajaran.'
                : 'Tidak ada kelas atau mata pelajaran yang sesuai dengan filter.'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {assignments.length === 0
                ? 'Tambahkan daftar kelas dan mapel melalui menu Kelola Guru & Sekolah agar guru dapat mulai mengisi nilai.'
                : 'Ubah kata kunci pencarian atau pilih tab filter Semua.'}
            </p>
            {assignments.length === 0 && (
              <button
                type="button"
                onClick={onGoToSettings}
                className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors"
              >
                Tambah Kelas &amp; Mapel Pertama
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Kelas</th>
                  <th className="py-3 px-4">Mata Pelajaran</th>
                  <th className="py-3 px-4">Guru Pengampu</th>
                  <th className="py-3 px-4">Progres Siswa</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredAssignments.map((item) => {
                  const classStudentCount = students.filter((s) => s.className === item.className).length || item.totalStudents;
                  const pct = classStudentCount > 0 ? Math.min(100, Math.round((item.filledCount / classStudentCount) * 100)) : 0;

                  return (
                    <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-800 whitespace-nowrap">
                        {item.className}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900">
                        {item.subjectName}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {item.teacherName || 'Belum ditentukan'}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3 min-w-[140px]">
                          <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                item.status === 'selesai' ? 'bg-emerald-600' : 'bg-teal-600'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-xs font-mono tabular-nums text-slate-600 whitespace-nowrap">
                            {item.filledCount}/{classStudentCount}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">{renderStatusLabel(item.status)}</td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onOpenAssignment(item.id)}
                          aria-label={`Isi nilai ${item.subjectName} kelas ${item.className}`}
                          className="px-3 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <span>Isi Nilai</span>
                          <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
