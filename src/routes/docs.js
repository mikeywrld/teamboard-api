import { Router } from 'express';

const ENDPOINTS = [
  {
    group: 'Auth',
    method: 'POST',
    path: '/api/v1/auth/register',
    auth: 'No',
    status: 201,
    summary: 'Register a new student account (hashes password with bcryptjs)',
    requestExample: { name: 'Hoang Long', email: 'long@student.uit.edu.vn', password: 'password123' },
    responseExample: { id: 1, name: 'Hoang Long', email: 'long@student.uit.edu.vn', token: '<jwt>', user: { id: 1, name: 'Hoang Long', email: 'long@student.uit.edu.vn' } }
  },
  {
    group: 'Auth',
    method: 'POST',
    path: '/api/v1/auth/login',
    auth: 'No',
    status: 200,
    summary: 'Authenticate and receive a stateless JWT token',
    requestExample: { email: 'long@student.uit.edu.vn', password: 'password123' },
    responseExample: { token: '<jwt>', user: { id: 1, name: 'Hoang Long', email: 'long@student.uit.edu.vn' } }
  },
  {
    group: 'Auth',
    method: 'POST',
    path: '/api/v1/auth/google',
    auth: 'No',
    status: 200,
    summary: 'Sign in or register using a verified Google Identity Services ID token',
    requestExample: { credential: '<google_id_token>' },
    responseExample: { token: '<jwt>', user: { id: 1, name: 'Hoang Long', email: 'long@student.uit.edu.vn' } }
  },
  {
    group: 'Auth',
    method: 'GET',
    path: '/api/v1/auth/me',
    auth: 'Bearer JWT',
    status: 200,
    summary: 'Get current authenticated user profile',
    requestExample: null,
    responseExample: { id: 1, name: 'Hoang Long', email: 'long@student.uit.edu.vn' }
  },
  {
    group: 'Projects',
    method: 'GET',
    path: '/api/v1/projects',
    auth: 'Bearer JWT',
    status: 200,
    summary: 'List projects where current user is a member',
    requestExample: null,
    responseExample: [{ id: 1, name: 'TeamBoard – MSIS207 Final Project', joinCode: 'TB-MSIS207', role: 'owner', memberCount: 1, taskCount: 7, doneCount: 3 }]
  },
  {
    group: 'Projects',
    method: 'POST',
    path: '/api/v1/projects',
    auth: 'Bearer JWT',
    status: 201,
    summary: 'Create a project and generate a unique join code',
    requestExample: { name: 'MSIS207 Sprint 1', description: 'Kanban workspace for final project' },
    responseExample: { id: 2, name: 'MSIS207 Sprint 1', joinCode: 'TB-9X4K2P', role: 'owner', memberCount: 1, taskCount: 0, doneCount: 0 }
  },
  {
    group: 'Projects',
    method: 'POST',
    path: '/api/v1/projects/join',
    auth: 'Bearer JWT',
    status: 200,
    summary: 'Request to join a project via joinCode (starts as pending until owner approves)',
    requestExample: { joinCode: 'TB-MSIS207' },
    responseExample: { id: 1, name: 'TeamBoard – MSIS207 Final Project', joinCode: 'TB-MSIS207', role: 'member', membershipStatus: 'pending' }
  },
  {
    group: 'Projects',
    method: 'GET',
    path: '/api/v1/projects/:id',
    auth: 'Bearer JWT (Member)',
    status: 200,
    summary: 'Get project details and summary counts',
    requestExample: null,
    responseExample: { id: 1, name: 'TeamBoard – MSIS207 Final Project', joinCode: 'TB-MSIS207', role: 'owner', memberCount: 1, taskCount: 7, doneCount: 3 }
  },
  {
    group: 'Projects',
    method: 'PUT',
    path: '/api/v1/projects/:id',
    auth: 'Bearer JWT (Owner)',
    status: 200,
    summary: 'Owner updates project name and description',
    requestExample: { name: 'CampusFood v2', description: 'Updated scope' },
    responseExample: { id: 1, name: 'CampusFood v2', description: 'Updated scope', role: 'owner' }
  },
  {
    group: 'Projects',
    method: 'DELETE',
    path: '/api/v1/projects/:id',
    auth: 'Bearer JWT (Owner)',
    status: 204,
    summary: 'Delete project and its dependent tasks, comments, memberships, and logs',
    requestExample: null,
    responseExample: null
  },
  {
    group: 'Projects',
    method: 'GET',
    path: '/api/v1/projects/:id/members',
    auth: 'Bearer JWT (Member)',
    status: 200,
    summary: 'List approved project members (owners also receive pending join requests)',
    requestExample: null,
    responseExample: [{ id: 1, userId: 1, name: 'Hoang Long', email: 'long@student.uit.edu.vn', role: 'owner', status: 'approved' }]
  },
  {
    group: 'Projects',
    method: 'PATCH',
    path: '/api/v1/projects/:id/members/:userId/approve',
    auth: 'Bearer JWT (Owner)',
    status: 200,
    summary: 'Owner approves a pending join request into active project membership',
    requestExample: null,
    responseExample: { id: 2, userId: 2, name: 'Minh Khoa', email: 'khoa@teamboard.demo', role: 'member', status: 'approved' }
  },
  {
    group: 'Projects',
    method: 'DELETE',
    path: '/api/v1/projects/:id/members/:userId',
    auth: 'Bearer JWT (Owner)',
    status: 204,
    summary: 'Owner rejects a pending join request or removes a non-owner member',
    requestExample: null,
    responseExample: null
  },
  {
    group: 'Tasks',
    method: 'GET',
    path: '/api/v1/projects/:id/tasks',
    auth: 'Bearer JWT (Member)',
    status: 200,
    summary: 'List tasks with ?status=&assignee=&priority=&q=&sort=&page=&per-page=',
    requestExample: null,
    responseExample: { items: [{ id: 1, title: 'Design MongoDB Collections', status: 'done', priority: 'high', dueDate: '2026-11-22', dueAlert: 'completed' }], page: 1, perPage: 20, total: 7, totalPages: 1 }
  },
  {
    group: 'Tasks',
    method: 'GET',
    path: '/api/v1/tasks/:id/attachments',
    auth: 'Bearer JWT (Member)',
    status: 200,
    summary: 'List file & image attachments on a task',
    requestExample: null,
    responseExample: [{ id: 1, filename: 'mockup.png', mimeType: 'image/png', size: 12450, dataUrl: 'data:image/png;base64,...' }]
  },
  {
    group: 'Tasks',
    method: 'POST',
    path: '/api/v1/tasks/:id/attachments',
    auth: 'Bearer JWT (Member)',
    status: 201,
    summary: 'Upload an image or document attachment (up to 2 MB) to a task',
    requestExample: { filename: 'ui-proof.png', mimeType: 'image/png', dataUrl: 'data:image/png;base64,...' },
    responseExample: { id: 1, filename: 'ui-proof.png', mimeType: 'image/png', size: 12450 }
  },
  {
    group: 'Tasks',
    method: 'DELETE',
    path: '/api/v1/tasks/:id/attachments/:attachmentId',
    auth: 'Bearer JWT (Member)',
    status: 204,
    summary: 'Delete an attachment from a task',
    requestExample: null,
    responseExample: null
  },
  {
    group: 'Tasks',
    method: 'POST',
    path: '/api/v1/projects/:id/tasks',
    auth: 'Bearer JWT (Member)',
    status: 201,
    summary: 'Create a task in the project (emits Socket.IO task:created)',
    requestExample: { title: 'Prepare final demo', description: '5-minute live walkthrough', priority: 'high', dueDate: '2026-12-10', assigneeId: 1 },
    responseExample: { id: 8, projectId: 1, title: 'Prepare final demo', status: 'todo', priority: 'high', dueDate: '2026-12-10', dueAlert: 'normal' }
  },
  {
    group: 'Tasks',
    method: 'GET',
    path: '/api/v1/tasks/:id',
    auth: 'Bearer JWT (Member)',
    status: 200,
    summary: 'Get task details along with its comments',
    requestExample: null,
    responseExample: { id: 1, title: 'Design MongoDB Collections', status: 'done', comments: [] }
  },
  {
    group: 'Tasks',
    method: 'PUT',
    path: '/api/v1/tasks/:id',
    auth: 'Bearer JWT (Member)',
    status: 200,
    summary: 'Update task title, description, assignee, priority, or dueDate',
    requestExample: { title: 'Prepare final demo (updated)', priority: 'medium' },
    responseExample: { id: 8, title: 'Prepare final demo (updated)', priority: 'medium', status: 'todo' }
  },
  {
    group: 'Tasks',
    method: 'PATCH',
    path: '/api/v1/tasks/:id/status',
    auth: 'Bearer JWT (Member)',
    status: 200,
    summary: 'Move task across Kanban columns (todo, doing, review, done), log activity, and broadcast via Socket.IO',
    requestExample: { status: 'done' },
    responseExample: { id: 8, status: 'done', dueAlert: 'completed' }
  },
  {
    group: 'Tasks',
    method: 'DELETE',
    path: '/api/v1/tasks/:id',
    auth: 'Bearer JWT (Member)',
    status: 204,
    summary: 'Delete task while preserving project activity audit log',
    requestExample: null,
    responseExample: null
  },
  {
    group: 'Comments',
    method: 'GET',
    path: '/api/v1/tasks/:id/comments',
    auth: 'Bearer JWT (Member)',
    status: 200,
    summary: 'List comments on a task chronologically',
    requestExample: null,
    responseExample: [{ id: 1, taskId: 1, content: 'Verified MongoDB indexes.', author: { id: 1, name: 'Hoang Long' } }]
  },
  {
    group: 'Comments',
    method: 'POST',
    path: '/api/v1/tasks/:id/comments',
    auth: 'Bearer JWT (Member)',
    status: 201,
    summary: 'Add a comment to a task, record activity log, and broadcast via Socket.IO',
    requestExample: { content: 'Ready for presentation!' },
    responseExample: { id: 5, taskId: 1, content: 'Ready for presentation!', author: { id: 1, name: 'Hoang Long' } }
  },
  {
    group: 'Analytics',
    method: 'GET',
    path: '/api/v1/projects/:id/activities',
    auth: 'Bearer JWT (Member)',
    status: 200,
    summary: 'List automated project activity logs (who did what and when)',
    requestExample: null,
    responseExample: [{ id: 1, action: 'task_moved', detail: 'review -> done', actor: { id: 1, name: 'Hoang Long' } }]
  },
  {
    group: 'Analytics',
    method: 'GET',
    path: '/api/v1/projects/:id/stats',
    auth: 'Bearer JWT (Member)',
    status: 200,
    summary: 'Get per-member contribution statistics (append ?format=csv to download CSV report)',
    requestExample: null,
    responseExample: { summary: { totalTasks: 7, doneCount: 3, overdueCount: 1, dueSoonCount: 2 }, members: [{ userId: 1, name: 'Hoang Long', assignedTasks: 7, completedTasks: 3, commentCount: 4, completionRate: 43 }] }
  },
  {
    group: 'Analytics',
    method: 'POST',
    path: '/api/v1/projects/:id/assistant',
    auth: 'Bearer JWT (Member)',
    status: 200,
    summary: 'Hybrid Gemini AI + Smart Fallback progress and to-do assistant grounded in live project data',
    requestExample: { message: 'Báo cáo tiến độ hôm nay và việc cần làm gấp?' },
    responseExample: { reply: 'Progress summary...', mode: 'gemini', model: 'gemini-2.5-flash', generatedAt: '2026-12-09T01:20:00.000Z' }
  },
  {
    group: 'System',
    method: 'GET',
    path: '/api/v1/health',
    auth: 'No',
    status: 200,
    summary: 'Server liveness & Render health check endpoint',
    requestExample: null,
    responseExample: { status: 'ok', service: 'teamboard-api', database: 'not-checked' }
  }
];

