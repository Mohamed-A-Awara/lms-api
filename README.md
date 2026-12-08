# lms-api

REST API for a learning management system: accounts, roles and the course data the LMS front end reads.

Node.js, Express, TypeScript, MongoDB.

## What it does

- Email and password accounts with hashed passwords (bcrypt)
- Short-lived access tokens plus rotating refresh tokens (JWT)
- Three roles — `admin`, `instructor`, `student` — enforced per route
- Request validation with Zod and one shared error format
- Tests against an in-memory MongoDB, typecheck and tests on every push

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
| POST | `/api/auth/register` | public | Create an account, returns tokens |
| POST | `/api/auth/login` | public | Sign in, returns tokens |
| POST | `/api/auth/refresh` | public | Exchange a refresh token for a new pair |
| POST | `/api/auth/logout` | authenticated | Clear the stored refresh token |
| GET | `/api/auth/me` | authenticated | Current user |
| GET | `/api/users` | admin | List accounts |

## Layout

```
src/
  config/        environment and database connection
  middleware/    authentication, role checks, error handling
  models/        Mongoose schemas
  modules/       feature folders (auth, users), each with routes/controller/service
  utils/         token helpers
tests/           API tests against an in-memory MongoDB
```

Routes stay thin, controllers parse and validate input, services hold the logic. That split is why a new feature is a folder, not a diff across the app.

## Decisions worth knowing

- **Refresh tokens are stored hashed on the user.** A stolen database does not hand out sessions, and logging out invalidates the session server-side.
- **Validation lives at the edge.** Zod schemas in the controller mean the service never sees a half-valid body.
- **Errors are one shape.** Every failure returns `{ "error": "..." }` with the right status code, so the client has one branch to write.
- **Tests run against a real MongoDB engine in memory.** No mocks of Mongoose, so the queries in the tests are the queries in production.

## Next

Courses and lessons, enrollment and progress tracking, then the React client.
