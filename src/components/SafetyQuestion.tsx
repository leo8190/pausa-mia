import { useEffect, useRef } from 'react';
import { ARGENTINA_CRISIS_LINE } from '../lib/safetyDetector';
import type { SessionApi } from '../hooks/useSession';

/**
 * Cuando lo escrito es dudoso no se adivina: se pregunta. No corta la pausa, la respuesta
 * no se guarda ni se mide, y ante un «no sé» se abre la ayuda.
 */
export function SafetyQuestion({ sessionApi }: { sessionApi: SessionApi }) {
  const titleRef = useRef<HTMLHeadingElement>(null);

  // También si vuelve a tocar «Crear» sin contestar: la lista llega de nuevo.
  const { doubtfulTexts, isQuestionBlocking } = sessionApi;
  useEffect(() => {
    // Si frenó el paso, se muestra igual: en iPhone, tocar un botón no saca el foco del texto.
    const writing = document.activeElement?.matches('input[type="text"], textarea');
    if (writing && !isQuestionBlocking) return;
    titleRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [doubtfulTexts, isQuestionBlocking]);

  return (
    <section className="safety-question" aria-labelledby="safety-question-title">
      <p>Por algo que escribiste, preferimos preguntarte:</p>
      <h2 id="safety-question-title" ref={titleRef} tabIndex={-1}>
        ¿Estás pensando en lastimarte o en no seguir viviendo?
      </h2>
      <div className="safety-question-actions">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => sessionApi.answerSafetyQuestion('help')}
        >
          Sí, o no sé
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => sessionApi.answerSafetyQuestion('violence')}
        >
          Alguien me está lastimando
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            sessionApi.answerSafetyQuestion('no');
            document
              .querySelector<HTMLElement>('#main-content h2[tabindex]')
              ?.focus({ preventScroll: true });
          }}
        >
          No, seguir
        </button>
      </div>
      <p className="field-hint">
        No guardamos lo que contestes. También podés llamar ahora al{' '}
        <a href={`tel:${ARGENTINA_CRISIS_LINE.replace(/\D/g, '')}`}>
          {ARGENTINA_CRISIS_LINE}
        </a>
        : Argentina, gratis, las 24 horas.
      </p>
    </section>
  );
}
