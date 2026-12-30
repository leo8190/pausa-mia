import {
  ARGENTINA_AMBULANCE_LINE,
  ARGENTINA_CRISIS_LINE,
  ARGENTINA_CRISIS_LINE_URL,
  ARGENTINA_EMERGENCY_LINE,
  ARGENTINA_EMERGENCY_URL,
  ARGENTINA_POISON_LINE,
  ARGENTINA_POISON_LINE_URL,
  ARGENTINA_VIOLENCE_LINE,
  ARGENTINA_VIOLENCE_LINE_URL,
  SAFETY_ACTIONS,
  SAFETY_LIMIT,
  SAFETY_MESSAGE,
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

function EmergencyLines() {
  return (
    <>
      <p>
        <strong>Si ya tomaste algo, llamá ahora, aunque te sientas bien.</strong>
      </p>
      <a className="btn btn-primary" href={`tel:${ARGENTINA_EMERGENCY_LINE}`}>
        Llamar al <span className="safety-phone">{ARGENTINA_EMERGENCY_LINE}</span>
      </a>
      <p className="field-hint">
        Emergencias de Argentina: pedí una ambulancia. En muchas provincias y en la
        Ciudad de Buenos Aires también es el{' '}
        <a href={`tel:${ARGENTINA_AMBULANCE_LINE}`}>{ARGENTINA_AMBULANCE_LINE}</a>. En
        otro país, llamá a emergencias.{' '}
        <a href={ARGENTINA_EMERGENCY_URL} target="_blank" rel="noopener noreferrer">
          Fuente
          <span className="sr-only"> de emergencias (se abre en otra pestaña)</span>
        </a>
      </p>
      <a
        className="btn btn-secondary"
        href={`tel:${ARGENTINA_POISON_LINE.replace(/\D/g, '')}`}
      >
        Llamar al <span className="safety-phone">{ARGENTINA_POISON_LINE}</span>
      </a>
      <p className="field-hint">
        Centro Nacional de Intoxicaciones: gratis, las 24 horas, en toda Argentina.{' '}
        <a href={ARGENTINA_POISON_LINE_URL} target="_blank" rel="noopener noreferrer">
          Fuente
          <span className="sr-only">
            {' '}
            del Centro Nacional de Intoxicaciones (se abre en otra pestaña)
          </span>
        </a>
      </p>
    </>
  );
}

export function SafetyStep({ sessionApi }: { sessionApi: SessionApi }) {
  const emergencyFirst = sessionApi.isEmergencyFirst;
  const violenceFirst = sessionApi.isViolenceFirst && !emergencyFirst;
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
        {emergencyFirst && <EmergencyLines />}
        {violenceFirst && <ViolenceLine className="btn btn-primary" />}
        <CrisisLine
          className={
            violenceFirst || emergencyFirst ? 'btn btn-secondary' : 'btn btn-primary'
          }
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
