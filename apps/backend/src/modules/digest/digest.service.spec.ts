import { DigestService } from './digest.service';

const at = (isoNy: string) => new Date(`${isoNy}-05:00`); // hora de Nueva York en invierno (EST)

describe('DigestService', () => {
  const svc = new DigestService({} as any, {} as any);

  it('sesión esperada a las 07:00 ET: el último día hábil antes de hoy', () => {
    expect(svc.expectedSession(at('2026-12-03T07:00:00'))).toBe('2026-12-02'); // jueves → miércoles
    expect(svc.expectedSession(at('2026-12-05T07:00:00'))).toBe('2026-12-04'); // sábado → viernes
    expect(svc.expectedSession(at('2026-11-27T07:00:00'))).toBe('2026-11-25'); // viernes tras Acción de Gracias → miércoles
    expect(svc.expectedSession(at('2027-01-19T07:00:00'))).toBe('2027-01-15'); // martes tras MLK → viernes
  });

  it('sin correo configurado no consulta nada', async () => {
    const r = await svc.run({ mailer: null });
    expect(r.status).toBe('no_mailer');
  });

  it('con precios atrasados no envía (salvo force)', async () => {
    const s = new DigestService({} as any, {} as any);
    const sent: string[] = [];
    (s as any).buildData = async () => ({ date: '2026-11-30' });
    (s as any).expectedSession = () => '2026-12-02';
    (s as any).recipients = async () => [];
    const mailer = { from: 'x', send: async (m: any) => { sent.push(m.to); } };
    expect((await s.run({ mailer })).status).toBe('stale');
    expect((await s.run({ mailer, force: true })).status).toBe('no_recipients');
    expect(sent).toEqual([]);
  });
});
