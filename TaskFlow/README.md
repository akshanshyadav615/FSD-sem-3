# TaskFlow — To-Do List App & REST API

Full-stack **Node.js + Express + MongoDB** to-do workspace featuring user accounts, salted `scrypt` password hashing, HMAC-signed bearer tokens, multi-view dashboard (`Dashboard`, `Tasks` List/Board, `Calendar`, `Analytics`, `Settings`), dark/light themes, reminders, undo delete, and JSON/CSV export.

## Quick start (Local + MongoDB Compass)

1. Make sure MongoDB is running locally (default: `mongodb://127.0.0.1:27017`).
2. Copy `.env.example` to `.env` and confirm `MONGODB_URI`:
   ```env
   MONGODB_URI=mongodb://127.0.0.1:27017/taskflow
   MONGODB_DB_NAME=taskflow
   ```
3. Install and start:
   ```bash
   npm install
   npm start
   # Open http://localhost:3000
   ```
4. Open **MongoDB Compass** → connect to `mongodb://127.0.0.1:27017` → open the **`taskflow`** database to inspect the `users` and `tasks` collections!

*(If `MONGODB_URI` is omitted, the app automatically falls back to local JSON file storage inside `./data`.)*

Run automated tests:

```bash
npm test
```

## Deploy on Vercel (with MongoDB Atlas)

1. Push this repository to GitHub (make sure `.env` is NOT committed).
2. Open [vercel.com/new](https://vercel.com/new) → import your GitHub repository.
3. Keep Framework Preset as **Other** (no build command needed — `vercel.json` serves `public/` from the CDN and routes API calls to `api/index.js`).
4. Under **Environment Variables**, add:
   - `MONGODB_URI` = your MongoDB Atlas `mongodb+srv://...` connection string *(required on Vercel)*
   - `MONGODB_DB_NAME` = `taskflow`
   - `AUTH_SECRET` = a long random secret (16+ chars)
5. Click **Deploy**, then open `/health` to confirm `"database": "mongodb"`.

## Deploy on Render (with MongoDB Atlas)

1. Create a free **M0 cluster** on [MongoDB Atlas](https://www.mongodb.com/atlas), add a database user, and allow network access (`0.0.0.0/0`).
2. Copy your Atlas connection string (`mongodb+srv://...`). *(You can also paste the exact same URL into MongoDB Compass to view your cloud data!)*
3. In Render → your Web Service → **Environment**, add:
   - `MONGODB_URI` = your Atlas `mongodb+srv://...` URI
   - `MONGODB_DB_NAME` = `taskflow`
   - `AUTH_SECRET` = a long random secret (16+ chars)
4. Push this repo to GitHub — Render will build (`npm install`), start (`npm start`), and check `/health`.

## Environment variables

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `MONGODB_URI` | *(optional)* | MongoDB connection URI (local or Atlas) |
| `MONGODB_DB_NAME` | `taskflow` | Database name in MongoDB |
| `AUTH_SECRET` | auto-generated | Signing secret for bearer tokens (persisted automatically) |
| `DATA_DIR` | `./data` | Fallback JSON directory when `MONGODB_URI` is not set |

## API endpoints

### Health
| Method | URL | Description |
|---|---|---|
| `GET` | `/health` | Returns `{ status: "ok", database: "mongodb" | "file" | "memory", timestamp }` |

### Auth
| Method | URL | Body | Codes |
|---|---|---|---|
| `POST` | `/auth/register` | `{ username, password }` | `201`, `400`, `409` |
| `POST` | `/auth/login` | `{ username, password }` | `200`, `400`, `401` |
| `GET` | `/auth/me` | *(Bearer token)* | `200`, `401` |
| `POST` | `/auth/logout` | — | `200` |

### Tasks *(requires `Authorization: Bearer <token>`)*
| Method | URL | Description | Codes |
|---|---|---|---|
| `GET` | `/tasks/stats` | Counts, overdue, dueToday, completionRate | `200`, `401` |
| `GET` | `/tasks` | Filter with `?status=&category=&priority=&search=&sort=` | `200`, `400`, `401` |
| `GET` | `/tasks/:id` | Get one task | `200`, `400`, `401`, `404` |
| `POST` | `/tasks` | `{ title, notes?, priority?, category?, dueDate? }` | `201`, `400`, `401` |
| `PATCH` | `/tasks/:id` | Update any subset of task fields | `200`, `400`, `401`, `404` |
| `DELETE` | `/tasks/completed` | Delete all completed tasks for current user | `200`, `401` |
| `DELETE` | `/tasks/:id` | Delete a single task | `200`, `400`, `401`, `404` |

## Project structure

- `server.js` — loads `.env`, connects to MongoDB (or fallback JSON store), starts HTTP server
- `mongoStore.js` — Mongoose schemas (`User`, `Task`, `Meta`) and async DB methods
- `store.js` — JSON / in-memory store fallback
- `app.js` — Express routes, auth middleware, validation, security headers, rate limiting
- `auth.js` — `scrypt` password hashing & HMAC-SHA256 bearer token manager
- `public/` — Frontend UI (`index.html`, `styles.css`, `app.js`)
- `test/api.test.js` — Integration tests using Node's built-in test runner
