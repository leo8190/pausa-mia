import { useEffect } from 'react';
import {
  buildAiTransmissionData,
  payloadToPreviewEntries,
} from '../lib/aiTransmissionPayload';
import { fetchPackOffer, getPackCode, packsEnabled } from '../lib/pack';
import type { SessionApi } from '../hooks/useSession';
import { DeleteSessionButton, StepLayout } from './StepLayout';
import { GenerationFeedback } from './GenerationFeedback';

const SECTION_LABELS = {
  operational: 'Tu práctica',
  personal: 'Sobre vos',
  context: 'Contexto que elegiste',
} as const;

export function AiConsentStep({ sessionApi }: { sessionApi: SessionApi }) {
  // El servidor se duerme sin uso: se lo despierta mientras la persona lee, sin mandar nada.
  useEffect(() => {
    if (packsEnabled() && getPackCode()) void fetchPackOffer().catch(() => null);
  }, []);
  const { checkIn, summaryExcluded, contextSources, consent } = sessionApi.session;
  const payload = buildAiTransmissionData(checkIn, summaryExcluded, contextSources);
  const previewEntries = payloadToPreviewEntries(payload);
  const grouped = {
    operational: previewEntries.filter((entry) => entry.section === 'operational'),
    personal: previewEntries.filter((entry) => entry.section === 'personal'),
    context: previewEntries.filter((entry) => entry.section === 'context'),
  };

  return (
    <StepLayout
      title="Antes de compartir tus datos"
      lead="Para crear tu meditación con inteligencia artificial, enviaremos sólo los datos que ves abajo a nuestro servidor y a Anthropic, que escribe el texto. Podés volver para cambiar esta selección."
      actions={
        <>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!consent.aiTransmission || sessionApi.isGenerating}
            aria-busy={sessionApi.isGenerating}
            aria-describedby={
              consent.aiTransmission ? undefined : 'ai-consent-continue-hint'
            }
            onClick={() => sessionApi.confirmAiGenerate()}
          >
            {sessionApi.isGenerating
              ? 'Preparando tu meditación…'
              : 'Crear mi meditación con IA'}
          </button>
          <GenerationFeedback sessionApi={sessionApi} />
          {!consent.aiTransmission && (
            <p id="ai-consent-continue-hint" className="field-hint">
              Necesitamos tu permiso para compartir estos datos.
            </p>
          )}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => sessionApi.setStep('summary')}
          >
            Volver al resumen
          </button>
          <DeleteSessionButton sessionApi={sessionApi} />
        </>
      }
    >
      <div
        className="ai-fields-preview"
        role="region"
        aria-label="Datos que se compartirán"
      >
        <h3>Esto es lo que se compartirá</h3>
        {previewEntries.length === 0 ? (
          <p className="field-hint">No elegiste datos para compartir.</p>
        ) : (
          (['operational', 'personal', 'context'] as const).map((section) => {
            const entries = grouped[section];
            if (entries.length === 0) return null;
            return (
              <section key={section} aria-label={SECTION_LABELS[section]}>
                <h4>{SECTION_LABELS[section]}</h4>
                <ul className="summary-list">
                  {entries.map((entry) => (
                    <li className="summary-item" key={`${section}-${entry.label}`}>
                      <span className="summary-label">{entry.label}</span>
                      <span className="summary-value">{entry.value}</span>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })
        )}
      </div>

      <div className="field">
        <label className="checkbox-option" htmlFor="consent-ai">
          <input
            type="checkbox"
            id="consent-ai"
            checked={consent.aiTransmission}
            onChange={(e) =>
              sessionApi.updateConsent({ aiTransmission: e.target.checked })
            }
            aria-describedby="consent-ai-hint"
          />
          <span>
            Autorizo enviar sólo los datos mostrados arriba a Anthropic, un servicio de
            inteligencia artificial, para crear mi meditación.{' '}
            <span id="consent-ai-hint" className="field-hint">
              Este permiso es opcional y vale sólo para esta sesión.
            </span>
          </span>
        </label>
      </div>

      <p className="field-hint">
        Si la inteligencia artificial no está disponible, prepararemos la meditación en
        tu dispositivo.
      </p>
    </StepLayout>
  );
}
