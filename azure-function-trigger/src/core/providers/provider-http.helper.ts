import axios, { AxiosRequestConfig } from 'axios';
import { ProviderFetchResult, RemoteType } from './job-provider.interface';

const DEFAULT_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (compatible; JobSearchBot/1.0; +https://github.com/PedroAvila)',
  Accept: 'application/json, text/xml, application/xml, text/html',
};

export async function httpGet<T>(
  url: string,
  timeoutMs: number,
  config: AxiosRequestConfig = {},
): Promise<T> {
  const response = await axios.get<T>(url, {
    timeout: timeoutMs,
    ...config,
    headers: {
      ...DEFAULT_HEADERS,
      ...(config.headers ?? {}),
    },
  });
  return response.data;
}

export function buildProviderFailure(
  source: string,
  error: unknown,
): ProviderFetchResult {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    if (status === 403 || status === 429 || status === 999) {
      return {
        source,
        status: 'blocked',
        jobs: [],
        message: `Blocked by portal (HTTP ${status}). Consider using an official API aggregator.`,
      };
    }
    return {
      source,
      status: 'error',
      jobs: [],
      message: status ? `HTTP ${status}: ${error.message}` : error.message,
    };
  }

  return {
    source,
    status: 'error',
    jobs: [],
    message: error instanceof Error ? error.message : String(error),
  };
}

export function inferRemoteType(
  locationText: string,
  defaultType: RemoteType = 'unknown',
): RemoteType {
  const text = locationText.toLowerCase();
  if (/\b(remote|remoto|anywhere|worldwide)\b/.test(text)) {
    return 'remote';
  }
  if (/\b(hybrid|h[ií]brido)\b/.test(text)) {
    return 'hybrid';
  }
  if (/\b(on-?site|presencial)\b/.test(text)) {
    return 'onsite';
  }
  return defaultType;
}
