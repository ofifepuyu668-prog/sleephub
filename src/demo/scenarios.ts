// Сценарии демо-панели. Меняют «физический мир» эмулятора и историю ночей/измерений.
import { emulator } from '../bed';
import { generateNight, generateWeek, type NightProfile } from '../emulator/nightGenerator';
import { useApp, type ScenarioId } from '../store/useApp';

export const SCENARIOS: { id: ScenarioId; title: string; text: string }[] = [
  { id: 'normal', title: 'Всё в норме', text: 'Неделя спокойных ночей, чистый воздух, демо-измерения удалены' },
  { id: 'highHr', title: 'Высокий пульс 3 ночи подряд', text: 'Пульс во сне 105-115 уд/мин три последние ночи' },
  { id: 'lowRr', title: 'Низкое дыхание', text: 'Прошлой ночью дыхание около 8 в минуту' },
  { id: 'badAir', title: 'Плохой воздух', text: 'PM2.5 около 60, CO2 около 1400 - очистители в авто включатся сами' },
  { id: 'critBp', title: 'Критическое давление', text: 'Два измерения 185/122 подряд с жалобой «головная боль»' },
];

const rand = Math.random;

function today() {
  return new Date();
}

function profileFor(id: ScenarioId): NightProfile {
  return id === 'highHr' ? 'highHr' : id === 'lowRr' ? 'lowRr' : 'normal';
}

export function applyScenario(id: ScenarioId) {
  const s = useApp.getState();
  switch (id) {
    case 'normal':
      emulator.world.setScenario('normal');
      s.replaceSessions(generateWeek(today(), rand));
      s.set({ measurements: s.measurements.filter((m) => !m.demo), emergencyDismissed: '' });
      break;
    case 'highHr':
      emulator.world.setScenario('highHr');
      emulator.world.setPresence(true);
      s.replaceSessions(generateWeek(today(), rand, ['normal', 'normal', 'normal', 'normal', 'highHr', 'highHr', 'highHr']));
      break;
    case 'lowRr':
      emulator.world.setScenario('lowRr');
      emulator.world.setPresence(true);
      s.replaceSessions(generateWeek(today(), rand, ['normal', 'normal', 'normal', 'normal', 'normal', 'normal', 'lowRr']));
      break;
    case 'badAir':
      emulator.world.setScenario('badAir');
      break;
    case 'critBp': {
      const now = Date.now();
      for (const ts of [now - 10 * 60000, now]) {
        s.addMeasurement({ ts, sys: 185, dia: 122, pulse: 96, symptoms: ['headache'], note: 'Сильная головная боль', demo: true });
      }
      s.set({ emergencyDismissed: '' });
      break;
    }
  }
  useApp.getState().set({ scenario: id });
}

/** Ночь, закончившаяся сегодня утром (заменяет существующую за ту же дату). */
export function generateLastNight() {
  const s = useApp.getState();
  s.upsertSessions([generateNight(today(), profileFor(s.scenario), rand)]);
}

export function generateLastWeek() {
  const s = useApp.getState();
  const p = profileFor(s.scenario);
  s.replaceSessions(generateWeek(today(), rand, Array(7).fill(p)));
}

/** Первый запуск: неделя нормальных ночей, чтобы приложение не было пустым. */
export function ensureInitialData() {
  const s = useApp.getState();
  if (s.initialized) return;
  s.replaceSessions(generateWeek(today(), rand));
  s.set({ initialized: true });
}
