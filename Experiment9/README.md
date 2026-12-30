# Experiment 9 — REST API using Express.js and MongoDB

- **Conduction Date:** 10-12-2026
- **Submission Date:** 15-12-2026
- **Aim:** Create a REST API using Express and MongoDB (`studentDB.students`).

## Run
Make sure MongoDB is running locally (`mongodb://127.0.0.1:27017`), then run from the repo root:

```bash
node Experiment9/server.js
# Open http://localhost:5000
```

## Endpoints

| Method | Endpoint | Description | Status Codes |
|---|---|---|---|
| `GET` | `/` | API overview & database status | `200` |
| `GET` | `/students` | List all students (supports `?course=` and `?search=`) | `200` |
| `GET` | `/students/:id` | Get one student by MongoDB `_id` | `200`, `400`, `404` |
| `POST` | `/students` | Add a new student | `201`, `400`, `409` |
| `PUT` | `/students/:id` | Update a student record | `200`, `400`, `404`, `409` |
| `PATCH` | `/students/:id` | Partially update a student record | `200`, `400`, `404`, `409` |
| `DELETE` | `/students/:id` | Delete a student record | `200`, `400`, `404` |

## Sample `POST /students` JSON Body
```json
{
  "rollNo": "2500321540040",
  "name": "Neha Gupta",
  "age": 20,
  "course": "B.Tech CSE-DS",
  "section": "B",
  "marks": 90
}
```
