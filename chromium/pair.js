// Who may command a display computer. Each Production has a key pair of its own (Ed25519). A display computer remembers the public key of
// the Production it was added to, and obeys only requests signed with it. What is signed: what is asked, the address it is sent to, a number
// the display computer just gave out (good for one use) and the request itself; so nothing on the network can be copied, repeated or passed on.
const fs = require('fs'), crypto = require('crypto'), { save } = require('./transfer.js');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const text = (what, host, nonce, body) => Buffer.from(['stagewall-1', what, String(host).replace(/^::ffff:/, ''), nonce, sha(body || '')].join('|'));
function keys(file) {
  try { const k = JSON.parse(fs.readFileSync(file, 'utf8')); crypto.createPrivateKey(k.priv); if (typeof k.pub === 'string') return k; } catch (e) {}
  const p = crypto.generateKeyPairSync('ed25519'), k = { priv: p.privateKey.export({ type: 'pkcs8', format: 'pem' }), pub: p.publicKey.export({ type: 'spki', format: 'der' }).toString('base64') };
  save(file, JSON.stringify(k), 0o600); return k;
}
const sign = (k, ...a) => crypto.sign(null, text(...a), k.priv).toString('base64');
function verify(pub, sig, ...a) {
  try { const key = crypto.createPublicKey({ key: Buffer.from(String(pub), 'base64'), type: 'spki', format: 'der' }); return key.asymmetricKeyType === 'ed25519' && crypto.verify(null, text(...a), key, Buffer.from(String(sig), 'base64')); } catch (e) { return false; }
}
// numbers that are good once, for 10 seconds
function nonces() { const N = new Map(); return { give() { const now = Date.now(); for (const [k, t] of N) if (now - t > 10000) N.delete(k); if (N.size > 500) N.delete(N.keys().next().value); const n = crypto.randomBytes(16).toString('hex'); N.set(n, now); return n; },
  take(n) { const t = N.get(n); N.delete(n); return t != null && Date.now() - t <= 10000; } }; }
// the show network password, as proof: neither it nor what is stored of it is sent
const passHash = (salt, pass) => sha(String(salt || '') + String(pass || ''));
const passProof = (nonce, hash) => sha(nonce + '|' + hash);
module.exports = { sha, keys, sign, verify, nonces, passHash, passProof };
