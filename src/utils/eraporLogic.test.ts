import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGradeExportSheetRows,
  buildHomeroomExportSheetRows,
  buildTunnelCommand,
  calculateFinalScore,
  clampScore,
  computeAssignmentStatus,
  generateCompetencyDescription,
  parseImportedStudentRows,
  sanitizeFirestoreId,
  validateBridgeUrl,
  validateSchoolInput,
} from './eraporLogic';
import type { GradeRecord, HomeroomRecord, Student, SubjectAssignment } from '../types/erapor';

test('clampScore bounds values between 0 and 100 and rounds decimals', () => {
  assert.equal(clampScore(-12), 0);
  assert.equal(clampScore(140), 100);
  assert.equal(clampScore(84.6), 85);
  assert.equal(clampScore(Number.NaN), 0);
});

test('calculateFinalScore averages non-zero TP scores and uses fallback when empty', () => {
  assert.equal(calculateFinalScore([80, 90, 85]), 85);
  assert.equal(calculateFinalScore([0, 0, 0], 78), 78);
  assert.equal(calculateFinalScore([92, 0, 88]), 90);
});

test('generateCompetencyDescription produces Kurikulum Merdeka achieved & improvement summaries', () => {
  const result = generateCompetencyDescription(
    'Ahmad Fauzan',
    'Matematika',
    [
      'membaca bilangan cacah',
      'menyelesaikan pecahan berpenyebut berbeda',
    ],
    [92, 68],
    80,
  );
  assert.match(result.achievedSummary, /Ahmad Fauzan/);
  assert.match(result.achievedSummary, /sangat baik/i);
  assert.match(result.achievedSummary, /membaca bilangan cacah/);
  assert.match(result.improvementSummary, /bimbingan/i);
  assert.match(result.improvementSummary, /pecahan berpenyebut berbeda/);
});

test('computeAssignmentStatus transitions accurately across belum, proses, selesai', () => {
  assert.equal(computeAssignmentStatus(0, 20, false), 'belum');
  assert.equal(computeAssignmentStatus(5, 20, false), 'proses');
  assert.equal(computeAssignmentStatus(20, 20, false), 'proses');
  assert.equal(computeAssignmentStatus(20, 20, true), 'selesai');
});

test('parseImportedStudentRows handles Indonesian e-Rapor Excel headers', () => {
  const parsed = parseImportedStudentRows(
    [
      { 'Nama Peserta Didik': 'Siti Amina', NISN: '0123456789', NIPD: '1001', Rombel: '5B', JK: 'P' },
      { Nama: 'Budi Santoso', NISN: '0123456790', Kelas: '5B', 'L/P': 'L' },
      { Nama: 'A' }, // too short, skipped
    ],
    '5A',
  );
  assert.equal(parsed.length, 2);
  assert.deepEqual(parsed[0], {
    nis: '1001',
    nisn: '0123456789',
    name: 'Siti Amina',
    className: '5B',
    gender: 'P',
  });
  assert.equal(parsed[1].gender, 'L');
});

test('buildGradeExportSheetRows and buildHomeroomExportSheetRows format export sheets cleanly', () => {
  const students: Student[] = [
    { id: 's1', schoolId: 'sch1', nis: '101', nisn: '001122', name: 'Dewi', className: '5A', gender: 'P' },
  ];
  const assignment: SubjectAssignment = {
    id: 'a1',
    schoolId: 'sch1',
    className: '5A',
    subjectName: 'IPAS',
    teacherUid: 'u1',
    teacherName: 'Guru A',
    tps: ['memahami ekosistem'],
    status: 'selesai',
    filledCount: 1,
    totalStudents: 1,
    updatedByUid: 'u1',
  };
  const grades: Record<string, GradeRecord> = {
    s1: {
      id: 'a1__s1',
      schoolId: 'sch1',
      assignmentId: 'a1',
      className: '5A',
      subjectName: 'IPAS',
      studentId: 's1',
      studentName: 'Dewi',
      nisn: '001122',
      finalScore: 90,
      tpScores: [90],
      achievedSummary: 'Sangat baik dalam memahami ekosistem.',
      improvementSummary: 'Pertahankan.',
      teacherUid: 'u1',
    },
  };
  const gradeRows = buildGradeExportSheetRows(students, grades, assignment);
  assert.equal(gradeRows[0]['Nilai Akhir Rapor'], 90);
  assert.equal(gradeRows[0]['TP 1'], 90);

  const homerooms: Record<string, HomeroomRecord> = {
    s1: {
      id: 'hr_s1',
      schoolId: 'sch1',
      studentId: 's1',
      studentName: 'Dewi',
      className: '5A',
      sakit: 2,
      izin: 1,
      alpha: 0,
      ekskulName: 'Pramuka',
      ekskulPredikat: 'Baik',
      ekskulNote: 'Aktif',
      catatanWali: 'Rajin',
      naikKelas: 'Naik Kelas',
      updatedByUid: 'u1',
    },
  };
  const hrRows = buildHomeroomExportSheetRows(students, homerooms);
  assert.equal(hrRows[0].Sakit, 2);
  assert.equal(hrRows[0]['Status Kenaikan/Kelulusan'], 'Naik Kelas');
});

test('sanitizeFirestoreId, validateSchoolInput, validateBridgeUrl, and buildTunnelCommand enforce invariants', () => {
  assert.equal(sanitizeFirestoreId('Kelas 5A / Matematika!'), 'Kelas_5A_Matematika');
  assert.equal(buildTunnelCommand(5739, 'cloudflared'), 'cloudflared tunnel --url http://localhost:5739');
  assert.equal(validateBridgeUrl('ftp://bad.url') !== null, true);
  assert.equal(validateBridgeUrl('https://demo.trycloudflare.com'), null);
  assert.equal(
    validateSchoolInput({
      name: 'SDN 1 Bentenna',
      npsn: '40307128',
      jenjang: 'SD',
      semester: 'Ganjil',
      tahunAjaran: '2026/2027',
      joinCode: 'BAD CODE',
    }) !== null,
    true,
  );
  assert.equal(
    validateSchoolInput({
      name: 'SDN 1 Bentenna',
      npsn: '40307128',
      jenjang: 'SD',
      semester: 'Ganjil',
      tahunAjaran: '2026/2027',
      joinCode: 'BENTENNA-2026',
    }),
    null,
  );
});
