/* Cloudflare Workers entry — permanent free hosting + D1 database */
import { httpServerHandler } from 'cloudflare:node';
import app from './server.js';

const handler = httpServerHandler(app.server);

export default {
  fetch(request, env, ctx) {
    globalThis.__RESTAURANT_D1__ = env.DB;
    return handler.fetch(request, env, ctx);
  },
};
