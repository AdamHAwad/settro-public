import { readFileSync, existsSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { query } from './db.js';
import logger from './logger.js';
import { renderTemplate, findUnresolvedTemplateTokens } from './template-renderer.js';
import { getWebsiteContext } from './website-context-providers/index.js';
import { resolveRestaurantBrandAssets } from './brand-assets.js';
import { buildComplianceSnapshot, deriveBrandType } from './a2p-compliance.js';
import { normalizePublicUrl, resolvePublicAppBaseUrlDetailed } from './public-app-url.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const TEMPLATE_DIR_CANDIDATES = [
  join(__dirname, 'templates/website-v2'),
  join(process.cwd(), 'src/templates/website-v2'),
  join(process.cwd(), 'agency/src/templates/website-v2'),
  '/app/src/templates/website-v2',
  '/app/agency/src/templates/website-v2',
  '/src/templates/website-v2',
];

const TEMPLATE_FILES = {
  index: 'index.html',
  privacy: 'privacy.html',
  terms: 'terms.html',
  about: 'about.html',
  contact: 'contact.html',
  menu: 'menu.html',
};

function resolveTemplateDir() {
  for (const candidate of TEMPLATE_DIR_CANDIDATES) {
    if (!candidate) continue;
    if (existsSync(candidate)) {
      logger.debug('website_generator_template_dir_selected', {
        template_dir: candidate,
      });
      return candidate;
    }
    logger.debug('website_generator_template_dir_missing', {
      candidate,
    });
  }
  return TEMPLATE_DIR_CANDIDATES[0];
}

const OPENROUTER_API_URL = 'https://openrouter.ai/api/v1/chat/completions';
const OPENROUTER_MODEL = process.env.AGENCY_WEBSITE_COPY_MODEL || process.env.OPENROUTER_MODEL || 'openai/gpt-4.1-mini';
const restaurantsColumnPresenceCache = new Map();
let loggedMissingA2PBrandTypeColumn = false;

async function hasRestaurantsColumn(columnName) {
  const normalized = String(columnName || '').trim().toLowerCase();
  if (!normalized) return false;
  if (restaurantsColumnPresenceCache.has(normalized)) {
    return restaurantsColumnPresenceCache.get(normalized);
  }

  const result = await query(
    `SELECT 1
     FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'restaurants'
       AND column_name = $1
     LIMIT 1`,
    [normalized],
  );
  const present = result.rowCount > 0;
  restaurantsColumnPresenceCache.set(normalized, present);
  return present;
}

function loadTemplate(file) {
  try {
    const templateDir = resolveTemplateDir();
    const templatePath = join(templateDir, file);
    logger.debug('website_generator_template_load_requested', {
      template_file: file,
      template_dir: templateDir,
      template_path: templatePath,
    });
    return readFileSync(templatePath, 'utf-8');
  } catch (error) {
    logger.error('website_generator_template_load_failed', {
      template_file: file,
      template_dir_candidates: TEMPLATE_DIR_CANDIDATES,
      error: error?.message || 'template_read_failed',
    });
    throw error;
  }
}

function normalizeName(raw) {
  return String(raw || '')
    .trim()
    .replace(/\s+/g, ' ');
}

