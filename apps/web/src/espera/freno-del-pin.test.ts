import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

vi.mock('react', () => ({
  useCallback: vi.fn(),
  useEffect: vi.fn(),
  useRef: vi.fn(),
  useState: vi.fn(),
}));

const { PAUSA_TRAS_BLOQUEO_MS, PAUSA_TRAS_FALLO_MS, pausaTras } = await import('./freno-del-pin');

const WEB = process.cwd().endsWith('web') ? process.cwd() : join(process.cwd(), 'apps', 'web');

/** DP-35 · Una tecla atorada mandaba 3.5 intentos de PIN por segundo, sin parar. */
describe('el freno del PIN', () => {
  it('tras el bloqueo del servidor espera medio minuto; tras un PIN equivocado, un segundo', () => {
    expect(pausaTras({ estado: 429 })).toBe(PAUSA_TRAS_BLOQUEO_MS);
    expect(pausaTras({ estado: 401 })).toBe(PAUSA_TRAS_FALLO_MS);
    expect(pausaTras(new Error('sin red'))).toBe(PAUSA_TRAS_FALLO_MS);
    expect(pausaTras(null)).toBe(PAUSA_TRAS_FALLO_MS);
  });

  it('lo usan las dos pantallas que mandan el PIN solas, y las dos ignoran la tecla mantenida', () => {
    for (const archivo of ['heredado/pages/POSLogin.jsx', 'src/espera/PedirPinAlDespertar.tsx']) {
      const fuente = readFileSync(join(WEB, archivo), 'utf8');
      expect(fuente).toContain('await freno.turno();');
      expect(fuente).toMatch(/freno\.trasElFallo\((err|error)\);/);
      expect(fuente).toMatch(/if \((e|evento)\.repeat\b/);
    }
  });
});
