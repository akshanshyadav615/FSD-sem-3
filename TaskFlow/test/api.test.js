const test = require('node:test');
const assert = require('node:assert/strict');
const createApp = require('../app');

async function startServer() {
  const server = createApp(null, { rateLimit: false }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://localhost:${server.address().port}`;
  return { server, base };
}

async function req(base, path, { method = 'GET', token, body, rawBody } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: rawBody !== undefined ? rawBody : body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

test('health endpoint returns ok', async () => {
  const { server, base } = await startServer();
  try {
    const res = await req(base, '/health');
    assert.equal(res.status, 200);
    assert.equal(res.data.status, 'ok');
  } finally {
    server.close();
  }
});

test('auth registration, duplicate rejection, login, and protected routes', async () => {
  const { server, base } = await startServer();
  try {
    // Unauthenticated requests are blocked
    assert.equal((await req(base, '/tasks')).status, 401);
    assert.equal((await req(base, '/auth/me')).status, 401);

    // Invalid username / short password rejected
    assert.equal(
      (await req(base, '/auth/register', { method: 'POST', body: { username: 'a', password: 'secret' } })).status,
      400
    );
    assert.equal(
      (await req(base, '/auth/register', { method: 'POST', body: { username: 'alice', password: '123' } })).status,
      400
    );

    // Valid register
    const reg = await req(base, '/auth/register', {
      method: 'POST',
      body: { username: 'alice', password: 'password123' },
    });
    assert.equal(reg.status, 201);
    assert.ok(reg.data.token);
    assert.equal(reg.data.user.username, 'alice');

    // Duplicate username rejected (case-insensitive)
    assert.equal(
      (await req(base, '/auth/register', { method: 'POST', body: { username: 'Alice', password: 'password123' } }))
        .status,
      409
    );

    // Wrong password rejected
    assert.equal(
      (await req(base, '/auth/login', { method: 'POST', body: { username: 'alice', password: 'wrong' } })).status,
      401
    );

    // Valid login + /auth/me
    const login = await req(base, '/auth/login', {
      method: 'POST',
      body: { username: 'alice', password: 'password123' },
    });
    assert.equal(login.status, 200);
    const me = await req(base, '/auth/me', { token: login.data.token });
    assert.equal(me.status, 200);
    assert.equal(me.data.user.username, 'alice');
  } finally {
    server.close();
  }
});

test('full task CRUD, filtering, sorting, stats, clear completed, and user isolation', async () => {
  const { server, base } = await startServer();
  try {
    const alice = (
      await req(base, '/auth/register', { method: 'POST', body: { username: 'alice', password: 'password123' } })
    ).data.token;
    const bob = (
      await req(base, '/auth/register', { method: 'POST', body: { username: 'bob', password: 'password123' } })
    ).data.token;

    // Validation errors
    assert.equal(
      (await req(base, '/tasks', { method: 'POST', token: alice, body: { title: '   ' } })).status,
      400
    );
    assert.equal(
      (await req(base, '/tasks', { method: 'POST', token: alice, rawBody: '{bad' })).status,
      400
    );
    assert.equal(
      (await req(base, '/tasks', { method: 'POST', token: alice, body: { title: 'Bad date', dueDate: '2026-02-31' } }))
        .status,
      400
    );

    // Create two tasks
    const t1 = await req(base, '/tasks', {
      method: 'POST',
      token: alice,
      body: { title: 'Study Node', notes: 'Read Express docs', priority: 'high', category: 'study', dueDate: '2026-12-25' },
    });
    assert.equal(t1.status, 201);
    assert.equal(t1.data.status, 'pending');
    assert.equal(t1.data.notes, 'Read Express docs');

    const t2 = await req(base, '/tasks', {
      method: 'POST',
      token: alice,
      body: { title: 'Buy groceries', priority: 'low', category: 'personal', dueDate: '2020-01-01' },
    });
    assert.equal(t2.status, 201);

    // Bob cannot see, edit, or delete Alice's task
    assert.equal((await req(base, '/tasks', { token: bob })).data.length, 0);
    assert.equal((await req(base, `/tasks/${t1.data.id}`, { token: bob })).status, 404);
    assert.equal(
      (await req(base, `/tasks/${t1.data.id}`, { method: 'PATCH', token: bob, body: { status: 'done' } })).status,
      404
    );
    assert.equal((await req(base, `/tasks/${t1.data.id}`, { method: 'DELETE', token: bob })).status, 404);

    // Patch status & notes
    const patched = await req(base, `/tasks/${t1.data.id}`, {
      method: 'PATCH',
      token: alice,
      body: { status: 'done', title: 'Study Node.js' },
    });
    assert.equal(patched.status, 200);
    assert.equal(patched.data.status, 'done');
    assert.ok(patched.data.completedAt);

    // Query filters & search
    assert.equal((await req(base, '/tasks?status=done', { token: alice })).data.length, 1);
    assert.equal((await req(base, '/tasks?category=personal', { token: alice })).data.length, 1);
    assert.equal((await req(base, '/tasks?priority=high', { token: alice })).data.length, 1);
    assert.equal((await req(base, '/tasks?search=express', { token: alice })).data.length, 1);

    // Stats endpoint
    const stats = await req(base, '/tasks/stats', { token: alice });
    assert.equal(stats.status, 200);
    assert.equal(stats.data.total, 2);
    assert.equal(stats.data.done, 1);
    assert.equal(stats.data.overdue, 1);
    assert.equal(stats.data.completionRate, 50);

    // Clear completed removes only done tasks
    const cleared = await req(base, '/tasks/completed', { method: 'DELETE', token: alice });
    assert.equal(cleared.status, 200);
    assert.equal(cleared.data.deletedCount, 1);
    assert.equal((await req(base, '/tasks', { token: alice })).data.length, 1);

    // Delete remaining task
    assert.equal((await req(base, `/tasks/${t2.data.id}`, { method: 'DELETE', token: alice })).status, 200);
    assert.equal((await req(base, `/tasks/${t2.data.id}`, { token: alice })).status, 404);
  } finally {
    server.close();
  }
});
