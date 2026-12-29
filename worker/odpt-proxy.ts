/**
 * Cloudflare Workers 無料枠向け ODPT API プロキシ雛形
 *
 * 外出先スマホ（Cloudflare Pages等）から利用する際、
 * ブラウザに ODPT アクセストークンを露出させず CORS を回避するために使用します。
 *
 * デプロイ手順例:
 * 1. wrangler secret put ODPT_TOKEN
 * 2. APP_ORIGIN にアプリのオリジンを設定。許可した利用者だけが接続できる環境にデプロイする。
 *    Originの検査はアクセス認証にならないため、このWorkerを一般公開しない。
 * 3. アプリの「設定 → ODPTプロキシURL」に Worker のURLを入力
 */

export interface Env {
  ODPT_TOKEN: string;
  APP_ORIGIN: string;
}

const ALLOWED_PATHS = ['/api/v4/odpt:TrainTimetable', '/api/v4/odpt:TrainInformation', '/api/v4/odpt:Station'];

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (!env.ODPT_TOKEN || !env.APP_ORIGIN || request.headers.get('Origin') !== env.APP_ORIGIN) {
      return new Response(null, { status: 403 });
    }
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        headers: {
          'Access-Control-Allow-Origin': env.APP_ORIGIN,
          'Access-Control-Allow-Methods': 'GET, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
        },
      });
    }

    if (request.method !== 'GET') return new Response(null, { status: 405 });
    const url = new URL(request.url);
    if (!ALLOWED_PATHS.includes(url.pathname)) {
      return new Response(JSON.stringify({ error: '許可されていないエンドポイントです' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      });
    }

    const upstream = new URL(`https://api.odpt.org${url.pathname}`);
    upstream.searchParams.set('odpt:operator', 'odpt.Operator:TokyoMetro');
    if (url.pathname.endsWith(':TrainTimetable')) {
      const line = url.searchParams.get('odpt:railway') || '';
      const day = url.searchParams.get('odpt:calendar') || '';
      if (!/^odpt\.Railway:TokyoMetro\.[A-Za-z]+$/.test(line) ||
          !['odpt.Calendar:Weekday', 'odpt.Calendar:SaturdayHoliday'].includes(day)) {
        return new Response(null, { status: 400 });
      }
      upstream.searchParams.set('odpt:railway', line);
      upstream.searchParams.set('odpt:calendar', day);
    }
    upstream.searchParams.set('acl:consumerKey', env.ODPT_TOKEN);

    const res = await fetch(upstream, { redirect: 'error' });
    return new Response(res.ok ? res.body : null, {
      status: res.status,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': env.APP_ORIGIN,
        'Cache-Control': 'private, no-store',
      },
    });
  },
};
