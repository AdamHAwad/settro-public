import { readFile } from 'node:fs/promises';

const BASE_URL = 'https://settro.net';
const DEFAULT_URLS = [
  `${BASE_URL}/`,
  `${BASE_URL}/calculator`,
  `${BASE_URL}/privacy`,
  `${BASE_URL}/terms`
];
const DEFAULT_KEY = 'b8572c1d4e2f4fc68da340ef9bc76288';

async function resolveKey() {
  if (process.env.INDEXNOW_KEY) {
    return process.env.INDEXNOW_KEY.trim();
  }

  try {
    const fileKey = await readFile(`public/${DEFAULT_KEY}.txt`, 'utf8');
    return fileKey.trim();
  } catch {
    return DEFAULT_KEY;
  }
}

async function submitToIndexNow(endpoint, key, urls) {
  const body = {
    host: 'settro.net',
    key,
    keyLocation: `${BASE_URL}/${key}.txt`,
    urlList: urls
  };

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=utf-8'
    },
    body: JSON.stringify(body)
  });

  return {
    endpoint,
    status: response.status,
    ok: response.ok,
    text: await response.text()
  };
}

async function run() {
  const key = await resolveKey();
  const urls = process.argv.slice(2).length > 0 ? process.argv.slice(2) : DEFAULT_URLS;

  const endpoints = [
    'https://api.indexnow.org/indexnow',
    'https://www.bing.com/indexnow'
  ];

  for (const endpoint of endpoints) {
    try {
      const result = await submitToIndexNow(endpoint, key, urls);
      console.log(`${result.endpoint} -> ${result.status} (${result.ok ? 'ok' : 'error'})`);
      if (result.text) {
        console.log(result.text);
      }
    } catch (error) {
      console.error(`${endpoint} -> request failed`, error);
    }
  }
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
