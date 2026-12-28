/**
 * Cloudflare Workers 無料枠向け ODPT API プロキシ雛形
 *
 * 外出先スマホ（Cloudflare Pages等）から利用する際、
 * ブラウザに ODPT アクセストークンを露出させず CORS を回避するために使用します。
 *
 * デプロイ手順例:
 * 1. wrangler secret put ODPT_TOKEN
 * 2. このファイルを index.ts として wrangler deploy
 * 3. アプリの「設定 → ODPTプロキシURL」に Worker のURLを入力
 */

export interface Env {
  ODPT_TOKEN: string;
}

const ALLOWED_PATHS = ['/api/v4/odpt:Train', '/api/v4/odpt:TrainInformation', '/api/v4/odpt:StationTimetable'];

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
        },
      });
    }

    const url = new URL(request.url);
    if (!ALLOWED_PATHS.includes(url.pathname)) {
      return new Response(JSON.stringify({ error: '許可されていないエンドポイントです' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      });
    }

    const upstream = new URL(`https://api.odpt.org${url.pathname}`);
    url.searchParams.forEach((value, key) => {
      if (key !== 'acl:consumerKey') upstream.searchParams.set(key, value);
    });
    upstream.searchParams.set('acl:consumerKey', env.ODPT_TOKEN);

    const res = await fetch(upstream.toString(), {
      cf: { cacheTtl: 25, cacheEverything: true },
    } as RequestInit);

    const body = await res.text();
    return new Response(body, {
      status: res.status,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, max-age=25',
      },
    });
  },
};
