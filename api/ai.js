// Ước tính calo bằng Gemini. Chỉ trả gợi ý, không tự lưu vào database.
import { currentUser, decrypt } from '../lib/auth.js';

const PROMPT = `Bạn ước tính calo món ăn Việt Nam và quốc tế.
Từ ảnh và/hoặc mô tả, liệt kê từng món hoặc đồ uống người dùng đã ăn.
"name": tên tiếng Việt kèm khẩu phần bạn giả định, ví dụ "Cơm trắng (1 chén, 150g)".
"kcal": số nguyên ước tính cho đúng khẩu phần đó.
Ưu tiên khẩu phần người dùng ghi. Nếu không có đồ ăn, trả danh sách rỗng.`;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  let key;
  try {
    const user = await currentUser(req);
    if (!user) return res.status(401).json({ error: 'Hãy đăng nhập lại' });
    if (!user.gemini_key_enc) return res.status(400).json({ error: 'Hãy thêm key Gemini của bạn trong Cài đặt' });
    key = decrypt(user.gemini_key_enc);
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Không đọc được key, hãy lưu lại key trong Cài đặt' });
  }

  const text = String(req.body?.text || '').slice(0, 1000).trim();
  const image = typeof req.body?.image === 'string' ? req.body.image : '';
  if (!text && !image) return res.status(400).json({ error: 'Gửi ảnh hoặc nhập món ăn' });
  const parts = [{ text: `${PROMPT}\n\nMô tả: ${text || '(chỉ có ảnh)'}` }];
  if (image) parts.push({ inline_data: { mime_type: 'image/jpeg', data: image } });

  try {
    const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash';
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'ARRAY',
            items: { type: 'OBJECT', properties: { name: { type: 'STRING' }, kcal: { type: 'INTEGER' } }, required: ['name', 'kcal'] },
          },
        },
      }),
    });
    if (!r.ok) {
      console.error(r.status, await r.text());
      return res.status(502).json({ error: r.status === 429 ? 'Hết lượt miễn phí, thử lại sau' : `Gemini báo lỗi ${r.status}, xem Logs trên Vercel` });
    }
    const out = (await r.json()).candidates?.[0]?.content?.parts?.map(p => p.text || '').join('');
    const items = JSON.parse(out || '[]')
      .map(i => ({ name: String(i.name || '').slice(0, 80), kcal: Math.round(Number(i.kcal)) }))
      .filter(i => i.kcal > 0 && i.kcal <= 10000)
      .slice(0, 20);
    return res.json({ items });
  } catch (e) {
    console.error(e);
    return res.status(502).json({ error: 'Không đọc được kết quả AI, thử lại' });
  }
}
