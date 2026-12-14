// Leitura determinística de mensagens em português. Nada aqui grava dados:
// o resultado só sugere a ação, e o servidor valida tudo antes de executar.
import { addDaysToKey, weekdayOfKey } from './time';

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// ---------------------------------------------------------------------------
// Mensagens de pacientes e leads
// ---------------------------------------------------------------------------

export type PatientIntent =
  | { kind: 'crise' }
  | { kind: 'cancelar' }
  | { kind: 'remarcar' }
  | { kind: 'escolha'; option: number }
  | { kind: 'confirmar' }
  | { kind: 'negar' }
  | { kind: 'desconhecido' };

const CRISIS = [
  'me matar',
  'suicid',
  'tirar minha vida',
  'tirar a minha vida',
  'quero morrer',
  'acabar com tudo',
  'acabar com a minha vida',
  'me machucar',
  'nao aguento mais viver',
  'sem vontade de viver',
  'me cortar',
];

const CANCEL = /\b(cancela|cancelar|cancele|cancelem|desmarca|desmarcar|desmarque)\b/;
const RESCHEDULE =
  /\b(remarca|remarcar|remarque|reagenda|reagendar|mudar|muda|trocar|troca|adiar|adia|outro horario|outro dia|outra data|nao vou poder|nao consigo|nao vou conseguir|nao posso|imprevisto)\b/;
const CONFIRM =
  /^(sim|s|ok|okay|confirmo|confirmado|confirmada|pode ser|pode|combinado|fechado|beleza|blz|perfeito|certo|ta bom|esta otimo|otimo|claro|com certeza|estarei la|vou sim|positivo|isso|👍)([ !.,]|$)/;
const DENY = /^(nao|n|nenhum|nenhuma|negativo)([ !.,]|$)/;
const CHOICE = /^(?:opcao|opção|op|numero|n)?\s*([1-9])\s*[.!)]?$/;
const ORDINAL: Record<string, number> = { primeira: 1, primeiro: 1, segunda: 2, segundo: 2, terceira: 3, terceiro: 3 };

export function classifyPatientMessage(text: string): PatientIntent {
  const t = normalize(text);
  if (!t) return { kind: 'desconhecido' };
  if (CRISIS.some((k) => t.includes(k))) return { kind: 'crise' };
  if (CANCEL.test(t)) return { kind: 'cancelar' };
  if (RESCHEDULE.test(t)) return { kind: 'remarcar' };
  const choice = CHOICE.exec(t);
  if (choice) return { kind: 'escolha', option: Number(choice[1]) };
  const ordinal = /^(?:a |o )?(primeira|primeiro|segunda|segundo|terceira|terceiro)(?: opcao| op| horario)?[ !.]*$/.exec(t);
  if (ordinal) return { kind: 'escolha', option: ORDINAL[ordinal[1]] };
  if (CONFIRM.test(t)) return { kind: 'confirmar' };
  if (DENY.test(t)) return { kind: 'negar' };
  return { kind: 'desconhecido' };
}

// ---------------------------------------------------------------------------
// Comandos do Matheus ("bloqueia sexta das 14h às 16h")
// ---------------------------------------------------------------------------

export type BlockCommand = {
  kind: 'bloquear';
  fromKey: string;
  toKey: string;          // inclusivo
  startTime: string | null; // HH:MM; null = dia inteiro
  endTime: string | null;
  reason: string | null;
  /** Só a hora de início foi dita ("às 10h"): o fim foi suposto como 1 hora depois. */
  assumedEnd?: boolean;
};

export type CommandResult =
  | { ok: true; command: BlockCommand }
  | { ok: false; question: string }
  | { ok: false; notCommand: true };

const WEEKDAYS: Record<string, number> = {
  domingo: 0,
  segunda: 1,
  'segunda-feira': 1,
  terca: 2,
  'terca-feira': 2,
  quarta: 3,
  'quarta-feira': 3,
  quinta: 4,
  'quinta-feira': 4,
  sexta: 5,
  'sexta-feira': 5,
  sabado: 6,
};

function pad(n: number) {
  return String(n).padStart(2, '0');
}

