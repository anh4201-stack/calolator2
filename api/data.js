import { db, authorized, today, isDay, ensureDay, setActive } from '../lib/db.js';

const num = (v, min, max) => {
  const n = Number(v);
  if (v === '' || v == null || !Number.isFinite(n) || n < min || n > max) throw new RangeError('Số không hợp lệ');
  return n;
};

// Macro (gam) là tùy chọn: để trống nghĩa là chưa biết
const gram = (v) => v === '' || v == null ? null : Math.round(num(v, 0, 1000) * 10) / 10;
// Số đo cơ thể và khoảng giá trị hợp lệ (kg, cm)
const BODY = { weight: [25, 300], chest: [40, 200], waist: [40, 200], hip: [40, 200], calf: [15, 80], arm: [15, 80], neck: [20, 80] };
const bodyValues = (src, extra = {}) => Object.fromEntries(Object.entries({ ...BODY, ...extra })
  .filter(([k]) => src[k] !== '' && src[k] != null)
  .map(([k, [min, max]]) => [k, Math.round(num(src[k], min, max) * 10) / 10]));
const macros = (i) => ({ protein: gram(i.protein), fat: gram(i.fat), carb: gram(i.carb) });

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!authorized(req, process.env.APP_PASSWORD)) return res.status(401).json({ error: 'Sai mật khẩu' });
  try {
    if (req.method === 'GET') {
      const [settings] = await db('settings?id=eq.1');
      const days = await db('days?select=*,meals(id,name,kcal,protein,fat,carb,created_at)&order=day.desc&limit=400');
      const phases = await db('phases?order=start_day.desc');
      const measures = await db('measures?order=day.asc&limit=1000');
      const [goalRow] = await db('body_goals?id=eq.1');
      return res.json({ today: today(), settings, days, phases, measures, goals: goalRow?.goals || {} });
    }
    if (req.method !== 'POST') return res.status(405).end();

    const b = req.body || {};
    if (['addMeal', 'addMeals', 'setActive'].includes(b.action)) {
      if (!isDay(b.day)) throw new RangeError('Ngày không hợp lệ');
    }
    if (b.action === 'addMeal') {
      const kcal = Math.round(num(b.kcal, 1, 10000));
      await ensureDay(b.day);
      await db('meals', { method: 'POST', body: { day: b.day, name: String(b.name || '').slice(0, 80), kcal, ...macros(b) } });
    } else if (b.action === 'addMeals') {
      if (!Array.isArray(b.items) || !b.items.length || b.items.length > 20) throw new RangeError('Danh sách món không hợp lệ');
      const rows = b.items.map(i => ({ day: b.day, name: String(i.name || '').slice(0, 80), kcal: Math.round(num(i.kcal, 1, 10000)), ...macros(i) }));
      await ensureDay(b.day);
      await db('meals', { method: 'POST', body: rows });
    } else if (b.action === 'deleteMeal') {
      await db(`meals?id=eq.${Math.trunc(num(b.id, 1, 1e15))}`, { method: 'DELETE' });
    } else if (b.action === 'setActive') {
      await setActive(b.day, Math.round(num(b.kcal, 0, 10000)));
    } else if (b.action === 'saveSettings') {
      if (!['male', 'female'].includes(b.sex)) throw new RangeError('Chọn giới tính');
      const w = num(b.weight_kg, 25, 300), h = num(b.height_cm, 100, 250), a = Math.trunc(num(b.age, 18, 110));
      // Công thức Mifflin-St Jeor
      const resting = Math.round(10 * w + 6.25 * h - 5 * a + (b.sex === 'male' ? 5 : -161));
      await db('settings?id=eq.1', { method: 'PATCH', body: { sex: b.sex, weight_kg: w, height_cm: h, age: a, resting_kcal: resting } });
      // Cập nhật hôm nay và các ngày chưa có calo nghỉ; ngày cũ giữ nguyên
      await db(`days?or=(day.eq.${today()},resting_kcal.eq.0)`, { method: 'PATCH', body: { resting_kcal: resting } });
    } else if (b.action === 'saveMeasure') {
      if (!isDay(b.day) || b.day > today()) throw new RangeError('Ngày không hợp lệ');
      const values = bodyValues(b);
      if (!Object.keys(values).length) throw new RangeError('Nhập ít nhất một số đo');
      // Chỉ ghi đè những ô được nhập
      await db('measures?on_conflict=day', { method: 'POST', prefer: 'resolution=merge-duplicates', body: { day: b.day, ...values } });
      if (b.useWeight && values.weight) {
        const [s] = await db('settings?id=eq.1');
        if (s?.sex && s.height_cm && s.age) {
          const resting = Math.round(10 * values.weight + 6.25 * s.height_cm - 5 * s.age + (s.sex === 'male' ? 5 : -161));
          await db('settings?id=eq.1', { method: 'PATCH', body: { weight_kg: values.weight, resting_kcal: resting } });
          await db(`days?day=eq.${today()}`, { method: 'PATCH', body: { resting_kcal: resting } });
        }
      }
    } else if (b.action === 'deleteMeasure') {
      if (!isDay(b.day)) throw new RangeError('Ngày không hợp lệ');
      await db(`measures?day=eq.${b.day}`, { method: 'DELETE' });
    } else if (b.action === 'saveBodyGoals') {
      const goals = bodyValues(b, { fat: [3, 60] });
      await db('body_goals?on_conflict=id', { method: 'POST', prefer: 'resolution=merge-duplicates', body: { id: 1, goals } });
    } else if (b.action === 'savePhase') {
      const end = b.end_day || null;
      if (!isDay(b.start_day) || (end && (!isDay(end) || end < b.start_day))) throw new RangeError('Ngày không hợp lệ');
      if (!['cut', 'maintain', 'bulk'].includes(b.goal)) throw new RangeError('Chọn mục tiêu');
      const int = (v, min, max) => Math.round(num(v, min, max));
      await db('phases?on_conflict=start_day', {
        method: 'POST', prefer: 'resolution=merge-duplicates',
        body: { start_day: b.start_day, end_day: end, goal: b.goal, kcal: int(b.kcal, 800, 8000),
          protein: int(b.protein, 0, 500), fat: int(b.fat, 0, 500), carb: int(b.carb, 0, 1200) },
      });
    } else if (b.action === 'deletePhase') {
      if (!isDay(b.start_day)) throw new RangeError('Ngày không hợp lệ');
      await db(`phases?start_day=eq.${b.start_day}`, { method: 'DELETE' });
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