const ERROR_CODES = [
  { status: 400, code: 'VALIDATION_ERROR / INVALID_JSON', when: 'Missing required fields, invalid status/priority/date, or malformed JSON body' },
  { status: 401, code: 'UNAUTHORIZED', when: 'Missing/expired Bearer JWT token or wrong login credentials' },
  { status: 403, code: 'FORBIDDEN / CORS_FORBIDDEN', when: 'Non-member accessing project resources, non-owner deleting project, or disallowed CORS origin' },
  { status: 404, code: 'NOT_FOUND / PROJECT_NOT_FOUND / TASK_NOT_FOUND', when: 'Route or requested resource ID does not exist' },
  { status: 409, code: 'EMAIL_EXISTS', when: 'Attempting to register with an email already in use' },
  { status: 500, code: 'INTERNAL_ERROR', when: 'Unexpected server error' }
];

function buildOpenApiSpec(baseUrl) {
  const paths = {};
  for (const ep of ENDPOINTS) {
    const oasPath = ep.path.replace(/:([a-zA-Z0-9_]+)/g, '{$1}');
    if (!paths[oasPath]) paths[oasPath] = {};
    const op = {
      tags: [ep.group],
      summary: ep.summary,
      responses: {
        [String(ep.status)]: {
          description: 'Success',
          ...(ep.responseExample
            ? {
                content: {
                  'application/json': {
                    example: ep.responseExample
                  }
                }
              }
            : {})
        }
      }
    };
    if (ep.auth !== 'No') {
      op.security = [{ bearerAuth: [] }];
    }
    if (ep.requestExample) {
      op.requestBody = {
        required: true,
        content: {
          'application/json': {
            example: ep.requestExample
          }
        }
      };
    }
    paths[oasPath][ep.method.toLowerCase()] = op;
  }

  return {
    openapi: '3.0.3',
    info: {
      title: 'TeamBoard RESTful API v1',
      version: '1.0.0',
      description: 'TeamBoard: A Kanban-based Project Management Web App for Student Teams (MSIS207 — Hoang Long)'
    },
    servers: [{ url: baseUrl }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT'
        }
      }
    },
    paths
  };
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function createDocsRouter() {
  const router = Router();

  router.get('/openapi.json', (req, res) => {
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    res.json(buildOpenApiSpec(baseUrl));
  });

  router.get('/', (req, res) => {
    if (req.accepts(['html', 'json']) === 'json') {
      return res.json({
        title: 'TeamBoard RESTful API v1 Documentation',
        version: '1.0.0',
        openApiUrl: '/api/v1/docs/openapi.json',
        errorFormat: { error: { code: 'ERROR_CODE', message: 'Human readable message' } },
        errorCodes: ERROR_CODES,
        endpoints: ENDPOINTS
      });
    }

    const baseUrl = `${req.protocol}://${req.get('host')}`;

    const rowsHtml = ENDPOINTS.map((ep) => {
      const hasDetails = ep.requestExample || ep.responseExample;
      const detailsHtml = hasDetails
        ? `<details><summary>View JSON examples</summary>
            ${ep.requestExample ? `<div><strong>Request Body:</strong><pre><code>${escapeHtml(JSON.stringify(ep.requestExample, null, 2))}</code></pre></div>` : ''}
            ${ep.responseExample ? `<div><strong>Response (${ep.status}):</strong><pre><code>${escapeHtml(JSON.stringify(ep.responseExample, null, 2))}</code></pre></div>` : ''}
          </details>`
        : '<span style="color:#64748b;font-size:12px">No body (204)</span>';

      return `
      <tr>
        <td><span class="badge ${ep.method.toLowerCase()}">${ep.method}</span></td>
        <td><code>${ep.path}</code></td>
        <td>${ep.auth}</td>
        <td><code>${ep.status}</code></td>
        <td>${escapeHtml(ep.summary)}<div style="margin-top:6px">${detailsHtml}</div></td>
      </tr>`;
    }).join('');

    const errorsHtml = ERROR_CODES.map(
      (e) => `
      <tr>
        <td><code>${e.status}</code></td>
        <td><code>${e.code}</code></td>
        <td>${escapeHtml(e.when)}</td>
      </tr>`
    ).join('');

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>TeamBoard API v1 Docs · MSIS207</title>
  <style>
    body { font: 15px/1.6 system-ui, -apple-system, sans-serif; margin: 0; background: #f6f7fb; color: #18243b; }
    main { max-width: 1140px; margin: 0 auto; padding: 32px 20px; }
    h1 { margin: 0 0 8px; font-size: 28px; }
    h2 { margin: 0 0 12px; font-size: 19px; }
    .meta { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 12px; }
    .pill { background: #e8edff; color: #334fc0; font-weight: 700; font-size: 12px; padding: 4px 10px; border-radius: 999px; text-decoration: none; }
    .card { background: #fff; border: 1px solid #dbe0ea; border-radius: 14px; padding: 20px; margin-top: 20px; overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; }
    th, td { text-align: left; padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-size: 14px; vertical-align: top; }
    th { background: #f8fafc; font-weight: 700; }
    code { background: #f1f5f9; padding: 2px 6px; border-radius: 5px; font-size: 12.5px; }
    pre { background: #0f172a; color: #e2e8f0; padding: 10px 12px; border-radius: 8px; overflow-x: auto; font-size: 12px; margin: 6px 0 10px; }
    pre code { background: transparent; color: inherit; padding: 0; }
    details summary { cursor: pointer; color: #334fc0; font-weight: 600; font-size: 12.5px; }
    .badge { display: inline-block; padding: 2px 8px; border-radius: 6px; font-weight: 700; font-size: 12px; color: #fff; }
    .get { background: #1d4ed8; }
    .post { background: #166534; }
    .put { background: #b45309; }
    .patch { background: #7c3aed; }
    .delete { background: #b91c1c; }
  </style>
</head>
<body>
  <main>
    <h1>TeamBoard RESTful API v1 Documentation (MSIS207)</h1>
    <p>Base URL: <code>${escapeHtml(baseUrl)}</code> · Auth: <code>Authorization: Bearer &lt;JWT&gt;</code> · Uniform Error Format: <code>{ "error": { "code": "...", "message": "..." } }</code></p>
    <div class="meta">
      <a class="pill" href="/api/v1/docs/openapi.json" target="_blank">OpenAPI 3.0 JSON ↗</a>
      <a class="pill" href="/api/v1/health" target="_blank">Live Health Check ↗</a>
      <span class="pill">20 REST Endpoints</span>
      <span class="pill">MongoDB + Express + Socket.IO</span>
    </div>

    <section class="card" aria-labelledby="endpoints-heading">
      <h2 id="endpoints-heading">Endpoints Reference</h2>
      <table>
        <thead>
          <tr><th>Method</th><th>Endpoint</th><th>Auth</th><th>Success</th><th>Description &amp; Examples</th></tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </section>

    <section class="card" aria-labelledby="errors-heading">
      <h2 id="errors-heading">Standard Error Codes</h2>
      <table>
        <thead>
          <tr><th>HTTP Status</th><th>Error Code</th><th>When Returned</th></tr>
        </thead>
        <tbody>${errorsHtml}</tbody>
      </table>
    </section>
  </main>
</body>
</html>`);
  });

  return router;
}
