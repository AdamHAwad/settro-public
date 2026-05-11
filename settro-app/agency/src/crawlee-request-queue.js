import { RequestQueue } from 'crawlee';

const WEBSITE_CRAWL_QUEUE_PREFIX = 'website-crawl';
const REQUEST_QUEUE_NAME_SAFE_PATTERN = /[^a-zA-Z0-9._~-]/g;

export function buildWebsiteCrawlRequestQueueName(jobId) {
  const normalizedJobId = String(jobId || '').trim();
  if (!normalizedJobId) {
    throw new Error('Website crawl job id is required to isolate the request queue');
  }

  return `${WEBSITE_CRAWL_QUEUE_PREFIX}-${normalizedJobId}`.replace(REQUEST_QUEUE_NAME_SAFE_PATTERN, '-');
}

export async function createFreshWebsiteCrawlRequestQueue(jobId) {
  const queueName = buildWebsiteCrawlRequestQueueName(jobId);
  const existingQueue = await RequestQueue.open(queueName);
  await existingQueue.drop();
  return RequestQueue.open(queueName);
}

export async function dropWebsiteCrawlRequestQueue(requestQueue) {
  if (!requestQueue) return;
  await requestQueue.drop();
}
