import { describe, expect, it } from 'vitest';
import { catalog } from '@spectrastage/catalog/manifests';
import { PackageSchema, packagePlaylists } from './package.ts';

describe('show package running orders', () => {
  it('become playlists: videos point at the imported files, unknown parts are reported', () => {
    const pkg = PackageSchema.parse({
      format: 'spectrastage-paket',
      version: 1,
      name: 'Test',
      playlists: [
        {
          id: 'abend',
          name: 'Abend',
          items: [
            {
              scene: 'winter/snowfall',
              sec: 120,
              effects: ['winter/glitter', 'winter/nope'],
              transition: { type: 'crossfade', ms: 6000 },
              overlays: [
                { at: 30, video: 'logo' },
                { at: 80, scene: 'winter/lightWave' },
                { at: 90, video: 'missing' },
                { at: 500, scene: 'winter/lightWave' },
              ],
            },
            { scene: 'winter/doesNotExist', sec: 30 },
          ],
        },
      ],
    });
    let n = 0;
    const { playlists, skipped } = packagePlaylists(
      pkg,
      catalog,
      new Map([['logo', { id: 'f1', sec: 9, key: 'black' as const }]]),
      () => `id${n++}`,
    );
    expect(playlists).toHaveLength(1);
    const pl = playlists[0]!;
    expect(pl.id).toBe('pkg-abend');
    expect(pl.loop).toBe(true);
    expect(pl.items).toHaveLength(1);
    const it0 = pl.items[0]!;
    expect(it0.transition).toEqual({ type: 'crossfade', durationMs: 6000 });
    expect(it0.ambient?.effects).toEqual([{ themeId: 'winter', effectId: 'glitter' }]);
    expect(it0.overlays).toHaveLength(2);
    const [v, w] = it0.overlays!;
    expect(v!.main).toBe(true);
    expect(v!.sec).toBe(9.5);
    expect(v!.scene.params.video).toBe('f1');
    expect(v!.scene.params.key).toBe('black');
    expect(w!.scene).toMatchObject({ themeId: 'winter', sceneId: 'lightWave' });
    expect(w!.sec).toBe(8);
    expect(skipped).toEqual(['Abend: winter/nope', 'Abend: video missing', 'Abend: winter/doesNotExist']);
  });
});
