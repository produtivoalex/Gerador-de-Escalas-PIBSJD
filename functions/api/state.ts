interface Env {
  ESCALAS_KV?: {
    get: (key: string) => Promise<string | null>;
    put: (key: string, value: string) => Promise<void>;
  };
}

const STORAGE_KEY = 'app_state_v1';

export const onRequest = async (context: { request: Request; env: Env }) => {
  const { request, env } = context;

  // CORS headers para segurança e flexibilidade
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers });
  }

  // Se KV não estiver associado, fallback gracioso
  if (!env.ESCALAS_KV) {
    return new Response(JSON.stringify({ version: 1, data: null, updated: null }), {
      status: 200,
      headers
    });
  }

  try {
    if (request.method === 'GET') {
      const stored = await env.ESCALAS_KV.get(STORAGE_KEY);
      if (!stored) {
        return new Response(JSON.stringify({ version: 1, data: null, updated: null }), {
          status: 200,
          headers
        });
      }
      return new Response(stored, { status: 200, headers });
    }

    if (request.method === 'PUT') {
      const body = await request.json() as { version?: number; data?: any };
      const currentRaw = await env.ESCALAS_KV.get(STORAGE_KEY);
      let currentVersion = 0;
      if (currentRaw) {
        try {
          const parsed = JSON.parse(currentRaw);
          currentVersion = parsed.version || 0;
        } catch {}
      }

      const newVersion = currentVersion + 1;
      const payload = {
        version: newVersion,
        data: body.data,
        updated: new Date().toISOString()
      };

      await env.ESCALAS_KV.put(STORAGE_KEY, JSON.stringify(payload));
      return new Response(JSON.stringify(payload), { status: 200, headers });
    }

    return new Response(JSON.stringify({ error: 'Método não permitido' }), {
      status: 405,
      headers
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: (error as Error).message }), {
      status: 500,
      headers
    });
  }
};
