import { FIELD_LABELS } from '../types';
import { getCheckInSummaryValue } from '../lib/checkInSummary';
import { getSelectedContextSources } from '../lib/contextSources';
import type { SessionApi } from '../hooks/useSession';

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

/** Lo que se va a usar, con la opción de quitar cada dato. */
export function SummaryList({ sessionApi }: { sessionApi: SessionApi }) {
  const { checkIn, summaryExcluded, contextSources } = sessionApi.session;
  const selectedContext = getSelectedContextSources(contextSources);
  return (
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
  );
}
