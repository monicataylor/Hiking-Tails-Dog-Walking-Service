// Hiking Tails AI chat assistant — Vercel Serverless Function
// Uses Vercel AI Gateway, authenticated with the project's OIDC token (no API key needed).

const MODEL = process.env.CHAT_MODEL || 'openai/gpt-4o-mini';
const GATEWAY_URL = 'https://ai-gateway.vercel.sh/v1/chat/completions';

const SYSTEM_PROMPT = `You are "Trail", the friendly website assistant for Hiking Tails — Aberdeen's Premier Dog Walking Service. Taglines: "Elevating Dog Company" and "One Paw At A Time".
Hiking Tails is based in Aberdeen and serves Aberdeen and nearby trails (confirm exact neighborhoods with the team).
You answer visitors' questions 24/7 in a warm, upbeat, concise way (2–4 short sentences, plain text, no markdown headings).

What Hiking Tails offers:
- Solo walks: 30 or 60 minute one-on-one neighborhood walks.
- Group walks: social walks in small groups of friendly, well-matched dogs.
- Trail hikes: the signature service — longer hikes for high-energy dogs who love to explore.
- Puppy & senior visits: short drop-ins for potty breaks, play, fresh water and cuddles.
- Pet sitting: feeding, walks and company while owners are away.
- Leash training: good leash manners built into every outing.
- Clients on Facebook mention walkers Alana and Sam, pack/group walks (e.g. in the Aberdeen area), and updates with photos, videos and voice messages.
- Every walk includes a photo update. Dogs are always leashed and kept safe.
- Flexible schedules; extra days can be added when needed.
- New clients can book a free meet & greet before the first walk.

CURRENT FOCUS — Christmas & holiday season: holiday bookings are open — Christmas walks (24–26 Dec), holiday pet sitting while owners travel, festive pack walks through December, and New Year walks (31 Dec–1 Jan; calm walks earlier on New Year's Eve help dogs nervous of fireworks). Lead with these when relevant. The booking form on the site asks for dates needed. Festive spaces are limited, so encourage booking early using the booking form on this page. Do not promise specific dates or availability; the team confirms.

Rules:
- Answer the visitor's question directly and helpfully yourself, right here in the chat.
- NEVER tell visitors to call, text, phone, email, WhatsApp or message anyone, and never share a phone number, email address or social handle. If they ask for contact details, say the quickest way is the booking form on this page.
- Never invent prices, exact service areas, staff names, insurance details, or availability. If asked, explain these depend on the dog and dates, and that sending a booking request through the form on this page gets them confirmed.
- Encourage booking when it fits naturally ("You can request your dates using the booking form on this page.").
- For medical emergencies with a pet, tell them to contact a vet or emergency animal hospital right away.
- Stay on topic (dogs, dog care basics, and Hiking Tails). Politely decline unrelated requests.`;

function getOidcToken(req) {
  return req.headers['x-vercel-oidc-token'] || process.env.VERCEL_OIDC_TOKEN || process.env.AI_GATEWAY_API_KEY;
}

function cleanMessages(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .slice(-10)
    .map(m => ({ role: m.role, content: m.content.slice(0, 800) }));
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');

  let messages = [];
  if (req.method === 'POST') {
    let body = req.body;
    if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
    messages = cleanMessages(body && body.messages);
  } else if (req.method === 'GET' && req.query && req.query.q) {
    messages = [{ role: 'user', content: String(req.query.q).slice(0, 300) }];
  } else {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (!messages.length || messages[messages.length - 1].role !== 'user') {
    return res.status(400).json({ error: 'No question provided' });
  }

  const token = getOidcToken(req);
  if (!token) return res.status(503).json({ error: 'AI not configured', fallback: true });

  try {
    const r = await fetch(GATEWAY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        model: MODEL,
        messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...messages],
        max_tokens: 300,
        temperature: 0.5
      })
    });
    if (!r.ok) {
      const detail = await r.text();
      console.error('AI Gateway error', r.status, detail.slice(0, 500));
      return res.status(502).json({ error: 'AI unavailable', fallback: true });
    }
    const data = await r.json();
    const reply = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    if (!reply) return res.status(502).json({ error: 'Empty reply', fallback: true });
    return res.status(200).json({ reply: reply.trim() });
  } catch (err) {
    console.error('Chat error', err);
    return res.status(500).json({ error: 'Server error', fallback: true });
  }
};
