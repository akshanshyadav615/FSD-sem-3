// Experiment 8: Insert 5 student records into studentDB.students using Mongoose
const mongoose = require('mongoose');

const MONGO_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/studentDB';

// Student Schema (stored in the "students" collection of "studentDB")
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

// 5 Student records to insert
const studentsData = [
  { rollNo: '2500321540012', name: 'Akshansh Yadav', age: 20, course: 'B.Tech CSE-DS', section: 'B', marks: 91 },
  { rollNo: '2500321540015', name: 'Riya Sharma', age: 19, course: 'B.Tech CSE-DS', section: 'B', marks: 88 },
  { rollNo: '2500321540021', name: 'Aarav Verma', age: 20, course: 'B.Tech CSE', section: 'A', marks: 84 },
  { rollNo: '2500321540029', name: 'Priya Singh', age: 21, course: 'B.Tech CSE-DS', section: 'B', marks: 93 },
  { rollNo: '2500321540034', name: 'Karan Mehta', age: 20, course: 'B.Tech IT', section: 'C', marks: 79 },
];

async function run() {
  try {
    await mongoose.connect(MONGO_URI);
    console.log('Connected to MongoDB (studentDB)');

    // Avoid duplicate error if the script is executed more than once
    const existingRollNos = new Set(
      (await Student.find({ rollNo: { $in: studentsData.map((s) => s.rollNo) } }, 'rollNo').lean())
        .map((s) => s.rollNo)
    );
    const toInsert = studentsData.filter((s) => !existingRollNos.has(s.rollNo));

    if (toInsert.length > 0) {
      const inserted = await Student.insertMany(toInsert);
      console.log(`Inserted ${inserted.length} student record(s) into studentDB.students.`);
    } else {
      console.log('All 5 student records already exist in studentDB.students.');
    }

    // Fetch and display all records in the collection
    const allStudents = await Student.find().sort({ rollNo: 1 }).lean();
    console.log(`\nTotal records in studentDB.students: ${allStudents.length}`);
    console.table(
      allStudents.map(({ rollNo, name, age, course, section, marks }) => ({
        rollNo,
        name,
        age,
        course,
        section,
        marks,
      }))
    );
  } catch (err) {
    console.error('Error:', err.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
    console.log('MongoDB connection closed.');
  }
}

run();
