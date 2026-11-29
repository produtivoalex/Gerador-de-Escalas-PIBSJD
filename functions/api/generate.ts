import { handleAIRequest } from '../../server/api';

interface Env {
  GROQ_API_KEY?: string;
  GROQ_MODEL?: string;
}

export const onRequest = async (context: { request: Request; env: Env }) => {
  if (context.request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      }
    });
  }
  return handleAIRequest(context.request, context.env);
};
