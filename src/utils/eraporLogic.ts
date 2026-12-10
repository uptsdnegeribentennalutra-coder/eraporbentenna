import type {
  AssignmentStatus,
  GradeRecord,
  HomeroomRecord,
  Jenjang,
  Semester,
  Student,
  StudentGender,
  SubjectAssignment,
} from '../types/erapor';

export const ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;

export const BLUEPRINT_LIMITS = {
  schoolIdMax: 64,
  schoolNameMax: 140,
  npsnMax: 16,
  tahunAjaranMax: 20,
  personNameMax: 120,
  nipMax: 32,
  joinCodeMin: 4,
  joinCodeMax: 32,
  classNameMax: 40,
  subjectNameMax: 100,
  tpTextMax: 200,
  tpCountMax: 12,
  descriptionMax: 1000,
  ekskulNameMax: 120,
  ekskulNoteMax: 400,
  catatanWaliMax: 800,
  publicUrlMax: 300,
  bridgeNotesMax: 500,
} as const;

export const ERAPOR_PORT_PRESETS: Array<{
  variant: string;
  defaultPort: number;
  description: string;
}> = [
  {
    variant: 'e-Rapor SD (Kemendikbudristek)',
    defaultPort: 5739,
    description: 'Aplikasi e-Rapor SD Kurikulum Merdeka / K13 lokal',
  },
  {
    variant: 'e-Rapor SMP (Kemendikbudristek)',
    defaultPort: 8154,
    description: 'Aplikasi e-Rapor SMP Kurikulum Merdeka lokal',
  },
  {
    variant: 'e-Rapor SMA (Kemendikbudristek)',
    defaultPort: 8080,
    description: 'Aplikasi e-Rapor SMA lokal berbasis web server',
  },
  {
    variant: 'e-Rapor SMK (Direktorat SMK)',
    defaultPort: 8154,
    description: 'Aplikasi e-Rapor SMK lokal',
  },
  {
    variant: 'Port Kustom (XAMPP / Laragon / Lainnya)',
    defaultPort: 80,
    description: 'Server lokal pada port HTTP kustom',
  },
];

export function sanitizeFirestoreId(raw: string, maxLen = 96): string {
  const cleaned = raw
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^a-zA-Z0-9_\-]/g, '')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : `id_${Date.now()}`;
}

export function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function clampNonNegativeInt(value: number, max = 365): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(max, Math.round(value)));
}

export function calculateFinalScore(tpScores: number[], fallbackScore = 0): number {
  const validScores = tpScores.filter((n) => Number.isFinite(n) && n > 0);
  if (validScores.length === 0) {
    return clampScore(fallbackScore);
  }
  const sum = validScores.reduce((acc, cur) => acc + clampScore(cur), 0);
  return clampScore(sum / validScores.length);
}

