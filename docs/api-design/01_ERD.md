# TeamBoard database design (MongoDB)

Official `mongodb` Node.js driver + MongoDB Atlas (`teamboard` database).

```mermaid
erDiagram
    USERS ||--o{ PROJECTS : owns
    USERS ||--o{ PROJECT_MEMBERS : joins
    PROJECTS ||--o{ PROJECT_MEMBERS : has
    PROJECTS ||--o{ TASKS : contains
    USERS ||--o{ TASKS : creates
    USERS o|--o{ TASKS : assigned
    TASKS ||--o{ COMMENTS : receives
    USERS ||--o{ COMMENTS : writes
    PROJECTS ||--o{ ACTIVITY_LOGS : records
    USERS ||--o{ ACTIVITY_LOGS : acts
    TASKS o|--o{ ACTIVITY_LOGS : references
```

| Collection | Trường chính (Fields) | Index & Ghi chú |
| --- | --- | --- |
| `users` | `id`, `name`, `email`, `passwordHash`, `createdAt` | Unique index: `id`, `email` |
| `projects` | `id`, `name`, `description`, `joinCode`, `ownerId`, `createdAt` | Unique index: `id`, `joinCode`; Index: `ownerId` |
| `project_members` | `projectId`, `userId`, `role` (`owner`/`member`), `joinedAt` | Unique compound index: `(projectId, userId)`; Index: `userId` |
| `tasks` | `id`, `projectId`, `title`, `description`, `status`, `priority`, `dueDate`, `assigneeId`, `createdBy`, `createdAt`, `updatedAt` | Unique index: `id`; Indexes: `(projectId, status)`, `(projectId, assigneeId)` |
| `comments` | `id`, `taskId`, `userId`, `content`, `createdAt` | Unique index: `id`; Index: `(taskId, createdAt)` |
| `activity_logs` | `id`, `projectId`, `userId`, `taskId` (nullable), `action`, `detail`, `createdAt` | Unique index: `id`; Index: `(projectId, createdAt)` |
| `counters` | `_id` (tên collection), `seq` (số nguyên tăng dần) | Cấp phát `id` nguyên tự tăng (`findOneAndUpdate` + `$inc`) tương thích 100% hợp đồng REST `/api/v1` |
