import {
  ARGENTINA_CRISIS_LINE,
  ARGENTINA_CRISIS_LINE_URL,
  ARGENTINA_VIOLENCE_LINE,
  ARGENTINA_VIOLENCE_LINE_URL,
  SAFETY_ACTIONS,
  SAFETY_LIMIT,
  SAFETY_MESSAGE,
  describesOnlyViolence,
} from '../lib/safetyDetector';
import { CRISIS_LINES } from '../lib/crisisLines';
import { createManualDiarySources } from '../lib/contextSources';
import type { SessionApi } from '../hooks/useSession';
import { DeleteSessionButton, StepLayout } from './StepLayout';

function CrisisLine({ className }: { className: string }) {
  return (
    <>
      <a className={className} href={`tel:${ARGENTINA_CRISIS_LINE.replace(/\D/g, '')}`}>
        Llamar al <span className="safety-phone">{ARGENTINA_CRISIS_LINE}</span>
      </a>
      <p className="field-hint">
        Línea nacional de Argentina: gratuita, confidencial, las 24 horas.
      </p>
    </>
  );
}

function ViolenceLine({ className }: { className: string }) {
  return (
    <>
      <a className={className} href={`tel:${ARGENTINA_VIOLENCE_LINE}`}>
        Llamar al <span className="safety-phone">{ARGENTINA_VIOLENCE_LINE}</span>
      </a>
      <p className="field-hint">
        Si alguien te lastima o te amenaza. Gratis, las 24 horas, en toda Argentina. Si
        el peligro es ahora, llamá al <a href="tel:911">911</a>.{' '}
        <a href={ARGENTINA_VIOLENCE_LINE_URL} target="_blank" rel="noopener noreferrer">
          Fuente
          <span className="sr-only"> de la línea 144 (se abre en otra pestaña)</span>
        </a>
      </p>
    </>
  );
}

export function SafetyStep({ sessionApi }: { sessionApi: SessionApi }) {
  const { safetyText } = sessionApi.session;
  const violenceFirst =
    describesOnlyViolence(safetyText) ||
    (safetyText !== '' && sessionApi.violenceText === safetyText);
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
        <p>{SAFETY_MESSAGE}</p>
        {violenceFirst && <ViolenceLine className="btn btn-primary" />}
        <CrisisLine
          className={violenceFirst ? 'btn btn-secondary' : 'btn btn-primary'}
        />
        {!violenceFirst && <ViolenceLine className="btn btn-secondary" />}
        <details className="crisis-lines">
          <summary>Estoy en otro país</summary>
          <ul>
            {CRISIS_LINES.map(({ country, phone, dial, note, source }) => (
              <li key={country}>
                <a className="crisis-line-call" href={`tel:${dial}`}>
                  {country}: <span className="safety-phone">{phone}</span>
                </a>
                <span className="field-hint">
                  {note}{' '}
                  <a href={source} target="_blank" rel="noopener noreferrer">
                    Fuente
                    <span className="sr-only">
                      {' '}
                      de la línea de {country} (se abre en otra pestaña)
                    </span>
                  </a>
                </span>
              </li>
            ))}
          </ul>
          <p className="field-hint">
            Si tu país no está, llamá al servicio de emergencias local.
          </p>
        </details>
        <p>{SAFETY_LIMIT}</p>
        <ul className="safety-actions">
          {SAFETY_ACTIONS.map((action) => (
            <li key={action}>{action}</li>
          ))}
        </ul>
        <p>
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
