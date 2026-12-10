import { useEffect, useMemo, useState } from 'react';
import { Save } from 'lucide-react';
import type { HomeroomRecord, NaikKelasStatus, Student } from '../types/erapor';
import { BLUEPRINT_LIMITS, clampNonNegativeInt } from '../utils/eraporLogic';

interface HomeroomViewProps {
  students: Student[];
  homeroomRecords: HomeroomRecord[];
  onSaveHomeroom: (
    className: string,
    drafts: Record<
      string,
      {
        sakit: number;
        izin: number;
        alpha: number;
        ekskulName: string;
        ekskulPredikat: string;
        ekskulNote: string;
        catatanWali: string;
        naikKelas: NaikKelasStatus;
      }
    >,
  ) => Promise<void>;
}

interface HomeroomDraft {
  sakit: number;
  izin: number;
  alpha: number;
  ekskulName: string;
  ekskulPredikat: string;
  ekskulNote: string;
  catatanWali: string;
  naikKelas: NaikKelasStatus;
}

export function HomeroomView({
  students,
  homeroomRecords,
  onSaveHomeroom,
}: HomeroomViewProps) {
  const classes = useMemo(() => {
    const set = new Set(students.map((s) => s.className));
    return Array.from(set).sort();
  }, [students]);

  const [selectedClass, setSelectedClass] = useState<string>(classes[0] ?? '');
  const [drafts, setDrafts] = useState<Record<string, HomeroomDraft>>({});
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedClass && classes.length > 0) {
      setSelectedClass(classes[0]);
    }
  }, [classes, selectedClass]);

  const classStudents = useMemo(
    () =>
      students
        .filter((s) => s.className === selectedClass)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [students, selectedClass],
  );

  useEffect(() => {
    const next: Record<string, HomeroomDraft> = {};
    for (const student of classStudents) {
      const existing = homeroomRecords.find((r) => r.studentId === student.id);
      next[student.id] = {
        sakit: existing?.sakit ?? 0,
        izin: existing?.izin ?? 0,
        alpha: existing?.alpha ?? 0,
        ekskulName: existing?.ekskulName ?? '',
        ekskulPredikat: existing?.ekskulPredikat ?? 'Baik',
        ekskulNote: existing?.ekskulNote ?? '',
        catatanWali: existing?.catatanWali ?? '',
        naikKelas: existing?.naikKelas ?? 'Proses',
      };
    }
    setDrafts(next);
    setStatusMsg(null);
  }, [classStudents, homeroomRecords]);

  function updateField<K extends keyof HomeroomDraft>(
    studentId: string,
    field: K,
    value: HomeroomDraft[K],
  ) {
    setDrafts((prev) => {
      const cur = prev[studentId];
      if (!cur) return prev;
      return {
        ...prev,
        [studentId]: {
          ...cur,
          [field]: value,
        },
      };
    });
  }

  async function handleSave() {
    if (!selectedClass) return;
    setSaving(true);
    setStatusMsg(null);
    try {
      await onSaveHomeroom(selectedClass, drafts);
      setStatusMsg(`Data absensi, ekstrakurikuler, dan catatan wali kelas ${selectedClass} berhasil disimpan.`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Gagal menyimpan data wali kelas.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <div>
            <label htmlFor="homeroom-class" className="block text-xs font-medium text-slate-500 mb-1">
              Pilih Rombel / Kelas
            </label>
            <select
              id="homeroom-class"
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              className="px-3 py-2 text-sm font-semibold text-slate-900 border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              {classes.length === 0 ? (
                <option value="">Belum ada kelas</option>
              ) : (
                classes.map((c) => (
                  <option key={c} value={c}>
                    Kelas {c}
                  </option>
                ))
              )}
            </select>
          </div>
          <div className="text-xs text-slate-600 sm:pt-5 font-mono tabular-nums">
            Jumlah Siswa: <strong className="text-slate-900">{classStudents.length}</strong>
          </div>
        </div>

        <button
          type="button"
          disabled={saving || classStudents.length === 0}
          onClick={() => void handleSave()}
          className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Save className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{saving ? 'Menyimpan...' : 'Simpan Data Wali Kelas'}</span>
        </button>
      </div>

      {statusMsg && (
        <div role="status" className="px-4 py-3 rounded-lg bg-teal-50 border border-teal-200 text-xs font-medium text-teal-900">
          {statusMsg}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {classStudents.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-700">Belum ada siswa untuk kelas ini.</p>
            <p className="mt-1 text-xs text-slate-500">
              Impor daftar siswa terlebih dahulu agar wali kelas dapat mengisi absensi dan catatan rapor.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-3 min-w-[170px]">Nama Siswa</th>
                  <th className="py-3 px-2 w-16 text-center">Sakit</th>
                  <th className="py-3 px-2 w-16 text-center">Izin</th>
                  <th className="py-3 px-2 w-16 text-center">Alpa</th>
                  <th className="py-3 px-3 min-w-[150px]">Ekstrakurikuler</th>
                  <th className="py-3 px-2 w-32">Predikat</th>
                  <th className="py-3 px-2 w-36">Keputusan</th>
                  <th className="py-3 px-3 min-w-[240px]">Catatan Wali Kelas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {classStudents.map((student) => {
                  const d = drafts[student.id] ?? {
                    sakit: 0,
                    izin: 0,
                    alpha: 0,
                    ekskulName: '',
                    ekskulPredikat: 'Baik',
                    ekskulNote: '',
                    catatanWali: '',
                    naikKelas: 'Proses' as NaikKelasStatus,
                  };

                  return (
                    <tr key={student.id} className="hover:bg-slate-50/70 align-top">
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-900">{student.name}</div>
                        <div className="text-xs font-mono text-slate-500">{student.nisn || '-'}</div>
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="number"
                          min={0}
                          max={365}
                          aria-label={`Jumlah sakit ${student.name}`}
                          value={d.sakit}
                          onChange={(e) =>
                            updateField(student.id, 'sakit', clampNonNegativeInt(Number(e.target.value)))
                          }
                          className="w-14 px-2 py-1 text-sm text-center font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="number"
                          min={0}
                          max={365}
                          aria-label={`Jumlah izin ${student.name}`}
                          value={d.izin}
                          onChange={(e) =>
                            updateField(student.id, 'izin', clampNonNegativeInt(Number(e.target.value)))
                          }
                          className="w-14 px-2 py-1 text-sm text-center font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="number"
                          min={0}
                          max={365}
                          aria-label={`Jumlah alpa ${student.name}`}
                          value={d.alpha}
                          onChange={(e) =>
                            updateField(student.id, 'alpha', clampNonNegativeInt(Number(e.target.value)))
                          }
                          className="w-14 px-2 py-1 text-sm text-center font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="text"
                          aria-label={`Nama ekstrakurikuler ${student.name}`}
                          placeholder="Contoh: Pramuka"
                          value={d.ekskulName}
                          onChange={(e) =>
                            updateField(
                              student.id,
                              'ekskulName',
                              e.target.value.slice(0, BLUEPRINT_LIMITS.ekskulNameMax),
                            )
                          }
                          className="w-full px-2.5 py-1 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <select
                          aria-label={`Predikat ekstrakurikuler ${student.name}`}
                          value={d.ekskulPredikat}
                          onChange={(e) => updateField(student.id, 'ekskulPredikat', e.target.value)}
                          className="w-full px-2 py-1 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                        >
                          <option value="Sangat Baik">Sangat Baik</option>
                          <option value="Baik">Baik</option>
                          <option value="Cukup">Cukup</option>
                          <option value="Kurang">Kurang</option>
                        </select>
                      </td>
                      <td className="py-2 px-2">
                        <select
                          aria-label={`Keputusan kenaikan ${student.name}`}
                          value={d.naikKelas}
                          onChange={(e) =>
                            updateField(student.id, 'naikKelas', e.target.value as NaikKelasStatus)
                          }
                          className="w-full px-2 py-1 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                        >
                          <option value="Proses">Proses</option>
                          <option value="Naik Kelas">Naik Kelas</option>
                          <option value="Tinggal Kelas">Tinggal Kelas</option>
                          <option value="Lulus">Lulus</option>
                        </select>
                      </td>
                      <td className="py-2 px-3">
                        <textarea
                          rows={2}
                          aria-label={`Catatan wali kelas ${student.name}`}
                          placeholder="Tulis catatan perkembangan sikap & motivasi siswa..."
                          value={d.catatanWali}
                          onChange={(e) =>
                            updateField(
                              student.id,
                              'catatanWali',
                              e.target.value.slice(0, BLUEPRINT_LIMITS.catatanWaliMax),
                            )
                          }
                          className="w-full px-2.5 py-1.5 text-xs leading-relaxed border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                        />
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
