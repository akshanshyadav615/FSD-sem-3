require('dotenv').config();
const path = require('path');
const createApp = require('./app');
const createMongoStore = require('./mongoStore');

const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const MONGODB_URI = process.env.MONGODB_URI;

async function start() {
  let app;

  if (MONGODB_URI) {
    try {
      const mongoStore = await createMongoStore(MONGODB_URI);
      console.log(`Connected to MongoDB (db: ${process.env.MONGODB_DB_NAME || 'taskflow'})`);
      app = createApp(null, { store: mongoStore });
    } catch (err) {
      console.error('Failed to connect to MongoDB:', err.message);
      console.error('Check MONGODB_URI in your .env file (or Render Environment Variables).');
      process.exit(1);
    }
  } else {
    console.warn('MONGODB_URI is not set — using local JSON file storage.');
    console.warn('Add MONGODB_URI to .env (see .env.example) to connect MongoDB.');
    app = createApp(DATA_DIR);
  }

  app.listen(PORT, () => {
    console.log(`TaskFlow To-Do running at http://localhost:${PORT}`);
  });
}

start();
