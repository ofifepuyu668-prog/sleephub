import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../store/useApp';
import { useAssistantContext } from '../lib/hooks';
import { adviceCards, DISCLAIMER, QUICK_PROMPTS, reply } from '../assistant/assistant';
import { Disclaimer, PageHeader } from '../components/ui';
import { IconPhone, IconSend } from '../components/Icons';
import { fmtTime } from '../lib/format';

const WELCOME =
  'Здравствуйте! Я помощник SleepHub и работаю без интернета. Расскажу о вашем сне, пульсе, давлении и воздухе в комнате и подскажу общие советы. Диагнозы не ставлю и лекарства не назначаю.';

export default function Assistant() {
  const chat = useApp((s) => s.chat);
  const addChat = useApp((s) => s.addChat);
  const set = useApp((s) => s.set);
  const ctx = useAssistantContext();
  const [text, setText] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const cards = useMemo(() => adviceCards(ctx), [ctx]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [chat.length]);

  const ask = (q: string) => {
    const query = q.trim();
    if (!query) return;
    addChat({ role: 'user', text: query });
    const r = reply(query, ctx);
    const tm = useApp.getState().telemetry;
    addChat({
      role: 'assistant',
      text: r.text,
      urgent: r.urgent,
      doctor: r.doctor,
      snapshot: {
        hr: tm?.hr_est ?? null,
        rr: tm?.rr_est ?? null,
        pm25: tm?.air.pm25 ?? null,
        co2: tm?.air.co2 ?? null,
        level: ctx.health.level,
      },
    });
    setText('');
  };

  return (
    <div className="page">
      <PageHeader
        title="Помощник"
        sub="Локальные правила, без интернета"
        actions={
          chat.length > 0 && (
            <button className="btn sm ghost" onClick={() => confirm('Очистить историю чата?') && set({ chat: [] })}>
              Очистить
            </button>
          )
        }
      />

      <div className="advice" aria-label="Советы по текущему состоянию">
        {cards.map((c) => (
          <div key={c.id} className={`card ${c.tone}`}>
            <div style={{ fontWeight: 600, marginBottom: 4 }}>{c.title}</div>
            <div className="small muted">{c.text}</div>
            {c.id === 'health' && (
              <Link to="/report" className="small" style={{ color: 'var(--accent)', display: 'inline-block', marginTop: 6 }}>
                Отчёт для врача
              </Link>
            )}
          </div>
        ))}
      </div>

      <div className="chat" aria-live="polite">
        <div className="bubble assistant">
          {WELCOME}
          <div className="bubble-foot">{DISCLAIMER}</div>
        </div>
        {chat.map((m) =>
          m.role === 'user' ? (
            <div key={m.id} className="bubble user">
              {m.text}
            </div>
          ) : (
            <div key={m.id} className={`bubble assistant ${m.urgent ? 'urgent' : ''}`}>
              {m.text}
              {m.urgent && (
                <div className="row" style={{ marginTop: 8, gap: 8 }}>
                  <a className="btn sm call" href="tel:103">
                    <IconPhone size={16} /> 103
                  </a>
                  <a className="btn sm call" href="tel:112">
                    <IconPhone size={16} /> 112
                  </a>
                </div>
              )}
              {m.doctor && !m.urgent && (
                <div style={{ marginTop: 8 }}>
                  <Link to="/report" className="btn sm">
                    Отчёт для врача
                  </Link>
                </div>
              )}
              <div className="bubble-foot">
                {DISCLAIMER} · {fmtTime(m.ts)}
              </div>
            </div>
          ),
        )}
        <div ref={endRef} />
      </div>

      <div className="chat-input">
        <div className="prompts" role="group" aria-label="Подсказки">
          {QUICK_PROMPTS.map((p) => (
            <button key={p} className="chip" onClick={() => ask(p)}>
              {p}
            </button>
          ))}
        </div>
        <form
          className="row"
          style={{ gap: 8 }}
          onSubmit={(e) => {
            e.preventDefault();
            ask(text);
          }}
        >
          <input className="input grow" value={text} onChange={(e) => setText(e.target.value)} placeholder="Спросите про сон, пульс, воздух…" aria-label="Сообщение помощнику" maxLength={300} />
          <button className="btn primary" type="submit" aria-label="Отправить" disabled={!text.trim()}>
            <IconSend size={20} />
          </button>
        </form>
      </div>
      <Disclaimer />
    </div>
  );
}
