import { ChurchEvent, ServiceType } from '../types';

// Regras canônicas da Igreja Batista em São José do Divino - PI
// QUARTAS-FEIRAS (Culto Central): Amparo, Jovana, Francisca Alves, Antonia Maria, Maria José, Diomar, Jesus, Ryan.
// (Amparo, Jovana, Francisca Alves e Antonia Maria dirigem nas quartas e NÃO devem ser escaladas para domingo)
const WEDNESDAY_LEADERS = [
  'Amparo', 'Jovana', 'Francisca Alves', 'Antonia Maria',
  'Maria José', 'Diomar', 'Jesus', 'Ryan'
];

// DOMINGOS (Culto de Adoração): Teresa, Raquel, Maria José, Jesus, Nayana, Diomar, Ataniel, Ryan, Fco. Antonio, Filho.
// (Raquel, Teresa, Ataniel, Fco. Antonio e Filho dirigem preferencialmente aos domingos)
const SUNDAY_LEADERS = [
  'Teresa', 'Raquel', 'Maria José', 'Jesus', 'Nayana',
  'Diomar', 'Ataniel', 'Ryan', 'Fco. Antonio', 'Filho'
];

const PREACHER_DEFAULT = 'Pr. Lourival';

/**
 * Retorna o próximo mês a partir de uma data ou mês base no formato 'AAAA-MM'.
 */
export function getNextMonthStr(baseDateOrStr: Date | string): string {
  let date: Date;
  if (typeof baseDateOrStr === 'string') {
    const [y, m] = baseDateOrStr.split('-').map(Number);
    date = new Date(y, m - 1, 1);
  } else {
    date = new Date(baseDateOrStr.getFullYear(), baseDateOrStr.getMonth(), 1);
  }
  const next = new Date(date.getFullYear(), date.getMonth() + 1, 1);
  const nextY = next.getFullYear();
  const nextM = String(next.getMonth() + 1).padStart(2, '0');
  return `${nextY}-${nextM}`;
}

/**
 * Encontra a última data ou mês registrado nos eventos para sempre gerar o mês consecutivo.
 */
export function findLatestScheduledMonth(events: ChurchEvent[], fallbackMonth: Date): string {
  if (!events.length) {
    const y = fallbackMonth.getFullYear();
    const m = String(fallbackMonth.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
  }
  const sorted = [...events].sort((a, b) => b.date.localeCompare(a.date));
  const latestDate = sorted[0].date;
  return latestDate.slice(0, 7);
}

/**
 * Gera localmente, em milissegundos e sem IA/Internet, a escala completa para o mês alvo,
 * respeitando o histórico anterior, equilíbrio de participações e revezamento sem repetições consecutivas.
 */
export function generateMonthSchedule(
  targetMonthStr: string,
  existingEvents: ChurchEvent[],
  availablePeople?: string[]
): ChurchEvent[] {
  const [yearNum, monthNum] = targetMonthStr.split('-').map(Number);
  const daysInMonth = new Date(yearNum, monthNum, 0).getDate();

  // Histórico anterior para priorizar voluntários menos escalados recentemente
  const pastEvents = existingEvents
    .filter(e => e.date < `${targetMonthStr}-01` && e.leader)
    .sort((a, b) => a.date.localeCompare(b.date));

  // Contagem de participações históricas recentes
  const recentLeaders = pastEvents.slice(-40);
  const participationCount: Record<string, number> = {};
  for (const ev of recentLeaders) {
    if (ev.leader) {
      participationCount[ev.leader] = (participationCount[ev.leader] || 0) + 1;
    }
  }

  // Lista de pessoas ativas
  const validWedLeaders = (availablePeople && availablePeople.length > 0)
    ? WEDNESDAY_LEADERS.filter(p => availablePeople.includes(p))
    : WEDNESDAY_LEADERS;

  const validSunLeaders = (availablePeople && availablePeople.length > 0)
    ? SUNDAY_LEADERS.filter(p => availablePeople.includes(p))
    : SUNDAY_LEADERS;

  // Rastreamento durante o mês gerado para não repetir dirigente consecutivamente
  let lastAssignedLeader = pastEvents.length > 0 ? pastEvents[pastEvents.length - 1].leader : '';
  const monthAssignedCount: Record<string, number> = {};

  const generatedEvents: ChurchEvent[] = [];

  for (let d = 1; d <= daysInMonth; d++) {
    const dt = new Date(yearNum, monthNum - 1, d);
    const dow = dt.getDay(); // 0 Dom, 3 Qua, 5 Sex
    const dateStr = `${targetMonthStr}-${String(d).padStart(2, '0')}`;

    if (dow === 0) {
      // Culto de Adoração (Domingo)
      const candidates = (validSunLeaders.length ? validSunLeaders : SUNDAY_LEADERS).filter(
        p => p !== lastAssignedLeader
      );

      // Ordena por menor quantidade no mês atual, depois menor no histórico recente
      candidates.sort((a, b) => {
        const countMonthA = monthAssignedCount[a] || 0;
        const countMonthB = monthAssignedCount[b] || 0;
        if (countMonthA !== countMonthB) return countMonthA - countMonthB;

        const countHistA = participationCount[a] || 0;
        const countHistB = participationCount[b] || 0;
        return countHistA - countHistB;
      });

      const chosenLeader = candidates[0] || (validSunLeaders[0] || 'Maria José');
      lastAssignedLeader = chosenLeader;
      monthAssignedCount[chosenLeader] = (monthAssignedCount[chosenLeader] || 0) + 1;

      generatedEvents.push({
        id: `scale-${dateStr}-adoracao`,
        date: dateStr,
        type: ServiceType.ADORACAO,
        leader: chosenLeader,
        preacher: PREACHER_DEFAULT,
        notes: ''
      });
    } else if (dow === 3) {
      // Culto Central (Quarta-feira)
      const candidates = (validWedLeaders.length ? validWedLeaders : WEDNESDAY_LEADERS).filter(
        p => p !== lastAssignedLeader
      );

      candidates.sort((a, b) => {
        const countMonthA = monthAssignedCount[a] || 0;
        const countMonthB = monthAssignedCount[b] || 0;
        if (countMonthA !== countMonthB) return countMonthA - countMonthB;

        const countHistA = participationCount[a] || 0;
        const countHistB = participationCount[b] || 0;
        return countHistA - countHistB;
      });

      const chosenLeader = candidates[0] || (validWedLeaders[0] || 'Jovana');
      lastAssignedLeader = chosenLeader;
      monthAssignedCount[chosenLeader] = (monthAssignedCount[chosenLeader] || 0) + 1;

      generatedEvents.push({
        id: `scale-${dateStr}-central`,
        date: dateStr,
        type: ServiceType.CENTRAL,
        leader: chosenLeader,
        preacher: PREACHER_DEFAULT,
        notes: ''
      });
    } else if (dow === 5) {
      // Culto Domiciliar / Pequenos Grupos (Sexta-feira)
      generatedEvents.push({
        id: `scale-${dateStr}-domiciliar`,
        date: dateStr,
        type: ServiceType.DOMICILIAR,
        leader: '',
        preacher: '',
        notes: 'PGMs'
      });
    }
  }

  return generatedEvents;
}
