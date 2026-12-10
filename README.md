# lms-api

REST API for a learning management system: accounts, roles, courses, lessons, quizzes, assignments, offline course sales, an admin console, live notifications, automatic email and course certificates.

Node.js, Express, TypeScript, MongoDB.

## What it does

- Email and password accounts with hashed passwords (bcrypt)
- Short-lived access tokens plus rotating refresh tokens (JWT)
- Three roles — `admin`, `instructor`, `student` — enforced per route
- Instructors create courses and lessons, publish them, and can only manage their own
- Students enroll in published courses, complete lessons one by one, and see their progress
- Instructors see who is enrolled and how far each student got
- Instructors build multiple-choice and true-false quizzes on their courses, with per-question points, a passing score and an optional time limit in minutes
- A student starts an attempt, answers, and the server grades it: score, percentage and pass or fail
- The timer runs on the server: an attempt carries its own deadline, an expired one is graded as submitted, and the student cannot hold one open and answer tomorrow
- One open attempt per student per quiz, and an attempt can be submitted once
- Correct answers never leave the server before the submit, only for the course owner
- Passing a quiz is written onto the student's enrollment, so the client can show it
- Instructors read every attempt with the student behind it, plus per-course quiz statistics
- Courses carry a price, and students order them without any online gateway: they pick a way to pay, get a reference code, and an admin confirms the money arrived to unlock the course
- Instructors post assignments with a due date and points; students upload their work (PDF, Word, text, zip or an image, up to 10 MB) and resubmit to replace it
- Instructors read every submission, grade it out of the assignment's maximum and leave feedback
- Students get one list of every assignment due across the courses they are enrolled in
- Admins see the whole platform in one place: users by role, courses with students and revenue, every order with its status, and can promote a student to instructor
- Four things push a live notification over Socket.IO to the person they concern: a new assignment, a submission, a grade, a confirmed order
- Every notification is stored too, so the badge survives a refresh and a client that was offline still finds the event in its history
- Automatic email for the four events people act on: the order with its reference code, the course opening, a posted grade, work waiting to be marked
- Without SMTP the mailer records messages instead of sending them, and `GET /api/dev/outbox` shows exactly what would have gone out
- Finishing every lesson in a course issues a certificate: a short public code and a one-page PDF carrying the student's name, the course and the instructor
- Anyone can check a certificate code without an account; the PDF itself is only for the student who earned it and an admin
- Request validation with Zod and one shared error format
- 123 tests against an in-memory MongoDB, typecheck and tests on every push

## Stack

| Layer | Choice |
| --- | --- |
| Runtime | Node.js 20, Express 4 |
| Language | TypeScript (strict) |
| Database | MongoDB via Mongoose |
| Auth | JWT access + refresh tokens, bcrypt |
| Validation | Zod |
| Realtime | Socket.IO, JWT handshake, one room per user |
| Mail | Nodemailer, SMTP or an in-memory outbox |
| PDF | PDFKit, A4 landscape, Caladea embedded in the file |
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

## Deploy to Vercel

Deploy this directory as a Vercel project (set the project root to `lms-api`). Configure these environment variables in Vercel:

| Variable | Purpose |
| --- | --- |
| `MONGO_URI` | MongoDB connection string |
| `JWT_ACCESS_SECRET` | Access-token signing secret |
| `JWT_REFRESH_SECRET` | Refresh-token signing secret |
| `ACCESS_TOKEN_TTL` | Optional access-token lifetime |
| `REFRESH_TOKEN_TTL` | Optional refresh-token lifetime |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Optional email settings |
| `CERTIFICATE_VERIFY_URL` | Optional public certificate verification page |

`NODE_ENV` is set to `production` by Vercel. The deployment uses `src/server.ts` as the serverless Express handler.

### Environment

`.env.example` lists every variable. Only the mail block is optional:

