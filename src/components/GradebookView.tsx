import { useEffect, useMemo, useState } from 'react';
import { Check, Plus, Save, Trash2, Wand2 } from 'lucide-react';
import type { GradeRecord, Student, SubjectAssignment } from '../types/erapor';
import {
  BLUEPRINT_LIMITS,
  calculateFinalScore,
  clampScore,
  computeAssignmentStatus,
  generateCompetencyDescription,
} from '../utils/eraporLogic';

interface GradebookViewProps {
  assignments: SubjectAssignment[];
  selectedAssignmentId: string;
  onSelectAssignment: (id: string) => void;
  students: Student[];
  grades: GradeRecord[];
  currentUid: string;
  onSaveGrades: (params: {
    assignment: SubjectAssignment;
    updatedTps: string[];
    drafts: Record<
      string,
      {
        tpScores: number[];
        finalScore: number;
        achievedSummary: string;
        improvementSummary: string;
      }
    >;
    markCompleted: boolean;
  }) => Promise<void>;
}

interface GradeDraft {
  tpScores: number[];
  finalScore: number;
  achievedSummary: string;
  improvementSummary: string;
}

export function GradebookView({
  assignments,
  selectedAssignmentId,
  onSelectAssignment,
  students,
  grades,
  onSaveGrades,
}: GradebookViewProps) {
  const activeAssignment = useMemo(
    () => assignments.find((a) => a.id === selectedAssignmentId) ?? assignments[0] ?? null,
    [assignments, selectedAssignmentId],
  );

  const classStudents = useMemo(() => {
    if (!activeAssignment) return [];
    return students
      .filter((s) => s.className === activeAssignment.className)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [students, activeAssignment]);

  const [tpsDraft, setTpsDraft] = useState<string[]>([]);
  const [newTpText, setNewTpText] = useState('');
  const [drafts, setDrafts] = useState<Record<string, GradeDraft>>({});
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!activeAssignment) return;
    setTpsDraft(activeAssignment.tps);

    const nextDrafts: Record<string, GradeDraft> = {};
    for (const student of classStudents) {
      const existing = grades.find(
        (g) => g.assignmentId === activeAssignment.id && g.studentId === student.id,
      );
      const tpLen = activeAssignment.tps.length;
      const paddedTpScores = Array.from({ length: tpLen }, (_, idx) => existing?.tpScores?.[idx] ?? 0);
      nextDrafts[student.id] = {
        tpScores: paddedTpScores,
        finalScore: existing?.finalScore ?? 0,
        achievedSummary: existing?.achievedSummary ?? '',
        improvementSummary: existing?.improvementSummary ?? '',
      };
    }
    setDrafts(nextDrafts);
    setSaveMessage(null);
  }, [activeAssignment, classStudents, grades]);

  const classMetrics = useMemo(() => {
    const scores = classStudents
      .map((s) => drafts[s.id]?.finalScore ?? 0)
      .filter((n) => n > 0);
    const avg =
      scores.length > 0 ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : 0;
    return {
      filled: scores.length,
      total: classStudents.length,
      avg,
    };
  }, [classStudents, drafts]);

  function handleTpScoreChange(studentId: string, tpIdx: number, rawVal: string) {
    const num = rawVal === '' ? 0 : clampScore(Number(rawVal));
    setDrafts((prev) => {
      const cur = prev[studentId] ?? {
        tpScores: Array(tpsDraft.length).fill(0),
        finalScore: 0,
        achievedSummary: '',
        improvementSummary: '',
      };
      const nextTpScores = [...cur.tpScores];
      while (nextTpScores.length < tpsDraft.length) nextTpScores.push(0);
      nextTpScores[tpIdx] = num;
      const nextFinal = calculateFinalScore(nextTpScores, cur.finalScore);
      return {
        ...prev,
        [studentId]: {
          ...cur,
          tpScores: nextTpScores,
          finalScore: nextFinal,
        },
      };
    });
  }

  function handleFinalScoreChange(studentId: string, rawVal: string) {
    const num = rawVal === '' ? 0 : clampScore(Number(rawVal));
    setDrafts((prev) => {
      const cur = prev[studentId] ?? {
        tpScores: [],
        finalScore: 0,
        achievedSummary: '',
        improvementSummary: '',
      };
      return {
        ...prev,
        [studentId]: {
          ...cur,
          finalScore: num,
        },
      };
    });
  }

  function handleDescriptionChange(
    studentId: string,
    field: 'achievedSummary' | 'improvementSummary',
    value: string,
  ) {
    setDrafts((prev) => {
      const cur = prev[studentId];
      if (!cur) return prev;
      return {
        ...prev,
        [studentId]: {
          ...cur,
          [field]: value.slice(0, BLUEPRINT_LIMITS.descriptionMax),
        },
      };
    });
  }

  function handleAddTp() {
    const trimmed = newTpText.trim().slice(0, BLUEPRINT_LIMITS.tpTextMax);
    if (!trimmed || tpsDraft.length >= BLUEPRINT_LIMITS.tpCountMax) return;
    setTpsDraft((prev) => [...prev, trimmed]);
    setDrafts((prev) => {
      const updated: Record<string, GradeDraft> = {};
      for (const [sid, d] of Object.entries(prev)) {
        updated[sid] = {
          ...d,
          tpScores: [...d.tpScores, 0],
        };
      }
      return updated;
    });
    setNewTpText('');
  }

  function handleRemoveTp(idx: number) {
    setTpsDraft((prev) => prev.filter((_, i) => i !== idx));
    setDrafts((prev) => {
      const updated: Record<string, GradeDraft> = {};
      for (const [sid, d] of Object.entries(prev)) {
        const nextTpScores = d.tpScores.filter((_, i) => i !== idx);
        updated[sid] = {
          ...d,
          tpScores: nextTpScores,
          finalScore: calculateFinalScore(nextTpScores, d.finalScore),
        };
      }
      return updated;
    });
  }

  function handleAutoGenerateDescriptions() {
    if (!activeAssignment) return;
    setDrafts((prev) => {
      const next: Record<string, GradeDraft> = { ...prev };
      for (const student of classStudents) {
        const cur = next[student.id];
        if (!cur) continue;
        const generated = generateCompetencyDescription(
          student.name,
          activeAssignment.subjectName,
          tpsDraft,
          cur.tpScores,
          cur.finalScore,
        );
        next[student.id] = {
          ...cur,
          achievedSummary: generated.achievedSummary,
          improvementSummary: generated.improvementSummary,
        };
      }
      return next;
    });
    setSaveMessage('Deskripsi capaian Kurikulum Merdeka berhasil dibuat otomatis. Jangan lupa klik Simpan Nilai.');
  }

  async function handleSave(markCompleted: boolean) {
    if (!activeAssignment) return;
    setSaving(true);
    setSaveMessage(null);
    try {
      await onSaveGrades({
        assignment: activeAssignment,
        updatedTps: tpsDraft,
        drafts,
        markCompleted,
      });
      const nextStatus = computeAssignmentStatus(classMetrics.filled, classMetrics.total, markCompleted);
      setSaveMessage(
        nextStatus === 'selesai'
          ? 'Nilai tersimpan dan mata pelajaran ditandai Selesai untuk ditarik ke e-Rapor.'
          : 'Perubahan nilai dan deskripsi berhasil disimpan.',
      );
    } catch (err) {
      setSaveMessage(err instanceof Error ? err.message : 'Gagal menyimpan nilai.');
    } finally {
      setSaving(false);
    }
  }

  if (!activeAssignment) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
        <h2 className="text-base font-semibold text-slate-900">Belum Ada Mata Pelajaran Terdaftar</h2>
        <p className="mt-1 text-sm text-slate-600">
          Tambahkan kelas dan mata pelajaran di menu Kelola Guru &amp; Sekolah terlebih dahulu.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Toolbar Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row sm:items-end gap-4 min-w-0">
          <div>
            <label htmlFor="select-assignment" className="block text-xs font-medium text-slate-500 mb-1">
              Pilih Kelas &amp; Mata Pelajaran
            </label>
            <select
              id="select-assignment"
              value={activeAssignment.id}
              onChange={(e) => onSelectAssignment(e.target.value)}
              className="px-3 py-2 text-sm font-semibold text-slate-900 border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              {assignments.map((a) => (
                <option key={a.id} value={a.id}>
                  Kelas {a.className} — {a.subjectName}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 pb-2">
            <span className="whitespace-nowrap">
              Pengampu: <strong className="text-slate-900">{activeAssignment.teacherName || '-'}</strong>
            </span>
            <span className="font-mono tabular-nums whitespace-nowrap">
              Terisi: <strong className="text-slate-900">{classMetrics.filled}/{classMetrics.total}</strong>
            </span>
            <span className="font-mono tabular-nums whitespace-nowrap">
              Rata-rata: <strong className="text-slate-900">{classMetrics.avg}</strong>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleAutoGenerateDescriptions}
            className="px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Wand2 className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
            <span>Buat Deskripsi Otomatis</span>
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave(false)}
            className="px-3.5 py-2 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 disabled:opacity-60 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{saving ? 'Menyimpan...' : 'Simpan Nilai'}</span>
          </button>

          <button
            type="button"
            disabled={saving || classStudents.length === 0}
            onClick={() => void handleSave(true)}
            className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Tandai Selesai</span>
          </button>
        </div>
      </div>

      {saveMessage && (
        <div role="status" className="px-4 py-3 rounded-lg bg-teal-50 border border-teal-200 text-xs font-medium text-teal-900">
          {saveMessage}
        </div>
      )}

      {/* Tujuan Pembelajaran (TP) Manager */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Tujuan Pembelajaran (TP)</h2>
            <p className="text-xs text-slate-500">
              Nilai akhir dihitung otomatis dari rata-rata TP dan digunakan untuk menyusun deskripsi rapor otomatis.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {tpsDraft.length}/{BLUEPRINT_LIMITS.tpCountMax} TP
          </span>
        </div>

        <div className="mt-3 space-y-2">
          {tpsDraft.map((tp, idx) => (
            <div key={`${idx}-${tp.slice(0, 12)}`} className="flex items-center gap-3 text-sm">
              <span className="w-12 text-xs font-mono font-semibold text-slate-500 shrink-0">TP {idx + 1}</span>
              <input
                type="text"
                aria-label={`Tujuan Pembelajaran ${idx + 1}`}
                value={tp}
                onChange={(e) => {
                  const val = e.target.value.slice(0, BLUEPRINT_LIMITS.tpTextMax);
                  setTpsDraft((prev) => prev.map((item, i) => (i === idx ? val : item)));
                }}
                className="flex-1 px-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
              <button
                type="button"
                onClick={() => handleRemoveTp(idx)}
                aria-label={`Hapus TP ${idx + 1}`}
                className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          ))}

          {tpsDraft.length < BLUEPRINT_LIMITS.tpCountMax && (
            <div className="flex items-center gap-3 pt-2">
              <span className="w-12 text-xs font-mono text-slate-400 shrink-0">+ Baru</span>
              <input
                type="text"
                aria-label="Tambah Tujuan Pembelajaran baru"
                placeholder="Contoh: menyelesaikan operasi hitung bilangan pecahan"
                value={newTpText}
                onChange={(e) => setNewTpText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddTp();
                  }
                }}
                className="flex-1 px-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
              <button
                type="button"
                onClick={handleAddTp}
                className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 transition-colors inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Tambah TP</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* High-Density Gradebook Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {classStudents.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-700">
              Belum ada siswa di kelas {activeAssignment.className}.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Impor daftar siswa melalui menu Sinkronisasi e-Rapor atau tambahkan siswa manual di Kelola Guru &amp; Sekolah.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-3 w-10 text-center">No</th>
                  <th className="py-3 px-3 w-28">NISN</th>
                  <th className="py-3 px-3 min-w-[180px]">Nama Peserta Didik</th>
                  {tpsDraft.map((_, idx) => (
                    <th key={idx} className="py-3 px-2 w-20 text-center font-mono">
                      TP {idx + 1}
                    </th>
                  ))}
                  <th className="py-3 px-3 w-24 text-center">Nilai Akhir</th>
                  <th className="py-3 px-3 min-w-[240px]">Capaian Kompetensi Tertinggi</th>
                  <th className="py-3 px-3 min-w-[240px]">Kompetensi Perlu Bimbingan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {classStudents.map((student, idx) => {
                  const draft = drafts[student.id] ?? {
                    tpScores: Array(tpsDraft.length).fill(0),
                    finalScore: 0,
                    achievedSummary: '',
                    improvementSummary: '',
                  };

                  return (
                    <tr key={student.id} className="hover:bg-slate-50/70 align-top">
                      <td className="py-2.5 px-3 text-center text-xs font-mono tabular-nums text-slate-500">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-xs tabular-nums text-slate-600">
                        {student.nisn || '-'}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-900">
                        {student.name}
                      </td>
                      {tpsDraft.map((_, tpIdx) => (
                        <td key={tpIdx} className="py-2 px-2">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            aria-label={`Nilai TP ${tpIdx + 1} untuk ${student.name}`}
                            value={draft.tpScores[tpIdx] || ''}
                            placeholder="0"
                            onChange={(e) => handleTpScoreChange(student.id, tpIdx, e.target.value)}
                            className="w-16 px-2 py-1 text-sm text-center font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                          />
                        </td>
                      ))}
                      <td className="py-2 px-3">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          aria-label={`Nilai akhir untuk ${student.name}`}
                          value={draft.finalScore || ''}
                          placeholder="0"
                          onChange={(e) => handleFinalScoreChange(student.id, e.target.value)}
                          className="w-20 px-2 py-1 text-sm text-center font-mono font-semibold tabular-nums border border-slate-300 bg-slate-50 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <textarea
                          rows={3}
                          aria-label={`Deskripsi capaian tertinggi untuk ${student.name}`}
                          value={draft.achievedSummary}
                          placeholder="Klik Buat Deskripsi Otomatis atau tulis manual..."
                          onChange={(e) =>
                            handleDescriptionChange(student.id, 'achievedSummary', e.target.value)
                          }
                          className="w-full px-2.5 py-1.5 text-xs leading-relaxed border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <textarea
                          rows={3}
                          aria-label={`Deskripsi perlu bimbingan untuk ${student.name}`}
                          value={draft.improvementSummary}
                          placeholder="Deskripsi penguatan..."
                          onChange={(e) =>
                            handleDescriptionChange(student.id, 'improvementSummary', e.target.value)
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
