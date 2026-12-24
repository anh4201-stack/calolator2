import { randomBytes } from 'node:crypto';
import { db, today, isDay, ensureDay, setActive } from '../lib/db.js';
import { currentUser, hashPassword, checkPassword, makeToken, encrypt, sha256 } from '../lib/auth.js';

const num = (v, min, max) => {
  const n = Number(v);
  if (v === '' || v == null || !Number.isFinite(n) || n < min || n > max) throw new RangeError('Số không hợp lệ');
  return n;
};

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const user = await currentUser(req);
    if (!user) return res.status(401).json({ error: 'Hãy đăng nhập lại' });
    const uid = user.id, me = `users?id=eq.${uid}`;
    if (req.method === 'GET') {
      const { username, sex, weight_kg, height_cm, age, resting_kcal, gemini_hint, shortcut_hash } = user;
      const settings = { username, sex, weight_kg, height_cm, age, resting_kcal, gemini_hint, has_shortcut: !!shortcut_hash };
      const days = await db(`days?user_id=eq.${uid}&select=*,meals(id,name,kcal,created_at)&order=day.desc&limit=400`);
      return res.json({ today: today(), settings, days });
    }
    if (req.method !== 'POST') return res.status(405).end();

    const b = req.body || {};
    if (['addMeal', 'addMeals', 'setActive'].includes(b.action)) {
      if (!isDay(b.day)) throw new RangeError('Ngày không hợp lệ');
    }
    if (b.action === 'addMeal') {
      const kcal = Math.round(num(b.kcal, 1, 10000));
      await ensureDay(user, b.day);
      await db('meals', { method: 'POST', body: { user_id: uid, day: b.day, name: String(b.name || '').slice(0, 80), kcal } });
    } else if (b.action === 'addMeals') {
      if (!Array.isArray(b.items) || !b.items.length || b.items.length > 20) throw new RangeError('Danh sách món không hợp lệ');
      const rows = b.items.map(i => ({ user_id: uid, day: b.day, name: String(i.name || '').slice(0, 80), kcal: Math.round(num(i.kcal, 1, 10000)) }));
      await ensureDay(user, b.day);
      await db('meals', { method: 'POST', body: rows });
    } else if (b.action === 'deleteMeal') {
      await db(`meals?user_id=eq.${uid}&id=eq.${Math.trunc(num(b.id, 1, 1e15))}`, { method: 'DELETE' });
    } else if (b.action === 'setActive') {
      await setActive(user, b.day, Math.round(num(b.kcal, 0, 10000)));
    } else if (b.action === 'saveSettings') {
      if (!['male', 'female'].includes(b.sex)) throw new RangeError('Chọn giới tính');
      const w = num(b.weight_kg, 25, 300), h = num(b.height_cm, 100, 250), a = Math.trunc(num(b.age, 18, 110));
      // Công thức Mifflin-St Jeor
      const resting = Math.round(10 * w + 6.25 * h - 5 * a + (b.sex === 'male' ? 5 : -161));
      await db(me, { method: 'PATCH', body: { sex: b.sex, weight_kg: w, height_cm: h, age: a, resting_kcal: resting } });
      // Cập nhật hôm nay và các ngày chưa có calo nghỉ; ngày cũ giữ nguyên
      await db(`days?user_id=eq.${uid}&or=(day.eq.${today()},resting_kcal.eq.0)`, { method: 'PATCH', body: { resting_kcal: resting } });
    } else if (b.action === 'saveGemini') {
      const k = String(b.key || '').trim();
      if (k && !/^[\x21-\x7e]{20,200}$/.test(k)) throw new RangeError('Key không đúng định dạng');
      await db(me, { method: 'PATCH', body: { gemini_key_enc: k ? encrypt(k) : null, gemini_hint: k ? k.slice(-4) : null } });
    } else if (b.action === 'newShortcutToken') {
      const token = randomBytes(24).toString('hex');
      await db(me, { method: 'PATCH', body: { shortcut_hash: sha256(token) } });
      return res.json({ token });
    } else if (b.action === 'changePassword') {
      const next = String(b.next || '');
      if (next.length < 8 || next.length > 100) throw new RangeError('Mật khẩu mới cần ít nhất 8 ký tự');
      if (!(await checkPassword(String(b.current || ''), user.pass_hash))) throw new RangeError('Mật khẩu hiện tại không đúng');
      const pass_hash = await hashPassword(next);
      await db(me, { method: 'PATCH', body: { pass_hash } });
      return res.json({ token: makeToken({ id: uid, pass_hash }) });
    } else {
      throw new RangeError('Yêu cầu không hợp lệ');
    }
    return res.json({ ok: true });
  } catch (e) {
    if (e instanceof RangeError) return res.status(400).json({ error: e.message });
    console.error(e);
    return res.status(500).json({ error: 'Lỗi máy chủ, xem Logs trên Vercel' });
  }
}
