export const onRequest = async () => {
  return new Response(JSON.stringify({ enabled: false }), {
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store'
    }
  });
};
