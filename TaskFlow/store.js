// Persistent JSON-backed store for users and tasks with atomic writes.
// Works purely in memory when dataDir is omitted (useful for isolated tests).
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

function readJson(filePath, fallback) {
  if (!filePath || !fs.existsSync(filePath)) return fallback;
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    return raw.trim() ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(filePath, data) {
  if (!filePath) return;
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

module.exports = function createStore(dataDir) {
  const usesDisk = Boolean(dataDir);
  if (usesDisk && !fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  const usersFile = usesDisk ? path.join(dataDir, 'users.json') : null;
  const tasksFile = usesDisk ? path.join(dataDir, 'tasks.json') : null;
  const secretFile = usesDisk ? path.join(dataDir, '.auth-secret') : null;

  let users = readJson(usersFile, []);
  let tasks = readJson(tasksFile, []);

  // Ensure every task record has sane defaults when upgrading older data files
  tasks = Array.isArray(tasks)
    ? tasks.map((t) => ({
        id: t.id,
        userId: t.userId ?? null,
        title: String(t.title || ''),
        notes: typeof t.notes === 'string' ? t.notes : '',
        status: t.status === 'done' ? 'done' : 'pending',
        priority: ['low', 'medium', 'high'].includes(t.priority) ? t.priority : 'medium',
        category: ['study', 'personal', 'work'].includes(t.category) ? t.category : 'personal',
        dueDate: t.dueDate || null,
        createdAt: t.createdAt || new Date().toISOString(),
        updatedAt: t.updatedAt || t.createdAt || new Date().toISOString(),
        completedAt: t.status === 'done' ? t.completedAt || new Date().toISOString() : null,
      }))
    : [];

  users = Array.isArray(users) ? users : [];

  let nextUserId = users.reduce((max, u) => Math.max(max, Number(u.id) || 0), 0) + 1;
  let nextTaskId = tasks.reduce((max, t) => Math.max(max, Number(t.id) || 0), 0) + 1;

  const saveUsers = () => writeJsonAtomic(usersFile, users);
  const saveTasks = () => writeJsonAtomic(tasksFile, tasks);

  function getAuthSecret() {
    if (process.env.AUTH_SECRET && process.env.AUTH_SECRET.length >= 16) {
      return process.env.AUTH_SECRET;
    }
    if (secretFile && fs.existsSync(secretFile)) {
      const existing = fs.readFileSync(secretFile, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
    const generated = crypto.randomBytes(48).toString('hex');
    if (secretFile) {
      fs.writeFileSync(secretFile, generated, { encoding: 'utf8', mode: 0o600 });
    }
    return generated;
  }

  return {
    mode: usesDisk ? 'file' : 'memory',

    getAuthSecret,

    isValidTaskId(id) {
      if (!/^\d+$/.test(String(id))) return false;
      const num = Number(id);
      return Number.isSafeInteger(num) && num > 0;
    },

    // Users
    findUserByUsername(username) {
      const normalized = String(username || '').toLowerCase();
      return users.find((u) => u.username.toLowerCase() === normalized) || null;
    },

    findUserById(id) {
      return users.find((u) => String(u.id) === String(id)) || null;
    },

    createUser({ username, passwordHash }) {
      const user = {
        id: nextUserId++,
        username,
        passwordHash,
        createdAt: new Date().toISOString(),
      };
      users.push(user);
      saveUsers();
      return user;
    },

    // Tasks (always scoped to userId)
    listTasks(userId) {
      return tasks.filter((t) => String(t.userId) === String(userId));
    },

    findTask(userId, id) {
      const numId = Number(id);
      return tasks.find((t) => String(t.userId) === String(userId) && t.id === numId) || null;
    },

    addTask(userId, { title, notes = '', priority = 'medium', category = 'personal', dueDate = null }) {
      const now = new Date().toISOString();
      const task = {
        id: nextTaskId++,
        userId,
        title,
        notes,
        status: 'pending',
        priority,
        category,
        dueDate,
        createdAt: now,
        updatedAt: now,
        completedAt: null,
      };
      tasks.push(task);
      saveTasks();
      return task;
    },

    updateTask(task, changes) {
      const now = new Date().toISOString();
      if (changes.status !== undefined && changes.status !== task.status) {
        changes.completedAt = changes.status === 'done' ? now : null;
      }
      Object.assign(task, changes, { updatedAt: now });
      saveTasks();
      return task;
    },

    removeTask(task) {
      tasks = tasks.filter((t) => t !== task);
      saveTasks();
    },

    removeCompleted(userId) {
      const before = tasks.length;
      tasks = tasks.filter((t) => !(t.userId === userId && t.status === 'done'));
      const removed = before - tasks.length;
      if (removed > 0) saveTasks();
      return removed;
    },
  };
};
