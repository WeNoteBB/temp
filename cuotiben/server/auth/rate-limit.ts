import type { FastifyReply, FastifyRequest } from "fastify";

interface Bucket {
  count: number;
  resetAt: number;
}

const stores = new WeakMap<object, Map<string, Bucket>>();

function storeFor(server: object) {
  let store = stores.get(server);
  if (!store) {
    store = new Map();
    stores.set(server, store);
  }
  return store;
}

export function rateLimitPreHandler(options: {
  limit: number;
  windowMs: number;
  key: (req: FastifyRequest) => string;
}) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const store = storeFor(req.server);
    const now = Date.now();
    const key = options.key(req);
    const bucket = store.get(key);
    if (!bucket || bucket.resetAt <= now) {
      store.set(key, { count: 1, resetAt: now + options.windowMs });
      return;
    }
    bucket.count += 1;
    if (bucket.count > options.limit) {
      const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      return reply
        .code(429)
        .header("retry-after", String(retryAfter))
        .send({
          ok: false,
          error: {
            code: "RATE_LIMITED",
            message: `请求过于频繁，请 ${retryAfter} 秒后再试`
          }
        });
    }
  };
}
