# TeamBoard API

Express 5 + Sequelize (MySQL / local SQLite fallback) + JWT + Socket.IO RESTful API for **TeamBoard: A Kanban-based Project Management Web App for Student Teams** (MSIS207). Requires Node.js 24.x+ and npm.

## Design progress

- [Database ERD](docs/api-design/01_ERD.md)
- [REST API contract](docs/api-design/02_API_Contract.md)
- [Postman collection](docs/api-design/TeamBoard.postman_collection.json)
- [MySQL DDL Schema](sql/schema.sql)

## Quick Start

```powershell
npm ci
Copy-Item .env.example .env
npm run db:seed
npm run dev
```

Open `http://localhost:3000/`, `http://localhost:3000/api/v1/health`, and `http://localhost:3000/api/v1/docs`.
Run `npm test` for HTTP, CORS, authentication, project, task, comment, and stats integration tests (`T1`–`T9`).
Set the `DB_*` values in `.env` and run `npm run db:check` to verify an existing MySQL database. When MySQL credentials are not yet configured locally, development mode automatically falls back to local SQLite (`data/teamboard.sqlite`) via Sequelize and Node's built-in `node:sqlite`.

## Repository Structure

```text
teamboard-api/
  docs/api-design/
    01_ERD.md
    02_API_Contract.md
    TeamBoard.postman_collection.json
  scripts/
    check-db.js
    migrate.js
    seed.js
  sql/
    schema.sql
  src/
    config/ (db.js, sqliteDialect.js)
    models/ (user.js, project.js, projectMember.js, task.js, comment.js, activityLog.js, index.js)
    routes/ (auth.js, projects.js, tasks.js, comments.js, docs.js)
    middleware/ (auth.js, validate.js, errorHandler.js)
    services/ (activity.js, socket.js, seedData.js)
    app.js
    index.js
  test/
    health.test.js
    api.test.js
  .env.example
```

## Endpoints (`/api/v1`)

| Method | Endpoint | Auth | Description | Status |
| --- | --- | --- | --- | --- |
| POST | `/api/v1/auth/register` | No | Register user (`bcryptjs` hash) | 201 |
| POST | `/api/v1/auth/login` | No | Login and receive stateless JWT | 200 |
| GET | `/api/v1/auth/me` | JWT | Current authenticated user profile | 200 |
| GET | `/api/v1/projects` | JWT | List user's projects | 200 |
| POST | `/api/v1/projects` | JWT | Create project with unique `joinCode` | 201 |
| POST | `/api/v1/projects/join` | JWT | Join project via `joinCode` | 200 |
| GET | `/api/v1/projects/:id` | Member | Get project details | 200 |
| DELETE | `/api/v1/projects/:id` | Owner | Delete project and dependent records | 204 |
| GET | `/api/v1/projects/:id/members` | Member | List project members | 200 |
| GET | `/api/v1/projects/:id/tasks` | Member | Filter/search/sort/paginate tasks (`?status=&assignee=&priority=&q=&sort=&page=&per-page=`) | 200 |
| POST | `/api/v1/projects/:id/tasks` | Member | Create task | 201 |
| GET | `/api/v1/tasks/:id` | Member | Get task details and comments | 200 |
| PUT | `/api/v1/tasks/:id` | Member | Update task | 200 |
| PATCH | `/api/v1/tasks/:id/status` | Member | Move task across Kanban columns (`todo`, `doing`, `review`, `done`) and log activity | 200 |
| DELETE | `/api/v1/tasks/:id` | Member | Delete task while preserving activity audit log | 204 |
| GET | `/api/v1/tasks/:id/comments` | Member | List task comments | 200 |
| POST | `/api/v1/tasks/:id/comments` | Member | Add comment and log activity | 201 |
| GET | `/api/v1/projects/:id/activities` | Member | Automated project activity log | 200 |
| GET | `/api/v1/projects/:id/stats` | Member | Member contribution statistics (`?format=csv` for CSV export) | 200 |
| GET | `/api/v1/health` | No | Server liveness check | 200 |
| GET | `/api/v1/docs` | No | Interactive API v1 reference page | 200 |

## Seeded Demo Account (Solo Project)

| Role | Name | Email | Password |
| --- | --- | --- | --- |
| Project Owner | Hoang Long | `long@student.uit.edu.vn` | `password123` |

- **Demo Join Codes**: `TB-MSIS207`, `TB-DEMO05`

## Render Deployment

Import this repository as a Node web service. Root directory: leave blank. Build: `npm ci`. Start: `npm start`. Health path: `/api/v1/health`. Set `NODE_VERSION=24`, `NODE_ENV=production`, `JWT_SECRET`, `DB_*`, and `CLIENT_URL` to the exact Vercel origin without a trailing slash. `render.yaml` provides the Blueprint settings.

- Repository: [teamboard-api](https://github.com/mikeywrld/teamboard-api)
- Live API URL: Pending deployment
