// Gọi Supabase qua REST, không cần cài thư viện
export async function db(path, { method = 'GET', body, prefer } = {}) {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error('Thiếu SUPABASE_URL hoặc SUPABASE_SECRET_KEY');
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;
  if (prefer) headers.Prefer = prefer;
  const r = await fetch(`${url.replace(/\/$/, '')}/rest/v1/${path}`, {
    method, headers, body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  if (!r.ok) throw Object.assign(new Error(`Supabase ${r.status}: ${text}`), { status: r.status });
  return text ? JSON.parse(text) : null;
}

export const today = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());

export const isDay = (s) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) &&
  new Date(s).toISOString().startsWith(s);

// Tạo dòng cho ngày nếu chưa có; calo nghỉ được "chốt" tại lúc tạo
export async function ensureDay(user, day) {
  await db('days?on_conflict=user_id,day', {
    method: 'POST', prefer: 'resolution=ignore-duplicates',
    body: { user_id: user.id, day, resting_kcal: user.resting_kcal },
  });
}

export async function setActive(user, day, kcal) {
  await ensureDay(user, day);
  await db(`days?user_id=eq.${user.id}&day=eq.${day}`, { method: 'PATCH', body: { active_kcal: kcal } });
}
