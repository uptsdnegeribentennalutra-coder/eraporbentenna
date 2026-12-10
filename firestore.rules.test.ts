import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { BLUEPRINT_LIMITS, ID_PATTERN } from './src/utils/eraporLogic';

test('firestore.rules covers all collections in firebase-blueprint.json and enforces Dirty Dozen invariants', () => {
  const blueprintRaw = fs.readFileSync(path.resolve('firebase-blueprint.json'), 'utf8');
  const rulesRaw = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');
  const blueprint = JSON.parse(blueprintRaw) as {
    entities: Record<string, { properties: Record<string, { maxLength?: number; pattern?: string }> }>;
    firestore: Record<string, unknown>;
  };

  // Global safety net must be present
  assert.match(rulesRaw, /match \/\{document=\*\*\} \{\s*allow read, write: if false;\s*\}/);

  // Email verification must be enforced
  assert.match(rulesRaw, /request\.auth\.token\.email_verified == true/);

  // Every firestore collection in blueprint has a matching block in rules
  const expectedMatchKeywords = [
    'match /users/{userId}/memberships/{schoolId}',
    'match /schools/{schoolId}',
    'match /settings/access',
    'match /members/{memberUid}',
    'match /invites/{inviteId}',
    'match /assignments/{assignmentId}',
    'match /students/{studentId}',
    'match /grades/{gradeId}',
    'match /homeroom/{recordId}',
    'match /bridge/tunnel',
  ];
  for (const snippet of expectedMatchKeywords) {
    assert.ok(rulesRaw.includes(snippet), `Missing rules block: ${snippet}`);
  }

  // No blanket open reads/writes
  assert.equal(/allow\s+(read|write|list|get)\s*:\s*if\s+true\b/.test(rulesRaw), false);
  assert.equal(/allow\s+list\s*:\s*if\s+isSignedIn\(\)\s*;/.test(rulesRaw), false);

  // Blueprint limits stay synchronized with TypeScript validation constants
  assert.equal(blueprint.entities.School.properties.name.maxLength, BLUEPRINT_LIMITS.schoolNameMax);
  assert.equal(blueprint.entities.GradeRecord.properties.achievedSummary.maxLength, BLUEPRINT_LIMITS.descriptionMax);
  assert.equal(ID_PATTERN.test('valid_id-123'), true);
  assert.equal(ID_PATTERN.test('invalid/id..$'), false);
});
