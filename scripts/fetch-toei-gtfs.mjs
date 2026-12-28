/**
 * 認証不要の都営地下鉄公式 GTFS（Toei-Train-GTFS.zip）を取得・確認する開発補助スクリプト
 * 使い方: node scripts/fetch-toei-gtfs.mjs
 * ライセンス: クリエイティブ・コモンズ 表示 4.0 国際（出典：東京都交通局・公共交通オープンデータ協議会）
 */
import fs from 'node:fs/promises';
import path from 'node:path';

const GTFS_URL = 'https://api-public.odpt.org/api/v4/files/Toei/data/Toei-Train-GTFS.zip';
const OUT_DIR = path.resolve('data-cache');
const OUT_FILE = path.join(OUT_DIR, 'Toei-Train-GTFS.zip');

async function main() {
  console.log('都営地下鉄 GTFS 取得を開始します:', GTFS_URL);
  await fs.mkdir(OUT_DIR, { recursive: true });

  const res = await fetch(GTFS_URL);
  if (!res.ok) {
    throw new Error(`ダウンロードに失敗しました: HTTP ${res.status}`);
  }

  const buffer = Buffer.from(await res.arrayBuffer());
  await fs.writeFile(OUT_FILE, buffer);
  console.log(`保存完了: ${OUT_FILE} (${(buffer.length / 1024 / 1024).toFixed(2)} MB)`);
  console.log('※ 解凍後、stops.txt / routes.txt / trips.txt / stop_times.txt を確認してダイヤ更新に利用できます。');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
