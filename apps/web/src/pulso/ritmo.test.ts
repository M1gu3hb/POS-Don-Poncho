import { describe, expect, it } from 'vitest';

import {
  DESCANSA_TRAS,
  DUERME_TRAS,
  EN_VIVO,
  LATIDO_DORMIDO,
  LATIDO_EN_DESCANSO,
  esperaDelLatido,
  leToca,
} from './ritmo';

const situacion = { msSinTrabajo: 0, escondida: false, fallas: 0, cadaMasCorto: EN_VIVO.alMomento };

describe('el ritmo del pulso (DP-35)', () => {
  it('trabajando: la cocina se entera en menos de 3 s y ninguna pantalla late más rápido', () => {
    expect(esperaDelLatido({ ...situacion, cadaMasCorto: EN_VIVO.cocina })).toBe(2_500);
    expect(esperaDelLatido(situacion)).toBe(3_000);
    expect(esperaDelLatido({ ...situacion, cadaMasCorto: 100 })).toBe(2_500);
  });

  it('sin trabajo baja en dos pasos, y nunca deja de preguntar', () => {
    expect(esperaDelLatido({ ...situacion, msSinTrabajo: DESCANSA_TRAS - 1 })).toBe(3_000);
    expect(esperaDelLatido({ ...situacion, msSinTrabajo: DESCANSA_TRAS })).toBe(LATIDO_EN_DESCANSO);
    expect(esperaDelLatido({ ...situacion, msSinTrabajo: DUERME_TRAS })).toBe(LATIDO_DORMIDO);
    expect(esperaDelLatido({ ...situacion, msSinTrabajo: 6 * 24 * 3_600_000 })).toBe(20_000);
  });

  it('si el servidor no contesta insiste más despacio, sin pasar de 8 s ni acelerar el reposo', () => {
    expect(esperaDelLatido({ ...situacion, fallas: 1 })).toBe(6_000);
    expect(esperaDelLatido({ ...situacion, fallas: 50 })).toBe(8_000);
    expect(esperaDelLatido({ ...situacion, fallas: 50, msSinTrabajo: DUERME_TRAS })).toBe(20_000);
  });

  it('una lectura entra en el latido más cercano a su vencimiento, también si el reloj retrocedió', () => {
    expect(leToca(3_000, 3_000, 3_000)).toBe(true);
    expect(leToca(3_000, 5_000, 3_000)).toBe(false);
    expect(leToca(6_000, 5_000, 3_000)).toBe(true);
    expect(leToca(-3_600_000, 5_000, 3_000)).toBe(true);
  });
});
