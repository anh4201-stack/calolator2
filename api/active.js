// Shortcut trên iPhone gửi calo vận động vào đây
import { db, today, isDay, setActive } from '../lib/db.js';
import { bearer, sha256 } from '../lib/auth.js';

// Nhận cả số lẫn chữ: 523.4 | "523,4 kcal" | "1.234"
function parseKcal(v) {
  if (typeof v === 'number') return v;
  let s = String(v ?? '').replace(/[^\d.,]/g, '');
  if (!s) return NaN;
  if (s.includes('.') && s.includes(',')) {
    const dec = s.lastIndexOf('.') > s.lastIndexOf(',') ? '.' : ',';
    s = s.split(dec === '.' ? ',' : '.').join('');
  } else if (/^\d{1,2}([.,]\d{3})$/.test(s) && Number(s.replace(/[.,]/, '')) <= 10000) {
    s = s.replace(/[.,]/, '');
  }
  return Number(s.replace(',', '.'));
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Chỉ nhận POST' });
  const day = req.body?.day || today();
  const kcal = Math.round(parseKcal(req.body?.kcal));
  if (!isDay(day) || !(kcal >= 0 && kcal <= 10000)) return res.status(400).json({ error: 'Dữ liệu không hợp lệ' });
  try {
    // Link riêng ?key=... là đủ; vẫn nhận header Authorization kiểu cũ
    const token = String(req.query?.key || bearer(req));
    const [user] = token ? await db(`users?shortcut_hash=eq.${sha256(token)}`) : [];
    if (!user) return res.status(401).json({ error: 'Link không đúng, hãy tạo link mới trong Cài đặt' });
    await setActive(user, day, kcal);
    return res.json({ ok: true, day, active_kcal: kcal });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Lỗi máy chủ' });
  }
}
