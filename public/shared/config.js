// Configuración única de la plataforma. Nombre, ciudad, moneda, comisiones,
// condiciones y límites se cambian aquí y se usan tanto en servidor como en cliente.
export const CONFIG = {
  brand: {
    name: 'Chachat',
    promise: 'Encuentra a alguien de confianza que pueda venir cuando lo necesitas',
    // El logotipo dibujado a pincel solo existe para «Chachat». Si cambias el nombre,
    // se genera un logotipo tipográfico con el nuevo texto.
    issuer: 'Chachat Demo (emisor ficticio) · NIF de prueba B00000000',
    supportEmail: 'soporte@ejemplo.test',
  },
  legal: { version: '2026-12-borrador', status: 'Borrador pendiente de revisión jurídica' },
  locale: 'es-ES',
  city: 'Madrid',
  timezone: 'Europe/Madrid',
  currency: 'EUR',
  weekStartsOn: 1, // lunes
  money: {
    commissionPct: 0, // comisión sobre el importe del profesional
    clientFeeCents: 0, // gastos de gestión por visita para el cliente
    rounding: 'Cada concepto se redondea al céntimo más próximo, por visita.',
  },
  booking: {
    stepMin: 30,
    minDurationMin: 60,
    maxDurationMin: 480,
    maxWeeks: 12,
    renewBlockWeeks: 4,
    requestExpiryHours: 24,
    authorizeBeforeHours: 24,
    closeReviewHours: 48,
    extensionExpiryMin: 15,
    payoutHoldHours: 48,
    flexOptions: [30, 60],
    radiusOptions: [1, 3, 5, 10],
    defaultRadiusKm: 3,
    compareMax: 3,
  },
  cancellation: {
    freeUntilHours: 24,
    lateFeePct: 50,
    text: 'Cancelación gratuita hasta 24 h antes. Después se cobra el 50 % de la visita.',
  },
  payments: {
    provider: 'Proveedor simulado',
    realCharges: false,
    directToPro: false, // «Pago directo al profesional»: modalidad futura, desactivada
  },
  demo: {
    enabled: true,
    label: 'Cuentas de ejemplo',
    code: '123456',
  },
  // Festivos de referencia (se marcan en calendarios; no se excluyen automáticamente).
  holidays: ['2026-12-08', '2026-12-25', '2027-01-01', '2027-01-06', '2027-03-19', '2027-04-01', '2027-04-02', '2027-05-01', '2027-05-02', '2027-05-15'],
};
