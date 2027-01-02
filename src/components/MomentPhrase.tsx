import type { SessionApi } from '../hooks/useSession';
import { PHRASE_MAX_LENGTH } from '../lib/momentPhrase';
import { HelpLine } from './HelpLine';

/** Contar el momento en una frase, en vez de responder el formulario. */
export function MomentPhrase({ sessionApi }: { sessionApi: SessionApi }) {
  const { isReadingPhrase, hasSafetyQuestion } = sessionApi;
  const phrase = sessionApi.session.checkIn.recentSituation;
  return (
    <form
      className="moment-phrase"
      onSubmit={(event) => {
        event.preventDefault();
        if (!isReadingPhrase) void sessionApi.readPhrase();
      }}
    >
      <label htmlFor="moment-phrase">O contá tu momento en una frase</label>
      <textarea
        id="moment-phrase"
        rows={2}
        value={phrase}
        maxLength={PHRASE_MAX_LENGTH}
        autoComplete="off"
        enterKeyHint="go"
        placeholder="Mañana rindo y no puedo dormir"
        aria-describedby="moment-phrase-hint"
        onChange={(event) =>
          sessionApi.updateCheckIn({ recentSituation: event.target.value })
        }
        onKeyDown={(event) => {
          // Es una frase: «Enter» la manda. Al componer un acento o un ideograma, no.
          if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing)
            return;
          event.preventDefault();
          event.currentTarget.form?.requestSubmit();
        }}
      />
      <p id="moment-phrase-hint" className="field-hint">
        Al tocar «Armar mi pausa», la usamos en tu dispositivo sólo para eso. No se
        guarda ni se envía sin tu permiso.
      </p>
      <button
        type="submit"
        className="btn btn-secondary"
        disabled={!phrase.trim() || isReadingPhrase || hasSafetyQuestion}
        aria-busy={isReadingPhrase}
      >
        {isReadingPhrase ? 'Leyendo tu frase…' : 'Armar mi pausa'}
      </button>
      <button
        type="button"
        className="btn btn-ghost"
        onClick={() => sessionApi.setStep('consent')}
      >
        Armarla a mi medida
      </button>
      <HelpLine />
    </form>
  );
}
