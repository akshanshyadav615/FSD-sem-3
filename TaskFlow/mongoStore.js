// MongoDB-backed store using Mongoose.
// Matches the exact async interface of store.js so routes stay cleanly decoupled.
const crypto = require('crypto');
const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    username: { type: String, required: true, trim: true, minlength: 3, maxlength: 32 },
    usernameLower: { type: String, required: true, unique: true, index: true },
    passwordHash: { type: String, required: true },
  },
  { timestamps: { createdAt: 'createdAt', updatedAt: false } }
);

const taskSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, minlength: 1, maxlength: 200 },
    notes: { type: String, default: '', maxlength: 500 },
    status: { type: String, enum: ['pending', 'done'], default: 'pending' },
    priority: { type: String, enum: ['low', 'medium', 'high'], default: 'medium' },
    category: { type: String, enum: ['study', 'personal', 'work'], default: 'personal' },
    dueDate: { type: String, default: null },
    completedAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: 'createdAt', updatedAt: 'updatedAt' } }
);

taskSchema.index({ userId: 1, createdAt: -1 });

const metaSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  value: { type: String, required: true },
});

const User = mongoose.models.User || mongoose.model('User', userSchema);
const Task = mongoose.models.Task || mongoose.model('Task', taskSchema);
const Meta = mongoose.models.Meta || mongoose.model('Meta', metaSchema);

function mapUser(doc) {
  if (!doc) return null;
  return {
    id: doc._id.toString(),
    username: doc.username,
    passwordHash: doc.passwordHash,
    createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : new Date().toISOString(),
  };
}

function mapTask(doc) {
  if (!doc) return null;
  return {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    title: doc.title,
    notes: doc.notes || '',
    status: doc.status,
    priority: doc.priority,
    category: doc.category,
    dueDate: doc.dueDate || null,
    createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : new Date().toISOString(),
    updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : new Date().toISOString(),
    completedAt: doc.completedAt ? new Date(doc.completedAt).toISOString() : null,
  };
}

async function createMongoStore(uri, options = {}) {
  if (!uri || typeof uri !== 'string') {
    throw new Error('MONGODB_URI is required to initialize MongoDB store.');
  }

  // Reuse an existing live connection across warm serverless invocations (Vercel)
  if (globalThis.__taskflowMongoStore && mongoose.connection.readyState === 1) {
    return globalThis.__taskflowMongoStore;
  }

  if (mongoose.connection.readyState !== 1) {
    await mongoose.connect(uri, {
      dbName: options.dbName || process.env.MONGODB_DB_NAME || 'taskflow',
      serverSelectionTimeoutMS: 10000,
    });
  }

  // Resolve AUTH_SECRET from env, or persist one in MongoDB so logins survive restarts
  let authSecret = null;
  if (process.env.AUTH_SECRET && process.env.AUTH_SECRET.length >= 16) {
    authSecret = process.env.AUTH_SECRET;
  } else {
    const existing = await Meta.findById('auth_secret').lean();
    if (existing && existing.value && existing.value.length >= 32) {
      authSecret = existing.value;
    } else {
      authSecret = crypto.randomBytes(48).toString('hex');
      await Meta.findByIdAndUpdate(
        'auth_secret',
        { value: authSecret },
        { upsert: true, returnDocument: 'after' }
      );
    }
  }

  const store = {
    mode: 'mongodb',

    getAuthSecret() {
      return authSecret;
    },

    isValidTaskId(id) {
      return typeof id === 'string' && mongoose.isValidObjectId(id);
    },

    async close() {
      globalThis.__taskflowMongoStore = null;
      await mongoose.disconnect();
    },

    // Users
    async findUserByUsername(username) {
      const normalized = String(username || '').trim().toLowerCase();
      if (!normalized) return null;
      const doc = await User.findOne({ usernameLower: normalized }).lean();
      return mapUser(doc);
    },

    async findUserById(id) {
      if (!mongoose.isValidObjectId(id)) return null;
      const doc = await User.findById(id).lean();
      return mapUser(doc);
    },

    async createUser({ username, passwordHash }) {
      const doc = await User.create({
        username,
        usernameLower: username.toLowerCase(),
        passwordHash,
      });
      return mapUser(doc);
    },

    // Tasks (always scoped to userId)
    async listTasks(userId) {
      if (!mongoose.isValidObjectId(userId)) return [];
      const docs = await Task.find({ userId }).sort({ createdAt: -1 }).lean();
      return docs.map(mapTask);
    },

    async findTask(userId, id) {
      if (!mongoose.isValidObjectId(userId) || !mongoose.isValidObjectId(id)) return null;
      const doc = await Task.findOne({ _id: id, userId }).lean();
      return mapTask(doc);
    },

    async addTask(userId, { title, notes = '', priority = 'medium', category = 'personal', dueDate = null }) {
      const doc = await Task.create({
        userId,
        title,
        notes,
        status: 'pending',
        priority,
        category,
        dueDate: dueDate || null,
        completedAt: null,
      });
      return mapTask(doc);
    },

    async updateTask(task, changes) {
      const update = { ...changes };
      if (update.status !== undefined && update.status !== task.status) {
        update.completedAt = update.status === 'done' ? new Date() : null;
      }
      const doc = await Task.findOneAndUpdate(
        { _id: task.id, userId: task.userId },
        { $set: update },
        { returnDocument: 'after', runValidators: true }
      ).lean();
      return mapTask(doc);
    },

    async removeTask(task) {
      await Task.deleteOne({ _id: task.id, userId: task.userId });
    },

    async removeCompleted(userId) {
      if (!mongoose.isValidObjectId(userId)) return 0;
      const result = await Task.deleteMany({ userId, status: 'done' });
      return result.deletedCount || 0;
    },
  };

  globalThis.__taskflowMongoStore = store;
  return store;
}

module.exports = createMongoStore;
