/** Server-side HTTP helpers. Kept free of Next.js imports so tests can use them. */

export class UpstreamError extends Error {
  readonly status: number | null;

  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = 'UpstreamError';
    this.status = status;
  }
}

export interface FetchJsonOptions {
  timeoutMs: number;
  headers?: Record<string, string>;
  /** When true, a 404 resolves with `{ status: 404, body: null }` instead of throwing. */
  allow404?: boolean;
}

export interface FetchJsonResult {
  status: number;
  body: unknown;
}

export const DEFAULT_USER_AGENT = 'Flightsie/0.1 (public personal project)';

export async function fetchJson(url: string, options: FetchJsonOptions): Promise<FetchJsonResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs);

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': DEFAULT_USER_AGENT,
        ...options.headers,
      },
      signal: controller.signal,
      cache: 'no-store',
    });

    if (response.status === 404 && options.allow404) {
      return { status: 404, body: null };
    }

    if (!response.ok) {
      throw new UpstreamError(`Upstream responded with HTTP ${response.status}`, response.status);
    }

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new UpstreamError('Upstream returned invalid JSON', response.status);
    }

    return { status: response.status, body };
  } catch (error) {
    if (error instanceof UpstreamError) throw error;
    const message = error instanceof Error ? error.message : 'Upstream request failed';
    throw new UpstreamError(message);
  } finally {
    clearTimeout(timer);
  }
}
