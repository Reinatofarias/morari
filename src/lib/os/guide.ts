import { BRAND } from '@/lib/os/brand';

// Guia do OS: o que aparece em cada passo e qual parte da tela fica em destaque.
// Se a parte não existir naquele momento (lista vazia, cartão sem dados), o passo
// aparece no centro da tela, só com o texto.
export type GuideTarget =
  | { card: string } // cartão cujo título começa com este texto
  | { css: string } // seletor dentro da tela
  | { nav: string }; // item do menu, pelo caminho

export type GuideStep = { path: string; target?: GuideTarget; title: string; text: string };
export type GuideChapter = { id: GuideChapterId; title: string; summary: string; steps: GuideStep[] };
export type GuideChapterId =
  | 'inicio'
  | 'hoje'
  | 'agenda'
  | 'pacientes'
  | 'conversas'
  | 'leads'
  | 'financeiro'
  | 'clinica'
  | 'inovacao'
  | 'agentes'
  | 'configuracoes'
  | 'rotina';

const AGENTE = '/configuracoes/agentes?a=secretaria';

export const GUIDE: GuideChapter[] = [
  {
    id: 'inicio',
    title: 'Primeiros passos',
    summary: 'O menu e onde fica cada coisa.',
    steps: [
      { path: '/', title: `Bem-vindo ao ${BRAND.name}`, text: 'Este guia mostra cada tela, parte por parte. Ele só explica: nada é alterado enquanto está aberto.' },
      { path: '/', target: { nav: '/' }, title: 'Hoje é o ponto de partida', text: 'O número ao lado do nome mostra quantas decisões esperam por você.' },
      { path: '/', target: { nav: '/conversas' }, title: 'Mensagens sem resposta', text: 'O número em Conversas mostra quantas pessoas esperam resposta.' },
      { path: '/', target: { nav: '/configuracoes' }, title: 'Seus ajustes', text: 'Horários, secretária, agentes de IA e integrações ficam em Configurações.' },
      { path: '/', target: { nav: '/ajuda' }, title: 'O guia fica sempre aqui', text: 'Abra Como usar quando quiser rever uma tela ou fazer o guia inteiro de novo.' },
    ],
  },
  {
    id: 'hoje',
    title: 'Hoje',
    summary: 'Sessões do dia e o que precisa de você.',
    steps: [
      { path: '/', target: { card: 'Sessões de hoje' }, title: 'Quem você atende hoje', text: 'Confirme quem falta. Depois da sessão, marque Realizada ou Falta: é isso que alimenta o financeiro.' },
      { path: '/', target: { card: 'Para você decidir' }, title: 'Leia, ajuste e aprove', text: 'As respostas chegam escritas. Você pode mudar o texto antes de clicar em Aprovar e enviar.' },
      { path: '/', target: { card: 'Esperando sua resposta' }, title: 'Quem ainda espera', text: 'As conversas sem resposta aparecem aqui. Clique no nome para responder.' },
    ],
  },
  {
    id: 'agenda',
    title: 'Agenda',
    summary: 'Marcar, bloquear e remarcar.',
    steps: [
      { path: '/agenda', target: { css: 'input[name="comando"]' }, title: 'Escreva do seu jeito', text: 'Por exemplo: “Não vou atender na próxima sexta”. Antes de valer, o OS mostra o que muda.' },
      { path: '/agenda', title: 'Bloquear não cancela ninguém', text: 'As sessões afetadas ficam como Remarcar e aparecem em Hoje, para você escolher novos horários.' },
      { path: '/agenda', target: { card: 'Marcar sessão' }, title: 'Marque uma sessão', text: 'Escolha paciente, dia e horário. Para remarcar ou cancelar, clique na sessão dentro da semana.' },
      { path: '/agenda', target: { card: 'Bloquear período' }, title: 'Bloqueie pelo formulário', text: 'Um dia, vários dias ou algumas horas. O motivo só você vê.' },
      { path: '/agenda', target: { card: 'Link público' }, title: 'Link para agendar', text: 'Quem abre este link vê só os horários livres, sem nome de ninguém.' },
    ],
  },
  {
    id: 'pacientes',
    title: 'Pacientes e prontuário',
    summary: 'Cadastro, frequência, valor e registros.',
    steps: [
      { path: '/pacientes', target: { card: 'Novo paciente' }, title: 'Cadastre um paciente', text: 'Já é um lead? Use o botão na ficha dele. Se não for, preencha o nome e o WhatsApp com DDD. Marque a autorização para poder enviar lembretes.' },
      { path: '/pacientes', target: { css: 'table tbody tr' }, title: 'Clique no nome para abrir a ficha', text: 'Nela você define frequência, valor e CPF. Sem o valor, a cobrança do mês não fecha.' },
      { path: '/pacientes', title: 'Propor horários do mês', text: 'Dentro da ficha, o OS reserva as vagas e escreve a mensagem. Você aprova o envio em Hoje.' },
      { path: '/pacientes', title: 'Prontuário protegido', text: 'Ele pede a senha de novo e fica aberto por 15 minutos. Todo acesso é registrado.' },
      { path: '/pacientes', title: 'Registro com ajuda da IA', text: 'Com o consentimento do paciente, cole a transcrição e gere um rascunho. Só entra no histórico o que você aprovar.' },
    ],
  },
  {
    id: 'conversas',
    title: 'Conversas',
    summary: 'WhatsApp e Instagram em um lugar só.',
    steps: [
      { path: '/conversas', target: { css: 'input[name="q"]' }, title: 'Ache a conversa', text: 'Busque por nome, número ou etiqueta. Logo abaixo ficam os filtros por canal e situação.' },
      { path: '/conversas', target: { css: 'aside ul' }, title: 'Aprove ou corrija', text: 'Abra a conversa: o rascunho do agente aparece dentro dela. Quando você corrige o texto, ele aprende.' },
      { path: '/conversas', title: 'Assumir e devolver', text: 'Clique em Assumir para falar você mesmo: o agente para naquela conversa. Depois, use Devolver ao agente.' },
    ],
  },
  {
    id: 'leads',
    title: 'Leads',
    summary: 'Do primeiro contato até o fechamento.',
    steps: [
      { path: '/leads', target: { css: 'nav[aria-label="Abas"]' }, title: 'Três formas de olhar', text: 'Temperatura mostra o interesse, Negócios mostra os valores e Prospecção mostra quais mensagens funcionam.' },
      { path: '/leads', target: { css: '[data-guide="quadro"]' }, title: 'Arraste os cartões', text: 'Mova cada pessoa conforme o interesse. No celular, use “Mover para” no próprio cartão.' },
      { path: '/leads', target: { css: '[data-guide="quadro"] a' }, title: 'Fechou? Transforme em paciente', text: 'Clique no nome e depois em Transformar em paciente. O OS cria a ficha com os dados do lead e passa a etapa para ganho.' },
      { path: '/leads?aba=metricas', target: { card: 'Registrar abordagem' }, title: 'Registre cada abordagem', text: 'Anote o canal e o roteiro. A tabela compara respostas e agendamentos.' },
      { path: '/leads/lista?aba=followups', target: { card: 'Atrasados' }, title: 'Retorne na hora certa', text: 'Comece pelos atrasados. Falou com a pessoa? Clique em Feito.' },
      { path: '/leads/lista', target: { css: 'nav[aria-label="Abas"]' }, title: 'Todos os contatos', text: 'Busque, filtre e exporte. Em Duplicados, junte quem aparece duas vezes.' },
    ],
  },
  {
    id: 'financeiro',
    title: 'Financeiro',
    summary: 'Aprovar, emitir e acompanhar.',
    steps: [
      { path: '/financeiro', target: { css: '[data-guide="fechamento"]' }, title: 'Resolva as pendências primeiro', text: 'Quase sempre é sessão sem marcação ou paciente sem valor. O aviso aparece nesta faixa.' },
      { path: '/financeiro', target: { css: 'section[aria-label="Cobranças por paciente"]' }, title: 'Aprove cada cobrança', text: 'Confira a quantidade de sessões e o total. Errou? Use Cancelar para corrigir.' },
      { path: '/financeiro', target: { card: 'Asaas' }, title: 'Emita no Asaas', text: 'Nada sai sem a sua confirmação. Depois de emitida, a situação do pagamento muda sozinha.' },
    ],
  },
  {
    id: 'clinica',
    title: 'Clínica e conteúdo',
    summary: 'Ferramentas e ideias de postagem.',
    steps: [
      { path: '/clinica', target: { card: 'Nova ferramenta' }, title: 'Monte sua biblioteca', text: 'Guarde exercícios, técnicas e materiais, com os temas e o modo de aplicar.' },
      { path: '/clinica?aba=conteudo', target: { card: 'Gerar ideias' }, title: 'Gere ideias de conteúdo', text: 'A IA recebe só temas gerais, nunca dados de pacientes. Revise tudo antes de publicar.' },
    ],
  },
  {
    id: 'inovacao',
    title: 'Inovação',
    summary: 'Ideias, do registro à decisão.',
    steps: [
      { path: '/inovacao', target: { card: 'Registrar ferramenta ou ideia' }, title: 'Registre a ideia', text: 'Anote custo, link e o problema que ela resolve. Depois acompanhe o parecer e a decisão.' },
    ],
  },
  {
    id: 'agentes',
    title: 'Agentes de IA',
    summary: 'Quem responde quando você está em sessão.',
    steps: [
      { path: AGENTE, target: { css: 'nav[aria-label="Abas"]' }, title: 'São quatro agentes', text: 'Secretária atende pacientes, Recepção atende números novos, Prospecção fala com leads e o Assistente fala só com você.' },
      { path: AGENTE, target: { card: 'Configurar' }, title: 'Comece no modo Assistido', text: 'O agente escreve e você aprova. Quando confiar nas respostas, passe para Automático.' },
      { path: `${AGENTE}&v=criador`, target: { card: 'Ajuste o agente conversando' }, title: 'Ajuste conversando', text: 'Peça a mudança em palavras simples. Você lê a nova versão antes de aplicar.' },
      { path: `${AGENTE}&v=teste`, target: { card: 'Testar' }, title: 'Teste sem enviar nada', text: 'Escreva como se fosse um paciente e veja o que o agente responderia.' },
      { path: `${AGENTE}&v=versoes`, target: { card: 'Histórico' }, title: 'Volte atrás quando quiser', text: 'Cada mudança fica guardada. Restaurar uma versão não apaga a atual.' },
    ],
  },
  {
    id: 'configuracoes',
    title: 'Configurações',
    summary: 'Horários, regras, celular e integrações.',
    steps: [
      { path: '/configuracoes', target: { card: 'Secretária e agenda' }, title: 'Secretária e regras', text: 'Escolha o modo da secretária, a duração das sessões e os lembretes. Seu WhatsApp pessoal também fica aqui.' },
      { path: '/configuracoes', target: { card: 'Horários de atendimento' }, title: 'Seus horários', text: 'Só dentro deles o OS oferece vagas. Deixe vazio o dia em que não atende.' },
      { path: '/configuracoes', target: { card: 'App no celular' }, title: 'Instale no celular', text: 'Siga o passo a passo do seu aparelho e ative as notificações.' },
      { path: '/configuracoes', title: 'Comandos pelo WhatsApp', text: 'Do seu número pessoal, escreva “bloqueia sexta à tarde”. Com o Assistente ligado, só vale depois que você responder SIM.' },
    ],
  },
  {
    id: 'rotina',
    title: 'A melhor rotina',
    summary: 'O que fazer por dia, semana e mês.',
    steps: [
      { path: '/', title: 'De manhã', text: 'Abra Hoje, veja as sessões, aprove as mensagens e confirme quem falta.' },
      { path: '/', title: 'Entre as sessões', text: 'Marque Realizada ou Falta e aprove o registro no prontuário.' },
      { path: '/', title: 'No fim do dia', text: 'Zere Para você decidir, responda as conversas e tranque o prontuário.' },
      { path: '/agenda', title: 'Toda semana', text: 'Remarque o que estiver pendente na Agenda e faça os follow-ups atrasados.' },
      { path: '/financeiro', title: 'No fim do mês', text: 'Resolva as pendências, aprove e emita as cobranças e proponha os horários do próximo mês.' },
    ],
  },
];

