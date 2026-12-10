export type Jenjang = 'SD' | 'SMP' | 'SMA' | 'SMK';
export type Semester = 'Ganjil' | 'Genap';
export type AssignmentStatus = 'belum' | 'proses' | 'selesai';
export type MemberRole = 'operator' | 'guru';
export type MemberStatus = 'aktif' | 'nonaktif';
export type StudentGender = 'L' | 'P';
export type NaikKelasStatus = 'Proses' | 'Naik Kelas' | 'Tinggal Kelas' | 'Lulus';

export interface School {
  id: string;
  name: string;
  npsn: string;
  jenjang: Jenjang;
  semester: Semester;
  tahunAjaran: string;
  kepalaSekolah: string;
  nipKepalaSekolah: string;
  operatorUid: string;
  operatorName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserMembership {
  schoolId: string;
  schoolName: string;
  role: MemberRole;
  joinedAt?: unknown;
}

export interface SchoolMember {
  uid: string;
  name: string;
  nip: string;
  email: string;
  role: MemberRole;
  status: MemberStatus;
  joinCode?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TeacherInvite {
  id: string;
  email: string;
  teacherName: string;
  nip: string;
  createdBy: string;
  createdAt?: unknown;
}

export interface SubjectAssignment {
  id: string;
  schoolId: string;
  className: string;
  subjectName: string;
  teacherUid: string;
  teacherName: string;
  tps: string[];
  status: AssignmentStatus;
  filledCount: number;
  totalStudents: number;
  updatedByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Student {
  id: string;
  schoolId: string;
  nis: string;
  nisn: string;
  name: string;
  className: string;
  gender: StudentGender;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GradeRecord {
  id: string;
  schoolId: string;
  assignmentId: string;
  className: string;
  subjectName: string;
  studentId: string;
  studentName: string;
  nisn: string;
  finalScore: number;
  tpScores: number[];
  achievedSummary: string;
  improvementSummary: string;
  teacherUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface HomeroomRecord {
  id: string;
  schoolId: string;
  studentId: string;
  studentName: string;
  className: string;
  sakit: number;
  izin: number;
  alpha: number;
  ekskulName: string;
  ekskulPredikat: string;
  ekskulNote: string;
  catatanWali: string;
  naikKelas: NaikKelasStatus;
  updatedByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BridgeConfig {
  localPort: number;
  appVariant: string;
  publicUrl: string;
  isActive: boolean;
  notes: string;
  updatedByUid: string;
  updatedAt?: unknown;
}

export type WorkspaceTab = 'tunnel' | 'dashboard' | 'gradebook' | 'homeroom' | 'sync' | 'settings';
