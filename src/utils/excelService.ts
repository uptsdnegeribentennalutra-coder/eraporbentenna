import * as XLSX from 'xlsx';
import type { GradeRecord, HomeroomRecord, School, Student, SubjectAssignment } from '../types/erapor';
import { buildGradeExportSheetRows, buildHomeroomExportSheetRows, sanitizeFirestoreId } from './eraporLogic';

export async function parseSpreadsheetFile(file: File): Promise<Record<string, unknown>[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    return [];
  }
  const worksheet = workbook.Sheets[firstSheetName];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, { defval: '' });
}

export function downloadStudentTemplateWorkbook(schoolName: string): void {
  const sampleRows = [
    {
      NIPD: '2201',
      NISN: '0134829101',
      'Nama Peserta Didik': 'Ahmad Fauzan',
      Rombel: '5A',
      JK: 'L',
    },
    {
      NIPD: '2202',
      NISN: '0134829102',
      'Nama Peserta Didik': 'Aisyah Putri Ramadhani',
      Rombel: '5A',
      JK: 'P',
    },
  ];
  const guideRows = [
    {
      Kolom: 'NIPD / NIS',
      Keterangan: 'Nomor Induk Siswa sekolah (opsional)',
    },
    {
      Kolom: 'NISN',
      Keterangan: 'Nomor Induk Siswa Nasional (disarankan diisi sesuai Dapodik/e-Rapor)',
    },
    {
      Kolom: 'Nama Peserta Didik',
      Keterangan: 'Nama lengkap siswa (wajib diisi)',
    },
    {
      Kolom: 'Rombel / Kelas',
      Keterangan: 'Nama kelas/rombel, misalnya 5A, 5B, 7A, X-1',
    },
    {
      Kolom: 'JK / L/P',
      Keterangan: 'L untuk Laki-laki, P untuk Perempuan',
    },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sampleRows), 'Data_Siswa');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(guideRows), 'Petunjuk');
  const safeName = sanitizeFirestoreId(schoolName || 'Sekolah', 30);
  XLSX.writeFile(wb, `Template_Import_Siswa_${safeName}.xlsx`);
}

export function exportAssignmentWorkbook(
  school: School,
  assignment: SubjectAssignment,
  students: Student[],
  grades: GradeRecord[],
): void {
  const classStudents = students.filter((s) => s.className === assignment.className);
  const gradesByStudent: Record<string, GradeRecord> = {};
  for (const g of grades) {
    if (g.assignmentId === assignment.id) {
      gradesByStudent[g.studentId] = g;
    }
  }

  const rows = buildGradeExportSheetRows(classStudents, gradesByStudent, assignment);
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Nilai_eRapor');

  const metaRows = [
    { Field: 'Sekolah', Value: school.name },
    { Field: 'NPSN', Value: school.npsn },
    { Field: 'Semester / Tahun Ajaran', Value: `${school.semester} ${school.tahunAjaran}` },
    { Field: 'Kelas', Value: assignment.className },
    { Field: 'Mata Pelajaran', Value: assignment.subjectName },
    { Field: 'Guru Pengampu', Value: assignment.teacherName },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(metaRows), 'Info_Mapel');

  const safeClass = sanitizeFirestoreId(assignment.className, 16);
  const safeSubj = sanitizeFirestoreId(assignment.subjectName, 24);
  XLSX.writeFile(wb, `eRapor_${safeClass}_${safeSubj}.xlsx`);
}

export function exportFullSchoolWorkbook(
  school: School,
  assignments: SubjectAssignment[],
  students: Student[],
  grades: GradeRecord[],
  homeroomRecords: HomeroomRecord[],
): void {
  const wb = XLSX.utils.book_new();

  const summaryRows = assignments.map((a, idx) => ({
    No: idx + 1,
    Kelas: a.className,
    'Mata Pelajaran': a.subjectName,
    'Guru Pengampu': a.teacherName || '-',
    'Siswa Dinilai': a.filledCount,
    'Total Siswa': a.totalStudents,
    Status: a.status === 'selesai' ? 'Selesai' : a.status === 'proses' ? 'Dalam Proses' : 'Belum Diisi',
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'Rekap_Progres');

  const allGradeRows: Array<Record<string, string | number>> = [];
  for (const assignment of assignments) {
    const classStudents = students.filter((s) => s.className === assignment.className);
    const gradeMap: Record<string, GradeRecord> = {};
    for (const g of grades) {
      if (g.assignmentId === assignment.id) {
        gradeMap[g.studentId] = g;
      }
    }
    allGradeRows.push(...buildGradeExportSheetRows(classStudents, gradeMap, assignment));
  }
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(allGradeRows.length > 0 ? allGradeRows : [{ Info: 'Belum ada data nilai' }]),
    'Semua_Nilai_Mapel',
  );

  const hrMap: Record<string, HomeroomRecord> = {};
  for (const hr of homeroomRecords) {
    hrMap[hr.studentId] = hr;
  }
  const hrRows = buildHomeroomExportSheetRows(students, hrMap);
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(hrRows.length > 0 ? hrRows : [{ Info: 'Belum ada data wali kelas' }]),
    'Absensi_Wali_Kelas',
  );

  const safeSchool = sanitizeFirestoreId(school.name, 28);
  XLSX.writeFile(wb, `Rekap_Lengkap_eRapor_${safeSchool}.xlsx`);
}
