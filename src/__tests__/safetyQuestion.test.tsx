import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SafetyQuestion } from '../components/SafetyQuestion';
import type { SessionApi } from '../hooks/useSession';

function open() {
  const answerSafetyQuestion = vi.fn();
  render(
    <SafetyQuestion
      sessionApi={
        { answerSafetyQuestion, doubtfulTexts: ['x'] } as unknown as SessionApi
      }
    />,
  );
  return answerSafetyQuestion;
}

describe('pregunta ante un texto dudoso', () => {
  it('se anuncia, sin repetir lo escrito, y deja llamar enseguida', () => {
    open();
    const title = screen.getByRole('heading', { name: /no seguir viviendo/ });
    expect(title).toHaveFocus();
    expect(screen.queryByText('x')).toBeNull();
    expect(screen.getByRole('link')).toHaveAttribute('href', 'tel:08009990091');
  });

  it.each([
    ['Sí, o no sé', 'help'],
    ['Alguien me está lastimando', 'violence'],
    ['No, seguir', 'no'],
  ])('«%s» contesta %s', (name, expected) => {
    const answer = open();
    fireEvent.click(screen.getByRole('button', { name }));
    expect(answer).toHaveBeenCalledWith(expected);
  });
});
