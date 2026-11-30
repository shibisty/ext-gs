// Что ставится на карту: открытые маркеры, точка игрока (интерьер → выход наружу), маршрут по хронике.
import { describe, expect, it } from 'vitest';
import type { SaveDocument, WorldMap } from '@gsrjs/core';
import { discoveredSet, playerPoint, pointOf, routeOf } from '../src/viewer/mapdata';
import type { ChronEntry } from '../src/viewer/chronicle-state';

const map = {
  game: 'g', world: 7, title: 'W', cells: { x0: -1, x1: 1, y0: -1, y1: 1 }, groups: [],
  relief: { cols: 3, rows: 3, perCell: 1, heights: new Float32Array(9), min: 0, max: 0 },
  markers: [{ id: 1, name: 'A', group: 'g', x: 0, y: 0 }, { id: 2, name: 'B', group: 'g', x: 10, y: 10 }],
  exits: new Map([[50, { x: 100, y: 200 }]]),
  source: { file: 'x.esm', size: 1, lastModified: 0 },
} satisfies WorldMap;
const pos = (o: object) => ({ world: 7, cell: 7, interior: false, x: 1, y: 2, z: 0, place: 'P', ...o });

describe('карта', () => {
  it('открытые — только то, что есть среди маркеров', () => {
    expect([...discoveredSet(map, [2, 0x14, 99])]).toEqual([2]);
  });
  it('экстерьер, интерьер с выходом, интерьер без выхода, другой мир', () => {
    expect(pointOf(map, pos({}))).toEqual({ x: 1, y: 2, interior: false });
    expect(pointOf(map, pos({ interior: true, cell: 50 }))).toEqual({ x: 100, y: 200, interior: true });
    expect(pointOf(map, pos({ interior: true, cell: 51 }))).toBeNull();
    expect(pointOf(map, pos({ world: 8 }))).toBeNull();
    expect(playerPoint(map, { position: pos({}) } as SaveDocument)).toMatchObject({ label: 'P' });
  });
  it('маршрут: точки по порядку, без тех, что не ставятся', () => {
    const e = (h: number, p: object): ChronEntry => ({ file: null as unknown as File, name: '', hours: h, title: '', place: 'X', position: pos(p), visited: [], values: {}, loadOrder: [], questsDone: [], reputations: [] });
    expect(routeOf(map, [e(1, {}), e(2, { world: 9 }), e(3, { interior: true, cell: 50 })]).map((p) => [p.x, p.y])).toEqual([[1, 2], [100, 200]]);
  });
});