export function generateCompetencyDescription(
  studentName: string,
  subjectName: string,
  tps: string[],
  tpScores: number[],
  finalScore: number,
): { achievedSummary: string; improvementSummary: string } {
  const cleanName = studentName.trim() || 'Peserta didik';
  const cleanSubject = subjectName.trim() || 'mata pelajaran ini';

  const paired = tps
    .map((tp, idx) => ({
      tp: tp.trim(),
      score: clampScore(tpScores[idx] ?? 0),
    }))
    .filter((item) => item.tp.length > 0 && item.score > 0);

  if (paired.length === 0) {
    if (finalScore >= 85) {
      return {
        achievedSummary: `Ananda ${cleanName} menunjukkan penguasaan yang sangat baik dalam seluruh capaian pembelajaran ${cleanSubject}.`,
        improvementSummary: `Pertahankan ketekunan belajar dan terus kembangkan pemahaman materi ${cleanSubject} ke tingkat yang lebih mendalam.`,
      };
    }
    if (finalScore >= 70) {
      return {
        achievedSummary: `Ananda ${cleanName} menunjukkan penguasaan yang baik dalam kompetensi dasar ${cleanSubject}.`,
        improvementSummary: `Perlu latihan mandiri secara berkala agar penguasaan konsep ${cleanSubject} semakin konsisten.`,
      };
    }
    return {
      achievedSummary: `Ananda ${cleanName} mulai memahami sebagian kompetensi dasar pada mata pelajaran ${cleanSubject}.`,
      improvementSummary: `Perlu bimbingan dan pendampingan lebih lanjut dalam memahami konsep inti ${cleanSubject}.`,
    };
  }

  const sorted = [...paired].sort((a, b) => b.score - a.score);
  const highest = sorted[0];
  const lowest = sorted[sorted.length - 1];

  const highLevel =
    highest.score >= 88
      ? 'penguasaan yang sangat baik'
      : highest.score >= 75
        ? 'penguasaan yang baik'
        : 'pemahaman dasar yang cukup';

  const achievedSummary = `Ananda ${cleanName} menunjukkan ${highLevel} dalam ${highest.tp.replace(/\.$/, '')}.`.slice(
    0,
    BLUEPRINT_LIMITS.descriptionMax,
  );

  let improvementSummary: string;
  if (sorted.length === 1 || highest.tp === lowest.tp || lowest.score >= 85) {
    improvementSummary = `Pertahankan capaian positif dalam ${lowest.tp.replace(/\.$/, '')} dan tingkatkan eksplorasi materi lanjutan.`.slice(
      0,
      BLUEPRINT_LIMITS.descriptionMax,
    );
  } else if (lowest.score < 72) {
    improvementSummary = `Perlu bimbingan dan pendampingan lebih lanjut dalam ${lowest.tp.replace(/\.$/, '')}.`.slice(
      0,
      BLUEPRINT_LIMITS.descriptionMax,
    );
  } else {
    improvementSummary = `Perlu penguatan dan latihan tambahan dalam ${lowest.tp.replace(/\.$/, '')} agar hasil lebih optimal.`.slice(
      0,
      BLUEPRINT_LIMITS.descriptionMax,
    );
  }

  return { achievedSummary, improvementSummary };
}

export function computeAssignmentStatus(
  filledCount: number,
  totalStudents: number,
  isMarkedCompleted = false,
): AssignmentStatus {
  if (totalStudents > 0 && filledCount >= totalStudents && isMarkedCompleted) {
    return 'selesai';
  }
  if (filledCount > 0) {
    return isMarkedCompleted && totalStudents > 0 && filledCount >= totalStudents ? 'selesai' : 'proses';
  }
  return 'belum';
}

function pickColumnValue(row: Record<string, unknown>, candidates: string[]): string {
  const entries = Object.entries(row);
  for (const candidate of candidates) {
    const target = candidate.toLowerCase();
    for (const [key, value] of entries) {
      if (key.trim().toLowerCase() === target && value !== undefined && value !== null) {
        return String(value).trim();
      }
    }
  }
  for (const candidate of candidates) {
    const target = candidate.toLowerCase();
    for (const [key, value] of entries) {
      if (key.trim().toLowerCase().includes(target) && value !== undefined && value !== null) {
        return String(value).trim();
      }
    }
  }
  return '';
}

export function parseImportedStudentRows(
  rows: Record<string, unknown>[],
  defaultClass = '5A',
): Array<{ nis: string; nisn: string; name: string; className: string; gender: StudentGender }> {
  const results: Array<{ nis: string; nisn: string; name: string; className: string; gender: StudentGender }> = [];

  for (const row of rows) {
    const name = pickColumnValue(row, [
      'nama peserta didik',
      'nama siswa',
      'nama lengkap',
      'nama',
      'name',
      'student_name',
    ]).slice(0, BLUEPRINT_LIMITS.personNameMax);

    if (name.length < 2) continue;

    const nisn = pickColumnValue(row, ['nisn']).slice(0, BLUEPRINT_LIMITS.nipMax);
    const nis = pickColumnValue(row, ['nis', 'nipd', 'no induk']).slice(0, BLUEPRINT_LIMITS.nipMax);
    const rawClass = pickColumnValue(row, ['rombel', 'kelas', 'tingkat/kelas', 'class', 'classname']) || defaultClass;
    const className = rawClass.slice(0, BLUEPRINT_LIMITS.classNameMax);

    const rawGender = pickColumnValue(row, ['jk', 'l/p', 'jenis kelamin', 'gender', 'kelamin']).toUpperCase();
    const gender: StudentGender =
      rawGender.startsWith('P') || rawGender.includes('PEREMPUAN') || rawGender === 'W' || rawGender === 'F'
        ? 'P'
        : 'L';

    results.push({ nis, nisn, name, className, gender });
  }

  return results;
}

