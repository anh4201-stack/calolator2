import { scrypt, randomBytes, createHash, createHmac, createCipheriv, createDecipheriv, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { db } from './db.js';

const kdf = promisify(scrypt);
const secret = () => {
  const s = process.env.APP_SECRET;
  if (!s || s.length < 32) throw new Error('APP_SECRET phải dài ít nhất 32 ký tự');
  return s;
};
export const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const same = (a, b) => timingSafeEqual(Buffer.from(sha256(a)), Buffer.from(sha256(b)));

export async function hashPassword(pw) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${(await kdf(pw, salt, 64)).toString('hex')}`;
}
export async function checkPassword(pw, stored) {
  // "tam:..." là mật khẩu tạm do chủ app đặt trong Supabase
  if (stored.startsWith('tam:')) return same(pw, stored.slice(4));
  const [salt, hash] = stored.split(':');
  return same((await kdf(pw, salt, 64)).toString('hex'), hash);
}

// Phiên đăng nhập 90 ngày; đổi mật khẩu thì phiên cũ hết hiệu lực
const sign = (data) => createHmac('sha256', secret()).update(data).digest('hex');
export function makeToken(user) {
  const exp = Date.now() + 90 * 864e5;
  return `${user.id}.${exp}.${sign(`${user.id}.${exp}.${user.pass_hash}`)}`;
}
export const bearer = (req) => String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();

export async function currentUser(req) {
  const [id, exp, sig] = bearer(req).split('.');
  if (!/^[0-9a-f-]{36}$/.test(id) || !(Number(exp) > Date.now()) || !sig) return null;
  const [u] = await db(`users?id=eq.${id}`);
  return u && same(sig, sign(`${id}.${exp}.${u.pass_hash}`)) ? u : null;
}

// Mã hóa key Gemini trước khi lưu
const aesKey = () => createHash('sha256').update('gemini:' + secret()).digest();
export function encrypt(text) {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', aesKey(), iv);
  const data = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), data].map(b => b.toString('base64')).join('.');
}
export function decrypt(packed) {
  const [iv, tag, data] = packed.split('.').map(s => Buffer.from(s, 'base64'));
  const d = createDecipheriv('aes-256-gcm', aesKey(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]).toString('utf8');
}