/** Capítulo que explica a tela aberta (caminho sem o prefixo /os). */
export function chapterForPath(path: string): GuideChapterId | null {
  if (path === '/' || path === '') return 'hoje';
  if (path.startsWith('/configuracoes/agentes')) return 'agentes';
  const first = path.split('/')[1];
  return GUIDE.find((c) => c.id === first)?.id ?? null;
}

export type GuidePosition = { chapter: GuideChapterId; step: number; all: boolean };

/** Próximo passo. No guia inteiro segue para o capítulo seguinte; null = acabou. */
export function nextPosition(p: GuidePosition): GuidePosition | null {
  const i = GUIDE.findIndex((c) => c.id === p.chapter);
  if (i < 0) return null;
  if (p.step + 1 < GUIDE[i].steps.length) return { ...p, step: p.step + 1 };
  const next = GUIDE[i + 1];
  return p.all && next ? { chapter: next.id, step: 0, all: true } : null;
}

/** Passo anterior; null = já está no primeiro. */
export function previousPosition(p: GuidePosition): GuidePosition | null {
  if (p.step > 0) return { ...p, step: p.step - 1 };
  const i = GUIDE.findIndex((c) => c.id === p.chapter);
  if (!p.all || i <= 0) return null;
  return { chapter: GUIDE[i - 1].id, step: GUIDE[i - 1].steps.length - 1, all: true };
}

/** A tela aberta já é a do passo? Parâmetros extras na URL não atrapalham. */
export function isOnStepPath(href: string, pathname: string, search: string): boolean {
  const [path, query = ''] = href.split('?');
  const clean = (s: string) => s.replace(/\/+$/, '') || '/';
  if (clean(path) !== clean(pathname)) return false;
  const now = new URLSearchParams(search);
  const want = new URLSearchParams(query);
  // Sem aba pedida, a tela precisa estar na aba inicial.
  if (!want.has('aba') && now.has('aba')) return false;
  if (!want.has('v') && now.has('v')) return false;
  return [...want].every(([k, v]) => now.get(k) === v);
}
