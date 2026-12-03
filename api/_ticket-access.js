// Jetons de consultation des tickets : seul le condensat doit être conservé en base.
const crypto = require('node:crypto');
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
function creerJeton() {
  const secret = crypto.randomBytes(32).toString('base64url');
  return { secret, empreinte: crypto.createHash('sha256').update(secret, 'ascii').digest('hex') };
}
function verifierJeton(secret, empreinte) {
  if (typeof secret !== 'string' || !TOKEN.test(secret) || typeof empreinte !== 'string' || !/^[a-f0-9]{64}$/.test(empreinte)) return false;
  const reçu = crypto.createHash('sha256').update(secret, 'ascii').digest();
  return crypto.timingSafeEqual(reçu, Buffer.from(empreinte, 'hex'));
}
module.exports = { creerJeton, verifierJeton };
