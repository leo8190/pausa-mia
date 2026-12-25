import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, cleanup } from '@testing-library/react';
import { LeonardoPlayback } from '../components/LeonardoPlayback';
import { CheckInStep } from '../components/CheckInStep';
import { createBlankCheckIn } from '../lib/session';
import type { SessionApi } from '../hooks/useSession';
const player = vi.hoisted(() => ({
  state: { status: 'idle', currentSegmentIndex: 0, completed: 0, error: null },
  nativeReady: true,
  native: true,
  play: vi.fn(),
  pause: vi.fn(),
  resume: vi.fn(),
  stop: vi.fn(),
  mountAudio: vi.fn(),
}));
vi.mock('../hooks/useLeonardoVoicePlayer', () => ({
  useLeonardoVoicePlayer: () => player,
}));
afterEach(() => {
  cleanup();
  player.state.status = 'idle';
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
function api() {
  return {
    session: {
      checkIn: { ...createBlankCheckIn(), voiceVariant: 'leonardo' },
      script: { segments: [{ text: 'Texto elegido.', pauseAfterMs: 1000 }] },
      autoStartPlayback: true,
      quickStart: false,
    },
    clearAutoStartPlayback: vi.fn(),
    setStep: vi.fn(),
    deleteSession: vi.fn(),
    updateCheckIn: vi.fn(),
  } as unknown as SessionApi;
}
describe('Leonardo voice in the actual session UI', () => {
  it.each(['preparing', 'playing', 'paused'])(
    'allows consent withdrawal while %s',
    (status) => {
      const sessionApi = api();
      const view = render(<LeonardoPlayback sessionApi={sessionApi} />);
      const consent = screen.getByRole('checkbox');
      fireEvent.click(consent);
      player.state.status = status;
      view.rerender(<LeonardoPlayback sessionApi={sessionApi} />);
      expect(consent).toBeEnabled();
      fireEvent.click(consent);
      expect(consent).not.toBeChecked();
      expect(player.stop).toHaveBeenCalledTimes(1);
      expect(player.play).not.toHaveBeenCalled();
      expect(
        screen.getByText(/Lo que ya se envió no se puede retirar/),
      ).toBeInTheDocument();
    },
  );
  it('requires a new, unchecked text-transmission consent before playing', () => {
    const sessionApi = api();
    render(<LeonardoPlayback sessionApi={sessionApi} />);
    const button = screen.getByRole('button', { name: 'Reproducir' });
    expect(button).toBeDisabled();
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    expect(player.play).not.toHaveBeenCalled();
    expect(
      screen.getByText(/\(14 caracteres\).*hasta 1.200 caracteres por día/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(button);
    expect(player.play).toHaveBeenCalledWith(sessionApi.session.script!.segments, true);
  });
  it('says there is no daily limit when every phrase is already recorded', () => {
    const sessionApi = api();
    sessionApi.session.script!.segments = [
      { text: 'Podés darte este momento, sin apuro.', pauseAfterMs: 1000 },
    ];
    render(<LeonardoPlayback sessionApi={sessionApi} />);
    expect(screen.getByText(/ya están grabadas/)).toBeInTheDocument();
    expect(screen.queryByText(/caracteres por día/)).not.toBeInTheDocument();
  });
  it('explains guest access where the voice is selected', () => {
    vi.stubEnv('VITE_LEONARDO_TTS_ENDPOINT', 'https://voice.example.test');
    render(<CheckInStep sessionApi={api()} />);
    expect(screen.getByRole('radio', { name: 'Voz de Leonardo' })).toBeEnabled();
    expect(screen.getByText(/Leonardo sin cuenta/)).toBeInTheDocument();
    expect(screen.queryByText(/necesitás crear una cuenta/)).not.toBeInTheDocument();
  });
  it('shows the real voice preview but keeps live synthesis unavailable without its server', () => {
    vi.stubEnv('VITE_LEONARDO_TTS_ENDPOINT', '');
    const sessionApi = api();
    render(<CheckInStep sessionApi={sessionApi} />);
    expect(screen.getByRole('radio', { name: 'Voz de Leonardo' })).toBeDisabled();
    expect(
      screen.getByText('Escuchar una muestra de la voz de Leonardo'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Muestra de la voz de Leonardo')).toHaveAttribute(
      'src',
      expect.stringContaining('leonardo-preview.mp3'),
    );
  });
});
