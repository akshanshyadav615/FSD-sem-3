const crypto = require('crypto');

const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

function base64urlEncode(input) {
  return Buffer.from(input).toString('base64url');
}

function base64urlDecode(input) {
  return Buffer.from(input, 'base64url').toString('utf8');
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (typeof stored !== 'string' || !stored.includes(':')) return false;
  const [salt, keyHex] = stored.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const key = Buffer.from(keyHex, 'hex');
  if (derived.length !== key.length) return false;
  return crypto.timingSafeEqual(derived, key);
}

function createTokenManager(secret) {
  const sign = (data) =>
    crypto.createHmac('sha256', secret).update(data).digest('base64url');

  return {
    issue(user) {
      const header = base64urlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
      const now = Math.floor(Date.now() / 1000);
      const payload = base64urlEncode(
        JSON.stringify({
          sub: user.id,
          username: user.username,
          iat: now,
          exp: now + TOKEN_TTL_SECONDS,
        })
      );
      const signature = sign(`${header}.${payload}`);
      return `${header}.${payload}.${signature}`;
    },

    verify(token) {
      if (typeof token !== 'string') return null;
      const parts = token.split('.');
      if (parts.length !== 3) return null;
      const [header, payload, signature] = parts;
      const expected = sign(`${header}.${payload}`);
      const sigBuf = Buffer.from(signature);
      const expBuf = Buffer.from(expected);
      if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        return null;
      }
      try {
        const data = JSON.parse(base64urlDecode(payload));
        const now = Math.floor(Date.now() / 1000);
        if (
          !data ||
          (typeof data.sub !== 'number' && typeof data.sub !== 'string') ||
          !String(data.sub).length ||
          typeof data.exp !== 'number'
        ) {
          return null;
        }
        if (data.exp <= now) return null;
        return { id: data.sub, username: data.username, exp: data.exp };
      } catch {
        return null;
      }
    },
  };
}

module.exports = { hashPassword, verifyPassword, createTokenManager };
