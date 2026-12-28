# Tasks (to-do list)

Work item: #161407

Each signed-in user has a private to-do list. They can add, edit, complete, search and delete tasks on the screen at `/tasks`, which uses the JSON API at `/api/tasks`.

For environment variables, migrations and test commands, see [Tasks in the README](../README.md#tasks).

## The screen

- **Add and edit:** a task has a title, notes, a due date and a priority. Only the title is required. Closing a form with unsaved changes asks for confirmation.
- **Complete:** ticking a task moves it to the Completed group at once. If the server rejects the change, the tick is reversed and a message appears.
- **Delete:** a message offers Undo for 6 seconds. The screen has no other way to bring a task back.
- **Find:** filter by status or priority, search titles and notes, and sort by due date, priority or newest. These choices are kept in the URL, so a reload or a shared link keeps them.
- **Due dates:** "Today" and "Overdue" use the time zone of the user's browser.
- **Long lists:** tasks load 50 at a time, with a Show more button.

## API

### Authentication

Send the sign-in token in one of two ways:

- `Authorization: Bearer <token>`
- The sign-in cookie (`access_token` by default). `POST`, `PATCH` and `DELETE` requests must then also send an `X-Requested-With` header with any value. This blocks forged requests from other sites.

The token must identify the user by UUID. A missing, expired or invalid token returns `401`.

### Endpoints

| Method and path                | Purpose                            | Success          |
| ------------------------------ | ---------------------------------- | ---------------- |
| `GET /api/tasks`               | List tasks                         | `200`, a page    |
| `POST /api/tasks`              | Create a task                      | `201`, the task  |
| `GET /api/tasks/:id`           | Get one task                       | `200`, the task  |
| `PATCH /api/tasks/:id`         | Change only the fields sent        | `200`, the task  |
| `DELETE /api/tasks/:id`        | Delete a task, which can be undone | `204`, no body   |
| `POST /api/tasks/:id/restore`  | Undo a delete                      | `200`, the task  |

Restoring a task that is not deleted returns it unchanged, so the request is safe to retry.

### Fields you can send

| Field       | Rules                                                                 | Default  |
| ----------- | --------------------------------------------------------------------- | -------- |
| `title`     | Required on create. 1 to 120 characters after trimming spaces         | None     |
| `notes`     | Up to 1,000 characters                                                | `""`     |
| `dueDate`   | A real date as `YYYY-MM-DD`, or `null` for no date                    | `null`   |
| `priority`  | `low`, `medium` or `high`                                             | `medium` |
| `completed` | `true` or `false`. `PATCH` only; ignored on create                    | `false`  |

Unknown fields are ignored.

### Example

```bash
curl -X POST http://localhost:3000/api/tasks \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"title": "Pay electricity bill", "dueDate": "2026-12-28", "priority": "high"}'
```

```json
{
  "id": "5f0c2a52-6a3e-4a57-9d0e-3c1b7f6f2d11",
  "title": "Pay electricity bill",
  "notes": "",
  "dueDate": "2026-12-28",
  "priority": "high",
  "completed": false,
  "completedAt": null,
  "createdAt": "2026-12-26T06:45:09.000Z",
  "updatedAt": "2026-12-26T06:45:09.000Z"
}
```

### Listing tasks

| Query parameter | Values                                                         | Default |
| --------------- | -------------------------------------------------------------- | ------- |
| `status`        | `all`, `active` or `completed`                                 | `all`   |
| `priority`      | `low`, `medium` or `high`                                      | Any     |
| `q`             | Text to find in titles and notes, up to 200 characters. Ignores case | None |
| `sort`          | `due`, `priority` or `newest`                                  | `due`   |
| `limit`         | 1 to 100                                                       | `50`    |
| `cursor`        | The `nextCursor` from the previous page                        | None    |

The response has three parts:

- `items`: the tasks on this page. Active tasks always come before completed ones, and tasks without a due date come last when sorting by due date.
- `counts`: the user's totals as `all`, `active` and `completed`. Filters and search do not change them.
- `nextCursor`: pass this as `cursor` to get the next page. It is `null` on the last page. A cursor only works with the `sort` it came from, so keep the filters the same too.

### Errors

Every error under `/api` has this shape. `fields` appears only when specific fields are invalid.

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Check the highlighted fields",
    "fields": { "title": "Enter a title" }
  }
}
```

| Status | Code                | Cause                                                              |
| ------ | ------------------- | ------------------------------------------------------------------ |
| `400`  | `VALIDATION_ERROR`  | An invalid field or query parameter, or malformed JSON              |
| `401`  | `UNAUTHENTICATED`   | No valid token, or a cookie-based change without `X-Requested-With` |
| `404`  | `NOT_FOUND`         | The task does not exist, is deleted or belongs to someone else     |
| `413`  | `PAYLOAD_TOO_LARGE` | The request body is too large                                      |
| `429`  | `TOO_MANY_REQUESTS` | More than 120 requests in a minute by one user, across all task endpoints |
| `500`  | `INTERNAL_ERROR`    | An unexpected failure. Details are only in the server log          |

## How it works

- **Data:** tasks are in the PostgreSQL `tasks` table. `user_id` has no foreign key because users live in the sign-in service.
- **Deletion:** deleting sets `deleted_at`. A job at 3 am server time permanently removes tasks deleted more than 30 days ago. Until then, the restore endpoint can bring them back.
- **Rate limit:** request counts are held in memory, so each running instance of the app counts separately.

| Area                      | Location                                                        |
| ------------------------- | --------------------------------------------------------------- |
| API, validation, clean-up | [src/tasks](../src/tasks)                                       |
| Token checks              | [src/auth/auth.guard.ts](../src/auth/auth.guard.ts)             |
| Error format              | [src/common/api-exception.filter.ts](../src/common/api-exception.filter.ts) |
| Database migrations       | [drizzle](../drizzle)                                           |
| Screen                    | [web/src](../web/src)                                           |
| API tests                 | [test/tasks.e2e-spec.ts](../test/tasks.e2e-spec.ts)             |
| Screen and browser tests  | [web/src/TaskPage.test.tsx](../web/src/TaskPage.test.tsx), [web/e2e](../web/e2e) |

To change the table, edit [tasks.schema.ts](../src/tasks/tasks.schema.ts), run `npm run db:generate`, then `npm run db:migrate`.
