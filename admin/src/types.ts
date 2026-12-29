export interface LinkStatsItem {
  hash: string;
  short_url: string;
  original_url: string;
  access_count: number;
  created_at: string;
  expires_at?: string;
  last_accessed_at?: string;
}

export interface PaginatedLinkStats {
  items: LinkStatsItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface CreateLinkPayload {
  url: string;
  ttl?: string;
}

export interface CreateLinkResult {
  hash: string;
  short_url: string;
  expires_at?: string;
}

export interface HealthStatus {
  status: string;
}

export interface ReadyStatus {
  status: string;
  database: string;
}

export interface ParsedMetrics {
  httpRequestsTotal: number;
  redirectsTotal: number;
  linksCreatedTotal: number;
  linksDeletedTotal: number;
  cacheHitsTotal: number;
  cacheMissesTotal: number;
  cacheHitRate: number | null;
  raw: string;
}
