import { useEffect, useState } from 'react';
import { useApp } from '../store/useApp';
import { PageHeader, Toggle } from '../components/ui';
import { applyScenario, generateLastNight, generateLastWeek, SCENARIOS } from '../demo/scenarios';
import { emulator, FAST_TIME_SCALE } from '../bed';

export default function Demo() {
  const scenario = useApp((s) => s.scenario);
  const fastTime = useApp((s) => s.fastTime);
  const forceNight = useApp((s) => s.forceNight);
  const set = useApp((s) => s.set);
  const showToast = useApp((s) => s.showToast);
  const resetAll = useApp((s) => s.resetAll);
  const telemetry = useApp((s) => s.telemetry);
  const firmware = useApp((s) => s.firmware);
  const [presence, setPresence] = useState(emulator.world.getPresence());

  useEffect(() => {
    if (telemetry) setPresence(telemetry.presence);
  }, [telemetry]);

  return (
    <div className="page">
      <PageHeader title="Демо-панель" sub="Для защиты проекта: имитация кровати и ситуаций" back />

      <section className="card stack-sm">
        <h2 className="card-title" style={{ margin: 0 }}>
          Сценарии
        </h2>
        {SCENARIOS.map((s) => (
          <button
            key={s.id}
            className="chip"
            aria-pressed={scenario === s.id}
            style={{ justifyContent: 'flex-start', textAlign: 'left', padding: '8px 12px', minHeight: 56, flexDirection: 'column', alignItems: 'flex-start', gap: 2 }}
            onClick={() => {
              applyScenario(s.id);
              showToast(`Сценарий: ${s.title}`, 'info');
            }}
          >
            <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{s.title}</span>
            <span className="xs">{s.text}</span>
          </button>
        ))}
      </section>

      <section className="card stack-sm">
        <h2 className="card-title" style={{ margin: 0 }}>
          Данные
        </h2>
        <div className="grid2">
          <button
            className="btn"
            onClick={() => {
              generateLastNight();
              showToast('Ночь сгенерирована', 'ok');
            }}
          >
            Сгенерировать ночь
          </button>
          <button
            className="btn"
            onClick={() => {
              generateLastWeek();
              showToast('Неделя сгенерирована', 'ok');
            }}
          >
            Сгенерировать неделю
          </button>
        </div>
        <div className="xs muted">Ночь - на сегодняшнее утро (заменяет такую же). Профиль ночей берётся из текущего сценария.</div>
      </section>

      <section className="card">
        <h2 className="card-title">Кровать и время</h2>
        <Toggle
          label="Человек в кровати"
          hint="Пульс и дыхание приходят только когда кто-то лежит (ёмкостные датчики)"
          checked={presence}
          onChange={(v) => {
            emulator.world.setPresence(v);
            setPresence(v);
          }}
        />
        <Toggle
          label="Ускорить время"
          hint={`Время эмулятора идёт в ${FAST_TIME_SCALE} раз быстрее: 8 часов записи сна - за 4 минуты`}
          checked={fastTime}
          onChange={(v) => {
            set({ fastTime: v });
            emulator.world.setTimeScale(v ? FAST_TIME_SCALE : 1);
          }}
        />
        <Toggle label="Имитировать ночь" hint="Включает ночные ограничения яркости и громкости днём" checked={forceNight} onChange={(v) => set({ forceNight: v })} />
        <div className="xs muted" style={{ marginTop: 8 }}>
          Прошивка: {firmware ?? '-'} · телеметрия раз в 3 с
        </div>
      </section>

      <section className="card stack-sm">
        <h2 className="card-title" style={{ margin: 0 }}>
          Сброс
        </h2>
        <button
          className="btn danger"
          onClick={() => {
            if (confirm('Удалить все данные: ночи, измерения, чат и настройки? Это нельзя отменить.')) {
              resetAll();
              emulator.world.setScenario('normal');
              emulator.world.setTimeScale(1);
              showToast('Все данные удалены', 'info');
            }
          }}
        >
          Сбросить все данные
        </button>
      </section>
    </div>
  );
}
