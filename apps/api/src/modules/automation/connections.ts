// The settings of a connection, as an administrator registers them. They end up inside expressions of n8n, so every value has a narrow form.
export interface OrdersConfig {
  /** A fixed address. A workflow cannot change host, path or method. */
  url: string;
  /** Where the list is, when the answer is an object. */
  listField: string | null;
  statusField: string;
  paidValue: string;
  amountField: string;
  paidAtField: string;
  /** Names of the query parameters for the period, when the source can filter. */
  fromParam: string | null;
  toParam: string | null;
}
export interface TelegramConfig { chatId: string }
export const credentialTypes = { orders_http: 'httpHeaderAuth', telegram: 'telegramApi' } as const;
export type ConnectionKind = keyof typeof credentialTypes;
export interface Connection { alias: string | null; kind: ConnectionKind; config: unknown; credentialId: string }

export const defaultOrders: OrdersConfig = { url: 'https://orders.example', listField: null, statusField: 'status', paidValue: 'paid', amountField: 'amountVnd', paidAtField: 'paidAt', fromParam: null, toParam: null };

const field = /^[A-Za-z_]\w{0,49}$/;
const isInternal = (host: string) => host === 'localhost' || !host.includes('.') || host === 'host.docker.internal' || /^(?:127|10)\.|^192\.168\.|^172\.(?:1[6-9]|2\d|3[01])\./.test(host);
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

/** Returns the checked settings, or what is wrong with them. */
export function readConfig(kind: ConnectionKind, input: Record<string, unknown>): { config: OrdersConfig | TelegramConfig } | { error: string } {
  if (kind === 'telegram') {
    const chatId = text(input.chatId);
    return /^(?:-?\d{1,20}|@[A-Za-z]\w{3,31})$/.test(chatId) ? { config: { chatId } } : { error: 'Vui lòng nhập ID nhóm Telegram, là một dãy số hoặc @tên.' };
  }
  let url: URL;
  try { url = new URL(text(input.url)); } catch { return { error: 'Vui lòng nhập địa chỉ API đơn hàng đầy đủ.' }; }
  if (url.username || url.password || url.hash || /[{}$`]/.test(url.href)) return { error: 'Vui lòng nhập địa chỉ không có mật khẩu, dấu # hoặc ký tự đặc biệt.' };
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isInternal(url.hostname))) return { error: 'Vui lòng dùng https. Địa chỉ http chỉ được chấp nhận trong mạng nội bộ.' };
  const names = Object.fromEntries((['listField', 'statusField', 'amountField', 'paidAtField', 'fromParam', 'toParam'] as const).map((name) => [name, text(input[name]) || null]));
  for (const [name, value] of Object.entries(names)) {
    if (value === null && ['statusField', 'amountField', 'paidAtField'].includes(name)) return { error: 'Vui lòng nhập tên trường trạng thái, số tiền và thời điểm thanh toán.' };
    if (value !== null && !field.test(value)) return { error: 'Vui lòng nhập tên trường chỉ gồm chữ không dấu, số và dấu gạch dưới.' };
  }
  if (new Set([names.statusField, names.amountField, names.paidAtField]).size < 3) return { error: 'Vui lòng nhập ba tên trường khác nhau cho trạng thái, số tiền và thời điểm thanh toán.' };
  const paidValue = text(input.paidValue);
  if (!/^[\p{L}\d _.-]{1,50}$/u.test(paidValue)) return { error: 'Vui lòng nhập giá trị trạng thái "đã thanh toán" của nguồn đơn.' };
  return { config: { ...names, url: url.href, paidValue } as OrdersConfig };
}
