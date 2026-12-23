// Đăng ký và đăng nhập bằng tên đăng nhập + mật khẩu
import { db } from '../lib/db.js';
import { hashPassword, checkPassword, makeToken } from '../lib/auth.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).end();
  const username = String(req.body?.username || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const fail = (code, error) => res.status(code).json({ error });
  if (!/^[a-z0-9_.]{3,20}$/.test(username)) return fail(400, 'Tên đăng nhập 3–20 ký tự, không dấu, không khoảng trắng');
  if (password.length < 8 || password.length > 100) return fail(400, 'Mật khẩu cần ít nhất 8 ký tự');
  try {
    const find = async () => (await db(`users?username=eq.${encodeURIComponent(username)}`))[0];
    let user = await find();
    if (req.body.action === 'register') {
      if (user) return fail(409, 'Tên này đã có người dùng');
      try {
        await db('users', { method: 'POST', body: { username, pass_hash: await hashPassword(password) } });
      } catch (e) {
        if (e.status === 409) return fail(409, 'Tên này đã có người dùng');
        throw e;
      }
      user = await find();
    } else {
      if (!user) return fail(401, 'Sai tên đăng nhập hoặc mật khẩu');
      if (user.locked_until && Date.parse(user.locked_until) > Date.now())
        return fail(429, 'Sai quá nhiều lần, thử lại sau 10 phút');
      const save = (body) => db(`users?id=eq.${user.id}`, { method: 'PATCH', body });
      if (!(await checkPassword(password, user.pass_hash))) {
        const n = user.failed_logins + 1;
        await save(n >= 5 ? { failed_logins: 0, locked_until: new Date(Date.now() + 6e5).toISOString() } : { failed_logins: n });
        return fail(401, 'Sai tên đăng nhập hoặc mật khẩu');
      }
      if (user.pass_hash.startsWith('tam:')) user.pass_hash = await hashPassword(password);
      await save({ failed_logins: 0, locked_until: null, pass_hash: user.pass_hash });
    }
    return res.json({ token: makeToken(user) });
  } catch (e) {
    console.error(e);
    return fail(500, 'Lỗi máy chủ, xem Logs trên Vercel');
  }
}
