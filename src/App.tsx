import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider } from './firebase';
import {
  DEMO_ASSIGNMENTS,
  DEMO_BRIDGE,
  DEMO_GRADES,
  DEMO_HOMEROOM,
  DEMO_JOIN_CODE,
  DEMO_MEMBERS,
  DEMO_SCHOOL,
  DEMO_STUDENTS,
} from './data/demoSchoolData';
import type {
  BridgeConfig,
  GradeRecord,
  HomeroomRecord,
  Jenjang,
  NaikKelasStatus,
  School,
  SchoolMember,
  Semester,
  Student,
  StudentGender,
  SubjectAssignment,
  TeacherInvite,
  UserMembership,
  WorkspaceTab,
} from './types/erapor';
import {
  computeAssignmentStatus,
  sanitizeFirestoreId,
} from './utils/eraporLogic';
import { exportFullSchoolWorkbook } from './utils/excelService';
import {
  addStudentsBatch,
  createSchoolWorkspace,
  createSubjectAssignment,
  createTeacherInvite,
  deleteStudentRecord,
  deleteSubjectAssignment,
  deleteTeacherInvite,
  fetchSchoolOverview,
  fetchUserMemberships,
  joinSchoolWithCode,
  saveAssignmentGradesBatch,
  saveBridgeConfiguration,
  saveHomeroomRecordsBatch,
  subscribeSchoolCollections,
  updateSchoolProfile,
} from './services/firestoreSchoolService';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingPortal } from './components/LandingPortal';
import { SchoolOnboarding } from './components/SchoolOnboarding';
import { WorkspaceShell } from './components/WorkspaceShell';
import { DashboardView } from './components/DashboardView';
import { GradebookView } from './components/GradebookView';
import { HomeroomView } from './components/HomeroomView';
import { SyncBridgeView } from './components/SyncBridgeView';
import { SettingsRosterView } from './components/SettingsRosterView';
import { TunnelServerView } from './components/TunnelServerView';

