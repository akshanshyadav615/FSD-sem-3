// Vercel Serverless Function entrypoint for the TaskFlow Express + MongoDB API.
// Reuses the MongoDB connection and Express app across warm invocations.
const createApp = require('../app');
const createMongoStore = require('../mongoStore');

let appPromise = null;

async function getApp() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_URI is not configured in Vercel Environment Variables.');
  }
  if (!appPromise) {
    appPromise = createMongoStore(uri)
      .then((mongoStore) => createApp(null, { store: mongoStore }))
      .catch((err) => {
        appPromise = null; // Allow retry on next invocation after transient failure
        throw err;
      });
  }
  return appPromise;
}

module.exports = async function handler(req, res) {
  try {
    const app = await getApp();
    return app(req, res);
  } catch (err) {
    console.error('Vercel API initialization error:', err.message);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        error: err.message.includes('MONGODB_URI')
          ? 'Database is not configured. Add MONGODB_URI in Vercel Environment Variables.'
          : 'Failed to connect to database. Check MONGODB_URI and Atlas Network Access (0.0.0.0/0).',
      })
    );
  }
};
