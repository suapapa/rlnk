import { runtimeConfig } from '../config';
import type {
  CreateLinkPayload,
  CreateLinkResult,
  HealthStatus,
  PaginatedLinkStats,
  ParsedMetrics,
  ReadyStatus,
} from '../types';
import { parsePrometheusMetrics } from '../utils/metrics';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function parseErrorResponse(response: Response): Promise<ApiError> {
  try {
    const data = (await response.json()) as { error?: string; message?: string };
    return new ApiError(
      response.status,
      data.error ?? 'request_failed',
      data.message ?? response.statusText ?? `HTTP ${response.status}`,
    );
  } catch {
    return new ApiError(
      response.status,
      'request_failed',
      response.statusText || `HTTP ${response.status}`,
    );
  }
}

function buildUrl(path: string): string {
  return `${runtimeConfig.apiBaseUrl}${path}`;
}

async function authFetch(
  path: string,
  accessToken: string,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(buildUrl(path), {
    ...init,
    headers,
  });

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  return response;
}

export async function fetchLinkStats(
  accessToken: string,
  limit: number,
  offset: number,
): Promise<PaginatedLinkStats> {
  const params = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
  });
  const response = await authFetch(`/stat?${params.toString()}`, accessToken);
  return (await response.json()) as PaginatedLinkStats;
}

export async function createShortLink(
  accessToken: string,
  payload: CreateLinkPayload,
): Promise<CreateLinkResult> {
  const body: CreateLinkPayload = {
    url: payload.url.trim(),
    ...(payload.ttl?.trim() ? { ttl: payload.ttl.trim() } : {}),
  };
  const response = await authFetch('/gen', accessToken, {
    method: 'POST',
    body: JSON.stringify(body),
  });
  return (await response.json()) as CreateLinkResult;
}

export async function deleteShortLink(accessToken: string, hash: string): Promise<void> {
  await authFetch(`/${encodeURIComponent(hash)}`, accessToken, {
    method: 'DELETE',
  });
}

export async function fetchHealthz(): Promise<HealthStatus> {
  const response = await fetch(buildUrl('/healthz'));
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  return (await response.json()) as HealthStatus;
}

export async function fetchReadyz(): Promise<ReadyStatus> {
  const response = await fetch(buildUrl('/readyz'));
  try {
    return (await response.json()) as ReadyStatus;
  } catch {
    return {
      status: response.ok ? 'ready' : 'unready',
      database: response.ok ? 'connected' : 'disconnected',
    };
  }
}

export async function fetchMetrics(): Promise<ParsedMetrics> {
  const response = await fetch(buildUrl('/metrics'));
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  const raw = await response.text();
  return parsePrometheusMetrics(raw);
}
