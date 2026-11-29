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
vm.runInNewContext(code, { exports, URL });

test('the login form can route the enforced staff session to its MFA challenge', () => {
  assert.equal(exports.isStaffMfaRequiredResponse(403, { detail: 'Staff MFA verification is required.' }), true);
});

test('ordinary login failures and unrelated forbidden responses stay on the login form', () => {
  assert.equal(exports.isStaffMfaRequiredResponse(401, { detail: 'Invalid email or password.' }), false);
  assert.equal(exports.isStaffMfaRequiredResponse(403, { detail: 'Permission denied.' }), false);
  assert.equal(exports.isStaffMfaRequiredResponse(200, { detail: 'Staff MFA verification is required.' }), false);
});

test('Admin MFA handoff returns to the matching local backend host and port', () => {
  assert.equal(
    exports.staffMfaAdminReturnUrl('/admin/', 'http://localhost:3012'),
    'http://localhost:9052/admin/',
  );
  assert.equal(
    exports.staffMfaAdminReturnUrl('/admin/auth/user/', 'http://127.0.0.1:3012'),
    'http://127.0.0.1:9052/admin/auth/user/',
  );
});

test('Admin MFA return path rejects non-Admin and external redirects', () => {
  assert.equal(exports.staffMfaAdminReturnUrl('/en/dashboard', 'http://localhost:3012'), null);
  assert.equal(exports.staffMfaAdminReturnUrl('//example.test/admin/', 'http://localhost:3012'), null);
  assert.equal(exports.staffMfaAdminReturnUrl('/admin/\\\\example.test', 'http://localhost:3012'), null);
});
