// Сборка расширения: ZIP-writer (пути через «/», CRC32) и манифесты Chrome/Firefox.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
// @ts-expect-error — .mjs без типов
import { crc32, zipDir } from '../scripts/zip.mjs';
// @ts-expect-error — .mjs без типов
import { buildManifest } from '../scripts/manifest.mjs';

const root = resolve(__dirname, '..');

/** Прочитать ZIP по центральному каталогу (для проверки нашего writer'а). */
function readZip(buf: Buffer): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  let p = buf.readUInt32LE(end + 16);
  for (let i = buf.readUInt16LE(end + 10); i > 0; i--) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), off = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nl).toString('utf8');
    const data = buf.subarray(off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28), off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28) + size);
    out.set(name, method === 8 ? inflateRawSync(data) : Buffer.from(data));
    p += 46 + nl + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  return out;
}

describe('zip.mjs', () => {
  it('CRC32 по эталону', () => {
    expect(crc32(Buffer.from('123456789'))).toBe(0xcbf43926);
  });
  it('архив читается, вложенные пути через «/»', () => {
    const dir = mkdtempSync(join(tmpdir(), 'gsv-zip-'));
    mkdirSync(join(dir, 'lib', 'sub'), { recursive: true });
    writeFileSync(join(dir, 'manifest.json'), '{"a":1}');
    writeFileSync(join(dir, 'lib', 'sub', 'big.txt'), 'x'.repeat(5000));
    const out = join(dir, '..', `t-${Date.now()}.zip`);
    zipDir(dir, out);
    const raw = readFileSync(out);
    expect(raw.includes(Buffer.from('lib\\sub'))).toBe(false);
    const files = readZip(raw);
    expect([...files.keys()].sort()).toEqual(['lib/sub/big.txt', 'manifest.json']);
    expect(files.get('lib/sub/big.txt')!.toString()).toBe('x'.repeat(5000));
  });
});

describe('манифесты', () => {
  it('Chrome: service worker, без gecko, строгий CSP', () => {
    const m = buildManifest(root, 'chrome');
    expect(m.manifest_version).toBe(3);
    expect(m.background).toEqual({ service_worker: 'background.js' });
    expect(m.browser_specific_settings).toBeUndefined();
    expect(m.content_security_policy.extension_pages).toBe("script-src 'self'; object-src 'self'");
    expect(m.permissions).toBeUndefined();
  });
  it('Firefox: фоновые скрипты, id, минимальная версия, декларация сбора данных', () => {
    const m = buildManifest(root, 'firefox');
    expect(m.background).toEqual({ scripts: ['background.js'] });
    expect(m.browser_specific_settings.gecko.id).toMatch(/@/);
    expect(parseFloat(m.browser_specific_settings.gecko.strict_min_version)).toBeGreaterThanOrEqual(115);
    expect(m.browser_specific_settings.gecko.data_collection_permissions).toEqual({ required: ['none'] });
  });
  it('версия манифеста = версия пакета', () => {
    const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
    expect(buildManifest(root, 'chrome').version).toBe(pkg.version);
  });
});
