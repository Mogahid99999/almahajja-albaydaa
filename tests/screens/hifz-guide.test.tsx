import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

import { EXAMPLES, GROUPS } from '@/hifz/guide';
import Guide from '@/hifz/ui/screens/Guide';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn(), canGoBack: () => true, replace: jest.fn() }, useFocusEffect: jest.fn() }));

jest.mock('@/hooks/useMiniPlayerPad', () => ({ useMiniPlayerPad: () => 0 }));
jest.mock('@/components/navigation/BottomNavBar', () => ({ BOTTOM_NAV_CLEARANCE: 70 }));

const mockAi = { available: false };
jest.mock('@/hooks/useTasmeeAi', () => ({ useTasmeeAi: () => mockAi }));

describe('hifz guide', () => {
  it('lists every group and example, and opens a part', async () => {
    await render(<Guide />);
    for (const g of GROUPS) expect(screen.getByText(g.title)).toBeTruthy();
    for (const e of EXAMPLES) expect(screen.getByText(e.title)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(/ما هذه المنظومة/));
    expect(screen.getByText(/ورد يومك/)).toBeTruthy();
    expect(screen.getByText('لماذا؟')).toBeTruthy();
  });
  it('explains one way of تسميع: the smart one only where the app can listen', async () => {
    mockAi.available = false;
    const { unmount } = await render(<Guide />);
    expect(screen.queryByText('التسميع الذكي')).toBeNull();
    expect(screen.getByText('التسميع من الذاكرة')).toBeTruthy();
    await unmount();
    mockAi.available = true;
    await render(<Guide />);
    expect(screen.queryByText('التسميع من الذاكرة')).toBeNull();
    await fireEvent.press(screen.getByLabelText(/^التسميع الذكي/));
    expect(screen.getByText(/«قرأتها صحيحة»/)).toBeTruthy();
    expect(screen.getByText(/آلي وقد يخطئ/)).toBeTruthy();
    mockAi.available = false;
  });
  it('gives every part a reason to use it', () => {
    for (const g of GROUPS) for (const p of g.parts) expect(p.why.length).toBeGreaterThan(20);
  });
  it('says nothing of a review or a video that is not there', () => {
    const all = JSON.stringify([GROUPS, EXAMPLES]);
    expect(all).not.toMatch(/بانتظار|قيد المراجعة|فيديو|youtube/i);
  });
});
