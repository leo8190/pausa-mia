import { useId, useState } from 'react';
import type { SessionApi } from '../hooks/useSession';
import { loadGuestProgress } from '../lib/guestProgressStorage';
import { giftFor, giftMinutes, giftText, giftUrl } from '../lib/giftPause';

/** Mandarle una pausa a alguien. La app no la envía: abre el menú del teléfono o copia. */
export function GiftPause({ sessionApi }: { sessionApi: SessionApi }) {
  const id = useId();
  const [result, setResult] = useState<'idle' | 'copied' | 'manual'>('idle');
  // Después de la pantalla de ayuda no se le pide nada a la persona. Sin memoria en el
  // dispositivo tampoco se puede saber si la vio antes, así que no se ofrece.
  if (!sessionApi.canOfferGift || !loadGuestProgress()) return null;

  const gift = giftFor(sessionApi.session.checkIn);
  const url = giftUrl(gift);
  const text = giftText(gift);

  async function send() {
    setResult('idle');
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ text, url });
        return;
      } catch (error) {
        // Cerrar el menú sin elegir no es una falla.
        if (error instanceof Error && error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      setResult('copied');
    } catch {
      setResult('manual');
    }
  }

  return (
    <section className="closing-offer" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>¿A quién le vendría bien parar un rato?</h3>
      <p id={`${id}-help`} className="field-hint">
        Le mandás «{gift.title}», de {giftMinutes(gift)}. El enlace no lleva tu nombre
        ni nada que hayas escrito.
      </p>
      <button
        type="button"
        className="btn btn-secondary"
        aria-describedby={`${id}-help`}
        onClick={() => void send()}
      >
        Regalar una pausa
      </button>
      <p className="field-hint" role="status">
        {result === 'copied' && 'Mensaje copiado. Pegalo en el chat que quieras.'}
        {result === 'manual' && 'No pudimos copiarlo. Copiá este enlace:'}
      </p>
      {result === 'manual' && (
        <input
          type="text"
          className="gift-pause-link"
          aria-label="Enlace para regalar"
          value={url}
          readOnly
          onFocus={(event) => event.currentTarget.select()}
        />
      )}
    </section>
  );
}
