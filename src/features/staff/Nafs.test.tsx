import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/api/client';
import result from '@/content/nafsEvaluation.json';
import { useSettings } from '@/store/settings';
import { NafsDashboard } from './Nafs';

const limits = { adult: { events: 150, days: 180 }, teen: { events: 100, days: 90 }, child: { events: 40, days: 30 } };
const overview = {
  minPeople: 5, consent: null, quality: { learned: { people: 6, opinions: 10, liked: 7, accepted: 4 }, existing: null }, weeks: [], confidence: [],
  memory: { events: null, busiest: null, oldestDays: null, limits }, safety: { childRecords: 0, withoutConsent: 0 },
  externalAi: { personalisation: 0, siraj: { state: 'offline', providers: [] } },
};
beforeEach(() => { useSettings.setState({ locale: 'en' }); vi.spyOn(api, 'get').mockResolvedValue(overview); });

describe('the admin view of NAFS', () => {
  it('shows totals, and says so when a group is too small', async () => {
    render(<NafsDashboard />);
    expect(await screen.findByText('70% (7/10)')).toBeInTheDocument();
    expect(screen.getAllByText('Too few people to show').length).toBeGreaterThanOrEqual(3);
    expect(screen.getByTestId('nafs-child-records')).toHaveTextContent('0');
  });
  it('names every criterion the sealed evaluation did not meet', () => {
    render(<NafsDashboard />);
    const unmet = Object.entries(result.criteria).filter(([, ok]) => !ok).map(([k]) => k);
    for (const k of unmet) expect(screen.getByTestId('nafs-unmet')).toHaveTextContent(k);
    expect(screen.getByText(/not evidence about real learners/)).toBeInTheDocument();
  });
});
