# Experiment 8 — Insert 5 Student Records into `studentDB.students`

- **Conduction Date:** 26-11-2026
- **Submission Date:** 10-12-2026
- **Aim:** Perform the following on `studentDB.students` collection: Insert 5 student records.

## Run with Node.js + Mongoose
Make sure MongoDB is running locally (`mongodb://127.0.0.1:27017`), then run from the repo root:

```bash
node Experiment8/insertStudents.js
```

## Equivalent `mongosh` Commands
```javascript
use studentDB

db.students.insertMany([
  { rollNo: "2500321540012", name: "Akshansh Yadav", age: 20, course: "B.Tech CSE-DS", section: "B", marks: 91 },
  { rollNo: "2500321540015", name: "Riya Sharma",    age: 19, course: "B.Tech CSE-DS", section: "B", marks: 88 },
  { rollNo: "2500321540021", name: "Aarav Verma",    age: 20, course: "B.Tech CSE",    section: "A", marks: 84 },
  { rollNo: "2500321540029", name: "Priya Singh",    age: 21, course: "B.Tech CSE-DS", section: "B", marks: 93 },
  { rollNo: "2500321540034", name: "Karan Mehta",    age: 20, course: "B.Tech IT",     section: "C", marks: 79 }
])

db.students.find().pretty()
```

You can also view the inserted documents directly in **MongoDB Compass** under **`studentDB` → `students`**.
