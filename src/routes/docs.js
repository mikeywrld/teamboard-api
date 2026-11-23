import { Router } from 'express';

const ENDPOINTS = [
  { method: 'POST', path: '/api/v1/auth/register', auth: 'No', status: 201, summary: 'Register a new student account (hashes password with bcryptjs)' },
  { method: 'POST', path: '/api/v1/auth/login', auth: 'No', status: 200, summary: 'Authenticate and receive a stateless JWT token' },
  { method: 'GET', path: '/api/v1/auth/me', auth: 'Bearer JWT', status: 200, summary: 'Get current authenticated user profile' },
  { method: 'GET', path: '/api/v1/projects', auth: 'Bearer JWT', status: 200, summary: 'List projects where current user is a member' },
  { method: 'POST', path: '/api/v1/projects', auth: 'Bearer JWT', status: 201, summary: 'Create a project and generate a unique join code' },
  { method: 'POST', path: '/api/v1/projects/join', auth: 'Bearer JWT', status: 200, summary: 'Join a project using its joinCode' },
  { method: 'GET', path: '/api/v1/projects/:id', auth: 'Bearer JWT (Member)', status: 200, summary: 'Get project details and summary counts' },
  { method: 'DELETE', path: '/api/v1/projects/:id', auth: 'Bearer JWT (Owner)', status: 204, summary: 'Delete project and its dependent resources' },
  { method: 'GET', path: '/api/v1/projects/:id/members', auth: 'Bearer JWT (Member)', status: 200, summary: 'List project members and roles' },
  { method: 'GET', path: '/api/v1/projects/:id/tasks', auth: 'Bearer JWT (Member)', status: 200, summary: 'List tasks with ?status=&assignee=&priority=&q=&sort=&page=&per-page=' },
  { method: 'POST', path: '/api/v1/projects/:id/tasks', auth: 'Bearer JWT (Member)', status: 201, summary: 'Create a task in the project' },
  { method: 'GET', path: '/api/v1/tasks/:id', auth: 'Bearer JWT (Member)', status: 200, summary: 'Get task details with comments' },
  { method: 'PUT', path: '/api/v1/tasks/:id', auth: 'Bearer JWT (Member)', status: 200, summary: 'Update task title, description, assignee, priority, dueDate' },
  { method: 'PATCH', path: '/api/v1/tasks/:id/status', auth: 'Bearer JWT (Member)', status: 200, summary: 'Move task across Kanban columns (todo, doing, review, done) and log activity' },
  { method: 'DELETE', path: '/api/v1/tasks/:id', auth: 'Bearer JWT (Member)', status: 204, summary: 'Delete task while preserving activity audit log' },
  { method: 'GET', path: '/api/v1/tasks/:id/comments', auth: 'Bearer JWT (Member)', status: 200, summary: 'List comments on a task' },
  { method: 'POST', path: '/api/v1/tasks/:id/comments', auth: 'Bearer JWT (Member)', status: 201, summary: 'Add a comment to a task and log activity' },
  { method: 'GET', path: '/api/v1/projects/:id/activities', auth: 'Bearer JWT (Member)', status: 200, summary: 'List automated project activity logs' },
  { method: 'GET', path: '/api/v1/projects/:id/stats', auth: 'Bearer JWT (Member)', status: 200, summary: 'Get member contribution stats (supports ?format=csv)' },
  { method: 'GET', path: '/api/v1/health', auth: 'No', status: 200, summary: 'Server health & liveness check' }
];

export function createDocsRouter() {
  const router = Router();

  router.get('/', (req, res) => {
    if (req.accepts(['html', 'json']) === 'json') {
      return res.json({
        title: 'TeamBoard RESTful API v1 Documentation',
        version: '1.0.0',
        errorFormat: { error: { code: 'ERROR_CODE', message: 'Human readable message' } },
        endpoints: ENDPOINTS
      });
    }

    const rowsHtml = ENDPOINTS.map(
      (ep) => `
      <tr>
        <td><span class="badge ${ep.method.toLowerCase()}">${ep.method}</span></td>
        <td><code>${ep.path}</code></td>
        <td>${ep.auth}</td>
        <td><code>${ep.status}</code></td>
        <td>${ep.summary}</td>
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
    body { font: 15px/1.6 system-ui, sans-serif; margin: 0; background: #f6f7fb; color: #18243b; }
    main { max-width: 1080px; margin: 0 auto; padding: 32px 20px; }
    h1 { margin: 0 0 8px; font-size: 28px; }
    .card { background: #fff; border: 1px solid #dbe0ea; border-radius: 14px; padding: 20px; margin-top: 20px; overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; }
    th, td { text-align: left; padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-size: 14px; }
    th { background: #f8fafc; font-weight: 700; }
    code { background: #f1f5f9; padding: 2px 6px; border-radius: 5px; font-size: 13px; }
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
    <p>Stateless JWT Authentication · Uniform Error Contract <code>{ "error": { "code": "...", "message": "..." } }</code></p>
    <div class="card">
      <table>
        <thead>
          <tr><th>Method</th><th>Endpoint</th><th>Auth</th><th>Success</th><th>Description</th></tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
  </main>
</body>
</html>`);
  });

  return router;
}
