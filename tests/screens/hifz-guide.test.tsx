import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

import { DAY, EXAMPLES, GROUPS } from '@/hifz/guide';
import Guide from '@/hifz/ui/screens/Guide';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn(), canGoBack: () => true, replace: jest.fn() }, useFocusEffect: jest.fn() }));

jest.mock('@/hooks/useMiniPlayerPad', () => ({ useMiniPlayerPad: () => 0 }));
jest.mock('@/components/navigation/BottomNavBar', () => ({ BOTTOM_NAV_CLEARANCE: 70 }));

describe('hifz guide', () => {
  it('lists every group and example, and opens a part', async () => {
    await render(<Guide />);
    for (const g of GROUPS) expect(screen.getByText(g.title)).toBeTruthy();
    for (const e of [DAY, ...EXAMPLES]) expect(screen.getByText(e.title)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(/ما هذه المنظومة/));
    expect(screen.getByText(/ورد يومك/)).toBeTruthy();
    expect(screen.getByText('لماذا؟')).toBeTruthy();
  });
  it('gives every part a reason to use it', () => {
    for (const g of GROUPS) for (const p of g.parts) expect(p.why.length).toBeGreaterThan(20);
  });
  it('says nothing of a review or a video that is not there', () => {
    const all = JSON.stringify([GROUPS, EXAMPLES, DAY]);
    expect(all).not.toMatch(/بانتظار|قيد المراجعة|فيديو|youtube/i);
  });
});