| Variable | Purpose |
| --- | --- |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | Real sending. Leave any one of them empty and messages are recorded instead |
| `MAIL_FROM` | The `From` header on every message |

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
| GET | `/api/courses/:id/quizzes` | authenticated | Quizzes in a course, as summaries: no questions, no answers |
| GET | `/api/courses/:id/quiz-stats` | owner, admin | Attempts, pass rate and average for the course |
| GET | `/api/quizzes/:quizId` | authenticated | One quiz; questions without the answers, unless the caller owns the course |
| PATCH | `/api/quizzes/:quizId` | owner, admin | Edit the quiz, its questions or its time limit |
| DELETE | `/api/quizzes/:quizId` | owner, admin | Delete a quiz and its attempts |
| POST | `/api/quizzes/:quizId/attempts` | enrolled student | Start an attempt, or get the open one back |
| POST | `/api/quizzes/:quizId/attempts/:attemptId/submit` | enrolled student | Submit answers and get graded |
| GET | `/api/quizzes/:quizId/attempts/me` | enrolled student | My attempts on this quiz, newest first |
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
| GET | `/api/notifications` | authenticated | My newest notifications and my unread count, `?limit=` (default 20, max 100) |
| POST | `/api/notifications/read-all` | authenticated | Mark everything as read, clears the badge |
| POST | `/api/notifications/:id/read` | authenticated | Mark one as read, 404 if it is not mine |
| GET | `/api/certificates/me` | authenticated | My certificates, newest first |
| GET | `/api/certificates/:code` | public | Verify a certificate code |
| GET | `/api/certificates/:id/pdf` | owner, admin | The certificate as a one-page PDF |
| GET | `/api/dev/outbox` | development only | The last 50 messages the mailer recorded instead of sending |

## Real-time notifications

Socket.IO shares the HTTP server with Express, so the browser connects to the origin it already uses for the API:

```ts
import { io } from 'socket.io-client';

const socket = io(API_URL, { auth: { token: accessToken } });

socket.on('notification', (payload) => {
  // { id, type, data, read, createdAt }
});
```

The handshake carries the access token. A missing or invalid token is refused with `connect_error` before the socket is accepted, and every accepted socket joins the room `user:<userId>`. Nothing else is subscribed: a client only ever hears about its own user.

| Type | Sent to | `data` |
| --- | --- | --- |
| `assignment.created` | every enrolled student of the course | `assignmentId`, `courseId`, `courseTitle`, `title`, `dueAt` |
| `submission.received` | the course instructor | `assignmentId`, `courseId`, `assignmentTitle`, `studentName`, `fileName` |
| `submission.graded` | the student who submitted | `assignmentId`, `assignmentTitle`, `grade`, `maxPoints`, `feedback` |
| `order.confirmed` | the student who ordered | `purchaseId`, `reference`, `courseId`, `courseTitle` |

The socket is the fast path; the stored notification is the record. `GET /api/notifications` returns the same object shape, so the badge and the list need no second format.

## Automatic email

| When | To | What it says |
| --- | --- | --- |
| An order is opened | the student | the course, the amount and currency, the payment method, and the reference code to quote when paying |
| An order is confirmed | the student | the course is open now |
| Work is submitted | the instructor | which student, which assignment, the file name |
| A grade is posted | the student | the assignment, the grade out of the maximum, and the feedback if there is any |

Set the SMTP variables and the mail leaves the process. Leave them empty and nodemailer's JSON transport runs the same code path but records the message instead: the last 50 are kept in memory and served from `GET /api/dev/outbox`, which is only mounted outside production.

## Quizzes

A quiz belongs to one course, and only that course's instructor or an admin can write it. A question is `multiple-choice` (two to six options) or `true-false` (exactly two: the server writes True and False when the client leaves the options out). A quiz carries a passing score and an optional time limit in minutes.

The attempt has a life:

1. `POST /api/quizzes/:quizId/attempts` starts it and returns the attempt id, `startedAt`, `expiresAt` (null on an untimed quiz) and an empty `answers` list. Asking again while one is open hands the same attempt back instead of opening a second.
2. The student reads the questions from `GET /api/quizzes/:quizId`, which never includes `correctIndex`.
3. `POST /api/quizzes/:quizId/attempts/:attemptId/submit` grades on the server from the stored answer key and returns the score, the percentage, the pass flag and a per-question `review` with the correct index, which is the first moment the student sees it.

