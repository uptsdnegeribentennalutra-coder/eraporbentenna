import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../firebase';
import type {
  BridgeConfig,
  GradeRecord,
  HomeroomRecord,
  Jenjang,
  MemberRole,
  School,
  SchoolMember,
  Semester,
  Student,
  StudentGender,
  SubjectAssignment,
  TeacherInvite,
  UserMembership,
} from '../types/erapor';
import { BLUEPRINT_LIMITS, clampNonNegativeInt, clampScore, sanitizeFirestoreId } from '../utils/eraporLogic';

export async function fetchUserMemberships(uid: string): Promise<UserMembership[]> {
  const path = `users/${uid}/memberships`;
  try {
    const snap = await getDocs(query(collection(db, path), limit(25)));
    return snap.docs.map((d) => d.data() as UserMembership);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createSchoolWorkspace(params: {
  uid: string;
  userName: string;
  userEmail: string;
  schoolName: string;
  npsn: string;
  jenjang: Jenjang;
  semester: Semester;
  tahunAjaran: string;
  kepalaSekolah: string;
  nipKepalaSekolah: string;
  joinCode: string;
}): Promise<string> {
  const schoolId = sanitizeFirestoreId(`${params.schoolName}_${Date.now().toString(36)}`, BLUEPRINT_LIMITS.schoolIdMax);
  const path = `schools/${schoolId}`;
  try {
    const batch = writeBatch(db);
    const now = serverTimestamp();

    batch.set(doc(db, 'schools', schoolId), {
      id: schoolId,
      name: params.schoolName.trim().slice(0, BLUEPRINT_LIMITS.schoolNameMax),
      npsn: params.npsn.trim().slice(0, BLUEPRINT_LIMITS.npsnMax),
      jenjang: params.jenjang,
      semester: params.semester,
      tahunAjaran: params.tahunAjaran.trim().slice(0, BLUEPRINT_LIMITS.tahunAjaranMax),
      kepalaSekolah: params.kepalaSekolah.trim().slice(0, BLUEPRINT_LIMITS.personNameMax),
      nipKepalaSekolah: params.nipKepalaSekolah.trim().slice(0, BLUEPRINT_LIMITS.nipMax),
      operatorUid: params.uid,
      operatorName: (params.userName || params.userEmail).trim().slice(0, BLUEPRINT_LIMITS.personNameMax),
      createdAt: now,
      updatedAt: now,
    });

    batch.set(doc(db, 'schools', schoolId, 'settings', 'access'), {
      joinCode: params.joinCode.trim().slice(0, BLUEPRINT_LIMITS.joinCodeMax),
      updatedAt: now,
    });

    batch.set(doc(db, 'schools', schoolId, 'members', params.uid), {
      uid: params.uid,
      name: (params.userName || 'Operator Sekolah').trim().slice(0, BLUEPRINT_LIMITS.personNameMax),
      nip: '',
      email: params.userEmail.trim().slice(0, 160),
      role: 'operator',
      status: 'aktif',
      createdAt: now,
      updatedAt: now,
    });

    batch.set(doc(db, 'users', params.uid, 'memberships', schoolId), {
      schoolId,
      schoolName: params.schoolName.trim().slice(0, BLUEPRINT_LIMITS.schoolNameMax),
      role: 'operator',
      joinedAt: now,
    });

    await batch.commit();
    return schoolId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function joinSchoolWithCode(params: {
  uid: string;
  userName: string;
  userEmail: string;
  schoolId: string;
  joinCode: string;
  nip?: string;
}): Promise<void> {
  const cleanSchoolId = sanitizeFirestoreId(params.schoolId, BLUEPRINT_LIMITS.schoolIdMax);
  const path = `schools/${cleanSchoolId}/members/${params.uid}`;
  try {
    const batch = writeBatch(db);
    const now = serverTimestamp();

    batch.set(doc(db, 'schools', cleanSchoolId, 'members', params.uid), {
      uid: params.uid,
      name: (params.userName || params.userEmail).trim().slice(0, BLUEPRINT_LIMITS.personNameMax),
      nip: (params.nip || '').trim().slice(0, BLUEPRINT_LIMITS.nipMax),
      email: params.userEmail.trim().slice(0, 160),
      role: 'guru',
      status: 'aktif',
      joinCode: params.joinCode.trim().slice(0, BLUEPRINT_LIMITS.joinCodeMax),
      createdAt: now,
      updatedAt: now,
    });

    batch.set(doc(db, 'users', params.uid, 'memberships', cleanSchoolId), {
      schoolId: cleanSchoolId,
      schoolName: cleanSchoolId,
      role: 'guru',
      joinedAt: now,
    });

    await batch.commit();

    // Refresh membership schoolName from actual school doc after joining
    const schoolSnap = await getDoc(doc(db, 'schools', cleanSchoolId));
    if (schoolSnap.exists()) {
      const sData = schoolSnap.data() as School;
      await setDoc(
        doc(db, 'users', params.uid, 'memberships', cleanSchoolId),
        {
          schoolId: cleanSchoolId,
          schoolName: sData.name,
          role: 'guru',
          joinedAt: serverTimestamp(),
        },
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchSchoolOverview(schoolId: string, uid: string): Promise<{
  school: School | null;
  myMember: SchoolMember | null;
  joinCode: string | null;
  bridge: BridgeConfig | null;
}> {
  const schoolPath = `schools/${schoolId}`;
  try {
    const [schoolSnap, memberSnap, bridgeSnap] = await Promise.all([
      getDoc(doc(db, 'schools', schoolId)),
      getDoc(doc(db, 'schools', schoolId, 'members', uid)),
      getDoc(doc(db, 'schools', schoolId, 'bridge', 'tunnel')),
    ]);

    const school = schoolSnap.exists() ? (schoolSnap.data() as School) : null;
    const myMember = memberSnap.exists() ? (memberSnap.data() as SchoolMember) : null;
    const bridge = bridgeSnap.exists() ? (bridgeSnap.data() as BridgeConfig) : null;

    let joinCode: string | null = null;
    if (school && school.operatorUid === uid) {
      const accessSnap = await getDoc(doc(db, 'schools', schoolId, 'settings', 'access'));
      if (accessSnap.exists()) {
        joinCode = (accessSnap.data() as { joinCode: string }).joinCode;
      }
    }

    return { school, myMember, joinCode, bridge };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, schoolPath);
  }
}

export function subscribeSchoolCollections(
  schoolId: string,
  isOperator: boolean,
  callbacks: {
    onAssignments: (items: SubjectAssignment[]) => void;
    onStudents: (items: Student[]) => void;
    onGrades: (items: GradeRecord[]) => void;
    onHomeroom: (items: HomeroomRecord[]) => void;
    onMembers?: (items: SchoolMember[]) => void;
    onInvites?: (items: TeacherInvite[]) => void;
  },
): Unsubscribe {
  const unsubs: Unsubscribe[] = [];

  const asgPath = `schools/${schoolId}/assignments`;
  unsubs.push(
    onSnapshot(
      query(collection(db, asgPath), limit(200)),
      (snap) => callbacks.onAssignments(snap.docs.map((d) => d.data() as SubjectAssignment)),
      (err) => handleFirestoreError(err, OperationType.LIST, asgPath),
    ),
  );

  const stuPath = `schools/${schoolId}/students`;
  unsubs.push(
    onSnapshot(
      query(collection(db, stuPath), limit(400)),
      (snap) => callbacks.onStudents(snap.docs.map((d) => d.data() as Student)),
      (err) => handleFirestoreError(err, OperationType.LIST, stuPath),
    ),
  );

  const grdPath = `schools/${schoolId}/grades`;
  unsubs.push(
    onSnapshot(
      query(collection(db, grdPath), limit(800)),
      (snap) => callbacks.onGrades(snap.docs.map((d) => d.data() as GradeRecord)),
      (err) => handleFirestoreError(err, OperationType.LIST, grdPath),
    ),
  );

  const hrPath = `schools/${schoolId}/homeroom`;
  unsubs.push(
    onSnapshot(
      query(collection(db, hrPath), limit(400)),
      (snap) => callbacks.onHomeroom(snap.docs.map((d) => d.data() as HomeroomRecord)),
      (err) => handleFirestoreError(err, OperationType.LIST, hrPath),
    ),
  );

  if (isOperator && callbacks.onMembers) {
    const memPath = `schools/${schoolId}/members`;
    unsubs.push(
      onSnapshot(
        query(collection(db, memPath), limit(150)),
        (snap) => callbacks.onMembers?.(snap.docs.map((d) => d.data() as SchoolMember)),
        (err) => handleFirestoreError(err, OperationType.LIST, memPath),
      ),
    );
  }

  if (isOperator && callbacks.onInvites) {
    const invPath = `schools/${schoolId}/invites`;
    unsubs.push(
      onSnapshot(
        query(collection(db, invPath), limit(150)),
        (snap) => callbacks.onInvites?.(snap.docs.map((d) => d.data() as TeacherInvite)),
        (err) => handleFirestoreError(err, OperationType.LIST, invPath),
      ),
    );
  }

  return () => {
    unsubs.forEach((fn) => fn());
  };
}

export async function updateSchoolProfile(
  schoolId: string,
  school: School,
  joinCode?: string,
): Promise<void> {
  const path = `schools/${schoolId}`;
  try {
    const batch = writeBatch(db);
    const now = serverTimestamp();

    batch.update(doc(db, 'schools', schoolId), {
      name: school.name.trim().slice(0, BLUEPRINT_LIMITS.schoolNameMax),
      npsn: school.npsn.trim().slice(0, BLUEPRINT_LIMITS.npsnMax),
      jenjang: school.jenjang,
      semester: school.semester,
      tahunAjaran: school.tahunAjaran.trim().slice(0, BLUEPRINT_LIMITS.tahunAjaranMax),
      kepalaSekolah: school.kepalaSekolah.trim().slice(0, BLUEPRINT_LIMITS.personNameMax),
      nipKepalaSekolah: school.nipKepalaSekolah.trim().slice(0, BLUEPRINT_LIMITS.nipMax),
      operatorName: school.operatorName.trim().slice(0, BLUEPRINT_LIMITS.personNameMax),
      updatedAt: now,
    });

    if (joinCode && joinCode.trim().length >= BLUEPRINT_LIMITS.joinCodeMin) {
      batch.set(
        doc(db, 'schools', schoolId, 'settings', 'access'),
        {
          joinCode: joinCode.trim().slice(0, BLUEPRINT_LIMITS.joinCodeMax),
          updatedAt: now,
        },
      );
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function addStudentsBatch(
  schoolId: string,
  rows: Array<{ nis: string; nisn: string; name: string; className: string; gender: StudentGender }>,
): Promise<number> {
  const path = `schools/${schoolId}/students`;
  try {
    const batch = writeBatch(db);
    const now = serverTimestamp();
    let count = 0;

    for (let i = 0; i < rows.length && i < 200; i++) {
      const row = rows[i];
      const baseKey = row.nisn || `${row.className}_${row.name}`;
      const id = sanitizeFirestoreId(`stu_${baseKey}_${i}_${Date.now().toString(36).slice(-3)}`, 90);
      batch.set(doc(db, 'schools', schoolId, 'students', id), {
        id,
        schoolId,
        nis: row.nis.trim().slice(0, BLUEPRINT_LIMITS.nipMax),
        nisn: row.nisn.trim().slice(0, BLUEPRINT_LIMITS.nipMax),
        name: row.name.trim().slice(0, BLUEPRINT_LIMITS.personNameMax),
        className: row.className.trim().slice(0, BLUEPRINT_LIMITS.classNameMax),
        gender: row.gender,
        createdAt: now,
        updatedAt: now,
      });
      count += 1;
    }

    await batch.commit();
    return count;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteStudentRecord(schoolId: string, studentId: string): Promise<void> {
  const path = `schools/${schoolId}/students/${studentId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createSubjectAssignment(
  schoolId: string,
  uid: string,
  input: {
    className: string;
    subjectName: string;
    teacherUid: string;
    teacherName: string;
    tps: string[];
    totalStudents: number;
  },
): Promise<void> {
  const id = sanitizeFirestoreId(`asg_${input.className}_${input.subjectName}_${Date.now().toString(36)}`, 90);
  const path = `schools/${schoolId}/assignments/${id}`;
  try {
    const now = serverTimestamp();
    await setDoc(doc(db, path), {
      id,
      schoolId,
      className: input.className.trim().slice(0, BLUEPRINT_LIMITS.classNameMax),
      subjectName: input.subjectName.trim().slice(0, BLUEPRINT_LIMITS.subjectNameMax),
      teacherUid: input.teacherUid.trim().slice(0, 128),
      teacherName: input.teacherName.trim().slice(0, BLUEPRINT_LIMITS.personNameMax),
      tps: input.tps.slice(0, BLUEPRINT_LIMITS.tpCountMax).map((tp) => tp.trim().slice(0, BLUEPRINT_LIMITS.tpTextMax)),
      status: 'belum',
      filledCount: 0,
      totalStudents: Math.max(0, input.totalStudents),
      updatedByUid: uid,
      createdAt: now,
      updatedAt: now,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteSubjectAssignment(schoolId: string, assignmentId: string): Promise<void> {
  const path = `schools/${schoolId}/assignments/${assignmentId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveAssignmentGradesBatch(
  schoolId: string,
  uid: string,
  assignment: SubjectAssignment,
  gradesToSave: Array<Omit<GradeRecord, 'createdAt' | 'updatedAt'> & { isExisting: boolean }>,
  nextFilledCount: number,
  nextStatus: 'belum' | 'proses' | 'selesai',
): Promise<void> {
  const path = `schools/${schoolId}/grades`;
  try {
    const batch = writeBatch(db);
    const now = serverTimestamp();

    for (const g of gradesToSave) {
      const ref = doc(db, 'schools', schoolId, 'grades', g.id);
      if (g.isExisting) {
        batch.update(ref, {
          finalScore: clampScore(g.finalScore),
          tpScores: g.tpScores.slice(0, BLUEPRINT_LIMITS.tpCountMax).map(clampScore),
          achievedSummary: g.achievedSummary.trim().slice(0, BLUEPRINT_LIMITS.descriptionMax),
          improvementSummary: g.improvementSummary.trim().slice(0, BLUEPRINT_LIMITS.descriptionMax),
          teacherUid: uid,
          updatedAt: now,
        });
      } else {
        batch.set(ref, {
          id: g.id,
          schoolId,
          assignmentId: g.assignmentId,
          className: g.className.slice(0, BLUEPRINT_LIMITS.classNameMax),
          subjectName: g.subjectName.slice(0, BLUEPRINT_LIMITS.subjectNameMax),
          studentId: g.studentId,
          studentName: g.studentName.slice(0, BLUEPRINT_LIMITS.personNameMax),
          nisn: g.nisn.slice(0, BLUEPRINT_LIMITS.nipMax),
          finalScore: clampScore(g.finalScore),
          tpScores: g.tpScores.slice(0, BLUEPRINT_LIMITS.tpCountMax).map(clampScore),
          achievedSummary: g.achievedSummary.trim().slice(0, BLUEPRINT_LIMITS.descriptionMax),
          improvementSummary: g.improvementSummary.trim().slice(0, BLUEPRINT_LIMITS.descriptionMax),
          teacherUid: uid,
          createdAt: now,
          updatedAt: now,
        });
      }
    }

    batch.update(doc(db, 'schools', schoolId, 'assignments', assignment.id), {
      tps: assignment.tps
        .slice(0, BLUEPRINT_LIMITS.tpCountMax)
        .map((tp) => tp.trim().slice(0, BLUEPRINT_LIMITS.tpTextMax)),
      status: nextStatus,
      filledCount: Math.max(0, nextFilledCount),
      totalStudents: Math.max(0, assignment.totalStudents),
      updatedByUid: uid,
      updatedAt: now,
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveHomeroomRecordsBatch(
  schoolId: string,
  uid: string,
  records: Array<Omit<HomeroomRecord, 'createdAt' | 'updatedAt'> & { isExisting: boolean }>,
): Promise<void> {
  const path = `schools/${schoolId}/homeroom`;
  try {
    const batch = writeBatch(db);
    const now = serverTimestamp();

    for (const r of records) {
      const ref = doc(db, 'schools', schoolId, 'homeroom', r.id);
      if (r.isExisting) {
        batch.update(ref, {
          sakit: clampNonNegativeInt(r.sakit),
          izin: clampNonNegativeInt(r.izin),
          alpha: clampNonNegativeInt(r.alpha),
          ekskulName: r.ekskulName.trim().slice(0, BLUEPRINT_LIMITS.ekskulNameMax),
          ekskulPredikat: r.ekskulPredikat.trim().slice(0, 40),
          ekskulNote: r.ekskulNote.trim().slice(0, BLUEPRINT_LIMITS.ekskulNoteMax),
          catatanWali: r.catatanWali.trim().slice(0, BLUEPRINT_LIMITS.catatanWaliMax),
          naikKelas: r.naikKelas,
          updatedByUid: uid,
          updatedAt: now,
        });
      } else {
        batch.set(ref, {
          id: r.id,
          schoolId,
          studentId: r.studentId,
          studentName: r.studentName.slice(0, BLUEPRINT_LIMITS.personNameMax),
          className: r.className.slice(0, BLUEPRINT_LIMITS.classNameMax),
          sakit: clampNonNegativeInt(r.sakit),
          izin: clampNonNegativeInt(r.izin),
          alpha: clampNonNegativeInt(r.alpha),
          ekskulName: r.ekskulName.trim().slice(0, BLUEPRINT_LIMITS.ekskulNameMax),
          ekskulPredikat: r.ekskulPredikat.trim().slice(0, 40),
          ekskulNote: r.ekskulNote.trim().slice(0, BLUEPRINT_LIMITS.ekskulNoteMax),
          catatanWali: r.catatanWali.trim().slice(0, BLUEPRINT_LIMITS.catatanWaliMax),
          naikKelas: r.naikKelas,
          updatedByUid: uid,
          createdAt: now,
          updatedAt: now,
        });
      }
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveBridgeConfiguration(
  schoolId: string,
  uid: string,
  config: Omit<BridgeConfig, 'updatedByUid' | 'updatedAt'>,
): Promise<void> {
  const path = `schools/${schoolId}/bridge/tunnel`;
  try {
    await setDoc(doc(db, path), {
      localPort: Math.max(1, Math.min(65535, Math.round(config.localPort || 5739))),
      appVariant: config.appVariant.trim().slice(0, 80),
      publicUrl: config.publicUrl.trim().slice(0, BLUEPRINT_LIMITS.publicUrlMax),
      isActive: Boolean(config.isActive),
      notes: config.notes.trim().slice(0, BLUEPRINT_LIMITS.bridgeNotesMax),
      updatedByUid: uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function createTeacherInvite(
  schoolId: string,
  uid: string,
  input: { email: string; teacherName: string; nip: string },
): Promise<void> {
  const id = sanitizeFirestoreId(`inv_${input.email.split('@')[0]}_${Date.now().toString(36)}`, 60);
  const path = `schools/${schoolId}/invites/${id}`;
  try {
    await setDoc(doc(db, path), {
      id,
      email: input.email.trim().toLowerCase().slice(0, 160),
      teacherName: input.teacherName.trim().slice(0, BLUEPRINT_LIMITS.personNameMax),
      nip: input.nip.trim().slice(0, BLUEPRINT_LIMITS.nipMax),
      createdBy: uid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteTeacherInvite(schoolId: string, inviteId: string): Promise<void> {
  const path = `schools/${schoolId}/invites/${inviteId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateMemberRoleOrStatus(
  schoolId: string,
  member: SchoolMember,
  role: MemberRole,
  status: 'aktif' | 'nonaktif',
): Promise<void> {
  const path = `schools/${schoolId}/members/${member.uid}`;
  try {
    await updateDoc(doc(db, path), {
      name: member.name,
      nip: member.nip,
      role,
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
