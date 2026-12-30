// Experiment 9: REST API using Express.js and MongoDB (studentDB.students)
const express = require('express');
const mongoose = require('mongoose');

const app = express();
const PORT = process.env.PORT || 5000;
const MONGO_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/studentDB';

app.use(express.json());

// Student Schema & Model (collection: "students" inside "studentDB")
const studentSchema = new mongoose.Schema(
  {
    rollNo: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true, trim: true },
    age: { type: Number, required: true, min: 15, max: 100 },
    course: { type: String, required: true, trim: true },
    section: { type: String, default: 'B', trim: true },
    marks: { type: Number, min: 0, max: 100 },
  },
  { timestamps: true }
);

const Student = mongoose.model('Student', studentSchema, 'students');

// Helper: validate MongoDB ObjectId
const isValidId = (id) => mongoose.isValidObjectId(id);

// Root route: API overview
app.get('/', (req, res) => {
  res.json({
    message: 'Student REST API is running (Express + MongoDB)',
    database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
    endpoints: {
      listAll: 'GET /students',
      filter: 'GET /students?course=B.Tech%20CSE-DS&search=akshansh',
      getOne: 'GET /students/:id',
      create: 'POST /students',
      replace: 'PUT /students/:id',
      update: 'PATCH /students/:id',
      remove: 'DELETE /students/:id',
    },
  });
});

// GET /students — Retrieve all students (supports optional ?course= and ?search=)
app.get('/students', async (req, res, next) => {
  try {
    const { course, search } = req.query;
    const filter = {};
    if (course) filter.course = course;
    if (search) filter.name = { $regex: String(search), $options: 'i' };

    const students = await Student.find(filter).sort({ createdAt: -1 }).lean();
    res.status(200).json(students);
  } catch (err) {
    next(err);
  }
});

// GET /students/:id — Retrieve one student by ID
app.get('/students/:id', async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid student ID format' });
    }
    const student = await Student.findById(req.params.id).lean();
    if (!student) {
      return res.status(404).json({ error: 'Student not found' });
    }
    res.status(200).json(student);
  } catch (err) {
    next(err);
  }
});

// POST /students — Create a new student record
app.post('/students', async (req, res, next) => {
  try {
    const { rollNo, name, age, course, section, marks } = req.body || {};
    if (!rollNo || !name || age === undefined || !course) {
      return res.status(400).json({
        error: 'rollNo, name, age, and course are required fields',
      });
    }

    const student = await Student.create({ rollNo, name, age, course, section, marks });
    res.status(201).json(student);
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: 'A student with this rollNo already exists' });
    }
    if (err.name === 'ValidationError') {
      return res.status(400).json({ error: err.message });
    }
    next(err);
  }
});

// PUT /students/:id — Update a student record
app.put('/students/:id', async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid student ID format' });
    }
    const student = await Student.findByIdAndUpdate(
      req.params.id,
      req.body,
      { returnDocument: 'after', runValidators: true }
    ).lean();

    if (!student) {
      return res.status(404).json({ error: 'Student not found' });
    }
    res.status(200).json(student);
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: 'A student with this rollNo already exists' });
    }
    if (err.name === 'ValidationError') {
      return res.status(400).json({ error: err.message });
    }
    next(err);
  }
});

// PATCH /students/:id — Partially update a student record
app.patch('/students/:id', async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid student ID format' });
    }
    const allowed = ['rollNo', 'name', 'age', 'course', 'section', 'marks'];
    const changes = {};
    for (const key of allowed) {
      if (req.body && req.body[key] !== undefined) changes[key] = req.body[key];
    }
    if (!Object.keys(changes).length) {
      return res.status(400).json({ error: 'Provide at least one field to update' });
    }

    const student = await Student.findByIdAndUpdate(
      req.params.id,
      { $set: changes },
      { returnDocument: 'after', runValidators: true }
    ).lean();

    if (!student) {
      return res.status(404).json({ error: 'Student not found' });
    }
    res.status(200).json(student);
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: 'A student with this rollNo already exists' });
    }
    if (err.name === 'ValidationError') {
      return res.status(400).json({ error: err.message });
    }
    next(err);
  }
});

// DELETE /students/:id — Delete a student record
app.delete('/students/:id', async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid student ID format' });
    }
    const deleted = await Student.findByIdAndDelete(req.params.id).lean();
    if (!deleted) {
      return res.status(404).json({ error: 'Student not found' });
    }
    res.status(200).json({ message: 'Student deleted successfully', student: deleted });
  } catch (err) {
    next(err);
  }
});

// 404 handler for unknown routes
app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// Global error handler
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON request body' });
  }
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

// Connect to MongoDB and start server
async function start() {
  try {
    await mongoose.connect(MONGO_URI);
    console.log('MongoDB connected (studentDB)');
    app.listen(PORT, () => {
      console.log(`Experiment 9 REST API running at http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error('MongoDB connection failed:', err.message);
    process.exit(1);
  }
}

start();
