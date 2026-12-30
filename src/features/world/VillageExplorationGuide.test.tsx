import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { VillageExplorationGuide } from './VillageExplorationGuide';

vi.mock('@/i18n', () => ({
  useI18n: () => ({ l: ({ en }: { en: string }) => en }),
}));

describe('Living World V3 exploration journal', () => {
  it('shows all four locations and distinguishes visited places', () => {
    const { container } = render(<VillageExplorationGuide discovered={['pottery']} onClose={() => undefined} />);
    expect(screen.getByRole('dialog', { name: 'Village exploration guide' })).toBeTruthy();
    expect(screen.getByText('1 of 4 places discovered. Follow the main stone path and look for the Discover prompt nearby.')).toBeTruthy();
    expect(screen.getByText('The Pottery Workshop')).toBeTruthy();
    expect(screen.getByText('The Reading House')).toBeTruthy();
    expect(container.querySelectorAll('[data-discovered="true"]')).toHaveLength(1);
    expect(container.querySelectorAll('[data-discovered="false"]')).toHaveLength(3);
  });

  it('allows keyboard users to close the journal with Escape', () => {
    const close = vi.fn();
    render(<VillageExplorationGuide discovered={[]} onClose={close} />);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(close).toHaveBeenCalledTimes(1);
  });
});
