import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const customerView = readFileSync('src/components/dashboard/CustomerDashboardAnnouncement.tsx', 'utf8');
const dashboardRoute = readFileSync('src/app/[lang]/dashboard/page.tsx', 'utf8');
const dashboardClient = readFileSync('src/components/dashboard/DashboardPageClient.tsx', 'utf8');
const operationsView = readFileSync('src/components/OperationsDashboardAnnouncementClient.tsx', 'utf8');
const operationsNav = readFileSync('src/components/OperationsAreaClient.tsx', 'utf8');
const api = readFileSync('../backend/listings/api/dashboard_announcement.py', 'utf8');
const announcementCopy = readFileSync('../backend/listings/dashboard_announcement.py', 'utf8');
const queueCopy = readFileSync('src/lib/translationQueueCopy.ts', 'utf8');
const translationControls = readFileSync('src/components/dashboard/ContentTranslationControls.tsx', 'utf8');

test('announcement is authenticated, localized, dismissible, responsive, and dashboard-only', () => {
  assert.match(api, /class CustomerDashboardAnnouncementView[\s\S]*permission_classes\s*=\s*\[IsAuthenticated\]/);
  assert.match(api, /class OperationsDashboardAnnouncementView[\s\S]*permission_classes\s*=\s*\[IsAdminUser\]/);
  assert.doesNotMatch(dashboardRoute, /CustomerDashboardAnnouncement/);
  assert.match(dashboardClient, /<main[^>]*><CustomerDashboardAnnouncement lang=\{lang\} \/>/);
  assert.match(customerView, /mailto:\$\{announcement\.support_email\}/);
  assert.match(customerView, /localStorage\.setItem\(dismissalKey/);
  assert.match(customerView, /value\.id\}:\$\{value\.revision/);
  assert.match(customerView, /sm:mx-6[\s\S]*sm:p-6/);
  for (const lang of ['en', 'nl', 'pt', 'fr', 'es', 'de']) {
    assert.match(announcementCopy, new RegExp(`"${lang}"\\s*:`));
    assert.match(customerView, new RegExp(`${lang}:`));
  }
  assert.match(operationsNav, /Dashboard Announcement/);
  assert.match(operationsView, /method: 'PUT'/);
  assert.match(operationsView, /checked=\{announcement\.enabled\}/);
  assert.doesNotMatch(readFileSync('src/components/business/MicroSiteFrame.tsx', 'utf8'), /CustomerDashboardAnnouncement/);
});

test('translation status copy distinguishes queue, processing, completion, failure, capacity, and temporary unavailability', () => {
  for (const phrase of ['queuedLabel', 'processing', 'queuedBudgetPaused', 'queuedBudgetUnavailable', 'failedState', 'completed', 'temporarilyUnavailable']) {
    assert.ok((queueCopy.match(new RegExp(`${phrase}:`, 'g')) || []).length >= 6, `${phrase} should be localized in all six dashboard languages`);
  }
  assert.match(translationControls, /next\.status === 'running' && unresolved \? queueCopy\.processing/);
  assert.match(translationControls, /next\.status === 'pending' && unresolved \? queueCopy\.queued/);
  assert.match(translationControls, /failed \? queueCopy\.failedState/);
  assert.match(translationControls, /: queueCopy\.completed/);
  assert.match(translationControls, /statusUnavailable \? 'temporarilyUnavailable'/);
});
