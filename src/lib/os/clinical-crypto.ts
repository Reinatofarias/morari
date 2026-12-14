// Criptografia do prontuário (AES-256-GCM). O banco só vê texto cifrado.
// A chave fica na variável CLINICAL_DATA_KEY (32 bytes em base64).
// Perder a chave = perder o acesso aos registros: guarde uma cópia em local seguro.
import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';

const VERSION = 'v1';

function key(): Buffer {
  const raw = process.env.CLINICAL_DATA_KEY?.trim().replace(/^['"]|['"]$/g, '');
  if (!raw) throw new Error('chave_clinica_ausente');
  const buf = Buffer.from(raw, 'base64');
  if (buf.length !== 32) throw new Error('chave_clinica_invalida');
  return buf;
}

export function isClinicalKeyConfigured(): boolean {
  try {
    key();
    return true;
  } catch {
    return false;
  }
}

/** Cifra um valor (serializado como JSON). Formato: v1:iv:tag:dados (base64). */
export function encryptClinical(value: unknown): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return [VERSION, iv.toString('base64'), cipher.getAuthTag().toString('base64'), data.toString('base64')].join(':');
}

export function decryptClinical<T = unknown>(payload: string): T {
  const [version, iv, tag, data] = payload.split(':');
  if (version !== VERSION || !iv || !tag || !data) throw new Error('registro_clinico_formato_invalido');
  const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  const out = Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]);
  return JSON.parse(out.toString('utf8')) as T;
}
