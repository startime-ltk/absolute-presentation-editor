/**
 * v3.26.5：.ape 文档加密（Web Crypto：PBKDF2-SHA256 + AES-256-GCM）。
 *
 * 加密后的 .ape 文本以 MAGIC 开头，后跟 JSON（salt / iv / ct 均 base64）。
 * 明文 .ape 完全不受影响（仍可 diff / grep）；加密是显式开关。
 */
const MAGIC = 'APE-LOCKED-1:';
const enc = new TextEncoder();
const dec = new TextDecoder();

const b64FromBytes = (bytes: Uint8Array): string => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 1) s += String.fromCharCode(bytes[i]);
  return btoa(s);
};

const bytesFromB64 = (b64: string): Uint8Array<ArrayBuffer> => {
  const s = atob(b64);
  const buf = new ArrayBuffer(s.length);
  const out = new Uint8Array(buf);
  for (let i = 0; i < s.length; i += 1) out[i] = s.charCodeAt(i);
  return out;
};

export const isEncryptedApeText = (text: string): boolean => text.startsWith(MAGIC);

export const encryptApeText = async (plain: string, password: string): Promise<string> => {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const material = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 120000, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt'],
  );
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(plain)));
  return MAGIC + JSON.stringify({ v: 1, salt: b64FromBytes(salt), iv: b64FromBytes(iv), ct: b64FromBytes(ct) });
};

export const decryptApeText = async (text: string, password: string): Promise<string> => {
  if (!isEncryptedApeText(text)) throw new Error('不是加密文档');
  let payload: { v?: number; salt?: string; iv?: string; ct?: string };
  try {
    payload = JSON.parse(text.slice(MAGIC.length)) as typeof payload;
  } catch {
    throw new Error('加密文档损坏');
  }
  if (typeof payload.salt !== 'string' || typeof payload.iv !== 'string' || typeof payload.ct !== 'string') {
    throw new Error('加密文档损坏');
  }
  const salt = bytesFromB64(payload.salt);
  const iv = bytesFromB64(payload.iv);
  const ct = bytesFromB64(payload.ct);
  const material = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 120000, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt'],
  );
  try {
    const buf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
    return dec.decode(buf);
  } catch {
    throw new Error('密码错误，无法打开文档');
  }
};