function escapeSvgText(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildBusinessLogoPlaceholderDataUrl(businessName) {
  const safeName = escapeSvgText(normalizeName(businessName) || 'Restaurant');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="520" viewBox="0 0 1400 520" role="img" aria-label="${safeName} logo"><defs><linearGradient id="g" x1="0" x2="1" y1="0" y2="1"><stop offset="0%" stop-color="#0b1328"/><stop offset="100%" stop-color="#162447"/></linearGradient></defs><rect width="1400" height="520" fill="url(#g)"/><rect x="52" y="52" width="1296" height="416" rx="28" fill="none" stroke="#f59e0b" stroke-width="8"/><text x="700" y="290" text-anchor="middle" fill="#f8fafc" font-family="Georgia, 'Times New Roman', serif" font-size="86" font-weight="700">${safeName}</text><text x="700" y="360" text-anchor="middle" fill="#cbd5e1" font-family="Arial, Helvetica, sans-serif" font-size="38">Official Brand</text></svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

function formatPhoneNumber(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  const normalized = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
  if (normalized.length !== 10) return String(raw || '');
  return `(${normalized.slice(0, 3)}) ${normalized.slice(3, 6)}-${normalized.slice(6)}`;
}

function formatHours(openHours) {
  if (!openHours || typeof openHours !== 'object') {
    return 'Contact us for hours';
  }

  const dayMap = {
    mon: 'Mon',
    tue: 'Tue',
    wed: 'Wed',
    thu: 'Thu',
    fri: 'Fri',
    sat: 'Sat',
    sun: 'Sun',
  };

  const ordered = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  const chunks = [];

  for (const day of ordered) {
    const hours = openHours[day];
    const open = String(hours?.open || '').trim();
    const close = String(hours?.close || '').trim();
    if (!open || !close) continue;
    if (open === close) continue;
    chunks.push(`${dayMap[day]} ${open}-${close}`);
  }

  return chunks.length > 0 ? chunks.join(' • ') : 'Contact us for hours';
}

async function ensureSlug(restaurant) {
  logger.debug('website_generator_slug_lookup', {
    restaurant_id: restaurant.id,
    existing_slug: restaurant.website_slug || null,
  });
  if (restaurant.website_slug) return restaurant.website_slug;

  const base = normalizeName(restaurant.dba_name || restaurant.legal_business_name || restaurant.name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);

  let slug = base || `restaurant-${restaurant.id.slice(0, 8)}`;
  let counter = 1;

  while (true) {
    const existing = await query(
      'SELECT id FROM restaurants WHERE website_slug = $1 AND id <> $2 LIMIT 1',
      [slug, restaurant.id],
    );
    if (!existing.rows[0]) break;
    logger.debug('website_generator_slug_collision', {
      restaurant_id: restaurant.id,
      base_slug: base,
      attempted_slug: slug,
      counter,
    });
    counter += 1;
    slug = `${base}-${counter}`;
  }

  return slug;
}

function buildDeterministicCopy(restaurant, providerContext) {
  const businessName = normalizeName(restaurant.dba_name || restaurant.legal_business_name || restaurant.name);
  const highlights = providerContext.highlights || [];
  const highlightsText = highlights.length > 0 ? highlights.slice(0, 3).join(', ') : 'fresh menu favorites';
  const providerLine =
    providerContext.provider === 'square'
      ? 'with reliable Square-powered ordering'
      : providerContext.provider === 'clover'
        ? 'with reliable Clover-powered ordering'
        : 'with reliable digital ordering';

  return {
    heroTagline: `Order from ${businessName} ${providerLine}.`,
    welcomeMessage: `${businessName} serves quality food with clear communication from order to pickup. Browse the live menu and receive timely updates by text. Popular picks include ${highlightsText}.`,
    aboutPoint1: `${businessName} focuses on consistency, clear communication, and an easy ordering experience.`,
    aboutPoint2: `Customers can place orders through our hosted menu and receive direct SMS updates for confirmations and readiness.`,
    aboutPoint3: `Our team prioritizes reliable service and practical convenience for every guest.`,
    metaDescription: `${businessName} online ordering, menu, and contact details with SMS order updates.`,
  };
}

function validateAiCopy(candidate, fallback) {
  const out = {};
  const keys = ['heroTagline', 'welcomeMessage', 'aboutPoint1', 'aboutPoint2', 'aboutPoint3', 'metaDescription'];
  for (const key of keys) {
    const value = safeStr(candidate?.[key]);
    out[key] = value || fallback[key];
  }

  if (out.metaDescription.length > 180) {
    out.metaDescription = out.metaDescription.slice(0, 177).trimEnd() + '...';
  }

  return out;
}

async function maybeRefineCopyWithAi(baseCopy, restaurant, providerContext, context = {}) {
  const enabled = String(process.env.AGENCY_WEBSITE_AI_ENHANCE_ENABLED || 'true') === 'true';
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!enabled || !apiKey) {
    logger.debug('website_generator_ai_skipped', {
      restaurant_id: restaurant.id,
      enabled,
      has_api_key: Boolean(apiKey),
    });
    return baseCopy;
  }

  const startMs = Date.now();
  logger.debug('website_generator_ai_started', {
    ...context,
    restaurant_id: restaurant.id,
    provider: providerContext.provider,
  });

  try {
    const businessName = normalizeName(restaurant.dba_name || restaurant.legal_business_name || restaurant.name);
    const prompt = {
      business_name: businessName,
      provider: providerContext.provider,
      sample_items: providerContext.highlights || [],
      base_copy: baseCopy,
      requirements: {
        voice: 'professional, warm, concise',
        no_emojis: true,
        use_sms_safe_language: true,
      },
    };

    const resp = await fetch(OPENROUTER_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': process.env.APP_BASE_URL || process.env.WEB_BASE_URL || 'https://settro.net',
        'X-Title': 'Settro Agency Website Generator',
      },
      body: JSON.stringify({
        model: OPENROUTER_MODEL,
        temperature: 0.2,
        max_tokens: 900,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content:
              'Rewrite copy for an A2P-compliant restaurant site. Return only JSON with keys heroTagline,welcomeMessage,aboutPoint1,aboutPoint2,aboutPoint3,metaDescription.',
          },
          {
            role: 'user',
            content: JSON.stringify(prompt),
          },
        ],
      }),
    });

    if (!resp.ok) return baseCopy;
    const payload = await resp.json();
    const content = payload?.choices?.[0]?.message?.content;
    if (!content || typeof content !== 'string') {
      logger.warn('website_generator_ai_missing_content', {
        ...context,
        restaurant_id: restaurant.id,
        duration_ms: Date.now() - startMs,
      });
      return baseCopy;
    }

    const parsed = JSON.parse(content);
    logger.debug('website_generator_ai_succeeded', {
      ...context,
      restaurant_id: restaurant.id,
      duration_ms: Date.now() - startMs,
      sample_fields: Object.keys(parsed || {}),
    });
    return validateAiCopy(parsed, baseCopy);
  } catch {
    logger.warn('website_generator_ai_failed', {
      ...context,
      restaurant_id: restaurant.id,
      provider: providerContext.provider,
      duration_ms: Date.now() - startMs,
    });
    return baseCopy;
  }
}

