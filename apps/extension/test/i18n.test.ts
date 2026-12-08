// Языки интерфейса: одинаковый набор ключей, все ключи разметки и t() есть в словарях, в коде нет русских строк вне словаря.
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hasMessage, messageKeys, createRegistry } from '@gsrjs/core';
import { allGames } from '@gsrjs/all';
import { DICTS } from '../src/viewer/i18n';
import { LANGS } from '../src/viewer/locales';

const root = resolve(__dirname, '..');
const view = resolve(root, 'src/viewer');
const codeFiles = ['main.ts', 'start.ts', 'drop.ts', 'dom.ts', 'a11y.ts', 'a11y-dialog.ts', 'tour.ts', 'locales.ts', ...readdirSync(resolve(view, 'tabs')).map((f) => `tabs/${f}`)];

describe('языки интерфейса', () => {
  it('русский и английский словари — одинаковые ключи, без пустых строк', () => {
    expect(Object.keys(DICTS.en).sort()).toEqual(Object.keys(DICTS.ru).sort());
    for (const d of Object.values(DICTS)) for (const v of Object.values(d)) expect(v.trim()).not.toBe('');
  });
  it('все ключи разметки viewer.html и t() в коде есть в словаре', () => {
    const html = readFileSync(resolve(root, 'viewer.html'), 'utf8');
    const keys = [...html.matchAll(/data-i(?:-title|-ph|-aria)?="([^"]+)"/g)].map((m) => m[1]!);
    expect(keys.length).toBeGreaterThan(20);
    const code = codeFiles.map((f) => readFileSync(resolve(view, f), 'utf8')).join('\n');
    keys.push(...[...code.matchAll(/\bt\('([\w.]+)'/g)].map((m) => m[1]!));
    for (const k of new Set(keys)) expect(DICTS.ru[k], k).toBeDefined();
  });
  it('в коде интерфейса не осталось русских строк вне словаря', () => {
    for (const f of codeFiles.filter((x) => x !== 'locales.ts')) { // там названия языков на них самих
      const lines = readFileSync(resolve(view, f), 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).map((l) => l.replace(/\/\/.*$|\/\*.*?\*\//g, ''));
      expect(lines.filter((l) => /['"`][^'"`]*[А-Яа-яЁё]/.test(l)), f).toEqual([]);
    }
  });
  it('у сообщений библиотеки есть русский и английский текст', () => {
    createRegistry(allGames);
    expect(hasMessage('ess.character')).toBe(true);
    expect(messageKeys().length).toBeGreaterThan(100);
  });
  it('манифест: название и описание из _locales для всех 54 языков', () => {
    const base = JSON.parse(readFileSync(resolve(root, 'manifests/base.json'), 'utf8'));
    expect(base.default_locale).toBe('en');
    for (const l of LANGS) {
      const m = JSON.parse(readFileSync(resolve(root, `public/_locales/${l}/messages.json`), 'utf8'));
      for (const k of ['appName', 'appDesc', 'actionTitle']) expect(m[k]?.message, `${l}.${k}`).toBeTruthy();
      expect(m.appName.message.length, `${l} appName`).toBeLessThanOrEqual(75);
      expect(m.appDesc.message.length, `${l} appDesc`).toBeLessThanOrEqual(132);
      expect(m.appDesc.message, `${l} appDesc`).not.toContain('$');
    }
  });
});
