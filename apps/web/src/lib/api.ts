export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  /** Every reason, when the server gives more than one. */
  readonly reasons: string[];
  constructor(status: number, code: string, message: string, reasons: string[]) {
    super(message);
    this.status = status;
    this.code = code;
    this.reasons = reasons;
  }
}

let onSignedOut = () => {};
export const whenSignedOut = (run: () => void) => { onSignedOut = run; };

export async function api<T = any>(method: string, url: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  let response: Response;
  const isFile = body instanceof Blob;
  try {
    response = await fetch(`/api/v1${url}`, {
      method, headers: { ...(body !== undefined && { 'Content-Type': isFile ? 'application/zip' : 'application/json' }), ...headers }, body: body === undefined ? undefined : isFile ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'OFFLINE', 'Không kết nối được máy chủ. Vui lòng thử lại.', []);
  }
  const text = await response.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* A proxy answered with a page instead of JSON. */ }
  if (response.ok) return data as T;
  if (response.status === 401 && url !== '/auth/login') onSignedOut();
  throw new ApiError(response.status, data?.code ?? 'UNKNOWN', data?.message ?? 'Máy chủ không phản hồi đúng. Vui lòng thử lại.', data?.details?.errors ?? data?.details?.gates?.map((gate: any) => gate.detail) ?? []);
}

/** Leaves empty values out of the address. */
export const query = (values: Record<string, string | number | undefined>) =>
  new URLSearchParams(Object.entries(values).filter(([, value]) => value !== '' && value !== undefined).map(([key, value]) => [key, String(value)])).toString();
