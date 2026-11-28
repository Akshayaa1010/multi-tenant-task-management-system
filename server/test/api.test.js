'use strict';

// ─────────────────────────────────────────────
//  API integration tests (node:test, no extra deps)
//
//  Needs an EMPTY, disposable Postgres database:
//    TEST_DATABASE_URL=postgresql://... npm test
//  The public schema is dropped and recreated from
//  db/01_schema.sql. Skipped when the variable is unset.
// ─────────────────────────────────────────────

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const http = require('http');

const TEST_DB = process.env.TEST_DATABASE_URL;

describe('API', { skip: !TEST_DB && 'TEST_DATABASE_URL not set' }, () => {
  let server, baseUrl, pool, query;

  // ── helpers ─────────────────────────────────
  // `token` is a Cookie header holding the session cookies (see sessionFrom).
  async function api(method, url, { token, body, form, csrf = true } = {}) {
    const headers = {};
    if (token) headers.Cookie = token;
    if (csrf) headers['X-Requested-With'] = 'XMLHttpRequest';
    let payload;
    if (form) {
      payload = form;
    } else if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    const res = await fetch(baseUrl + url, { method, headers, body: payload });
    const type = res.headers.get('content-type') || '';
    const data = type.includes('application/json') ? await res.json() : await res.arrayBuffer();
    return { status: res.status, data, headers: res.headers, cookies: res.headers.getSetCookie() };
  }

  /** Turns Set-Cookie headers into a Cookie header, like a browser would. */
  const sessionFrom = (setCookies) =>
    setCookies.map(c => c.split(';')[0]).filter(c => !c.endsWith('=')).join('; ');

  const cookieValue = (session, name) =>
    session.split('; ').find(c => c.startsWith(`${name}=`))?.slice(name.length + 1);

  let counter = 0;
  const uniqueEmail = (prefix) => `${prefix}${++counter}_${Date.now()}@test.local`;

  async function registerOrg(orgName) {
    const email = uniqueEmail('admin');
    const res = await api('POST', '/api/auth/register', {
      body: { orgName, email, password: 'password123', name: `${orgName} Admin` },
    });
    assert.equal(res.status, 201, JSON.stringify(res.data));
    return { token: sessionFrom(res.cookies), user: res.data.user, email };
  }

  async function invite(adminToken, role) {
    const email = uniqueEmail(role);
    const res = await api('POST', '/api/orgs/invite', {
      token: adminToken,
      body: { email, password: 'password123', username: `${role} user`, role },
    });
    assert.equal(res.status, 201, JSON.stringify(res.data));
    const login = await api('POST', '/api/auth/login', { body: { email, password: 'password123' } });
    assert.equal(login.status, 200, JSON.stringify(login.data));
    return { token: sessionFrom(login.cookies), user: login.data.user, email };
  }

  async function createTask(token, body) {
    const res = await api('POST', '/api/tasks', { token, body });
    assert.equal(res.status, 201, JSON.stringify(res.data));
    return res.data;
  }

  // ── setup / teardown ────────────────────────
  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = TEST_DB;
    process.env.JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
    delete process.env.REDIS_URL;
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;

    ({ pool, query } = require('../config/db'));
    await query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    await query(fs.readFileSync(path.join(__dirname, '../../db/01_schema.sql'), 'utf8'));

    const { createApp } = require('../app');
    const socketUtil = require('../utils/socket');
    server = http.createServer(createApp());
    socketUtil.init(server);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    require('../utils/socket').getIO().close();
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  });

  // ── setup / auth ────────────────────────────
  test('health check and schema (incl. system_audit_logs) are in place', async () => {
    const res = await api('GET', '/api/health');
    assert.equal(res.status, 200);
    const { rows } = await query("SELECT to_regclass('public.system_audit_logs') AS t");
    assert.equal(rows[0].t, 'system_audit_logs');
  });

  test('register writes tenant and platform audit entries', async () => {
    const { user } = await registerOrg('AuditCo');
    const tenantLogs = await query("SELECT * FROM audit_logs WHERE org_id = $1 AND action_type = 'TENANT_CREATED'", [user.orgId]);
    assert.equal(tenantLogs.rows.length, 1);
    const systemLogs = await query("SELECT * FROM system_audit_logs WHERE event_type = 'TENANT_CREATE' AND tenant_name = 'AuditCo'");
    assert.equal(systemLogs.rows.length, 1);
  });

  test('register validates email and password', async () => {
    const badEmail = await api('POST', '/api/auth/register', { body: { orgName: 'X', email: 'nope', password: 'password123' } });
    assert.equal(badEmail.status, 400);
    const shortPw = await api('POST', '/api/auth/register', { body: { orgName: 'X', email: uniqueEmail('x'), password: 'short' } });
    assert.equal(shortPw.status, 400);
  });

  test('login needs only email + password, and failures are audited', async () => {
    const { email, user } = await registerOrg('LoginCo');
    const ok = await api('POST', '/api/auth/login', { body: { email: email.toUpperCase(), password: 'password123' } });
    assert.equal(ok.status, 200);
    assert.equal(ok.data.user.role, 'admin');

    const bad = await api('POST', '/api/auth/login', { body: { email, password: 'wrong-password' } });
    assert.equal(bad.status, 401);
    const failures = await query("SELECT * FROM audit_logs WHERE org_id = $1 AND action_type = 'LOGIN_FAILURE'", [user.orgId]);
    assert.equal(failures.rows.length, 1);
  });

  test('sessions live in httpOnly cookies, never in the response body', async () => {
    const res = await api('POST', '/api/auth/register', {
      body: { orgName: 'CookieCo', email: uniqueEmail('c'), password: 'password123' },
    });
    assert.equal(res.status, 201);
    assert.equal(res.data.token, undefined);

    const access = res.cookies.find(c => c.startsWith('access_token='));
    const refresh = res.cookies.find(c => c.startsWith('refresh_token='));
    assert.match(access, /HttpOnly/i);
    assert.match(access, /SameSite=Lax/i);
    assert.match(refresh, /HttpOnly/i);
    assert.match(refresh, /Path=\/api\/auth/);

    // The token identifies the user but carries no role
    const token = cookieValue(sessionFrom(res.cookies), 'access_token');
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
    assert.equal(payload.role, undefined);
    assert.equal(payload.typ, 'access');

    const me = await api('GET', '/api/auth/me', { token: sessionFrom(res.cookies) });
    assert.equal(me.status, 200);
    assert.equal(me.data.role, 'admin');
    assert.equal((await api('GET', '/api/auth/me')).status, 401);
  });

  test('state-changing requests without X-Requested-With are refused (CSRF)', async () => {
    const { token } = await registerOrg('CsrfCo');
    const res = await api('POST', '/api/tasks', { token, body: { title: 'forged' }, csrf: false });
    assert.equal(res.status, 403);
    const ok = await api('POST', '/api/tasks', { token, body: { title: 'real' } });
    assert.equal(ok.status, 201);
  });

  test('refresh token issues a new access token; it cannot be used as one', async () => {
    const { token } = await registerOrg('RefreshCo');
    const refreshOnly = `refresh_token=${cookieValue(token, 'refresh_token')}`;

    // A refresh token is not accepted in place of an access token
    assert.equal((await api('GET', '/api/tasks', { token: `access_token=${cookieValue(token, 'refresh_token')}` })).status, 401);

    const res = await api('POST', '/api/auth/refresh', { token: refreshOnly });
    assert.equal(res.status, 200);
    const fresh = sessionFrom(res.cookies);
    assert.ok(cookieValue(fresh, 'access_token'));
    assert.equal((await api('GET', '/api/tasks', { token: fresh })).status, 200);

    assert.equal((await api('POST', '/api/auth/refresh')).status, 401);
  });

  test('logout clears cookies; logout-all revokes every existing session', async () => {
    const admin = await registerOrg('LogoutCo');
    const login = await api('POST', '/api/auth/login', { body: { email: admin.email, password: 'password123' } });
    const otherDevice = sessionFrom(login.cookies);

    const logout = await api('POST', '/api/auth/logout', { token: admin.token });
    assert.equal(logout.status, 200);
    assert.ok(logout.cookies.some(c => c.startsWith('access_token=;')));

    // Signing out everywhere from one device kills the other device's tokens,
    // including its refresh token
    assert.equal((await api('POST', '/api/auth/logout-all', { token: admin.token })).status, 200);
    assert.equal((await api('GET', '/api/tasks', { token: admin.token })).status, 401);
    assert.equal((await api('GET', '/api/tasks', { token: otherDevice })).status, 401);
    assert.equal((await api('POST', '/api/auth/refresh', { token: otherDevice })).status, 401);

    // A new login works again
    const again = await api('POST', '/api/auth/login', { body: { email: admin.email, password: 'password123' } });
    assert.equal((await api('GET', '/api/tasks', { token: sessionFrom(again.cookies) })).status, 200);
  });

  test('Google endpoints report not configured', async () => {
    assert.deepEqual((await api('GET', '/api/auth/providers')).data, { google: false });
    assert.equal((await api('GET', '/api/auth/google')).status, 404);
  });

  // ── privilege escalation ────────────────────
  test('tenant admins cannot grant super_admin or change their own role', async () => {
    const admin = await registerOrg('EscalateCo');
    const member = await invite(admin.token, 'member');

    const inviteSuper = await api('POST', '/api/orgs/invite', {
      token: admin.token,
      body: { email: uniqueEmail('s'), password: 'password123', username: 'S', role: 'super_admin' },
    });
    assert.equal(inviteSuper.status, 400);

    const patchSuper = await api('PATCH', `/api/orgs/members/${member.user.id}`, { token: admin.token, body: { role: 'super_admin' } });
    assert.equal(patchSuper.status, 400);
    const roleSuper = await api('PATCH', `/api/orgs/members/${member.user.id}/role`, { token: admin.token, body: { role: 'super_admin' } });
    assert.equal(roleSuper.status, 400);

    const selfChange = await api('PATCH', `/api/orgs/members/${admin.user.id}`, { token: admin.token, body: { role: 'member' } });
    assert.equal(selfChange.status, 400);

    const missing = await api('PATCH', `/api/orgs/members/${admin.user.id.replace(/.$/, '0')}/role`, { token: admin.token, body: { role: 'viewer' } });
    assert.equal(missing.status, 404);
  });

  test('role changes and deletions take effect on the next request', async () => {
    const admin = await registerOrg('DemoteCo');
    const member = await invite(admin.token, 'member');

    await createTask(member.token, { title: 'before demotion' });

    const demote = await api('PATCH', `/api/orgs/members/${member.user.id}/role`, { token: admin.token, body: { role: 'viewer' } });
    assert.equal(demote.status, 200);
    const afterDemote = await api('POST', '/api/tasks', { token: member.token, body: { title: 'after demotion' } });
    assert.equal(afterDemote.status, 403);

    const del = await api('DELETE', `/api/orgs/members/${member.user.id}`, { token: admin.token });
    assert.equal(del.status, 200, JSON.stringify(del.data)); // works even though they created a task
    const afterDelete = await api('GET', '/api/tasks', { token: member.token });
    assert.equal(afterDelete.status, 401);
  });

  // ── tenant isolation ────────────────────────
  test('organizations cannot see or touch each other\'s tasks', async () => {
    const a = await registerOrg('IsoA');
    const b = await registerOrg('IsoB');
    const task = await createTask(a.token, { title: 'A secret' });

    const list = await api('GET', '/api/tasks', { token: b.token });
    assert.ok(!list.data.some(t => t.id === task.id));

    assert.equal((await api('PUT', `/api/tasks/${task.id}`, { token: b.token, body: { title: 'pwned' } })).status, 404);
    assert.equal((await api('DELETE', `/api/tasks/${task.id}`, { token: b.token })).status, 404);

    const members = await api('GET', '/api/orgs/members', { token: b.token });
    assert.ok(!members.data.some(m => m.id === a.user.id));
  });

  test('tasks cannot be assigned to users in another organization', async () => {
    const a = await registerOrg('AssignA');
    const b = await registerOrg('AssignB');
    const res = await api('POST', '/api/tasks', { token: a.token, body: { title: 'x', assigned_to: b.user.id } });
    assert.equal(res.status, 400);
  });

  test('invalid ids, statuses and dates are 400/404, not 500', async () => {
    const a = await registerOrg('InputCo');
    assert.equal((await api('PUT', '/api/tasks/not-a-uuid', { token: a.token, body: { title: 'x' } })).status, 404);
    assert.equal((await api('POST', '/api/tasks', { token: a.token, body: { title: 'x', status: 'nope' } })).status, 400);
    assert.equal((await api('POST', '/api/tasks', { token: a.token, body: { title: 'x', due_date: '31/12/2030' } })).status, 400);
    assert.equal((await api('DELETE', '/api/orgs/members/not-a-uuid', { token: a.token })).status, 404);
  });

  // ── member / viewer rules ───────────────────
  test('members see tasks they created or are assigned; assignees can only change status', async () => {
    const admin = await registerOrg('MemberCo');
    const member = await invite(admin.token, 'member');
    const viewer = await invite(admin.token, 'viewer');

    const own = await createTask(member.token, { title: 'mine' });
    const assigned = await createTask(admin.token, { title: 'for member', assigned_to: member.user.id });
    const other = await createTask(admin.token, { title: 'not for member' });

    const ids = (await api('GET', '/api/tasks', { token: member.token })).data.map(t => t.id);
    assert.ok(ids.includes(own.id) && ids.includes(assigned.id) && !ids.includes(other.id));

    const statusOnly = await api('PUT', `/api/tasks/${assigned.id}`, {
      token: member.token, body: { status: 'done', title: 'renamed' },
    });
    assert.equal(statusOnly.status, 200);
    assert.equal(statusOnly.data.status, 'done');
    assert.equal(statusOnly.data.title, 'for member');

    assert.equal((await api('DELETE', `/api/tasks/${assigned.id}`, { token: member.token })).status, 403);
    assert.equal((await api('PUT', `/api/tasks/${other.id}`, { token: member.token, body: { status: 'done' } })).status, 404);

    // Members can list colleagues to pick an assignee, but get no roles
    const members = await api('GET', '/api/orgs/members', { token: member.token });
    assert.equal(members.status, 200);
    assert.equal(members.data[0].role, undefined);

    // Viewers are read-only
    assert.equal((await api('POST', '/api/tasks', { token: viewer.token, body: { title: 'x' } })).status, 403);
    assert.equal((await api('GET', '/api/orgs/members', { token: viewer.token })).status, 403);
  });

  test('due dates round-trip as YYYY-MM-DD', async () => {
    const a = await registerOrg('DateCo');
    const task = await createTask(a.token, { title: 'dated', due_date: '2030-01-15' });
    assert.equal(task.due_date, '2030-01-15');
  });

  // ── attachments ─────────────────────────────
  test('attachments are only served to users who can see the task', async () => {
    const a = await registerOrg('FileA');
    const b = await registerOrg('FileB');
    const png = Buffer.from('89504e470d0a1a0a', 'hex');

    const form = new FormData();
    form.append('title', 'with file');
    form.append('attachments', new Blob([png], { type: 'image/png' }), 'pic.png');
    const created = await api('POST', '/api/tasks', { token: a.token, form });
    assert.equal(created.status, 201, JSON.stringify(created.data));
    const file = created.data.attachments[0];
    assert.match(file.filename, /^[0-9a-f]{32}\.png$/);

    const url = `/api/tasks/${created.data.id}/attachments/${file.filename}`;
    const own = await api('GET', url, { token: a.token });
    assert.equal(own.status, 200);
    assert.deepEqual(Buffer.from(own.data), png);

    assert.equal((await api('GET', url, { token: b.token })).status, 404);
    assert.equal((await api('GET', url)).status, 401);
    // Uploads are never served statically (unknown paths get the web app's HTML or a 404)
    const direct = await api('GET', `/uploads/${file.filename}`);
    assert.ok(!(direct.headers.get('content-type') || '').startsWith('image/'));
    assert.notDeepEqual(Buffer.from(direct.data instanceof ArrayBuffer ? direct.data : []), png);

    // Deleting the task removes the file from disk
    await api('DELETE', `/api/tasks/${created.data.id}`, { token: a.token });
    assert.equal(fs.existsSync(path.join(__dirname, '../uploads', file.filename)), false);
  });

  test('uploads with a disguised extension are rejected', async () => {
    const a = await registerOrg('UploadCo');
    const form = new FormData();
    form.append('title', 'sneaky');
    form.append('attachments', new Blob(['<script>alert(1)</script>'], { type: 'image/png' }), 'evil.html');
    const res = await api('POST', '/api/tasks', { token: a.token, form });
    assert.equal(res.status, 400);
  });

  // ── super admin ─────────────────────────────
  test('super admin audit log has one row per event with the right actor', async () => {
    const a = await registerOrg('SuperAuditCo');
    await createTask(a.token, { title: 'audited' });

    // Promote a fresh user to super_admin directly, as seed.js does
    const sa = await registerOrg('PlatformCo');
    await query("UPDATE users SET role = 'super_admin' WHERE id = $1", [sa.user.id]);

    const res = await api('GET', `/api/superaudit/logs?tenant_id=${a.user.orgId}&limit=200`, { token: sa.token });
    assert.equal(res.status, 200);
    const { rows } = await query('SELECT COUNT(*)::int AS n FROM audit_logs WHERE org_id = $1', [a.user.orgId]);
    assert.equal(res.data.logs.length, rows[0].n);
    assert.equal(res.data.total, rows[0].n);
    assert.ok(res.data.logs.every(l => l.actor_email === a.email));

    // A tenant admin can't modify the super admin's account
    const stats = await api('GET', '/api/admin/stats', { token: sa.token });
    assert.equal(stats.status, 200);
    assert.equal(typeof stats.data.totalMembers, 'number');
    assert.equal((await api('GET', '/api/admin/stats', { token: a.token })).status, 403);
  });
});
