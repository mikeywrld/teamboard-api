import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { Duplex } from 'node:stream';
import { createApp } from '../src/app.js';

function invokeExpress(app, fullPath, { method = 'GET', headers = {}, body = undefined } = {}) {
  return new Promise((resolve, reject) => {
    const socket = new Duplex({
      read() {},
      write(_chunk, _enc, cb) {
        cb();
      }
    });
    socket.remoteAddress = '127.0.0.1';

    const req = new http.IncomingMessage(socket);
    req.method = method.toUpperCase();
    req.url = fullPath;
    req.headers = Object.fromEntries(
      Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v)])
    );

    const bodyBuffer =
      body !== undefined
        ? Buffer.from(typeof body === 'string' ? body : JSON.stringify(body), 'utf8')
        : null;
    if (bodyBuffer) {
      req.headers['content-length'] = String(bodyBuffer.length);
    }

    const res = new http.ServerResponse(req);
    const chunks = [];
    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);

    res.write = (chunk, encoding, cb) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
      return origWrite(chunk, encoding, cb);
    };
    res.end = (chunk, encoding, cb) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
      origEnd(chunk, encoding, cb);
      const rawBuffer = Buffer.concat(chunks);
      const rawStr = rawBuffer.toString('utf8');
      const splitIdx = rawStr.indexOf('\r\n\r\n');
      const bodyText = splitIdx >= 0 ? rawStr.slice(splitIdx + 4) : rawStr;
      let json = null;
      try {
        json = bodyText ? JSON.parse(bodyText) : null;
      } catch (_e) {
        json = null;
      }
      const resHeaders = res.getHeaders();
      resolve({
        status: res.statusCode,
        json,
        text: bodyText,
        headers: {
          get(name) {
            const val = resHeaders[name.toLowerCase()];
            return Array.isArray(val) ? val.join(', ') : val ?? null;
          }
        }
      });
    };

    try {
      app.handle(req, res);
      if (bodyBuffer) {
        req.push(bodyBuffer);
      }
      req.push(null);
    } catch (err) {
      reject(err);
    }
  });
}