function buildTemplateData(restaurant, slug, websiteCopy, brandAssets = {}) {
  const appBaseResolution = resolvePublicAppBaseUrlDetailed(process.env);
  const appBaseUrl = appBaseResolution.url;
  if (appBaseResolution.source === 'default' || appBaseResolution.overridden) {
    logger.warn('website_generator_public_app_base_url_guarded', {
      restaurant_id: restaurant.id,
      resolved_url: appBaseResolution.url,
      resolution_source: appBaseResolution.source,
      selected_source: appBaseResolution.selectedSource,
      selected_url: appBaseResolution.selectedUrl,
      fallback_url: appBaseResolution.fallbackUrl,
      non_production: appBaseResolution.nonProduction,
    });
  } else {
    logger.debug('website_generator_public_app_base_url_resolved', {
      restaurant_id: restaurant.id,
      resolved_url: appBaseResolution.url,
      resolution_source: appBaseResolution.source,
    });
  }
  const businessName = normalizeName(restaurant.dba_name || restaurant.legal_business_name || restaurant.name);
  const fullAddress = [restaurant.street_address, restaurant.city, restaurant.state, restaurant.zip_code]
    .filter(Boolean)
    .join(', ');
  const outboundPhone =
    restaurant.twilio_number ||
    restaurant.website_contact_phone ||
    restaurant.rep_phone ||
    restaurant.primary_forward_number ||
    '';
  const logoUrl = String(brandAssets.logoUrl || '').trim() || buildBusinessLogoPlaceholderDataUrl(businessName);
  const heroImageUrl = String(brandAssets.heroImageUrl || '').trim() || '/assets/default-hero.jpg';

  const customDomainBase = normalizePublicUrl(restaurant.custom_domain);
  const externalSiteBase = customDomainBase;
  const joinBasePath = (base, path) => {
    if (!base) return path;
    const normalizedBase = String(base).replace(/\/+$/, '');
    const normalizedPath = String(path || '').startsWith('/') ? path : `/${String(path || '')}`;
    return `${normalizedBase}${normalizedPath}`;
  };

  const menuUrl = `${appBaseUrl}/m/${slug}`;
  const siteRoot = externalSiteBase || `${appBaseUrl}/r/${slug}`;
  const privacyPolicyUrl = `${siteRoot.replace(/\/+$/, '')}/privacy`;
  const termsUrl = `${siteRoot.replace(/\/+$/, '')}/terms`;
  const contactReturnUrl = customDomainBase
    ? joinBasePath(customDomainBase, '/contact')
    : `${appBaseUrl}/r/${slug}/contact`;

  return {
    BUSINESS_NAME: businessName,
    BUSINESS_NAME_UPPER: businessName.toUpperCase(),
    SLUG: slug,
    PHONE_NUMBER: formatPhoneNumber(outboundPhone),
    PHONE_NUMBER_E164: outboundPhone,
    CONTACT_EMAIL: restaurant.rep_email || `info@${slug}.com`,
    FULL_ADDRESS: fullAddress,
    FULL_ADDRESS_ENCODED: encodeURIComponent(fullAddress),
    BUSINESS_HOURS: formatHours(restaurant.open_hours),
    WEBSITE_URL: siteRoot,
    PRIVACY_POLICY_URL: privacyPolicyUrl,
    TERMS_URL: termsUrl,
    NAV_HOME: externalSiteBase ? '/' : `/r/${slug}`,
    NAV_ABOUT: externalSiteBase ? '/about' : `/r/${slug}/about`,
    NAV_MENU: externalSiteBase ? '/menu' : `/r/${slug}/menu`,
    NAV_CONTACT: externalSiteBase ? '/contact' : `/r/${slug}/contact`,
    NAV_PRIVACY: externalSiteBase ? '/privacy' : `/r/${slug}/privacy`,
    NAV_TERMS: externalSiteBase ? '/terms' : `/r/${slug}/terms`,
    CONTACT_RETURN_URL: contactReturnUrl,
    MENU_URL: menuUrl,
    CONTACT_FORM_ACTION_URL: `${appBaseUrl}/api/contact`,
    MENU_IMAGE_URL: '/assets/default-menu.svg',
    ORDERING_URL: restaurant.ordering_url || menuUrl,
    LOGO_URL: logoUrl,
    HERO_IMAGE_URL: heroImageUrl,
    FACEBOOK_URL: restaurant.facebook_url || '',
    INSTAGRAM_URL: restaurant.instagram_url || '',
    YELP_URL: restaurant.yelp_url || '',
    HERO_TAGLINE: websiteCopy.heroTagline,
    WELCOME_MESSAGE: websiteCopy.welcomeMessage,
    ABOUT_POINT_1: websiteCopy.aboutPoint1,
    ABOUT_POINT_2: websiteCopy.aboutPoint2,
    ABOUT_POINT_3: websiteCopy.aboutPoint3,
    META_DESCRIPTION: websiteCopy.metaDescription,
    CURRENT_YEAR: String(new Date().getFullYear()),
    EFFECTIVE_DATE: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
  };
}