/** Converte uma referência de dia em AAAA-MM-DD, a partir de hoje (no fuso do consultório). */
function resolveDay(token: string, todayKey: string): string | null {
  const t = token.trim();
  if (t === 'hoje') return todayKey;
  if (t === 'amanha') return addDaysToKey(todayKey, 1);
  if (t === 'depois de amanha') return addDaysToKey(todayKey, 2);
  const wdName = t.replace(/^(na |no |nesta |neste |essa |esse |proxima |proximo )/, '').replace('-feira', '');
  if (wdName in WEEKDAYS) {
    const target = WEEKDAYS[wdName];
    const today = weekdayOfKey(todayKey);
    let delta = (target - today + 7) % 7;
    if (delta === 0 && /^(proxima|proximo) /.test(t)) delta = 7;
    return addDaysToKey(todayKey, delta);
  }
  const dm = /^(?:dia )?(\d{1,2})(?:\/(\d{1,2})(?:\/(\d{2,4}))?)?$/.exec(t);
  if (dm) {
    const day = Number(dm[1]);
    const [ty, tm] = todayKey.split('-').map(Number);
    let month = dm[2] ? Number(dm[2]) : tm;
    let year = dm[3] ? Number(dm[3].length === 2 ? `20${dm[3]}` : dm[3]) : ty;
    if (day < 1 || day > 31 || month < 1 || month > 12) return null;
    let key = `${year}-${pad(month)}-${pad(day)}`;
    // "dia 3" quando hoje é dia 20: é o mês que vem
    if (!dm[2] && key < todayKey) {
      month = month === 12 ? 1 : month + 1;
      if (month === 1) year += 1;
      key = `${year}-${pad(month)}-${pad(day)}`;
    } else if (dm[2] && !dm[3] && key < todayKey) {
      key = `${year + 1}-${pad(month)}-${pad(day)}`;
    }
    return key;
  }
  return null;
}