| Rule | Where it lives |
| --- | --- |
| One open attempt per student per quiz | a partial unique index on `{ quiz, student }` where `submittedAt` is null, and a read of the open attempt before inserting |
| The deadline belongs to the server | `expiresAt` is written when the attempt starts, so editing the quiz later cannot move it |
| An expired attempt is graded as submitted | a start that finds an expired open attempt closes it with whatever it holds, then opens a fresh one |
| An attempt is submitted once | `submittedAt` is written on the first submit; a second one is a 409 |
| A pass is visible on the enrollment | `passedQuizIds`, appended with `$addToSet` when an attempt passes |

A late submit is graded rather than refused: the answers did arrive, so they count, and `expired: true` tells the client the clock had run out. Nothing about the certificate rule changed: passing a quiz does not issue one, finishing the course does.

## Certificates

The last lesson a student completes is what earns the certificate. The hook sits in `setLessonCompletion`: when progress on the course reaches 100, the certificate service is called, and it never throws, so a failure there cannot turn a successful lesson completion into a 500.

- One certificate per student per course. A unique compound index enforces it, and a second finish returns the certificate that already exists instead of minting another.
- Nothing is issued for an unpublished course or for a student who is not enrolled.
- The code looks like `NL-7K2M-9Q4X`: uppercase, grouped, and drawn from an alphabet without `I`, `O`, `0` and `1`, so it survives being read out loud or copied off paper. It is generated with `crypto.randomInt`, and a collision on the unique index retries with a new code.
- The student's name, the course title and the instructor's name are copied onto the certificate when it is issued.

| Method | Path | Access | Returns |
| --- | --- | --- | --- |
| GET | `/api/certificates/me` | authenticated | `{ id, code, courseId, courseTitle, issuedAt, downloadUrl }[]`, newest first |
| GET | `/api/certificates/:code` | public | `{ valid: true, studentName, courseTitle, instructorName, issuedAt }`, or 404 |
| GET | `/api/certificates/:id/pdf` | owner or admin | the PDF, as `Northlight-Certificate-NL-XXXX-XXXX.pdf` |

The PDF is one A4 landscape page: the platform name, "Certificate of completion", the student's name, the course, the issue date, the instructor and the code at the foot with a line saying it can be checked. Caladea is embedded in the file, so it looks the same on a machine that has never seen that font.

`CERTIFICATE_VERIFY_URL` is the address printed under the code. Leave it empty and the footer only says the code can be checked; set it to the public verify page in a deployment and the footer prints `https://your-host/verify/NL-XXXX-XXXX`. The code resolves either way at `GET /api/certificates/:code`.

## Layout