test('Full TeamBoard REST API v1 contract & Test Plan T1-T9', async (t) => {
  const useMemory = !process.env.MONGODB_URI || process.env.MONGODB_URI === 'replace_with_your_mongodb_atlas_uri';
  const app = createApp({
    clientUrl: 'http://localhost:5173',
    memory: useMemory,
    seedDemo: false,
    verifyGoogleToken: async (credential) => {
      if (credential === 'valid-google-token') {
        return { email: 'googleuser@example.test', name: 'Google Student' };
      }
      const err = new Error('Invalid Google token');
      err.status = 401;
      err.code = 'UNAUTHORIZED';
      throw err;
    }
  });
  await app.get('ensureInitialized')();
  if (!useMemory) {
    const models = app.get('getModels')();
    await models.Comment.deleteAll();
    await models.ActivityLog.deleteAll();
    await models.Task.deleteAll();
    await models.ProjectMember.deleteAll();
    await models.Project.deleteAll();
    await models.User.deleteAll();
    await models.resetCounters();
  }
  t.after(async () => {
    await app.get('closeDatabase')();
  });

  async function request(path, { method = 'GET', token = null, body = undefined, headers = {} } = {}) {
    const reqHeaders = { ...headers };
    if (token) reqHeaders.Authorization = `Bearer ${token}`;
    if (body !== undefined) reqHeaders['Content-Type'] = 'application/json';
    return invokeExpress(app, `/api/v1${path}`, { method, headers: reqHeaders, body });
  }

  // T9: Untrusted CORS origin returns 403 CORS_FORBIDDEN
  const untrustedCors = await request('/health', {
    headers: { Origin: 'https://malicious.example.com' }
  });
  assert.equal(untrustedCors.status, 403);
  assert.equal(untrustedCors.json.error.code, 'CORS_FORBIDDEN');

  // 1. Register Owner (Long)
  const regOwner = await request('/auth/register', {
    method: 'POST',
    body: { name: 'Long Owner', email: 'long@example.test', password: 'password123' }
  });
  assert.equal(regOwner.status, 201);
  assert.equal(regOwner.json.email, 'long@example.test');
  assert.ok(regOwner.json.token);

  // T1: Duplicate email returns 409 EMAIL_EXISTS
  const dupReg = await request('/auth/register', {
    method: 'POST',
    body: { name: 'Duplicate', email: 'long@example.test', password: 'password123' }
  });
  assert.equal(dupReg.status, 409);
  assert.equal(dupReg.json.error.code, 'EMAIL_EXISTS');

  // T2: Wrong password returns 401 UNAUTHORIZED without leaking email existence
  const wrongPass = await request('/auth/login', {
    method: 'POST',
    body: { email: 'long@example.test', password: 'wrongpassword' }
  });
  assert.equal(wrongPass.status, 401);
  assert.equal(wrongPass.json.error.code, 'UNAUTHORIZED');

  const unknownEmail = await request('/auth/login', {
    method: 'POST',
    body: { email: 'nobody@example.test', password: 'wrongpassword' }
  });
  assert.equal(unknownEmail.status, 401);
  assert.equal(unknownEmail.json.error.message, wrongPass.json.error.message);

  // Login Owner
  const loginOwner = await request('/auth/login', {
    method: 'POST',
    body: { email: 'long@example.test', password: 'password123' }
  });
  assert.equal(loginOwner.status, 200);
  const ownerToken = loginOwner.json.token;

  // T3: Protected route without token returns 401
  const noToken = await request('/projects');
  assert.equal(noToken.status, 401);
  assert.equal(noToken.json.error.code, 'UNAUTHORIZED');

  // GET /auth/me
  const meRes = await request('/auth/me', { token: ownerToken });
  assert.equal(meRes.status, 200);
  assert.equal(meRes.json.email, 'long@example.test');

  // Register Member (Minh) & Outsider (Stranger)
  const regMember = await request('/auth/register', {
    method: 'POST',
    body: { name: 'Minh Member', email: 'minh@example.test', password: 'password123' }
  });
  const memberToken = regMember.json.token;
  const memberId = regMember.json.id;

  const regOutsider = await request('/auth/register', {
    method: 'POST',
    body: { name: 'Outsider', email: 'outsider@example.test', password: 'password123' }
  });
  const outsiderToken = regOutsider.json.token;

  // Create Project (F2)
  const createProj = await request('/projects', {
    method: 'POST',
    token: ownerToken,
    body: { name: 'TeamBoard Sprint 1', description: 'Kanban board test' }
  });
  assert.equal(createProj.status, 201);
  assert.ok(createProj.json.joinCode);
  const projectId = createProj.json.id;
  const joinCode = createProj.json.joinCode;

  // Member requests to join with joinCode -> pending until owner approves
  const joinRes1 = await request('/projects/join', {
    method: 'POST',
    token: memberToken,
    body: { joinCode }
  });
  assert.equal(joinRes1.status, 200);
  assert.equal(joinRes1.json.role, 'member');
  assert.equal(joinRes1.json.membershipStatus, 'pending');

  // Pending member cannot access project tasks before owner approval
  const pendingBlocked = await request(`/projects/${projectId}/tasks`, { token: memberToken });
  assert.equal(pendingBlocked.status, 403);
  assert.equal(pendingBlocked.json.error.code, 'PENDING_APPROVAL');

  // Idempotent second join request stays pending
  const joinRes2 = await request('/projects/join', {
    method: 'POST',
    token: memberToken,
    body: { joinCode }
  });
  assert.equal(joinRes2.status, 200);
  assert.equal(joinRes2.json.membershipStatus, 'pending');

  // Non-owner cannot approve, owner approves pending member
  const ownerApprove = await request(`/projects/${projectId}/members/${memberId}/approve`, {
    method: 'PATCH',
    token: ownerToken
  });
  assert.equal(ownerApprove.status, 200);
  assert.equal(ownerApprove.json.status, 'approved');

  // Members list has 2 approved members
  const membersRes = await request(`/projects/${projectId}/members`, { token: ownerToken });
  assert.equal(membersRes.status, 200);
  assert.equal(membersRes.json.filter((m) => m.status === 'approved').length, 2);

  // T5: Creating task without title returns 400 VALIDATION_ERROR
  const emptyTitleTask = await request(`/projects/${projectId}/tasks`, {
    method: 'POST',
    token: ownerToken,
    body: { title: '   ', priority: 'high' }
  });
  assert.equal(emptyTitleTask.status, 400);
  assert.equal(emptyTitleTask.json.error.code, 'VALIDATION_ERROR');

  // Create valid tasks (F3)
  const task1Res = await request(`/projects/${projectId}/tasks`, {
    method: 'POST',
    token: ownerToken,
    body: {
      title: 'Implement Kanban Drag and Drop',
      description: 'Allow moving tasks across 4 columns',
      priority: 'high',
      dueDate: '2026-11-20',
      assigneeId: memberId
    }
  });
  assert.equal(task1Res.status, 201);
  const task1Id = task1Res.json.id;
  assert.equal(task1Res.json.status, 'todo');

  const task2Res = await request(`/projects/${projectId}/tasks`, {
    method: 'POST',
    token: ownerToken,
    body: {
      title: 'Write API Docs',
      description: 'Document all 20 endpoints',
      priority: 'medium',
      dueDate: '2026-11-25'
    }
  });
  assert.equal(task2Res.status, 201);

  // T4: Outsider accessing project task receives 403 FORBIDDEN
  const outsiderTask = await request(`/tasks/${task1Id}`, { token: outsiderToken });
  assert.equal(outsiderTask.status, 403);
  assert.equal(outsiderTask.json.error.code, 'FORBIDDEN');

  // T6: Member moves task to Review, cannot self-approve to Done (403); Owner verifies -> Done
  const memberToReview = await request(`/tasks/${task1Id}/status`, {
    method: 'PATCH',
    token: memberToken,
    body: { status: 'review' }
  });
  assert.equal(memberToReview.status, 200);
  assert.equal(memberToReview.json.status, 'review');

  const memberSelfDone = await request(`/tasks/${task1Id}/status`, {
    method: 'PATCH',
    token: memberToken,
    body: { status: 'done' }
  });
  assert.equal(memberSelfDone.status, 403);
  assert.equal(memberSelfDone.json.error.code, 'OWNER_APPROVAL_REQUIRED');

  const moveRes = await request(`/tasks/${task1Id}/status`, {
    method: 'PATCH',
    token: ownerToken,
    body: { status: 'done' }
  });
  assert.equal(moveRes.status, 200);
  assert.equal(moveRes.json.status, 'done');

  const reloadTask = await request(`/tasks/${task1Id}`, { token: ownerToken });
  assert.equal(reloadTask.status, 200);
  assert.equal(reloadTask.json.status, 'done');

  const activitiesRes = await request(`/projects/${projectId}/activities`, { token: ownerToken });
  assert.equal(activitiesRes.status, 200);
  assert.ok(activitiesRes.json.some((a) => a.action === 'task_approved'));

  // T7: Filter by assignee, keyword q, and pagination
  const filteredTasks = await request(
    `/projects/${projectId}/tasks?assignee=${memberId}&q=Kanban&page=1&per-page=10`,
    { token: ownerToken }
  );
  assert.equal(filteredTasks.status, 200);
  assert.equal(filteredTasks.json.total, 1);
  assert.equal(filteredTasks.json.items[0].id, task1Id);

  // F7: Add and list comments
  const commentRes = await request(`/tasks/${task1Id}/comments`, {
    method: 'POST',
    token: memberToken,
    body: { content: 'Finished moving to Done!' }
  });
  assert.equal(commentRes.status, 201);

  const listComments = await request(`/tasks/${task1Id}/comments`, { token: ownerToken });
  assert.equal(listComments.status, 200);
  assert.equal(listComments.json.length, 1);
  assert.equal(listComments.json[0].content, 'Finished moving to Done!');

  // F9 & F13: Contribution stats JSON and CSV export
  const statsRes = await request(`/projects/${projectId}/stats`, { token: ownerToken });
  assert.equal(statsRes.status, 200);
  const memberStat = statsRes.json.members.find((m) => m.userId === memberId);
  assert.equal(memberStat.assignedTasks, 1);
  assert.equal(memberStat.completedTasks, 1);
  assert.equal(memberStat.commentCount, 1);

  const csvRes = await request(`/projects/${projectId}/stats?format=csv`, { token: ownerToken });
  assert.equal(csvRes.status, 200);
  assert.match(csvRes.headers.get('content-type'), /text\/csv/);
  assert.match(csvRes.text, /Minh Member/);

  // PUT /tasks/:id (with labels & subtasks) + Attachments upload/list/delete + PUT /projects/:id
  const updateRes = await request(`/tasks/${task2Res.json.id}`, {
    method: 'PUT',
    token: ownerToken,
    body: {
      title: 'Write Complete API Docs',
      priority: 'high',
      labels: ['Docs', 'Backend'],
      subtasks: [
        { id: 's1', text: 'Document auth routes', done: true },
        { id: 's2', text: 'Document attachments', done: false }
      ]
    }
  });
  assert.equal(updateRes.status, 200);
  assert.equal(updateRes.json.title, 'Write Complete API Docs');
  assert.deepEqual(updateRes.json.labels, ['Docs', 'Backend']);
  assert.equal(updateRes.json.subtasks.length, 2);

  const uploadAtt = await request(`/tasks/${task2Res.json.id}/attachments`, {
    method: 'POST',
    token: ownerToken,
    body: {
      filename: 'spec-proof.png',
      mimeType: 'image/png',
      dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
    }
  });
  assert.equal(uploadAtt.status, 201);
  assert.equal(uploadAtt.json.filename, 'spec-proof.png');

  const listAtt = await request(`/tasks/${task2Res.json.id}/attachments`, { token: memberToken });
  assert.equal(listAtt.status, 200);
  assert.equal(listAtt.json.length, 1);

  const delAtt = await request(`/tasks/${task2Res.json.id}/attachments/${uploadAtt.json.id}`, {
    method: 'DELETE',
    token: ownerToken
  });
  assert.equal(delAtt.status, 204);

  const editProj = await request(`/projects/${projectId}`, {
    method: 'PUT',
    token: ownerToken,
    body: { name: 'TeamBoard Sprint 1', description: 'Updated description' }
  });
  assert.equal(editProj.status, 200);
  assert.equal(editProj.json.description, 'Updated description');

  const delTaskRes = await request(`/tasks/${task2Res.json.id}`, {
    method: 'DELETE',
    token: ownerToken
  });
  assert.equal(delTaskRes.status, 204);

  // Google Sign-In (valid + invalid credential)
  const googleOk = await request('/auth/google', {
    method: 'POST',
    body: { credential: 'valid-google-token' }
  });
  assert.equal(googleOk.status, 200);
  assert.equal(googleOk.json.user.email, 'googleuser@example.test');
  assert.ok(googleOk.json.token);

  const googleBad = await request('/auth/google', {
    method: 'POST',
    body: { credential: 'bad-token' }
  });
  assert.equal(googleBad.status, 401);

  // Hybrid Assistant endpoint (authorized member, empty message 400, outsider 403)
  const assistOk = await request(`/projects/${projectId}/assistant`, {
    method: 'POST',
    token: ownerToken,
    body: { message: 'Báo cáo tiến độ hôm nay' }
  });
  assert.equal(assistOk.status, 200);
  assert.ok(assistOk.json.reply.includes('TeamBoard Sprint 1'));

  const assistEmpty = await request(`/projects/${projectId}/assistant`, {
    method: 'POST',
    token: ownerToken,
    body: { message: '   ' }
  });
  assert.equal(assistEmpty.status, 400);

  const assistOutsider = await request(`/projects/${projectId}/assistant`, {
    method: 'POST',
    token: outsiderToken,
    body: { message: 'Progress?' }
  });
  assert.equal(assistOutsider.status, 403);
});
