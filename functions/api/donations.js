const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };

function json(data, status = 200) {
  return Response.json(data, { headers, status });
}

async function readDonation(request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let length = 0;
  let body = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 4096) {
        await reader.cancel();
        return null;
      }
      body += decoder.decode(value, { stream: true });
    }
    return JSON.parse(body + decoder.decode());
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export async function onRequestGet({ env }) {
  if (!env.DB) return json({ available: false, donations: [] });

  const { results } = await env.DB.prepare(`
    SELECT nickname, description, amount_cents
    FROM donations
    WHERE approved_at IS NOT NULL
    ORDER BY approved_at DESC, id DESC
    LIMIT 100
  `).all();
  return json({ available: true, donations: results });
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ error: 'Baza nie jest podłączona.' }, 503);
  if (request.headers.get('origin') !== new URL(request.url).origin) {
    return json({ error: 'Niedozwolone źródło żądania.' }, 403);
  }
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return json({ error: 'Wymagany JSON.' }, 415);
  }

  const { id, amountCents, nickname, description } = await readDonation(request) ?? {};
  if (typeof id !== 'string' || !uuidPattern.test(id) ||
      !Number.isSafeInteger(amountCents) || amountCents <= 0 || amountCents > 100000 ||
      typeof nickname !== 'string' || nickname.length > 40 ||
      typeof description !== 'string' || description.length > 240) {
    return json({ error: 'Nieprawidłowe zgłoszenie.' }, 400);
  }

  const result = await env.DB.prepare(`
    INSERT INTO donations (id, amount_cents, nickname, description)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(id) DO NOTHING
  `).bind(id, amountCents, nickname.trim() || 'Anonim', description.trim()).run();
  return json({ status: 'pending' }, result.meta.changes ? 201 : 200);
}