```
src/
  config/        environment and database connection
  middleware/    authentication, optional auth, role checks, error handling
  models/        Mongoose schemas (User, Course, Lesson, Enrollment, Quiz, QuizAttempt,
                 Purchase, Assignment, Submission, Notification, Certificate)
  modules/       feature folders (auth, users, courses, lessons, enrollments, quizzes,
                 purchases, assignments, admin, notifications, mail, certificates)
  realtime/      the Socket.IO server and its token handshake
  assets/fonts/  the Caladea faces the certificate PDF embeds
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
- **The deadline is written on the attempt, not derived from the quiz.** `expiresAt` is stamped when the attempt starts. Reading the time limit from the quiz on every request would let an instructor who edits the quiz move a deadline that a student is already working against.
- **One open attempt per student per quiz is a database rule.** A partial unique index on `{ quiz, student }` for rows without a `submittedAt` makes two starts that race each other end with one attempt, and the loser of the race reads the winner's row and returns it.
- **An expired attempt is closed by the next start, not by a timer.** Nothing runs in the background to end it: the next request that touches it grades it as submitted, so an abandoned attempt cannot keep a full answer window open indefinitely. A submit that arrives after the deadline is graded too, and flagged `expired`, because the answers were given and pretending they were not helps nobody.
- **Editing the questions drops open attempts.** An open attempt holds no answers, and it would be graded against questions that no longer exist. Graded attempts are untouched: their score and total are already stored.
- **Passing a quiz is a flag on the enrollment, not a second collection.** `passedQuizIds` is one array appended with `$addToSet`, so the client reads it with the progress it already fetches, and a deleted quiz pulls its id back out.
- **Buying a course never touches a payment gateway.** The order is a record of intent: a method, an amount and a reference code the student can quote anywhere. Only an admin confirming that the money arrived flips it to paid and creates the enrollment, so the course stays locked until a human says the money is in.
- **One live order per student per course.** A pending or paid order blocks a second one; a cancelled order does not, so a student who changes their mind can order again.
- **A free course refuses an order.** It says to enroll directly instead, so a zero-price course never sits in an admin queue.
- **The uploaded file is stored under a generated name.** The original filename is kept only as a label, which keeps a hostile filename out of the filesystem.
- **Resubmitting replaces the previous file and clears the grade.** A student who sends a new version gets it graded fresh instead of inheriting the old mark.
- **Only the file's owner and the course's staff can download it.** The check lives in the service, so a guessed id is not enough.
- **The admin console is one namespace with one guard.** `adminRouter.use(requireAuth, requireRole('admin'))` closes every route under it, so a new admin endpoint cannot be added unprotected by accident.
- **Tests run against a real MongoDB engine in memory.** No mocks of Mongoose, so the queries in the tests are the queries in production.
- **A notification is stored before it is pushed.** The socket is the fast path and the collection is the truth: a client that was offline still finds the event when it loads its history, and the badge is a `countDocuments`, not a client-side guess.
- **The socket layer sits outside `createApp`.** `createApp()` stays a pure function that returns an Express app, so the tests import it and never open a port; `server.ts` owns the HTTP server and attaches Socket.IO to it.
- **A feature calls `notify(userIds, type, data)`, never `io`.** Services hand over who, what and the facts; the transport is registered once at startup, which is also what lets a test swap it for a function that records calls.
- **One room per user, joined from the verified token.** The room name comes from the token the handshake already checked, so a client cannot ask to listen on someone else's channel.
- **Mail is queued, not awaited.** A slow or dead SMTP server cannot hold a response open, and every send is wrapped so a failure is logged and swallowed: a confirmed order stays confirmed even if the mail bounces. The trade-off is that a message can be lost if the process dies in the moment after the response, which is a queue's job in a real deployment.
- **Without SMTP the mailer still formats the message.** The JSON transport runs the same code path and records the result, so local runs and CI exercise the templates with no mail server, and the outbox shows the exact text a student would read.
- **The build puts the server at `dist/server.js`.** The tsc program is exactly `src/`, so `rootDir` is `src` and the output mirrors that folder; `package.json` names the same path, so `npm run build && npm start` runs what the build just produced.
- **The outbox route is not mounted in production.** `createApp()` adds `/api/dev` only when `NODE_ENV` is not production, so a forgotten environment variable cannot expose recorded mail.
- **A certificate stores the names it was issued with.** The student's name, the course title and the instructor are copied onto the row at issue time instead of joined on every read. A certificate is a record of what was true when it was earned: renaming a course later must not rewrite a document someone already has, and a deleted account must not leave a blank line where a name was.
- **The code is public and the PDF is not.** Anyone holding the code may confirm that it is real, which is the whole point of printing it. The PDF carries the full names and belongs to one person, so it is only served to that student or an admin.
- **One certificate per student per course is a database rule, not a service check.** A unique compound index makes two requests that finish the last lesson at the same moment end with one certificate: the loser of the race reads the winner's row and returns it.
- **A certificate code avoids the letters and digits that look alike.** No `I`, `O`, `0` or `1`, and a retry on the unique index, because the code is meant to be read aloud to someone checking it by hand.
- **Issuing a certificate cannot fail the request that earned it.** The call is wrapped where the lesson completion triggers it: a certificate that cannot be written is logged, and the student's completion still succeeds. Finishing the course again re-runs issuance, so nothing is lost.
- **The build copies `src/assets` to `dist/assets`.** tsc emits JavaScript only, so `scripts/copy-assets.mjs` runs after it. Without that step `npm run build && npm start` would look for the certificate fonts in a folder that does not exist.

## Next

The React client: Arabic and English, a storefront with the order flow, the admin screens, and a public page that checks a certificate code.
