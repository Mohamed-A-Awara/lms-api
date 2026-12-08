# lms-api

REST API for a learning management system: accounts, roles, courses and lessons.

Node.js, Express, TypeScript, MongoDB.

## What it does

- Email and password accounts with hashed passwords (bcrypt)
- Short-lived access tokens plus rotating refresh tokens (JWT)
- Three roles — `admin`, `instructor`, `student` — enforced per route
- Instructors create courses and lessons, publish them, and can only manage their own
- Students browse published courses and read the lessons inside them
- Request validation with Zod and one shared error format
- 21 tests against an in-memory MongoDB, typecheck and tests on every push

## Stack

| Layer | Choice |
| --- | --- |
| Runtime | Node.js 20, Express 4 |
| Language | TypeScript (strict) |
| Database | MongoDB via Mongoose |
| Auth | JWT access + refresh tokens, bcrypt |
| Validation | Zod |
| Tests | Vitest + Supertest + mongodb-memory-server |
| CI | GitHub Actions |
| Container | Docker, docker-compose with Mongo |

## Run locally

```bash
npm install
cp .env.example .env
npm run dev
```

The API listens on `http://localhost:5000`. Health check: `GET /health`.

With Docker instead:

```bash
docker compose up --build
```

## Endpoints

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/health` | public | Liveness check |
| POST | `/api/auth/register` | public | Create a student or instructor account |
| POST | `/api/auth/login` | public | Sign in, returns tokens |
| POST | `/api/auth/refresh` | public | Exchange a refresh token for a new pair |
| POST | `/api/auth/logout` | authenticated | Clear the stored refresh token |
| GET | `/api/auth/me` | authenticated | Current user |
| GET | `/api/users` | admin | List accounts |
| PATCH | `/api/users/:id/role` | admin | Change a user's role |
| GET | `/api/courses` | public | Published courses, paginated, `?search=` |
| GET | `/api/courses/:id` | public | One course with its lessons |
| POST | `/api/courses` | instructor, admin | Create a draft course |
| PATCH | `/api/courses/:id` | owner, admin | Edit title or description |
| DELETE | `/api/courses/:id` | owner, admin | Delete a course and its lessons |
| PATCH | `/api/courses/:id/status` | owner, admin | Publish or unpublish |
| POST | `/api/courses/:id/lessons` | owner, admin | Add a lesson |
| PATCH | `/api/lessons/:id` | owner, admin | Edit a lesson |
| DELETE | `/api/lessons/:id` | owner, admin | Delete a lesson |

## Layout

```
src/
  config/        environment and database connection
  middleware/    authentication, optional auth, role checks, error handling
  models/        Mongoose schemas (User, Course, Lesson)
  modules/       feature folders (auth, users, courses, lessons)
  utils/         token helpers
tests/           API tests against an in-memory MongoDB
```

Routes stay thin, controllers parse and validate input, services hold the logic. A new feature is a folder, not a diff across the app.

## Decisions worth knowing

- **Refresh tokens are stored hashed on the user.** A stolen database does not hand out sessions, and logging out kills the session server-side.
- **Public registration cannot create an admin.** The register endpoint accepts only `student` and `instructor`; an admin promotes people through `PATCH /api/users/:id/role`.
- **A course carries its own `lessonsCount`.** Listing courses would otherwise need a count per row. The counter moves with every lesson create and delete.
- **Ownership is checked in the service, not the route.** Any instructor reaching `/api/courses/:id` still gets a 403 on someone else's course, because the rule lives where the data is.
- **A draft course is a 404 for the public, not a 403.** Strangers should not learn that a course exists before it is published.
- **Tests run against a real MongoDB engine in memory.** No mocks of Mongoose, so the queries in the tests are the queries in production.

## Next

Enrollment and progress tracking, quizzes, then the React client.
