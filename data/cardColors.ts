export interface CardColorTheme {
  id: string;
  name: string;
  bgColor: string;
  titleColor: string;
  textColor: string;
}

export const CARD_COLOR_PRESETS: CardColorTheme[] = [
  {
    id: 'default',
    name: 'Padrão do Culto',
    bgColor: '',
    titleColor: '',
    textColor: ''
  },
  {
    id: 'vermelho',
    name: 'Vinho / Carmesim',
    bgColor: '#FEF2F2',
    titleColor: '#991B1B',
    textColor: '#991B1B'
  },
  {
    id: 'laranja',
    name: 'Laranja Solar',
    bgColor: '#FFF7ED',
    titleColor: '#C2410C',
    textColor: '#C2410C'
  },
  {
    id: 'verde',
    name: 'Verde Floresta',
    bgColor: '#F0FDF4',
    titleColor: '#15803D',
    textColor: '#15803D'
  },
  {
    id: 'azul',
    name: 'Azul Safira',
    bgColor: '#EFF6FF',
    titleColor: '#1D4ED8',
    textColor: '#1E40AF'
  },
  {
    id: 'roxo',
    name: 'Roxo Imperial',
    bgColor: '#FAF5FF',
    titleColor: '#7E22CE',
    textColor: '#6B21A8'
  },
  {
    id: 'dourado',
    name: 'Amarelo Dourado',
    bgColor: '#FEFCE8',
    titleColor: '#A16207',
    textColor: '#854D0E'
  },
  {
    id: 'rosa',
    name: 'Rosa Floral',
    bgColor: '#FDF2F8',
    titleColor: '#BE185D',
    textColor: '#9D174D'
  }
];
