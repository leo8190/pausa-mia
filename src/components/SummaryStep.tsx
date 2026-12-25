import { useState } from 'react';
import { FIELD_LABELS } from '../types';
import { getCheckInSummaryValue } from '../lib/checkInSummary';
import { getSelectedContextSources } from '../lib/contextSources';
import type { SessionApi } from '../hooks/useSession';
import { PackCard } from './PackCard';
import { DeleteSessionButton, StepLayout } from './StepLayout';
import { GenerationFeedback } from './GenerationFeedback';

const SUMMARY_FIELDS = [
  'name',
  'moment',
  'recentSituation',
  'perceivedState',
  'intention',
  'experience',
  'style',
  'avoidTopics',
  'duration',
  'voiceVariant',
];

export function SummaryStep({ sessionApi }: { sessionApi: SessionApi }) {
  const { checkIn, summaryExcluded, useAiEngine, aiAvailable, contextSources } =
    sessionApi.session;
  // Quien llegó con una pausa del paquete puede cambiar de idea y volver.
  const [cameWithAi] = useState(useAiEngine);
  const canChooseEngine = aiAvailable || useAiEngine || cameWithAi;
  const selectedContext = getSelectedContextSources(contextSources);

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
      <ul className="summary-list" aria-label="Datos de la sesión">
        {SUMMARY_FIELDS.map((field) => {
          const value = getCheckInSummaryValue(field, checkIn);
          const excluded = summaryExcluded.has(field);
          const isOptional =
            field === 'name' ||
            field === 'recentSituation' ||
            field === 'avoidTopics' ||
            field === 'perceivedState';

          if (!value && isOptional) return null;

          return (
            <li className="summary-item" key={field}>
              <span className="summary-label">{FIELD_LABELS[field]}</span>
              <span className="summary-value">
                {excluded ? <em>Excluido del guion</em> : value || '—'}
              </span>
              <label
                className="checkbox-option checkbox-option--compact"
                htmlFor={`exclude-${field}`}
              >
                <input
                  type="checkbox"
                  id={`exclude-${field}`}
                  checked={excluded}
                  onChange={() => sessionApi.toggleExcluded(field)}
                  aria-label={`Excluir ${FIELD_LABELS[field]} del guion`}
                />
                <span>Excluir</span>
              </label>
            </li>
          );
        })}
        {selectedContext.length > 0 && (
          <li className="summary-item">
            <span className="summary-label">{FIELD_LABELS.contextSources}</span>
            <span className="summary-value">
              {selectedContext.map((s) => s.label).join(', ')}
            </span>
          </li>
        )}
      </ul>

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
