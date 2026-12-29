/**
 * 都営地下鉄公式 GTFS（Toei-Train-GTFS.zip）を取得・展開し、
 * アプリ用のコンパクトな実ダイヤ JSON（public/data/toei-gtfs-timetable.json）を生成するスクリプト
 *
 * 使い方:
 *   node scripts/build-toei-gtfs.mjs          # data-cache に ZIP があれば再利用して変換
 *   node scripts/build-toei-gtfs.mjs --force  # 最新の ZIP を再ダウンロードして変換
 *
 * 出典・ライセンス:
 *   東京都交通局・公共交通オープンデータ協議会（クリエイティブ・コモンズ 表示 4.0 国際 / CC BY 4.0）
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

const GTFS_URL = 'https://api-public.odpt.org/api/v4/files/Toei/data/Toei-Train-GTFS.zip';
const CACHE_DIR = path.resolve('data-cache');
const ZIP_PATH = path.join(CACHE_DIR, 'Toei-Train-GTFS.zip');
const EXTRACT_DIR = path.join(CACHE_DIR, 'toei-gtfs');
const OUT_FILE = path.resolve('public/data/toei-gtfs-timetable.json');

const ROUTE_TO_LINE_ID = {
  '1': 'toei-asakusa',
  '2': 'toei-mita',
  '3': 'toei-shinjuku',
  '4': 'toei-oedo',
};

const LINE_META = {
  'toei-asakusa': {
    carCount: 8,
    outboundLabel: '新橋・日本橋・浅草・押上方面',
    inboundLabel: '泉岳寺・西馬込方面',
    stationOrderByCode: [
      'A-01', 'A-02', 'A-03', 'A-04', 'A-05', 'A-06', 'A-07', 'A-08', 'A-09', 'A-10',
      'A-11', 'A-12', 'A-13', 'A-14', 'A-15', 'A-16', 'A-17', 'A-18', 'A-19', 'A-20',
    ],
    stationIds: [
      'asakusa-nishi-magome', 'asakusa-magome', 'asakusa-nakanobu', 'asakusa-togoshi', 'asakusa-gotanda',
      'asakusa-takanawadai', 'asakusa-sengakuji', 'asakusa-mita', 'asakusa-daimon', 'asakusa-shimbashi',
      'asakusa-higashi-ginza', 'asakusa-takaracho', 'asakusa-nihombashi', 'asakusa-ningyocho',
      'asakusa-higashi-nihombashi', 'asakusa-asakusabashi', 'asakusa-kuramae', 'asakusa-asakusa',
      'asakusa-honjo-azumabashi', 'asakusa-oshiage',
    ],
  },
  'toei-mita': {
    carCount: 8,
    outboundLabel: '大手町・春日・西高島平方面',
    inboundLabel: '目黒方面',
    stationOrderByCode: [
      'I-01', 'I-02', 'I-03', 'I-04', 'I-05', 'I-06', 'I-07', 'I-08', 'I-09', 'I-10',
      'I-11', 'I-12', 'I-13', 'I-14', 'I-15', 'I-16', 'I-17', 'I-18', 'I-19', 'I-20',
      'I-21', 'I-22', 'I-23', 'I-24', 'I-25', 'I-26', 'I-27',
    ],
    stationIds: [
      'mita-meguro', 'mita-shirokanedai', 'mita-shirokane-takanawa', 'mita-mita', 'mita-shibakoen',
      'mita-onarimon', 'mita-uchisaiwaicho', 'mita-hibiya', 'mita-otemachi', 'mita-jimbocho',
      'mita-suidobashi', 'mita-kasuga', 'mita-hakusan', 'mita-sengoku', 'mita-sugamo',
      'mita-nishi-sugamo', 'mita-shin-itabashi', 'mita-itabashi-kuyakushomae', 'mita-itabashi-honcho',
      'mita-motohasunuma', 'mita-shimura-sakaue', 'mita-shimura-sanchome', 'mita-hasune', 'mita-nishidai',
      'mita-takashimadaira', 'mita-shin-takashimadaira', 'mita-nishi-takashimadaira',
    ],
  },
  'toei-shinjuku': {
    carCount: 10,
    outboundLabel: '市ケ谷・神保町・本八幡方面',
    inboundLabel: '新宿方面',
    stationOrderByCode: [
      'S-01', 'S-02', 'S-03', 'S-04', 'S-05', 'S-06', 'S-07', 'S-08', 'S-09', 'S-10',
      'S-11', 'S-12', 'S-13', 'S-14', 'S-15', 'S-16', 'S-17', 'S-18', 'S-19', 'S-20', 'S-21',
    ],
    stationIds: [
      'tshinjuku-shinjuku', 'tshinjuku-shinjuku-sanchome', 'tshinjuku-akebonobashi', 'tshinjuku-ichigaya',
      'tshinjuku-kudanshita', 'tshinjuku-jimbocho', 'tshinjuku-ogawamachi', 'tshinjuku-iwamotocho',
      'tshinjuku-bakuro-yokoyama', 'tshinjuku-hamacho', 'tshinjuku-morishita', 'tshinjuku-kikukawa',
      'tshinjuku-sumiyoshi', 'tshinjuku-nishi-ojima', 'tshinjuku-ojima', 'tshinjuku-higashi-ojima',
      'tshinjuku-funabori', 'tshinjuku-ichinoe', 'tshinjuku-mizue', 'tshinjuku-shinozaki', 'tshinjuku-motoyawata',
    ],
  },
  'toei-oedo': {
    carCount: 8,
    outboundLabel: '都庁前・六本木・大門方面',
    inboundLabel: '光が丘方面',
    // 6の字運転の順序（E-28 都庁前 が 10番目 と 38番目 の2回登場）
    stationOrderByCode: [
      'E-38', 'E-37', 'E-36', 'E-35', 'E-34', 'E-33', 'E-32', 'E-31', 'E-30', 'E-29', 'E-28',
      'E-27', 'E-26', 'E-25', 'E-24', 'E-23', 'E-22', 'E-21', 'E-20', 'E-19', 'E-18', 'E-17',
      'E-16', 'E-15', 'E-14', 'E-13', 'E-12', 'E-11', 'E-10', 'E-09', 'E-08', 'E-07', 'E-06',
      'E-05', 'E-04', 'E-03', 'E-02', 'E-01', 'E-28',
    ],
    stationIds: [
      'oedo-hikarigaoka', 'oedo-nerima-kasugacho', 'oedo-toshimaen', 'oedo-nerima', 'oedo-shin-egota',
      'oedo-ochiai-minami-nagasaki', 'oedo-nakai', 'oedo-higashi-nakano', 'oedo-nakano-sakaue',
      'oedo-nishi-shinjuku-gochome', 'oedo-tochomae', 'oedo-shinjuku', 'oedo-yoyogi',
      'oedo-kokuritsu-kyogijo', 'oedo-aoyama-itchome', 'oedo-roppongi', 'oedo-azabu-juban',
      'oedo-akabanebashi', 'oedo-daimon', 'oedo-shiodome', 'oedo-tsukijishijo', 'oedo-kachidoki',
      'oedo-tsukishima', 'oedo-monzen-nakacho', 'oedo-kiyosumi-shirakawa', 'oedo-morishita',
      'oedo-ryogoku', 'oedo-kuramae', 'oedo-shin-okachimachi', 'oedo-ueno-okachimachi',
      'oedo-hongo-sanchome', 'oedo-kasuga', 'oedo-iidabashi', 'oedo-ushigome-kagurazaka',
      'oedo-ushigome-yanagicho', 'oedo-wakamatsu-kawada', 'oedo-higashi-shinjuku',
      'oedo-shinjuku-nishiguchi', 'oedo-tochomae-loop',
    ],
  },
};

// RFC 4180 準拠の軽量 CSV パーサ
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  const src = text.replace(/^\uFEFF/, '');

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\r') {
      // ignore CR
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.length > 1 || row[0] !== '') rows.push(row);
  }
  if (rows.length === 0) return [];
  const header = rows[0];
  return rows.slice(1).map((cols) => {
    const obj = {};
    for (let i = 0; i < header.length; i++) {
      obj[header[i]] = cols[i] ?? '';
    }
    return obj;
  });
}

function parseHmsToSec(hms) {
  const parts = hms.split(':');
  if (parts.length !== 3) return NaN;
  return Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]);
}

function normalizeStopName(name) {
  return name
    .replace(/駅$/, '')
    .replace(/[（(].*?[）)]/g, '')
    .replace(/ヶ/g, 'ケ')
    .trim();
}

async function exists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function ensureGtfsExtracted(force) {
  await fs.mkdir(CACHE_DIR, { recursive: true });
  if (force || !(await exists(ZIP_PATH))) {
    console.log('都営地下鉄 GTFS をダウンロード中:', GTFS_URL);
    const res = await fetch(GTFS_URL);
    if (!res.ok) throw new Error(`GTFS 取得失敗: HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    await fs.writeFile(ZIP_PATH, buf);
    console.log(`保存完了: ${ZIP_PATH} (${(buf.length / 1024 / 1024).toFixed(2)} MB)`);
  } else {
    console.log('キャッシュ済み ZIP を再利用:', ZIP_PATH);
  }

  if (force || !(await exists(path.join(EXTRACT_DIR, 'stop_times.txt')))) {
    console.log('ZIP を展開中:', EXTRACT_DIR);
    await fs.mkdir(EXTRACT_DIR, { recursive: true });
    if (process.platform === 'win32') {
      execFileSync(
        'powershell.exe',
        [
          '-NoProfile',
          '-Command',
          `$ProgressPreference='SilentlyContinue'; Expand-Archive -LiteralPath '${ZIP_PATH}' -DestinationPath '${EXTRACT_DIR}' -Force`,
        ],
        { stdio: 'inherit' },
      );
    } else {
      execFileSync('unzip', ['-o', ZIP_PATH, '-d', EXTRACT_DIR], { stdio: 'inherit' });
    }
  }
}

async function main() {
  const force = process.argv.includes('--force');
  await ensureGtfsExtracted(force);

  const [feedText, stopsText, calendarText, tripsText, stopTimesText, exceptionsText] = await Promise.all([
    fs.readFile(path.join(EXTRACT_DIR, 'feed_info.txt'), 'utf8'),
    fs.readFile(path.join(EXTRACT_DIR, 'stops.txt'), 'utf8'),
    fs.readFile(path.join(EXTRACT_DIR, 'calendar.txt'), 'utf8'),
    fs.readFile(path.join(EXTRACT_DIR, 'trips.txt'), 'utf8'),
    fs.readFile(path.join(EXTRACT_DIR, 'stop_times.txt'), 'utf8'),
    fs.readFile(path.join(EXTRACT_DIR, 'calendar_dates.txt'), 'utf8'),
  ]);

  const feedRows = parseCsv(feedText);
  const feedInfo = feedRows[0] ?? {};
  const stopsRows = parseCsv(stopsText);
  const calendarRows = parseCsv(calendarText);
  const tripsRows = parseCsv(tripsText);
  const stopTimesRows = parseCsv(stopTimesText);

  // service_id → 'weekday' | 'holiday' | null
  // 0: 平日(月-金), 1: 土休日(土日), 2: 土曜専用, 3: 日曜・祝日専用
  // 土休日は 1（共通）または 3（日祝）を採用し、土曜専用 2 は重複防止のため除外
  const serviceMap = new Map();
  for (const row of calendarRows) {
    if (row.monday === '1' && row.tuesday === '1' && row.friday === '1') {
      serviceMap.set(row.service_id, 'weekday');
    } else if (row.saturday === '1' && row.sunday === '1') {
      serviceMap.set(row.service_id, 'holiday');
    } else if (row.sunday === '1' && row.saturday === '0') {
      serviceMap.set(row.service_id, 'holiday');
    }
  }

  // stop_id → { code, name }
  const stopById = new Map();
  for (const row of stopsRows) {
    stopById.set(row.stop_id, {
      code: (row.stop_code ?? '').trim(),
      name: normalizeStopName(row.stop_name ?? ''),
    });
  }

  // 対象4路線の trips を収集
  const targetTrips = new Map();
  const routeServiceCounts = {};
  for (const row of tripsRows) {
    const lineId = ROUTE_TO_LINE_ID[row.route_id];
    if (!lineId) continue;
    const serviceType = serviceMap.get(row.service_id);
    routeServiceCounts[lineId] = routeServiceCounts[lineId] ?? {};
    routeServiceCounts[lineId][row.service_id] = (routeServiceCounts[lineId][row.service_id] ?? 0) + 1;
    if (!serviceType) continue;
    targetTrips.set(row.trip_id, {
      tripId: row.trip_id,
      lineId,
      serviceType,
      serviceId: row.service_id,
      headsign: (row.trip_headsign ?? '').trim(),
      directionId: row.direction_id,
    });
  }

  // stop_times を trip_id 別に集約
  const stopTimesByTrip = new Map();
  for (const row of stopTimesRows) {
    const meta = targetTrips.get(row.trip_id);
    if (!meta) continue;
    const arrSec = parseHmsToSec(row.arrival_time);
    const depSec = parseHmsToSec(row.departure_time);
    if (Number.isNaN(arrSec) || Number.isNaN(depSec)) continue;
    const seq = Number(row.stop_sequence);
    let list = stopTimesByTrip.get(row.trip_id);
    if (!list) {
      list = [];
      stopTimesByTrip.set(row.trip_id, list);
    }
    list.push({ stopId: row.stop_id, arrSec, depSec, seq });
  }

  const unmappedStops = new Set();
  const linesOutput = {};
  for (const [lineId, meta] of Object.entries(LINE_META)) {
    linesOutput[lineId] = {
      stationIds: meta.stationIds,
      carCount: meta.carCount,
      outboundLabel: meta.outboundLabel,
      inboundLabel: meta.inboundLabel,
      weekday: [],
      holiday: [],
    };
  }

  // 各トリップの駅順・方向・種別を変換
  const oedoCodeToIndex = new Map();
  LINE_META['toei-oedo'].stationOrderByCode.forEach((code, idx) => {
    if (!oedoCodeToIndex.has(code)) oedoCodeToIndex.set(code, idx);
  });

  for (const [tripId, meta] of targetTrips.entries()) {
    const rawStops = stopTimesByTrip.get(tripId);
    if (!rawStops || rawStops.length < 2) continue;
    rawStops.sort((a, b) => a.seq - b.seq);

    const lineMeta = LINE_META[meta.lineId];
    const codes = rawStops.map((st) => {
      const info = stopById.get(st.stopId);
      if (!info || !info.code) {
        unmappedStops.add(`${meta.lineId}:${st.stopId}:${info?.name ?? 'unknown'}`);
        return null;
      }
      return info.code;
    });
    if (codes.some((c) => !c)) continue;

    let direction = 0; // 0 = outbound, 1 = inbound
    let mappedIndices = [];

    if (meta.lineId === 'toei-oedo') {
      // 大江戸線6の字の進行方向判定：連続する駅ペアの順方向一致数 vs 逆方向一致数
      let fwdScore = 0;
      let revScore = 0;
      const baseIdxList = codes.map((code) => {
        const idx = oedoCodeToIndex.get(code);
        if (idx === undefined) {
          unmappedStops.add(`toei-oedo:${code}`);
          return -1;
        }
        return idx;
      });
      if (baseIdxList.some((i) => i === -1)) continue;

      for (let i = 0; i < baseIdxList.length - 1; i++) {
        const a = codes[i];
        const b = codes[i + 1];
        if (a === 'E-01' && b === 'E-28') {
          fwdScore += 2;
        } else if (a === 'E-28' && b === 'E-01') {
          revScore += 2;
        } else if (baseIdxList[i + 1] > baseIdxList[i]) {
          fwdScore += 1;
        } else if (baseIdxList[i + 1] < baseIdxList[i]) {
          revScore += 1;
        }
      }
      direction = fwdScore >= revScore ? 0 : 1;

      mappedIndices = codes.map((code, pos) => {
        if (code !== 'E-28') return oedoCodeToIndex.get(code);
        const prevCode = pos > 0 ? codes[pos - 1] : null;
        const nextCode = pos < codes.length - 1 ? codes[pos + 1] : null;
        if (direction === 0) {
          // outbound: 新宿西口(E-01) の直後なら環状終端(38)
          return prevCode === 'E-01' ? 38 : 10;
        }
        // inbound: 新宿西口(E-01) の直前なら環状始端(38)
        return nextCode === 'E-01' ? 38 : 10;
      });
    } else {
      const codeToIdx = new Map();
      lineMeta.stationOrderByCode.forEach((code, idx) => codeToIdx.set(code, idx));
      mappedIndices = codes.map((code) => {
        const idx = codeToIdx.get(code);
        if (idx === undefined) {
          unmappedStops.add(`${meta.lineId}:${code}`);
          return -1;
        }
        return idx;
      });
      if (mappedIndices.some((i) => i === -1)) continue;
      direction = mappedIndices[mappedIndices.length - 1] >= mappedIndices[0] ? 0 : 1;
    }

    // 厳密に単調（outboundは昇順、inboundは降順）になっていることを確認
    const orderedStops = [];
    for (let i = 0; i < mappedIndices.length; i++) {
      orderedStops.push([mappedIndices[i], rawStops[i].arrSec, rawStops[i].depSec]);
    }
    let strictlyOrdered = true;
    for (let i = 1; i < orderedStops.length; i++) {
      if (direction === 0 && orderedStops[i][0] <= orderedStops[i - 1][0]) {
        strictlyOrdered = false;
        break;
      }
      if (direction === 1 && orderedStops[i][0] >= orderedStops[i - 1][0]) {
        strictlyOrdered = false;
        break;
      }
    }
    if (!strictlyOrdered) continue;

    // 通過駅の有無で種別を判定（浅草線 エアポート快特 / 新宿線 急行）
    const firstIdx = orderedStops[0][0];
    const lastIdx = orderedStops[orderedStops.length - 1][0];
    const expectedFullCount = Math.abs(lastIdx - firstIdx) + 1;
    const isSkipping = orderedStops.length < expectedFullCount;

    let typeCode = 'L'; // local
    if (isSkipping && meta.lineId === 'toei-asakusa') {
      typeCode = 'A'; // airport_rapid
    } else if (isSkipping && meta.lineId === 'toei-shinjuku') {
      typeCode = 'E'; // express
    }

    const lastStopName = stopById.get(rawStops[rawStops.length - 1].stopId)?.name ?? '';
    const headsign = meta.headsign || lastStopName;

    // コンパクト配列: [tripId, dir(0|1), typeCode, headsign, [[stationIdx, arrSec, depSec], ...]]
    linesOutput[meta.lineId][meta.serviceType].push([
      tripId,
      direction,
      typeCode,
      headsign,
      orderedStops,
    ]);
  }

  // 発車時刻順にソート
  for (const lineData of Object.values(linesOutput)) {
    lineData.weekday.sort((a, b) => a[4][0][2] - b[4][0][2]);
    lineData.holiday.sort((a, b) => a[4][0][2] - b[4][0][2]);
  }

  const output = {
    source: 'Toei-Train-GTFS',
    attribution: '東京都交通局・公共交通オープンデータ協議会（CC BY 4.0）',
    feedVersion: feedInfo.feed_version ?? '',
    validFrom: feedInfo.feed_start_date ?? '',
    validTo: feedInfo.feed_end_date ?? '',
    generatedAt: new Date().toISOString(),
    lines: linesOutput,
  };

  await fs.mkdir(path.dirname(OUT_FILE), { recursive: true });
  const json = JSON.stringify(output);
  await fs.writeFile(OUT_FILE, json, 'utf8');

  // 起動直後のダイヤ判定に使うため、大きな時刻表より先に読める形で同梱する。
  const subwayServices = new Set(tripsRows.filter(r => ROUTE_TO_LINE_ID[r.route_id]).map(r => r.service_id));
  const exceptions = {};
  for (const row of parseCsv(exceptionsText)) {
    if (!subwayServices.has(row.service_id) || row.exception_type !== '1') continue;
    const type = serviceMap.get(row.service_id);
    if (!type || (exceptions[row.date] && exceptions[row.date] !== type)) {
      throw new Error('地下鉄の運転日区分を確認してください: ' + row.date);
    }
    exceptions[row.date] = type;
  }
  await fs.writeFile('src/data/toeiCalendar.json', JSON.stringify(exceptions, null, 2) + '\n');

  console.log('\n=== 都営GTFS 変換結果 ===');
  console.log(`feedVersion: ${output.feedVersion} (${output.validFrom} 〜 ${output.validTo})`);
  console.log(`出力サイズ: ${(Buffer.byteLength(json, 'utf8') / 1024 / 1024).toFixed(2)} MB -> ${OUT_FILE}`);
  console.log(`未マップ駅数: ${unmappedStops.size}`);
  if (unmappedStops.size > 0) {
    console.warn('未マップ駅:', Array.from(unmappedStops));
  }
  console.log('路線別 service_id 内訳:', routeServiceCounts);
  for (const [lineId, data] of Object.entries(linesOutput)) {
    console.log(`  - ${lineId}: 平日 ${data.weekday.length} 本 / 土休日 ${data.holiday.length} 本`);
  }

  // サンプル出力：落合南長崎 平日 08:xx 発車時刻
  const oedo = linesOutput['toei-oedo'];
  const ochiaiIdx = oedo.stationIds.indexOf('oedo-ochiai-minami-nagasaki');
  const sample = [];
  for (const tr of oedo.weekday) {
    if (tr[1] !== 0) continue; // outbound（新宿・六本木・大門方面）
    const st = tr[4].find((x) => x[0] === ochiaiIdx);
    if (!st) continue;
    const depSec = st[2];
    if (depSec >= 8 * 3600 && depSec < 9 * 3600) {
      const hh = String(Math.floor(depSec / 3600)).padStart(2, '0');
      const mm = String(Math.floor((depSec % 3600) / 60)).padStart(2, '0');
      sample.push(`${hh}:${mm}(${tr[3]})`);
    }
  }
  console.log(`\nサンプル [落合南長崎 平日08時台 新宿・六本木・大門方面]: ${sample.length}本`);
  console.log(' ', sample.join(', '));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