function parseTime(token: string): string | null {
  const m = /^(\d{1,2})(?:(?:h|:)(\d{2})?)?(?:h)?$/.exec(token.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  if (h > 24 || min > 59) return null;
  return `${pad(h === 24 ? 23 : h)}:${pad(h === 24 ? 59 : min)}`;
}

const DAY_TOKEN =
  '(?:hoje|amanha|depois de amanha|(?:na |no |nesta |neste |essa |esse |proxima |proximo )?(?:domingo|segunda|terca|quarta|quinta|sexta|sabado)(?:-feira)?|(?:dia )?\\d{1,2}(?:\\/\\d{1,2}(?:\\/\\d{2,4})?)?)';
const TIME_TOKEN = '\\d{1,2}(?:(?:h|:)\\d{0,2})?h?';
// Horário com marca explícita (h ou :), para não confundir com dia do mês
const TIME_MARKED = '\\d{1,2}(?:h\\d{0,2}|:\\d{2}h?)';

export function parseMatheusCommand(text: string, todayKey: string): CommandResult {
  // Pontuação solta atrapalha a leitura ("16h." ou "sexta,"); ":" e "/" ficam (14:30, 20/12)
  const t = normalize(text).replace(/[.!?;,]+(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim();
  let reason: string | null = null;
  let rest: string;
  const verb = /^(?:secretaria[,:]?\s*)?(bloqueia|bloquear|bloqueie|trava|travar|trave|fecha|fechar|feche)\b\s*(?:a |minha )?(?:agenda\s*)?/.exec(t);
  // Frases de ausência também bloqueiam: "tenho compromisso médico quinta às 10h", "não vou atender sexta"
  const appointment = /^(?:eu )?(?:tenho|terei|vou ter)\s+(?:um |uma )?(compromisso|consulta|reuniao|viagem|evento)(?:\s+(medico|medica|pessoal|particular|de familia|familiar))?\b\s*/.exec(t);
  const absence = /^(?:eu )?(?:nao vou atender|nao vou trabalhar|nao atendo|nao vou estar disponivel|vou estar fora|estarei fora|estarei ausente|vou estar ausente)\b\s*/.exec(t);
  if (verb) {
    rest = t.slice(verb[0].length);
  } else if (appointment) {
    rest = t.slice(appointment[0].length);
    reason = [appointment[1], appointment[2]].filter(Boolean).join(' ');
  } else if (absence) {
    rest = t.slice(absence[0].length);
  } else {
    return { ok: false, notCommand: true };
  }

  // Motivo opcional depois de "porque", "pra", "para", "motivo:
  const reasonMatch = /(?:^|\s)(?:porque|pois|motivo:?|pra|para)\s(.+)$/.exec(rest);
  if (reasonMatch) {
    reason = reasonMatch[1].trim();
    rest = rest.slice(0, reasonMatch.index);
  }

  // Faixa de horário primeiro, para "das 14 às 16" não ser lido como dia 14.
  // Aceita "das 14h às 16h", "de 9 até 12" e "14:30-16h".
  let startTime: string | null = null;
  let endTime: string | null = null;
  let assumedEnd = false;
  const withPrefix = new RegExp(`(?:das|de|a partir das)\\s+(${TIME_TOKEN})\\s*(?:as|ate|-)\\s*(?:as\\s+)?(${TIME_TOKEN})(?=\\s|$)`).exec(rest);
  const marked = new RegExp(`(${TIME_MARKED})\\s*(?:as|ate|-)\\s*(?:as\\s+)?(${TIME_MARKED})(?=\\s|$)`).exec(rest);
  const times = withPrefix ?? marked;
  if (times) {
    startTime = parseTime(times[1]);
    endTime = parseTime(times[2]);
    if (!startTime || !endTime) {
      return { ok: false, question: 'Não entendi o horário. Ex.: "das 14h às 16h".' };
    }
    rest = rest.replace(times[0], ' ');
  } else if (/\bmanha\b/.test(rest)) {
    startTime = '00:00';
    endTime = '12:00';
  } else if (/\btarde\b/.test(rest)) {
    startTime = '12:00';
    endTime = '18:00';
  } else if (/\bnoite\b/.test(rest)) {
    startTime = '18:00';
    endTime = '23:59';
  } else {
    const lone = new RegExp(`(?:a partir das|depois das|das)\\s+(${TIME_TOKEN})(?=\\s|$)`).exec(rest);
    // "às 10h": um compromisso pontual. Bloqueia 1 hora e avisa que o fim foi suposto.
    const at = new RegExp(`(?:^|\\s)(?:as|a)\\s+(${TIME_TOKEN})(?=\\s|$)`).exec(rest);
    if (lone) {
      startTime = parseTime(lone[1]);
      endTime = '23:59';
      rest = rest.replace(lone[0], ' ');
    } else if (at) {
      startTime = parseTime(at[1]);
      if (!startTime) return { ok: false, question: 'Não entendi o horário. Ex.: "das 14h às 16h".' };
      const [h, m] = startTime.split(':').map(Number);
      endTime = h >= 23 ? '23:59' : `${pad(h + 1)}:${pad(m)}`;
      assumedEnd = true;
      rest = rest.replace(at[0], ' ');
    }
  }

  // Intervalo de dias: "de 20/12 a 27/12", "do dia 20 ao dia 27", "de segunda a quarta"
  let fromKey: string | null = null;
  let toKey: string | null = null;
  const range = new RegExp(`(?:de |do )?(${DAY_TOKEN})\\s+(?:a|ao|ate)\\s+(?:o |a )?(${DAY_TOKEN})(?=\\s|$)`).exec(rest);
  if (range) {
    fromKey = resolveDay(range[1], todayKey);
    toKey = resolveDay(range[2], todayKey);
  } else {
    const single = new RegExp(`(?:^|\\s)(${DAY_TOKEN})(?=\\s|$)`).exec(rest);
    if (single) {
      fromKey = resolveDay(single[1], todayKey);
      toKey = fromKey;
    }
  }

  if (!fromKey || !toKey) {
    return { ok: false, question: 'Qual dia você quer bloquear? Ex.: "bloqueia sexta das 14h às 16h".' };
  }
  if (toKey < fromKey) {
    return { ok: false, question: 'A data final ficou antes da inicial. Pode repetir o período?' };
  }
  if ((startTime && !endTime) || (!startTime && endTime) || (startTime && endTime && endTime <= startTime)) {
    return { ok: false, question: 'Não entendi o horário. Ex.: "das 14h às 16h".' };
  }
  return { ok: true, command: { kind: 'bloquear', fromKey, toKey, startTime, endTime, reason, ...(assumedEnd ? { assumedEnd } : {}) } };
}