function RaporHubApp() {
  const urlParams = useMemo(() => new URLSearchParams(window.location.search), []);
  const autostartDemo = urlParams.get('autostart') === '1';
  const inviteSchoolParam = urlParams.get('school') ?? '';
  const inviteCodeParam = urlParams.get('code') ?? '';

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [isDemoMode, setIsDemoMode] = useState(autostartDemo);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('tunnel');
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string>(DEMO_ASSIGNMENTS[0].id);

  // Cloud membership state
  const [memberships, setMemberships] = useState<UserMembership[]>([]);
  const [activeSchoolId, setActiveSchoolId] = useState<string>('');
  const [loadingCloud, setLoadingCloud] = useState(false);

  // Active workspace data (either Cloud Firestore or Demo state)
  const [school, setSchool] = useState<School>(DEMO_SCHOOL);
  const [joinCode, setJoinCode] = useState<string>(DEMO_JOIN_CODE);
  const [students, setStudents] = useState<Student[]>(DEMO_STUDENTS);
  const [assignments, setAssignments] = useState<SubjectAssignment[]>(DEMO_ASSIGNMENTS);
  const [grades, setGrades] = useState<GradeRecord[]>(DEMO_GRADES);
  const [homeroomRecords, setHomeroomRecords] = useState<HomeroomRecord[]>(DEMO_HOMEROOM);
  const [members, setMembers] = useState<SchoolMember[]>(DEMO_MEMBERS);
  const [invites, setInvites] = useState<TeacherInvite[]>([]);
  const [bridgeConfig, setBridgeConfig] = useState<BridgeConfig>(DEMO_BRIDGE);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (firebaseUser) {
        setIsDemoMode(false);
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady || !user || isDemoMode) return;
    let active = true;
    setLoadingCloud(true);
    fetchUserMemberships(user.uid)
      .then((list) => {
        if (!active) return;
        setMemberships(list);
        if (list.length > 0) {
          setActiveSchoolId((prev) => prev || list[0].schoolId);
        } else {
          setActiveSchoolId('');
        }
      })
      .finally(() => {
        if (active) setLoadingCloud(false);
      });
    return () => {
      active = false;
    };
  }, [authReady, user, isDemoMode]);

  useEffect(() => {
    if (!authReady || !user || !activeSchoolId || isDemoMode) return;
    let unsubCollections: (() => void) | null = null;
    let active = true;

    setLoadingCloud(true);
    fetchSchoolOverview(activeSchoolId, user.uid)
      .then(({ school: loadedSchool, joinCode: loadedCode, bridge }) => {
        if (!active || !loadedSchool) return;
        setSchool(loadedSchool);
        if (loadedCode) setJoinCode(loadedCode);
        if (bridge) setBridgeConfig(bridge);

        const isOp = loadedSchool.operatorUid === user.uid;
        unsubCollections = subscribeSchoolCollections(activeSchoolId, isOp, {
          onAssignments: (list) => {
            setAssignments(list);
            setSelectedAssignmentId((prev) => (list.some((a) => a.id === prev) ? prev : list[0]?.id ?? ''));
          },
          onStudents: setStudents,
          onGrades: setGrades,
          onHomeroom: setHomeroomRecords,
          onMembers: setMembers,
          onInvites: setInvites,
        });
      })
      .finally(() => {
        if (active) setLoadingCloud(false);
      });

    return () => {
      active = false;
      if (unsubCollections) unsubCollections();
    };
  }, [authReady, user, activeSchoolId, isDemoMode]);

  async function handleGoogleLogin() {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      setIsDemoMode(false);
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? `Login Google dibatalkan atau gagal: ${err.message}`
          : 'Login Google gagal. Silakan coba lagi.',
      );
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleLogout() {
    await signOut(auth);
    setActiveSchoolId('');
    setMemberships([]);
    setIsDemoMode(false);
  }

  function enterDemoWorkspace() {
    setSchool(DEMO_SCHOOL);
    setJoinCode(DEMO_JOIN_CODE);
    setStudents(DEMO_STUDENTS);
    setAssignments(DEMO_ASSIGNMENTS);
    setGrades(DEMO_GRADES);
    setHomeroomRecords(DEMO_HOMEROOM);
    setMembers(DEMO_MEMBERS);
    setBridgeConfig(DEMO_BRIDGE);
    setSelectedAssignmentId(DEMO_ASSIGNMENTS[0].id);
    setActiveTab('tunnel');
    setIsDemoMode(true);
  }

  async function handleCreateSchool(payload: {
    schoolName: string;
    npsn: string;
    jenjang: Jenjang;
    semester: Semester;
    tahunAjaran: string;
    kepalaSekolah: string;
    nipKepalaSekolah: string;
    joinCode: string;
  }) {
    if (!user) return;
    const newId = await createSchoolWorkspace({
      uid: user.uid,
      userName: user.displayName || user.email || 'Operator Sekolah',
      userEmail: user.email || '',
      ...payload,
    });
    const list = await fetchUserMemberships(user.uid);
    setMemberships(list);
    setActiveSchoolId(newId);
    setActiveTab('dashboard');
  }

  async function handleJoinSchool(payload: { schoolId: string; joinCode: string; nip: string }) {
    if (!user) return;
    await joinSchoolWithCode({
      uid: user.uid,
      userName: user.displayName || user.email || 'Guru',
      userEmail: user.email || '',
      schoolId: payload.schoolId,
      joinCode: payload.joinCode,
      nip: payload.nip,
    });
    const list = await fetchUserMemberships(user.uid);
    setMemberships(list);
    setActiveSchoolId(sanitizeFirestoreId(payload.schoolId, 64));
    setActiveTab('dashboard');
  }

  const isOperator = isDemoMode || (user !== null && school.operatorUid === user.uid);
  const currentUid = isDemoMode ? 'demo-operator-uid' : user?.uid ?? 'demo-operator-uid';

  async function handleSaveGrades(params: {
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
  }) {
    const classStudents = students.filter((s) => s.className === params.assignment.className);
    const filledCount = classStudents.filter(
      (s) => (params.drafts[s.id]?.finalScore ?? 0) > 0,
    ).length;
    const nextStatus = computeAssignmentStatus(
      filledCount,
      classStudents.length,
      params.markCompleted,
    );

    if (isDemoMode) {
      setAssignments((prev) =>
        prev.map((a) =>
          a.id === params.assignment.id
            ? {
                ...a,
                tps: params.updatedTps,
                filledCount,
                totalStudents: classStudents.length,
                status: nextStatus,
              }
            : a,
        ),
      );
      setGrades((prev) => {
        const remaining = prev.filter((g) => g.assignmentId !== params.assignment.id);
        const updatedList: GradeRecord[] = classStudents.map((s) => {
          const d = params.drafts[s.id];
          return {
            id: `${params.assignment.id}__${s.id}`,
            schoolId: school.id,
            assignmentId: params.assignment.id,
            className: params.assignment.className,
            subjectName: params.assignment.subjectName,
            studentId: s.id,
            studentName: s.name,
            nisn: s.nisn,
            finalScore: d?.finalScore ?? 0,
            tpScores: d?.tpScores ?? [],
            achievedSummary: d?.achievedSummary ?? '',
            improvementSummary: d?.improvementSummary ?? '',
            teacherUid: currentUid,
          };
        });
        return [...remaining, ...updatedList];
      });
      return;
    }

    const gradesToSave = classStudents.map((s) => {
      const d = params.drafts[s.id];
      const gradeId = sanitizeFirestoreId(`${params.assignment.id}__${s.id}`, 120);
      const isExisting = grades.some((g) => g.id === gradeId);
      return {
        id: gradeId,
        schoolId: school.id,
        assignmentId: params.assignment.id,
        className: params.assignment.className,
        subjectName: params.assignment.subjectName,
        studentId: s.id,
        studentName: s.name,
        nisn: s.nisn,
        finalScore: d?.finalScore ?? 0,
        tpScores: d?.tpScores ?? [],
        achievedSummary: d?.achievedSummary ?? '',
        improvementSummary: d?.improvementSummary ?? '',
        teacherUid: currentUid,
        isExisting,
      };
    });

    await saveAssignmentGradesBatch(
      school.id,
      currentUid,
      { ...params.assignment, tps: params.updatedTps, totalStudents: classStudents.length },
      gradesToSave,
      filledCount,
      nextStatus,
    );
  }

  async function handleSaveHomeroom(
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
  ) {
    const classStudents = students.filter((s) => s.className === className);
    if (isDemoMode) {
      setHomeroomRecords((prev) => {
        const remaining = prev.filter((r) => r.className !== className);
        const nextList: HomeroomRecord[] = classStudents.map((s) => {
          const d = drafts[s.id];
          return {
            id: sanitizeFirestoreId(`hr_${s.id}`, 90),
            schoolId: school.id,
            studentId: s.id,
            studentName: s.name,
            className,
            sakit: d?.sakit ?? 0,
            izin: d?.izin ?? 0,
            alpha: d?.alpha ?? 0,
            ekskulName: d?.ekskulName ?? '',
            ekskulPredikat: d?.ekskulPredikat ?? 'Baik',
            ekskulNote: d?.ekskulNote ?? '',
            catatanWali: d?.catatanWali ?? '',
            naikKelas: d?.naikKelas ?? 'Proses',
            updatedByUid: currentUid,
          };
        });
        return [...remaining, ...nextList];
      });
      return;
    }

    const records = classStudents.map((s) => {
      const d = drafts[s.id];
      const recordId = sanitizeFirestoreId(`hr_${s.id}`, 90);
      const isExisting = homeroomRecords.some((r) => r.id === recordId);
      return {
        id: recordId,
        schoolId: school.id,
        studentId: s.id,
        studentName: s.name,
        className,
        sakit: d?.sakit ?? 0,
        izin: d?.izin ?? 0,
        alpha: d?.alpha ?? 0,
        ekskulName: d?.ekskulName ?? '',
        ekskulPredikat: d?.ekskulPredikat ?? 'Baik',
        ekskulNote: d?.ekskulNote ?? '',
        catatanWali: d?.catatanWali ?? '',
        naikKelas: d?.naikKelas ?? 'Proses',
        updatedByUid: currentUid,
        isExisting,
      };
    });
    await saveHomeroomRecordsBatch(school.id, currentUid, records);
  }

  async function handleImportStudents(
    rows: Array<{ nis: string; nisn: string; name: string; className: string; gender: StudentGender }>,
  ): Promise<number> {
    if (isDemoMode) {
      const added: Student[] = rows.map((r, i) => ({
        id: sanitizeFirestoreId(`stu_${r.className}_${i}_${Date.now()}`, 90),
        schoolId: school.id,
        ...r,
      }));
      setStudents((prev) => [...prev, ...added]);
      return added.length;
    }
    return addStudentsBatch(school.id, rows);
  }

  async function handleAddSingleStudent(row: {
    nis: string;
    nisn: string;
    name: string;
    className: string;
    gender: StudentGender;
  }) {
    await handleImportStudents([row]);
  }

  async function handleDeleteStudent(studentId: string) {
    if (isDemoMode) {
      setStudents((prev) => prev.filter((s) => s.id !== studentId));
      return;
    }
    await deleteStudentRecord(school.id, studentId);
  }

  async function handleAddAssignment(input: {
    className: string;
    subjectName: string;
    teacherName: string;
    tps: string[];
  }) {
    const classCount = students.filter((s) => s.className === input.className).length;
    if (isDemoMode) {
      const newAsg: SubjectAssignment = {
        id: sanitizeFirestoreId(`asg_${input.className}_${input.subjectName}_${Date.now()}`, 90),
        schoolId: school.id,
        className: input.className,
        subjectName: input.subjectName,
        teacherUid: currentUid,
        teacherName: input.teacherName,
        tps: input.tps,
        status: 'belum',
        filledCount: 0,
        totalStudents: classCount,
        updatedByUid: currentUid,
      };
      setAssignments((prev) => [...prev, newAsg]);
      return;
    }
    await createSubjectAssignment(school.id, currentUid, {
      ...input,
      teacherUid: currentUid,
      totalStudents: classCount,
    });
  }

  async function handleDeleteAssignment(assignmentId: string) {
    if (isDemoMode) {
      setAssignments((prev) => prev.filter((a) => a.id !== assignmentId));
      return;
    }
    await deleteSubjectAssignment(school.id, assignmentId);
  }

  async function handleUpdateSchool(nextSchool: School, nextJoinCode: string) {
    if (isDemoMode) {
      setSchool(nextSchool);
      setJoinCode(nextJoinCode);
      return;
    }
    await updateSchoolProfile(school.id, nextSchool, nextJoinCode);
    setSchool(nextSchool);
    setJoinCode(nextJoinCode);
  }

  async function handleSaveBridge(config: Omit<BridgeConfig, 'updatedByUid' | 'updatedAt'>) {
    if (isDemoMode) {
      setBridgeConfig({ ...config, updatedByUid: currentUid });
      return;
    }
    await saveBridgeConfiguration(school.id, currentUid, config);
    setBridgeConfig({ ...config, updatedByUid: currentUid });
  }

  async function handleInviteTeacher(input: { email: string; teacherName: string; nip: string }) {
    if (isDemoMode) {
      setInvites((prev) => [
        ...prev,
        {
          id: sanitizeFirestoreId(`inv_${Date.now()}`, 60),
          email: input.email,
          teacherName: input.teacherName,
          nip: input.nip,
          createdBy: currentUid,
        },
      ]);
      return;
    }
    await createTeacherInvite(school.id, currentUid, input);
  }

  async function handleDeleteInvite(inviteId: string) {
    if (isDemoMode) {
      setInvites((prev) => prev.filter((i) => i.id !== inviteId));
      return;
    }
    await deleteTeacherInvite(school.id, inviteId);
  }

  // Loading state while auth initializes
  if (!authReady && !isDemoMode) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-sm font-medium text-slate-600">Memuat RaporHub Sekolah...</div>
      </div>
    );
  }

  // Unauthenticated Landing Portal (unless Demo Mode active)
  if (!user && !isDemoMode) {
    return (
      <LandingPortal
        onGoogleLogin={() => void handleGoogleLogin()}
        onStartDemo={enterDemoWorkspace}
        authLoading={authLoading}
        authError={authError}
      />
    );
  }

  // Signed in with Google, checking memberships or onboarding
  if (user && !isDemoMode && loadingCloud && memberships.length === 0) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-sm font-medium text-slate-600">Memeriksa keanggotaan sekolah Anda...</div>
      </div>
    );
  }

  if (user && !isDemoMode && memberships.length === 0) {
    return (
      <SchoolOnboarding
        userName={user.displayName || 'Pengguna'}
        userEmail={user.email || ''}
        initialSchoolId={inviteSchoolParam}
        initialJoinCode={inviteCodeParam}
        onCreateSchool={handleCreateSchool}
        onJoinSchool={handleJoinSchool}
        onEnterDemo={enterDemoWorkspace}
        onLogout={() => void handleLogout()}
      />
    );
  }

  const displayName = isDemoMode
    ? 'Andi Pratama (Simulasi)'
    : user?.displayName || user?.email || 'Guru';

  return (
    <WorkspaceShell
      school={school}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      isDemoMode={isDemoMode}
      isOperator={isOperator}
      userName={displayName}
      bridgeConfig={bridgeConfig}
      onExportFullExcel={() =>
        exportFullSchoolWorkbook(school, assignments, students, grades, homeroomRecords)
      }
      onGoogleLogin={() => void handleGoogleLogin()}
      onLogout={() => void handleLogout()}
    >
      {activeTab === 'tunnel' && (
        <TunnelServerView
          school={school}
          firebaseUser={user}
          onGoogleLogin={() => void handleGoogleLogin()}
        />
      )}

      {activeTab === 'dashboard' && (
        <DashboardView
          school={school}
          students={students}
          assignments={assignments}
          grades={grades}
          members={members}
          onOpenAssignment={(id) => {
            setSelectedAssignmentId(id);
            setActiveTab('gradebook');
          }}
          onGoToSettings={() => setActiveTab('settings')}
        />
      )}

      {activeTab === 'gradebook' && (
        <GradebookView
          assignments={assignments}
          selectedAssignmentId={selectedAssignmentId}
          onSelectAssignment={setSelectedAssignmentId}
          students={students}
          grades={grades}
          currentUid={currentUid}
          onSaveGrades={handleSaveGrades}
        />
      )}

      {activeTab === 'homeroom' && (
        <HomeroomView
          students={students}
          homeroomRecords={homeroomRecords}
          onSaveHomeroom={handleSaveHomeroom}
        />
      )}

      {activeTab === 'sync' && (
        <SyncBridgeView
          school={school}
          students={students}
          assignments={assignments}
          grades={grades}
          homeroomRecords={homeroomRecords}
          bridgeConfig={bridgeConfig}
          isOperator={isOperator}
          onImportStudents={handleImportStudents}
          onSaveBridge={handleSaveBridge}
          onOpenTunnel={() => setActiveTab('tunnel')}
        />
      )}

      {activeTab === 'settings' && (
        <SettingsRosterView
          school={school}
          joinCode={joinCode}
          isOperator={isOperator}
          students={students}
          assignments={assignments}
          members={members}
          invites={invites}
          onUpdateSchool={handleUpdateSchool}
          onAddStudent={handleAddSingleStudent}
          onDeleteStudent={handleDeleteStudent}
          onAddAssignment={handleAddAssignment}
          onDeleteAssignment={handleDeleteAssignment}
          onInviteTeacher={handleInviteTeacher}
          onDeleteInvite={handleDeleteInvite}
        />
      )}
    </WorkspaceShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <RaporHubApp />
    </ErrorBoundary>
  );
}
