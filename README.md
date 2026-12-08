# lms-api

REST API for a learning management system: accounts, roles, courses, lessons, quizzes, assignments, offline course sales and an admin console.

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
- Courses carry a price, and students order them without any online gateway: they pick a way to pay, get a reference code, and an admin confirms the money arrived to unlock the course
- Instructors post assignments with a due date and points; students upload their work (PDF, Word, text, zip or an image, up to 10 MB) and resubmit to replace it
- Instructors read every submission, grade it out of the assignment's maximum and leave feedback
- Students get one list of every assignment due across the courses they are enrolled in
- Admins see the whole platform in one place: users by role, courses with students and revenue, every order with its status, and can promote a student to instructor
- Request validation with Zod and one shared error format
- 75 tests against an in-memory MongoDB, typecheck and tests on every push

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
| GET | `/api/purchases/methods` | public | The offline ways to pay, with instructions |
| POST | `/api/courses/:id/purchase` | authenticated | Open an order for a paid course, returns its reference code |
| GET | `/api/purchases/me` | authenticated | My orders |
| GET | `/api/purchases/:id` | owner, admin | One order |
| POST | `/api/purchases/:id/cancel` | owner, admin | Cancel a pending order |
| POST | `/api/purchases/:id/confirm` | admin | The money arrived: mark it paid and enroll the student |
| GET | `/api/purchases` | admin | Every order, filterable by status |
| POST | `/api/courses/:courseId/assignments` | owner, admin | Create an assignment |
| GET | `/api/courses/:courseId/assignments` | enrolled, owner, admin | Course assignments; owners also see submission counts |
| GET | `/api/assignments/mine` | authenticated | Everything due across my enrolled courses |
| GET | `/api/assignments/:id` | enrolled, owner, admin | One assignment |
| PATCH | `/api/assignments/:id` | owner, admin | Edit an assignment |
| DELETE | `/api/assignments/:id` | owner, admin | Delete an assignment and its files |
| POST | `/api/assignments/:id/submissions` | enrolled student | Upload work (multipart, field `file`), resubmitting replaces it |
| GET | `/api/assignments/:id/submissions` | owner, admin | Every submission with the student |
| GET | `/api/submissions/:id/file` | owner, admin | Download the uploaded file |
| PATCH | `/api/submissions/:id/grade` | owner, admin | Grade and leave feedback |
| GET | `/api/admin/overview` | admin | Platform totals, orders and revenue |
| GET | `/api/admin/users` | admin | Every user, filterable by role and search |
| PATCH | `/api/admin/users/:id/role` | admin | Change a role |
| GET | `/api/admin/courses` | admin | Every course with students and revenue |

## Layout

```
src/
  config/        environment and database connection
  middleware/    authentication, optional auth, role checks, error handling
  models/        Mongoose schemas (User, Course, Lesson, Enrollment, Quiz, QuizAttempt,
                 Purchase, Assignment, Submission)
  modules/       feature folders (auth, users, courses, lessons, enrollments, quizzes,
                 purchases, assignments, admin)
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
- **Buying a course never touches a payment gateway.** The order is a record of intent: a method, an amount and a reference code the student can quote anywhere. Only an admin confirming that the money arrived flips it to paid and creates the enrollment, so the course stays locked until a human says the money is in.
- **One live order per student per course.** A pending or paid order blocks a second one; a cancelled order does not, so a student who changes their mind can order again.
- **A free course refuses an order.** It says to enroll directly instead, so a zero-price course never sits in an admin queue.
- **The uploaded file is stored under a generated name.** The original filename is kept only as a label, which keeps a hostile filename out of the filesystem.
- **Resubmitting replaces the previous file and clears the grade.** A student who sends a new version gets it graded fresh instead of inheriting the old mark.
- **Only the file's owner and the course's staff can download it.** The check lives in the service, so a guessed id is not enough.
- **The admin console is one namespace with one guard.** `adminRouter.use(requireAuth, requireRole('admin'))` closes every route under it, so a new admin endpoint cannot be added unprotected by accident.
- **Tests run against a real MongoDB engine in memory.** No mocks of Mongoose, so the queries in the tests are the queries in production.

## Next

The React client: Arabic and English, a storefront with the order flow, and the admin screens.
