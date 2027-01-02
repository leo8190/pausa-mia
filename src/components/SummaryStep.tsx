import { useState } from 'react';
import type { SessionApi } from '../hooks/useSession';
import { PackCard } from './PackCard';
import { PhraseSummary } from './PhraseSummary';
import { SummaryList } from './SummaryList';
import { DeleteSessionButton, StepLayout } from './StepLayout';
import { GenerationFeedback } from './GenerationFeedback';

export function SummaryStep({ sessionApi }: { sessionApi: SessionApi }) {
  return sessionApi.session.phraseBefore ? (
    <PhraseSummary sessionApi={sessionApi} />
  ) : (
    <FullSummary sessionApi={sessionApi} />
  );
}

function FullSummary({ sessionApi }: { sessionApi: SessionApi }) {
  const { useAiEngine, aiAvailable } = sessionApi.session;
  // Quien llegó con una pausa del paquete puede cambiar de idea y volver.
  const [cameWithAi] = useState(useAiEngine);
  const canChooseEngine = aiAvailable || useAiEngine || cameWithAi;

  return (
    <StepLayout
      title="Tu resumen"
      lead="Esto vamos a tener en cuenta. Podés quitar lo que prefieras."
      actions={
        <>
          <button
            type="button"
            className="btn btn-primary"
            disabled={sessionApi.isGenerating}
            aria-busy={sessionApi.isGenerating}
            onClick={() => sessionApi.tryGenerate()}
          >
            {sessionApi.isGenerating ? 'Preparando tu meditación…' : 'Generar guion'}
          </button>
          <GenerationFeedback sessionApi={sessionApi} />
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => sessionApi.setStep('context')}
          >
            Editar contexto
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => sessionApi.setStep('checkin')}
          >
            Editar respuestas
          </button>
          <DeleteSessionButton sessionApi={sessionApi} />
        </>
      }
    >
      <SummaryList sessionApi={sessionApi} />

      {!canChooseEngine && <PackCard sessionApi={sessionApi} place="form" />}
      {canChooseEngine && (
        <fieldset className="field">
          <legend>Cómo preparar tu guion</legend>
          <div className="radio-group">
            <label className="radio-option" htmlFor="engine-local">
              <input
                type="radio"
                id="engine-local"
                name="engine"
                checked={!useAiEngine}
                onChange={() => sessionApi.setUseAiEngine(false)}
              />
              <span>En este dispositivo</span>
            </label>
            <label className="radio-option" htmlFor="engine-ai">
              <input
                type="radio"
                id="engine-ai"
                name="engine"
                checked={useAiEngine}
                onChange={() => sessionApi.setUseAiEngine(true)}
              />
              <span>Con ayuda de inteligencia artificial</span>
            </label>
          </div>
          <p className="field-hint">
            Si elegís inteligencia artificial, primero podrás revisar qué datos se
            compartirán y dar tu permiso. Prepararlo en este dispositivo no envía tus
            respuestas.
          </p>
        </fieldset>
      )}
    </StepLayout>
  );
}
