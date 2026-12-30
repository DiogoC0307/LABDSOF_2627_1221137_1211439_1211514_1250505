import { texts } from '../shared/language';

export const COVER_BALANCE = texts(
  {
    hidden: 'Cover balance hidden ·',
    show: 'Show',
    hide: 'Hide',
    title: 'My covers, last 12 months',
    counts: (given: number, received: number) => `Covers given: ${given} · received: ${received}`,
  },
  {
    hidden: 'Saldo de coberturas oculto ·',
    show: 'Mostrar',
    hide: 'Ocultar',
    title: 'As minhas coberturas, últimos 12 meses',
    counts: (given, received) => `Coberturas feitas: ${given} · recebidas: ${received}`,
  },
);
