import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const source = readFileSync('src/lib/staff-mfa-routing.ts', 'utf8');
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const exports = {};
vm.runInNewContext(code, { exports });

test('the login form can route the enforced staff session to its MFA challenge', () => {
  assert.equal(exports.isStaffMfaRequiredResponse(403, { detail: 'Staff MFA verification is required.' }), true);
});

test('ordinary login failures and unrelated forbidden responses stay on the login form', () => {
  assert.equal(exports.isStaffMfaRequiredResponse(401, { detail: 'Invalid email or password.' }), false);
  assert.equal(exports.isStaffMfaRequiredResponse(403, { detail: 'Permission denied.' }), false);
  assert.equal(exports.isStaffMfaRequiredResponse(200, { detail: 'Staff MFA verification is required.' }), false);
});
