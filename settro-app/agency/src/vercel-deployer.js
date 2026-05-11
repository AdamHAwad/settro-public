import { createDeploymentWithAutoDetection, ensureProjectByName, uploadDeploymentFile } from './vercel-client.js';

function normalizeHtml(value) {
  return String(value || '').trim();
}

export function buildWebsiteStaticFiles(restaurant = {}) {
  const files = [
    { file: 'index.html', data: normalizeHtml(restaurant.generated_website_html) },
    { file: 'privacy/index.html', data: normalizeHtml(restaurant.generated_privacy_policy) },
    { file: 'terms/index.html', data: normalizeHtml(restaurant.generated_terms) },
    { file: 'about/index.html', data: normalizeHtml(restaurant.generated_about) },
    { file: 'contact/index.html', data: normalizeHtml(restaurant.generated_contact) },
    { file: 'menu/index.html', data: normalizeHtml(restaurant.generated_menu) },
  ].filter((entry) => entry.data.length > 0);

  if (!files.length) {
    throw new Error('Generated website artifacts are missing; cannot deploy to Vercel');
  }
  return files;
}

function buildProjectName(restaurantId) {
  const prefix = String(process.env.AGENCY_VERCEL_PROJECT_PREFIX || 'settro-a2p')
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || 'settro-a2p';
  const suffix = String(restaurantId || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 10) || Date.now().toString(36);
  return `${prefix}-${suffix}`.slice(0, 100);
}

export async function ensureProjectForRestaurant(restaurant) {
  const projectName = restaurant?.vercel_project_name || buildProjectName(restaurant?.id);
  const project = await ensureProjectByName(projectName);
  return {
    projectId: project?.id || null,
    projectName: project?.name || projectName,
  };
}

export async function deployRestaurantWebsiteToVercel(restaurant, projectName) {
  const websiteFiles = buildWebsiteStaticFiles(restaurant);
  const uploadedFiles = [];

  for (const file of websiteFiles) {
    const upload = await uploadDeploymentFile({
      content: file.data,
    });
    uploadedFiles.push({
      file: file.file,
      sha: upload.sha,
      size: upload.size,
    });
  }

  const target = String(process.env.AGENCY_VERCEL_DEPLOY_TARGET || 'production');
  const deployment = await createDeploymentWithAutoDetection({
    name: projectName,
    project: projectName,
    target,
    files: uploadedFiles,
    meta: {
      source: 'settro-agency',
      restaurantId: restaurant.id,
      websiteSlug: restaurant.website_slug || '',
    },
  });

  const deploymentUrl = deployment?.url
    ? `https://${String(deployment.url).replace(/^https?:\/\//, '')}`
    : null;

  return {
    deploymentId: deployment?.id || null,
    deploymentUrl,
    readyState: deployment?.readyState || deployment?.status || null,
  };
}
