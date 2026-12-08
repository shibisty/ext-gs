// Переводы интерфейса: у каждого из 54 языков есть словарь, ключи совпадают с английским, плейсхолдеры на месте;
// выбор языка по языку браузера.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createRegistry, messageKeys, setLocale, tr } from '@gsrjs/core';
import { allGames } from '@gsrjs/all';
import { DICTS, type LocaleFile } from '../src/viewer/i18n';
import { LANGS, LANG_NAMES, matchBrowserLang } from '../src/viewer/locales';

const dir = resolve(__dirname, '../src/viewer/locales');
const tokens = (s: string) => [...s.matchAll(/\{\w+\}|<[^>]*>|\n/g)].map((m) => m[0]).sort();
const inline = new Set(['ru', 'en', 'en_US']);

describe('языки', () => {
  it('у каждого языка есть название и словарь (кроме встроенных ru/en/en_US)', () => {
    expect(LANGS.length).toBe(54);
    for (const l of LANGS) {
      expect(LANG_NAMES[l], l).toBeTruthy();
      expect(existsSync(resolve(dir, `${l}.json`)), l).toBe(!inline.has(l));
    }
  });

  createRegistry(allGames);
  setLocale('en');
  const lib = Object.fromEntries(messageKeys().map((k) => [k, tr(k)]));
  const games = new Set(allGames.map((g) => g.id));
  for (const l of LANGS.filter((x) => !inline.has(x))) {
    it(`словарь ${l}: те же ключи, плейсхолдеры на месте`, () => {
      const f = JSON.parse(readFileSync(resolve(dir, `${l}.json`), 'utf8')) as LocaleFile;
      expect(Object.keys(f.ui).sort()).toEqual(Object.keys(DICTS.en).sort());
      for (const [k, v] of Object.entries(f.ui)) {
        expect(v.trim(), `${l} ui ${k}`).not.toBe('');
        expect(tokens(v), `${l} ui ${k}`).toEqual(tokens(DICTS.en[k]!));
      }
      // сообщения библиотеки: лишних нет; недостающие (новые в gsr) показываются по-английски
      for (const [k, v] of Object.entries(f.lib)) {
        expect(lib[k], `${l} lib ${k}: нет в библиотеке`).toBeDefined();
        expect(tokens(v), `${l} lib ${k}`).toEqual(tokens(lib[k]!));
      }
      for (const k of Object.keys(f.game)) expect(games.has(k.replace(/\.(hint|savesPath)$/, '')), `${l} game ${k}`).toBe(true);
      expect(f.store.desc.length, `${l} store.desc`).toBeLessThanOrEqual(132);
    });
  }

  it('язык браузера → язык интерфейса', () => {
    const cases: Record<string, string> = {
      'de-AT': 'de', 'en-US': 'en_US', 'en-GB': 'en_GB', 'en-AU': 'en_GB', 'en': 'en', 'en-CA': 'en', 'es': 'es', 'es-ES': 'es',
      'es-419': 'es_419', 'es-MX': 'es_419', 'pt': 'pt_BR', 'pt-BR': 'pt_BR', 'pt-PT': 'pt_PT', 'zh': 'zh_CN', 'zh-CN': 'zh_CN',
      'zh-TW': 'zh_TW', 'zh-Hant-HK': 'zh_TW', 'zh-HK': 'zh_TW', 'iw': 'he', 'in': 'id', 'tl': 'fil', 'nb-NO': 'no', 'nn': 'no',
      'fil-PH': 'fil', 'be-BY': 'ru', 'uk-UA': 'uk', 'ru-RU': 'ru', 'ja-JP': 'ja', 'xx': 'en', '': 'en', 'fr_CA': 'fr',
    };
    for (const [raw, want] of Object.entries(cases)) expect(matchBrowserLang(raw), raw).toBe(want);
  });
});
