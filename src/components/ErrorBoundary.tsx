import { Component, type ReactNode } from 'react';
import { clearGuestProgress } from '../lib/guestProgressStorage';
import { clearPreferences } from '../lib/preferencesStorage';

/** Una falla inesperada ofrece una salida; nunca deja la pantalla en blanco. */
export class ErrorBoundary extends Component<
  { children: ReactNode; reload?: () => void },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  private restart = () => {
    // Un dato guardado dañado haría fallar también el próximo arranque.
    try {
      clearGuestProgress();
      clearPreferences();
    } catch {
      // Sin acceso al almacenamiento no hay nada que limpiar.
    }
    (this.props.reload ?? (() => window.location.reload()))();
  };

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="app-main" id="main-content">
        <div className="step-container">
          <section className="step-card" role="alert">
            <h2>Algo falló de nuestro lado</h2>
            <p className="step-lead">
              Podés empezar de nuevo. Se borran las preferencias y la cantidad de pausas
              guardadas en este dispositivo; tu cuenta, si tenés, no cambia.
            </p>
            <div className="step-actions">
              <button type="button" className="btn btn-primary" onClick={this.restart}>
                Empezar de nuevo
              </button>
            </div>
          </section>
        </div>
      </main>
    );
  }
}
