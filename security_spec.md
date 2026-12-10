# Security Specification & Payload-First Verification (`RaporHub Sekolah`)

## 1. Data Invariants

1. **Identity & Email Verification**: All Firestore reads and writes require an authenticated user (`request.auth != null`) with a verified email (`request.auth.token.email_verified == true`).
2. **School Membership Master Gate**: Every subcollection under `/schools/{schoolId}/...` requires the caller to be either the school's `operatorUid`, an active member in `/schools/{schoolId}/members/{request.auth.uid}`, or the bootstrapped platform admin (`uptsdnegeribentennalutra@gmail.com`).
3. **No Self-Assigned Privileges**: A joining teacher creating `/schools/{schoolId}/members/{uid}` can ONLY set `role: "guru"` and `status: "aktif"`, MUST match `request.auth.uid`, MUST provide a valid `joinCode` matching `/schools/{schoolId}/settings/access` (or a matching email invite), and MUST atomically create `/users/{uid}/memberships/{schoolId}`.
4. **PII Isolation**: `/schools/{schoolId}/members/{memberUid}` (which stores `email`) is readable ONLY by the member themselves (`request.auth.uid == memberUid`), the school's Operator, or Admin—never blanket-readable by other teachers.
5. **Path Variable & Length Enforcement**: Every document ID path variable is validated with `isValidId()` (`^[a-zA-Z0-9_\-]+$`, max 128 chars). Every string field has strict `.size()` bounds and numeric grades are clamped `[0, 100]`.
6. **Immutable Ownership & Server Timestamps**: `createdAt`, `schoolId`, and `operatorUid` are immutable after creation. All `createdAt`/`updatedAt` timestamps must equal `request.time`.
7. **No Shadow Fields**: Every `create` uses `hasAll(...) && hasOnly(...)`, and every `update` uses named action branches with `affectedKeys().hasOnly(...)` wrapped by `isValid[Entity](incoming())`.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Unverified Email Spoof**: `{ name: "Admin", email: "uptsdnegeribentennalutra@gmail.com" }` with `email_verified: false` -> **REJECTED** (`isVerifiedEmail()` fails).
2. **Privilege Escalation on Join**: Teacher creates `/schools/s1/members/u2` with `{ uid: "u2", role: "operator", joinCode: "VALID", ... }` -> **REJECTED** (`role == 'guru'` enforced for non-operators).
3. **Wrong Join Code Brute Force**: Teacher creates `/schools/s1/members/u2` with `{ uid: "u2", role: "guru", joinCode: "GUESS" }` -> **REJECTED** (`get(.../settings/access).data.joinCode == incoming().joinCode` fails).
4. **Orphaned Membership Without Batch**: Teacher creates `/schools/s1/members/u2` without creating `/users/u2/memberships/s1` -> **REJECTED** (`existsAfter(/users/u2/memberships/s1)` fails).
5. **Shadow Ghost Field on Grade**: `{ ..., finalScore: 88, isApprovedBypass: true }` -> **REJECTED** (`keys().hasOnly(...)` fails).
6. **Out-of-Bounds Grade Value Poisoning**: `{ ..., finalScore: 999 }` or `finalScore: -5` -> **REJECTED** (`finalScore >= 0 && finalScore <= 100` fails).
7. **ID Path Poisoning**: Writing to `/schools/s1/students/invalid..id$$` or 500-char ID -> **REJECTED** (`isValidId()` fails).
8. **Cross-School Grade Injection**: Member of `school_A` writes a `GradeRecord` under `school_B` (`schoolId: "school_A"`) -> **REJECTED** (`isSchoolMember('school_B')` fails AND `incoming().schoolId == schoolId` fails).
9. **Teacher Spoofing Another Teacher's UID**: Teacher `u1` creates grade with `teacherUid: "u2"` -> **REJECTED** (`incoming().teacherUid == request.auth.uid` fails).
10. **PII Scraping on Members**: Teacher `u1` calls `get` or `list` on `/schools/s1/members/u2` -> **REJECTED** (`memberUid == request.auth.uid || isSchoolOperator(schoolId)` fails).
11. **Client-Forged Timestamp**: Creating a grade with `createdAt: Timestamp(2020-01-01)` -> **REJECTED** (`incoming().createdAt == request.time` fails).
12. **Teacher Deleting Student Roster**: Non-operator teacher attempts `delete` on `/schools/s1/students/st1` -> **REJECTED** (`isSchoolOperator(schoolId)` required for student deletion).