function injectExternalNavRewriteRuntime(html, slug) {
  const normalizedSlug = String(slug || '').trim();
  if (!normalizedSlug) return html;
  if (String(html || '').includes('data-settro-nav-runtime="v1"')) return html;

  const runtime = `
<script data-settro-nav-runtime="v1">
(() => {
  try {
    const slug = ${JSON.stringify(normalizedSlug)};
    const routePrefix = '/r/' + slug;
    const currentPath = window.location.pathname || '/';
    const isInternalHosted = currentPath === routePrefix || currentPath.startsWith(routePrefix + '/');
    if (isInternalHosted) return;
    const allowedNavPaths = new Set(['/', '/about', '/contact', '/privacy', '/terms', '/menu']);
    const normalizePath = (value) => {
      const normalized = String(value || '').replace(/\\/+$/, '');
      return normalized || '/';
    };

    const toExternalPath = (raw) => {
      const original = String(raw || '').trim();
      if (!original) return original;
      const lowered = original.toLowerCase();
      if (
        lowered.startsWith('#') ||
        lowered.startsWith('mailto:') ||
        lowered.startsWith('tel:') ||
        lowered.startsWith('javascript:')
      ) {
        return original;
      }

      try {
        const parsed = new URL(original, window.location.origin);
        const path = normalizePath(parsed.pathname);

        if (path === normalizePath(routePrefix) || path.startsWith(normalizePath(routePrefix) + '/')) {
          const suffix = path.slice(normalizePath(routePrefix).length) || '/';
          return suffix + parsed.search + parsed.hash;
        }

        const hostDiffers = parsed.hostname.toLowerCase() !== window.location.hostname.toLowerCase();
        if (hostDiffers && allowedNavPaths.has(path)) {
          return path + parsed.search + parsed.hash;
        }
      } catch {
        return original;
      }

      return original;
    };

    document.querySelectorAll('a[href]').forEach((anchor) => {
      const href = anchor.getAttribute('href');
      const rewritten = toExternalPath(href);
      if (rewritten && rewritten !== href) {
        anchor.setAttribute('href', rewritten);
      }
    });

    const returnInput = document.querySelector('input[name="return_url"]');
    if (returnInput) {
      const current = returnInput.getAttribute('value') || '';
      const rewritten = toExternalPath(current);
      const target = rewritten || '/contact';
      try {
        const absoluteTarget = new URL(target, window.location.origin).toString();
        returnInput.setAttribute('value', absoluteTarget);
      } catch {
        if (rewritten && rewritten !== current) {
          returnInput.setAttribute('value', rewritten);
        }
      }
    }
  } catch {
    // no-op
  }
})();
</script>`.trim();

  if (html.includes('</body>')) {
    return html.replace('</body>', `${runtime}\n</body>`);
  }

  return `${html}\n${runtime}`;
}

