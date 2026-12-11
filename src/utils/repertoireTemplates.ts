import { RepertoireSongItem } from '../types';

export interface TemplateDefinition {
  id: 'quinta' | 'domingo' | 'personalizado';
  name: string;
  description: string;
  songSlots: string[]; // labels for slots e.g. ["1ª Música (Abertura/Júbilo)", "2ª Música (Celebração)", "3ª Música (Adoração)"]
  hasOffering: boolean;
  hasPostSermon: boolean;
}

export const REPERTOIRE_TEMPLATES: Record<string, TemplateDefinition> = {
  quinta: {
    id: 'quinta',
    name: 'Quintas-feiras',
    description: '1ª música, 2ª música, 3ª música, Oferta e Pós-palavra',
    songSlots: [
      '1ª Música (Abertura / Louvor)',
      '2ª Música (Celebração)',
      '3ª Música (Adoração)'
    ],
    hasOffering: true,
    hasPostSermon: true,
  },
  domingo: {
    id: 'domingo',
    name: 'Domingos',
    description: '1ª música, 2ª música, 3ª música, 4ª música, Oferta e Pós-palavra',
    songSlots: [
      '1ª Música (Abertura / Chamado)',
      '2ª Música (Júbilo / Celebração)',
      '3ª Música (Reflexão / Transição)',
      '4ª Música (Adoração Íntima)'
    ],
    hasOffering: true,
    hasPostSermon: true,
  },
  personalizado: {
    id: 'personalizado',
    name: 'Personalizado / Vigílias / Eventos Especiais',
    description: 'Quantidade flexível de músicas com oferta e pós-palavra opcionais',
    songSlots: [
      '1ª Música',
      '2ª Música',
      '3ª Música'
    ],
    hasOffering: true,
    hasPostSermon: true,
  }
};

export function createInitialSlots(templateKey: 'quinta' | 'domingo' | 'personalizado'): RepertoireSongItem[] {
  const tpl = REPERTOIRE_TEMPLATES[templateKey] || REPERTOIRE_TEMPLATES.quinta;
  return tpl.songSlots.map((slotName, idx) => ({
    position: idx + 1,
    title: '',
    key: '',
    notes: slotName,
  }));
}