export function buildGradeExportSheetRows(
  students: Student[],
  gradesByStudentId: Record<string, GradeRecord>,
  assignment: SubjectAssignment,
): Array<Record<string, string | number>> {
  return students.map((student, index) => {
    const grade = gradesByStudentId[student.id];
    const row: Record<string, string | number> = {
      No: index + 1,
      NIS: student.nis || '-',
      NISN: student.nisn || '-',
      'Nama Peserta Didik': student.name,
      Kelas: student.className,
      'Mata Pelajaran': assignment.subjectName,
    };

    assignment.tps.forEach((_, tpIdx) => {
      row[`TP ${tpIdx + 1}`] = grade?.tpScores?.[tpIdx] ?? 0;
    });

    row['Nilai Akhir Rapor'] = grade?.finalScore ?? 0;
    row['Deskripsi Capaian Tertinggi'] = grade?.achievedSummary ?? '';
    row['Deskripsi Perlu Bimbingan'] = grade?.improvementSummary ?? '';
    return row;
  });
}

export function buildHomeroomExportSheetRows(
  students: Student[],
  homeroomByStudentId: Record<string, HomeroomRecord>,
): Array<Record<string, string | number>> {
  return students.map((student, index) => {
    const hr = homeroomByStudentId[student.id];
    return {
      No: index + 1,
      NIS: student.nis || '-',
      NISN: student.nisn || '-',
      'Nama Peserta Didik': student.name,
      Kelas: student.className,
      Sakit: hr?.sakit ?? 0,
      Izin: hr?.izin ?? 0,
      'Tanpa Keterangan (Alpa)': hr?.alpha ?? 0,
      Ekstrakurikuler: hr?.ekskulName ?? '',
      'Predikat Ekskul': hr?.ekskulPredikat ?? '',
      'Keterangan Ekskul': hr?.ekskulNote ?? '',
      'Catatan Wali Kelas': hr?.catatanWali ?? '',
      'Status Kenaikan/Kelulusan': hr?.naikKelas ?? 'Proses',
    };
  });
}

export function buildTunnelCommand(port: number, provider: 'cloudflared' | 'ngrok'): string {
  const safePort = Math.max(1, Math.min(65535, Math.round(port || 5739)));
  if (provider === 'ngrok') {
    return `ngrok http ${safePort}`;
  }
  return `cloudflared tunnel --url http://localhost:${safePort}`;
}

export function validateSchoolInput(input: {
  name: string;
  npsn: string;
  jenjang: Jenjang;
  semester: Semester;
  tahunAjaran: string;
  joinCode: string;
}): string | null {
  if (input.name.trim().length < 2 || input.name.trim().length > BLUEPRINT_LIMITS.schoolNameMax) {
    return 'Nama sekolah harus diisi (2–140 karakter).';
  }
  if (input.npsn.trim().length > BLUEPRINT_LIMITS.npsnMax) {
    return 'NPSN maksimal 16 karakter.';
  }
  if (input.tahunAjaran.trim().length < 4 || input.tahunAjaran.trim().length > BLUEPRINT_LIMITS.tahunAjaranMax) {
    return 'Tahun ajaran tidak valid (contoh: 2026/2027).';
  }
  if (
    input.joinCode.trim().length < BLUEPRINT_LIMITS.joinCodeMin ||
    input.joinCode.trim().length > BLUEPRINT_LIMITS.joinCodeMax ||
    !ID_PATTERN.test(input.joinCode.trim())
  ) {
    return 'Kode gabung sekolah harus 4–32 karakter (huruf, angka, tanda - atau _ tanpa spasi).';
  }
  return null;
}

export function validateBridgeUrl(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.length > BLUEPRINT_LIMITS.publicUrlMax) {
    return 'URL tunnel maksimal 300 karakter.';
  }
  if (!trimmed.startsWith('https://') && !trimmed.startsWith('http://')) {
    return 'URL tunnel harus diawali dengan https:// atau http://';
  }
  return null;
}