function renderTemplateWithDiagnostics(templateName, template, vars, context = {}) {
  logger.debug('template_render_started', {
    ...context,
    template_name: templateName,
  });
  const rendered = renderTemplate(template, vars);
  const unresolved = findUnresolvedTemplateTokens(rendered);
  if (unresolved.length > 0) {
    logger.warn('template_render_unresolved_tokens', {
      ...context,
      template_name: templateName,
      unresolved_count: unresolved.length,
      unresolved_tokens: unresolved.slice(0, 15),
    });
    const error = new Error(`Unresolved template tokens in ${templateName}`);
    error.unresolvedTokens = unresolved;
    throw error;
  }
  logger.debug('template_render_completed', {
    ...context,
    template_name: templateName,
    output_length: rendered.length,
  });
  return injectExternalNavRewriteRuntime(rendered, vars?.SLUG);
}

export async function generateA2PWebsite(restaurant, context = {}) {
  logger.info('website_generator_started', {
    ...context,
    restaurant_id: restaurant.id,
  });
  const slug = await ensureSlug(restaurant);
  const providerContext = await getWebsiteContext(restaurant);
  const brandAssets = await resolveRestaurantBrandAssets(restaurant, context);
  logger.debug('website_generator_brand_assets_resolved', {
    ...context,
    restaurant_id: restaurant.id,
    has_logo: Boolean(brandAssets.logoUrl),
    has_hero: Boolean(brandAssets.heroImageUrl),
    website_source_url: brandAssets.websiteUrl || null,
    scraped: Boolean(brandAssets.scraped),
  });
  const deterministicCopy = buildDeterministicCopy(restaurant, providerContext);
  logger.debug('website_generator_deterministic_copy_ready', {
    ...context,
    restaurant_id: restaurant.id,
    provider: providerContext.provider,
    has_provider_highlights: (providerContext.highlights || []).length > 0,
  });
  const websiteCopy = await maybeRefineCopyWithAi(deterministicCopy, restaurant, providerContext, context);
  const baseVars = buildTemplateData(restaurant, slug, websiteCopy, brandAssets);
  const complianceSnapshot = buildComplianceSnapshot(restaurant, {
    websiteUrl: baseVars.WEBSITE_URL,
    privacyPolicyUrl: baseVars.PRIVACY_POLICY_URL,
    termsUrl: baseVars.TERMS_URL,
    menuUrl: baseVars.MENU_URL,
    marketingEnabled: Boolean(restaurant.a2p_marketing_enabled),
    contactEmail: baseVars.CONTACT_EMAIL,
    phoneNumber: baseVars.PHONE_NUMBER,
    source: 'website_generation',
    version: 'v2',
  });
  const vars = {
    ...baseVars,
    SMS_CONSENT_TEXT: complianceSnapshot?.consent?.transactional || '',
    MARKETING_CONSENT_TEXT: complianceSnapshot?.consent?.marketing || '',
    CONSENT_VERSION: complianceSnapshot?.version || 'v2',
    CONSENT_SOURCE: complianceSnapshot?.source || 'website_generation',
    SMS_CADENCE_LANGUAGE: complianceSnapshot?.cadence_language || '',
    OPT_OUT_KEYWORDS: Array.isArray(complianceSnapshot?.messaging?.opt_out_keywords)
      ? complianceSnapshot.messaging.opt_out_keywords.join(', ')
      : 'STOP',
    OPT_IN_KEYWORDS: Array.isArray(complianceSnapshot?.messaging?.opt_in_keywords)
      ? complianceSnapshot.messaging.opt_in_keywords.join(', ')
      : 'START, YES',
    HELP_KEYWORDS: Array.isArray(complianceSnapshot?.messaging?.help_keywords)
      ? complianceSnapshot.messaging.help_keywords.join(', ')
      : 'HELP',
    MARKETING_CONSENT_ENABLED: complianceSnapshot?.marketing_enabled ? '1' : '',
    COMPLIANCE_SNAPSHOT_VERSION: complianceSnapshot?.version || 'v2',
    COMPLIANCE_SNAPSHOT_HASH: complianceSnapshot?.hash || '',
  };

  const renderContext = {
    ...context,
    restaurant_id: restaurant.id,
    provider: providerContext.provider,
  };
  let generated;
  try {
    generated = {
      index: renderTemplateWithDiagnostics('index', loadTemplate(TEMPLATE_FILES.index), vars, renderContext),
      privacy: renderTemplateWithDiagnostics('privacy', loadTemplate(TEMPLATE_FILES.privacy), vars, renderContext),
      terms: renderTemplateWithDiagnostics('terms', loadTemplate(TEMPLATE_FILES.terms), vars, renderContext),
      about: renderTemplateWithDiagnostics('about', loadTemplate(TEMPLATE_FILES.about), vars, renderContext),
      contact: renderTemplateWithDiagnostics('contact', loadTemplate(TEMPLATE_FILES.contact), vars, renderContext),
      menu: renderTemplateWithDiagnostics('menu', loadTemplate(TEMPLATE_FILES.menu), vars, renderContext),
    };
  } catch (error) {
    logger.error('template_render_failed', {
      ...renderContext,
      error: error?.message || 'template_render_failed',
      unresolved_tokens: error?.unresolvedTokens || null,
    });
    throw error;
  }
  logger.debug('website_generator_generated_lengths', {
    restaurant_id: restaurant.id,
    slug,
    index_len: generated.index.length,
    privacy_len: generated.privacy.length,
    terms_len: generated.terms.length,
    about_len: generated.about.length,
    contact_len: generated.contact.length,
    menu_len: generated.menu.length,
  });

  const brandType = deriveBrandType(restaurant);
  const hasA2PBrandTypeColumn = await hasRestaurantsColumn('a2p_brand_type');
  if (!hasA2PBrandTypeColumn && !loggedMissingA2PBrandTypeColumn) {
    loggedMissingA2PBrandTypeColumn = true;
    logger.warn('website_generator_schema_compat_mode', {
      restaurant_id: restaurant.id,
      missing_column: 'restaurants.a2p_brand_type',
    });
  }

  if (hasA2PBrandTypeColumn) {
    await query(
      `UPDATE restaurants
       SET website_slug = $1,
           generated_website_html = $2,
           generated_privacy_policy = $3,
           generated_terms = $4,
           generated_about = $5,
           generated_contact = $6,
           generated_menu = $7,
           existing_website_url = COALESCE($9, existing_website_url),
           scraped_brand_data = CASE
             WHEN $10::jsonb IS NULL THEN scraped_brand_data
             ELSE $10::jsonb
           END,
           a2p_brand_type = COALESCE(a2p_brand_type, $11),
           a2p_compliance_snapshot = $12::jsonb,
           a2p_compliance_version = $13,
           website_generated_at = NOW(),
           a2p_status = CASE WHEN a2p_status = 'approved' THEN a2p_status ELSE 'website_generated' END,
           agency_setup_status = CASE WHEN agency_setup_status = 'approved' THEN agency_setup_status ELSE 'website_generated' END,
           updated_at = NOW()
       WHERE id = $8`,
      [
        slug,
        generated.index,
        generated.privacy,
        generated.terms,
        generated.about,
        generated.contact,
        generated.menu,
        restaurant.id,
        brandAssets.websiteUrl || null,
        brandAssets.brandData ? JSON.stringify(brandAssets.brandData) : null,
        brandType,
        JSON.stringify(complianceSnapshot || {}),
        complianceSnapshot?.version || 'v2',
      ],
    );
  } else {
    await query(
      `UPDATE restaurants
       SET website_slug = $1,
           generated_website_html = $2,
           generated_privacy_policy = $3,
           generated_terms = $4,
           generated_about = $5,
           generated_contact = $6,
           generated_menu = $7,
           existing_website_url = COALESCE($9, existing_website_url),
           scraped_brand_data = CASE
             WHEN $10::jsonb IS NULL THEN scraped_brand_data
             ELSE $10::jsonb
           END,
           a2p_compliance_snapshot = $11::jsonb,
           a2p_compliance_version = $12,
           website_generated_at = NOW(),
           a2p_status = CASE WHEN a2p_status = 'approved' THEN a2p_status ELSE 'website_generated' END,
           agency_setup_status = CASE WHEN agency_setup_status = 'approved' THEN agency_setup_status ELSE 'website_generated' END,
           updated_at = NOW()
       WHERE id = $8`,
      [
        slug,
        generated.index,
        generated.privacy,
        generated.terms,
        generated.about,
        generated.contact,
        generated.menu,
        restaurant.id,
        brandAssets.websiteUrl || null,
        brandAssets.brandData ? JSON.stringify(brandAssets.brandData) : null,
        JSON.stringify(complianceSnapshot || {}),
        complianceSnapshot?.version || 'v2',
      ],
    );
  }

  logger.info('website_generator_saved', {
    ...context,
    restaurant_id: restaurant.id,
    slug,
    provider: providerContext.provider,
  });

  return { slug, generated };
}
