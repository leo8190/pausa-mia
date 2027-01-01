import { Component, type ReactNode } from 'react';
import { anonymousCounter } from '../lib/anonymousCounter';
import { clearGuestProgress } from '../lib/guestProgressStorage';
import { clearPreferences } from '../lib/preferencesStorage';
import { clearReturnVisits } from '../lib/returnVisits';

type State = { failed: boolean };

/** Último recurso: una falla inesperada nunca deja la pantalla en blanco. */
export class AppErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="app-main" id="main-content">
        <section className="step-card" role="alert">
          <h1>Algo falló de nuestro lado</h1>
          <p>No hiciste nada mal. Volvé a abrir la app para empezar de nuevo.</p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => window.location.reload()}
          >
            Volver a abrir
          </button>
          <p>Si vuelve a pasar, borrá lo guardado en este dispositivo.</p>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              clearGuestProgress();
              clearPreferences();
              clearReturnVisits();
              anonymousCounter.setConsent(false);
              window.location.reload();
            }}
          >
            Borrar lo guardado y empezar de cero
          </button>
        </section>
      </main>
    );
  }
}
