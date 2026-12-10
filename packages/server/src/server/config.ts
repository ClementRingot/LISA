import type { ApiKeyProfile, Config, LogFormat, LogLevel, McpTransport, XsuaaBinding } from './types.js';

function env(name: string): string | undefined {
  return process.env[name]?.trim() || undefined;
}

const API_KEY_PROFILES: ReadonlyArray<ApiKeyProfile['profile']> = ['viewer', 'developer', 'admin'];

/**
 * Parse `SAP_API_KEYS` (`key:profile,…`). The profile is the part after the
 * LAST colon, so a key may itself contain colons.
 *
 * Fails closed: a malformed entry throws instead of being dropped. Dropping
 * entries silently could leave the list empty, and with no other auth method
 * configured the server would then start with no authentication at all.
 * Errors name the entry's position, never its text: with a colon in a key,
 * what looks like the profile may be part of the secret.
 */
function parseApiKeys(raw: string | undefined): ApiKeyProfile[] {
  if (!raw) return [];
  const problems: string[] = [];
  const keys = raw.split(',').flatMap((entry, index): ApiKeyProfile[] => {
    const trimmed = entry.trim();
    if (!trimmed) return [];
    const position = `entry #${index + 1}`;
    const sep = trimmed.lastIndexOf(':');
    const key = sep > 0 ? trimmed.slice(0, sep).trim() : '';
    const profile = sep > 0 ? trimmed.slice(sep + 1).trim() : '';
    if (!key || !profile) {
      problems.push(`${position} is not in key:profile form`);
      return [];
    }
    if (!API_KEY_PROFILES.includes(profile as ApiKeyProfile['profile'])) {
      problems.push(`${position} has an unknown profile (expected ${API_KEY_PROFILES.join(', ')})`);
      return [];
    }
    return [{ key, profile: profile as ApiKeyProfile['profile'] }];
  });
  if (problems.length > 0) {
    throw new Error(
      `SAP_API_KEYS is invalid: ${problems.join('; ')}. Expected a comma-separated list of key:profile pairs. LISA refuses to start rather than run with fewer keys, or none, than configured.`,
    );
  }
  return keys;
}

function parseXsuaaBinding(): XsuaaBinding | undefined {
  const vcap = env('VCAP_SERVICES');
  if (!vcap) return undefined;
  try {
    const services = JSON.parse(vcap) as Record<string, Array<{ credentials: XsuaaBinding }>>;
    const xsuaa = services.xsuaa?.[0]?.credentials;
    if (!xsuaa?.url || !xsuaa?.clientid) return undefined;
    return xsuaa;
  } catch {
    return undefined;
  }
}

export function resolveConfig(): Config {
  const transport = (env('MCP_TRANSPORT') ?? 'http-streamable') as McpTransport;
  const btpDestination = env('SAP_BTP_DESTINATION');
  const btpPpDestination = env('SAP_BTP_PP_DESTINATION');

  // When a BTP destination is configured, direct SAP creds are optional.
  // For local dev, SAP_URL + credentials are required.
  const sapUrl = env('SAP_URL');
  const sapUsername = env('SAP_USERNAME');
  const sapPassword = env('SAP_PASSWORD');

  // A pure principal-propagation cloud backend (e.g. S/4HANA Public Cloud, or
  // the same-subaccount BTP ABAP path) needs no technical destination: every
  // call carries a user JWT and flows through SAP_BTP_PP_DESTINATION. So either
  // BTP destination — technical OR per-user — is a valid startup configuration.
  if (!btpDestination && !btpPpDestination && !sapUrl) {
    throw new Error(
      'Either SAP_BTP_DESTINATION / SAP_BTP_PP_DESTINATION (SAP BAIP deployment) or SAP_URL + SAP_USERNAME + SAP_PASSWORD (local dev) must be configured.',
    );
  }

  const oidcIssuer = env('OIDC_ISSUER');
  const oidcAudience = env('OIDC_AUDIENCE');
  const oidcAllowAnyAudience = env('OIDC_ALLOW_ANY_AUDIENCE') === 'true';

  // Audience validation is mandatory whenever OIDC is enabled. Without it the
  // verifier accepts ANY token signed by the issuer, so a token minted for a
  // different app on a SHARED issuer (e.g. another Entra application in the same
  // tenant) would authenticate here — a token-confusion / confused-deputy risk
  // (RFC 9700). Fail fast unless the operator explicitly opts out.
  if (oidcIssuer && !oidcAudience && !oidcAllowAnyAudience) {
    throw new Error(
      'OIDC_ISSUER is set but OIDC_AUDIENCE is not. Audience validation is required to prevent token-confusion attacks: without it any token from the issuer is accepted regardless of its intended audience. Set OIDC_AUDIENCE to this server’s expected audience, or set OIDC_ALLOW_ANY_AUDIENCE=true to opt out explicitly (not recommended).',
    );
  }

  return {
    sapUrl,
    sapUsername,
    sapPassword,
    sapClient: env('SAP_CLIENT') ?? '000',
    btpDestination,
    btpPpDestination,

    i18nServicePath: env('SAP_I18N_SERVICE_PATH') ?? '/sap/bc/http/sap/zi18n_service',

    transport,
    port: Number(env('PORT') ?? 8080),

    logLevel: (env('LOG_LEVEL') ?? 'info') as LogLevel,
    logFormat: (env('LOG_FORMAT') ?? (transport === 'http-streamable' ? 'json' : 'text')) as LogFormat,

    apiKeys: parseApiKeys(env('SAP_API_KEYS')),
    oidcIssuer,
    oidcAudience,
    oidcAllowAnyAudience,
    xsuaaBinding: parseXsuaaBinding(),
    dcrSigningSecret: env('LISA_DCR_SIGNING_SECRET'),
    oauthDcrTtlSeconds: env('SAP_OAUTH_DCR_TTL_SECONDS') ? Number(env('SAP_OAUTH_DCR_TTL_SECONDS')) : undefined,

    mcpRateLimitPerMinute: Number(env('MCP_RATE_LIMIT') ?? 600),
    oauthRateLimitPerMinute: Number(env('OAUTH_RATE_LIMIT') ?? 20),

    corsAllowedOrigins:
      env('CORS_ORIGINS')
        ?.split(',')
        .map((o) => o.trim()) ?? [],
  };
}
