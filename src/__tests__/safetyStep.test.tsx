import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { SafetyStep } from '../components/SafetyStep';
import type { SessionApi } from '../hooks/useSession';
import { CRISIS_LINES } from '../lib/crisisLines';
import { ARGENTINA_CRISIS_LINE } from '../lib/safetyDetector';

function renderSafety() {
  const sessionApi = {
    session: { safetyText: '' },
    updateCheckIn: vi.fn(),
    setStep: vi.fn(),
    deleteSession: vi.fn(),
  } as unknown as SessionApi;
  render(<SafetyStep sessionApi={sessionApi} />);
}

it('muestra la línea de ayuda como enlace telefónico tocable', () => {
  renderSafety();
  const phone = screen.getByRole('link', {
    name: `Llamar al ${ARGENTINA_CRISIS_LINE}`,
  });
  expect(phone).toHaveAttribute('href', 'tel:08009990091');
});

it('pone la llamada antes que el resto de los consejos', () => {
  renderSafety();
  const phone = screen.getByRole('link', { name: /^llamar al 0800/i });
  const list = screen.getByText(/persona de confianza/i);
  expect(phone.compareDocumentPosition(list)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
});

it('avisa que la fuente oficial se abre en otra pestaña', () => {
  renderSafety();
  const source = screen.getByRole('link', { name: /Fuente oficial/ });
  expect(source).toHaveAccessibleName('Fuente oficial (se abre en otra pestaña)');
  expect(source).toHaveAttribute('target', '_blank');
});

it('ofrece líneas de otros países que se pueden tocar, con su fuente oficial', () => {
  renderSafety();
  fireEvent.click(screen.getByText('Estoy en otro país'));
  expect(CRISIS_LINES).toHaveLength(7);
  for (const { country, phone, dial, source } of CRISIS_LINES) {
    expect(screen.getByRole('link', { name: `${country}: ${phone}` })).toHaveAttribute(
      'href',
      `tel:${dial}`,
    );
    expect(
      screen.getByRole('link', { name: new RegExp(`línea de ${country}`) }),
    ).toHaveAttribute('href', source);
  }
});

it('marca exactamente el número que muestra', () => {
  for (const { phone, dial } of CRISIS_LINES) {
    expect(phone.replace(/ /g, '')).toBe(dial);
  }
});

it('las líneas de otros países quedan cerradas y después de la de Argentina', () => {
  renderSafety();
  const others = screen.getByText('Estoy en otro país');
  expect(others.closest('details')).not.toHaveAttribute('open');
  const phone = screen.getByRole('link', { name: /^llamar al 0800/i });
  expect(phone.compareDocumentPosition(others)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
});
