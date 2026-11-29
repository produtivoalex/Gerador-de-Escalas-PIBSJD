import { buildGroqRequest } from './prompt';
import { parseAIRequest, parseAIResponse } from '../services/validation';

export interface ServerEnv { GROQ_API_KEY?: string; GROQ_MODEL?: string }
export const MAX_REQUEST_BYTES = 6 * 1024 * 1024;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
});

function normalizeGroqResponse(raw: string, month: string) {
  const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  let parsed = JSON.parse(cleaned) as any;

  if (Array.isArray(parsed)) {
    parsed = { updatedEvents: parsed };
  }

  if (parsed && typeof parsed === 'object') {
    // Normaliza message
    if (!parsed.message || typeof parsed.message !== 'string') {
      parsed.message = parsed.mensagem || 'Escala gerada com sucesso.';
    }

    // Normaliza suggestedMonth
    if (!parsed.suggestedMonth || typeof parsed.suggestedMonth !== 'string') {
      parsed.suggestedMonth = month;
    }

    // Normaliza updatedEvents
    const rawEvents = parsed.updatedEvents || parsed.events || parsed.eventos;
    if (Array.isArray(rawEvents)) {
      const seenIds = new Set<string>();
      parsed.updatedEvents = rawEvents.map((event: any, index: number) => {
        const date = event.date || event.data || '';
        const rawType = event.type || event.tipo || 'Culto de Adoração';
        // Mapear tipos comuns para os tipos canônicos de ServiceType
        let type = rawType;
        if (/adoração|adoracao|domingo/i.test(rawType)) type = 'Culto de Adoração';
        else if (/central|quarta/i.test(rawType)) type = 'Culto Central';
        else if (/domiciliar|pequeno|grupo|pgm|sexta/i.test(rawType)) type = 'Culto Domiciliar / Pequenos Grupos';
        else if (rawType !== 'Outro') type = 'Culto de Adoração';

        let id = String(event.id || `ai-${date || month}-${index + 1}`);
        if (seenIds.has(id)) {
          id = `${id}-${index + 1}`;
        }
        seenIds.add(id);

        return {
          id,
          date,
          type,
          leader: String(event.leader ?? event.dirigente ?? ''),
          preacher: String(event.preacher ?? event.pregador ?? ''),
          notes: event.notes ?? event.observacoes ?? event.obs ?? undefined,
          customTitle: event.customTitle ?? event.titulo ?? event.custom_title ?? undefined
        };
      });
      delete parsed.events;
      delete parsed.eventos;
    }

    // Limpa propriedades desnecessárias retornadas pelo LLM que não constam no schema
    delete parsed.title;
    delete parsed.subtitle;
    delete parsed.verse;
    delete parsed.footer;
  }

  return parsed;
}

export async function handleAIRequest(request: Request, env: ServerEnv, fetcher: typeof fetch = fetch) {
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  const origin = request.headers.get('origin');
  if ((origin && origin !== new URL(request.url).origin) || request.headers.get('sec-fetch-site') === 'cross-site') {
    return json({ error: 'Origem não permitida.' }, 403);
  }
  if (!request.headers.get('content-type')?.startsWith('application/json')) return json({ error: 'Envie JSON.' }, 415);
  if (Number(request.headers.get('content-length')) > MAX_REQUEST_BYTES) return json({ error: 'Pedido muito grande.' }, 413);
  let input;
  try {
    const reader = request.body?.getReader();
    if (!reader) return json({ error: 'Pedido vazio.' }, 400);
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_REQUEST_BYTES) { await reader.cancel(); return json({ error: 'Pedido muito grande.' }, 413); }
      chunks.push(value);
    }
    const body = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.length; }
    input = parseAIRequest(JSON.parse(new TextDecoder().decode(body)));
  } catch {
    return json({ error: 'Pedido inválido. Confira os dados e use imagens PNG, JPEG ou WebP de até 4 MB.' }, 400);
  }
  if (!env.GROQ_API_KEY || env.GROQ_API_KEY === 'sua_chave_aqui') {
    return json({ error: 'A IA ainda não foi configurada no servidor. A edição manual continua disponível.' }, 503);
  }
  const model = env.GROQ_MODEL || 'openai/gpt-oss-120b';
  if (!/^[a-zA-Z0-9._/-]+$/.test(model)) return json({ error: 'Modelo de IA inválido na configuração do servidor.' }, 503);
  try {
    const response = await fetcher('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.GROQ_API_KEY}` },
      body: JSON.stringify(buildGroqRequest(input, model)), signal: AbortSignal.timeout(45000)
    });
    if (!response.ok) {
      // Do not expose upstream details or credentials in responses or logs.
      if (response.status === 429) return json({ error: 'Limite de uso da IA atingido. Tente novamente mais tarde.' }, 429);
      return json({ error: 'Não foi possível consultar a IA. Verifique a chave e o modelo no servidor.' }, 502);
    }
    const result = await response.json() as { choices?: { message?: { content?: string } }[] };
    const content = result.choices?.[0]?.message?.content;
    return json(parseAIResponse(normalizeGroqResponse(content || '', input.currentMonth)));
  } catch (error) {
    const timeout = error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name);
    return json({ error: timeout ? 'A IA demorou para responder. Tente novamente.' :
      'A IA não retornou uma resposta válida. Nenhuma alteração foi aplicada; tente novamente.' }, timeout ? 504 : 502);
  }
}
