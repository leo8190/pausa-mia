import {
  ARGENTINA_CRISIS_LINE,
  ARGENTINA_CRISIS_LINE_URL,
  SAFETY_ACTIONS,
  SAFETY_MESSAGE,
} from '../lib/safetyDetector';
import { createManualDiarySources } from '../lib/contextSources';
import type { SessionApi } from '../hooks/useSession';
import { DeleteSessionButton, StepLayout } from './StepLayout';

export function SafetyStep({ sessionApi }: { sessionApi: SessionApi }) {
  return (
    <StepLayout
      title="Pausa de seguridad"
      actions={
        <>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              // Todo lo que se revisa: si algo quedara, la pausa volvería a abrirse.
              sessionApi.updateCheckIn({
                name: '',
                recentSituation: '',
                perceivedStateOther: '',
                avoidTopics: '',
              });
              sessionApi.updateContextSources(createManualDiarySources());
              sessionApi.setStep('checkin');
            }}
          >
            Borrar texto y volver
          </button>
          <DeleteSessionButton sessionApi={sessionApi} />
        </>
      }
    >
      <div className="safety-card">
        <h3>Importante</h3>
        <p>{SAFETY_MESSAGE}</p>
        <ul className="safety-actions">
          {SAFETY_ACTIONS.map((action) => (
            <li key={action}>{action}</li>
          ))}
        </ul>
        <p>
          Línea nacional de Argentina:{' '}
          <strong>
            <a href={`tel:${ARGENTINA_CRISIS_LINE.replace(/\D/g, '')}`}>
              {ARGENTINA_CRISIS_LINE}
            </a>
          </strong>{' '}
          (gratuita, confidencial, 24/7).{' '}
          <a href={ARGENTINA_CRISIS_LINE_URL} target="_blank" rel="noopener noreferrer">
            Fuente oficial<span className="sr-only"> (se abre en otra pestaña)</span>
          </a>
        </p>
        <p>
          No generamos una meditación cuando el texto sugiere peligro inmediato. Esto no
          es un diagnóstico ni una evaluación de riesgo.
        </p>
      </div>
    </StepLayout>
  );
}
