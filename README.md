# lms-api

REST API for a learning management system: accounts, roles, courses, lessons, quizzes and progress.

Node.js, Express, TypeScript, MongoDB.

## What it does

- Email and password accounts with hashed passwords (bcrypt)
- Short-lived access tokens plus rotating refresh tokens (JWT)
- Three roles — `admin`, `instructor`, `student` — enforced per route
- Instructors create courses and lessons, publish them, and can only manage their own
- Students enroll in published courses, complete lessons one by one, and see their progress
- Instructors see who is enrolled and how far each student got
- Instructors build multiple-choice quizzes on their courses, with per-question points and a passing score
- Students take a quiz and get graded immediately: score, percentage and pass or fail
- Correct answers never leave the server for a student, only for the course owner
- Instructors read every attempt with the student behind it, plus per-course quiz statistics
- Request validation with Zod and one shared error format
- 48 tests against an in-memory MongoDB, typecheck and tests on every push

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
| POST | `/api/courses/:id/enroll` | student | Enroll in a published course |
| GET | `/api/courses/:id/students` | owner, admin | Roster with each student's progress |
| POST | `/api/courses/:id/lessons/:lessonId/complete` | enrolled student | Mark a lesson done |
| DELETE | `/api/courses/:id/lessons/:lessonId/complete` | enrolled student | Undo a completion |
| GET | `/api/enrollments/me` | authenticated | My courses with progress |
| GET | `/api/enrollments/me/:courseId` | authenticated | My enrollment in one course |
| DELETE | `/api/enrollments/me/:courseId` | authenticated | Leave a course |
| POST | `/api/courses/:id/quizzes` | owner, admin | Create a quiz with its questions |
| GET | `/api/courses/:id/quizzes` | authenticated | Quizzes in a course, without the answers |
| GET | `/api/courses/:id/quiz-stats` | owner, admin | Attempts, pass rate and average for the course |
| GET | `/api/quizzes/:quizId` | authenticated | One quiz, answers only for the owner |
| DELETE | `/api/quizzes/:quizId` | owner, admin | Delete a quiz and its attempts |
| POST | `/api/quizzes/:quizId/attempts` | enrolled student | Submit answers and get graded |
| GET | `/api/quizzes/:quizId/attempts/me` | enrolled student | My attempts on this quiz |
| GET | `/api/quizzes/:quizId/attempts` | owner, admin | Every attempt, with the student |

## Layout

```
src/
  config/        environment and database connection
  middleware/    authentication, optional auth, role checks, error handling
  models/        Mongoose schemas (User, Course, Lesson, Enrollment, Quiz, QuizAttempt)
  modules/       feature folders (auth, users, courses, lessons, enrollments, quizzes)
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
- **Progress is computed, not stored.** An enrollment keeps the list of completed lessons; the percentage is derived from it and the course's lesson count. No counter to drift out of sync.
- **One enrollment per student per course is a database rule.** A unique compound index means a double tap cannot create two rows, whatever the app does.
- **Completing a lesson is idempotent.** It uses `$addToSet`, so a retried request is harmless.
- **A quiz stores a snapshot of its questions.** Editing a question later cannot rewrite the history of attempts already graded against it.
- **Grading happens on the server, from the stored answer key.** The request carries only the chosen option indexes, so a client cannot post its own score.
- **An attempt is a single immutable record.** The score, the percentage and the pass flag are written once at submit time, not recomputed on read.
- **Answers are stripped per viewer, not per route.** One serializer decides whether `correctIndex` is included, keyed on who is asking, so a new endpoint cannot leak the key by forgetting a flag.
- **Tests run against a real MongoDB engine in memory.** No mocks of Mongoose, so the queries in the tests are the queries in production.

## Next

The React client.
