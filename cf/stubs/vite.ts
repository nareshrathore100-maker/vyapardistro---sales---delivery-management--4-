// Cloudflare build only: the frontend is served by Cloudflare Static Assets, not by Vite.
export async function createServer(_opts?: any) {
  return { middlewares: (_req: any, _res: any, next: any) => next(), close: async () => {} };
}
export default { createServer };
