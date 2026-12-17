import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  duracionDicha,
  leerVistos,
  rutaDeLaPortada,
  rutaDelVideo,
  VIDEOS_DE_APRENDE,
} from './videos.ts';

const PUBLICO = join(import.meta.dirname, '..', '..', 'public');

describe('Aprende el POS', () => {
  it('trae los diez videos, numerados del 1 al 10 y sin repetir', () => {
    expect(VIDEOS_DE_APRENDE.map((v) => v.numero)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(new Set(VIDEOS_DE_APRENDE.map((v) => v.archivo)).size).toBe(10);
  });

  it('cada video y su portada existen en public/', () => {
    for (const v of VIDEOS_DE_APRENDE) {
      expect(existsSync(join(PUBLICO, rutaDelVideo(v))), v.archivo).toBe(true);
      expect(existsSync(join(PUBLICO, rutaDeLaPortada(v))), v.archivo).toBe(true);
    }
  });

  it('dice la duración como reloj', () => {
    expect(duracionDicha(116)).toBe('1:56');
    expect(duracionDicha(72)).toBe('1:12');
    expect(duracionDicha(60)).toBe('1:00');
  });

  it('los vistos guardados raros no rompen la pantalla', () => {
    expect([...leerVistos('[1,3,"x",2.5]')]).toEqual([1, 3]);
    expect(leerVistos('no es json').size).toBe(0);
    expect(leerVistos('{"a":1}').size).toBe(0);
    expect(leerVistos(null).size).toBe(0);
  });
});
