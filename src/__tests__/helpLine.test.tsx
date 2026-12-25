import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { HelpLine } from '../components/HelpLine';
import { ARGENTINA_CRISIS_LINE } from '../lib/safetyDetector';

it('ofrece la línea de ayuda como enlace para llamar, sin interrumpir', () => {
  render(<HelpLine />);
  expect(screen.getByRole('link', { name: ARGENTINA_CRISIS_LINE })).toHaveAttribute(
    'href',
    'tel:08009990091',
  );
  // Un alert o un status cortaría a quien usa lector de pantalla.
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
});
