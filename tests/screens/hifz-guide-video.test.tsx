import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';
import { Linking } from 'react-native';

import { VIDEO } from '@/hifz/guide';
import Guide, { GuideVideo } from '@/hifz/ui/screens/Guide';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn(), canGoBack: () => true, replace: jest.fn() }, useFocusEffect: jest.fn() }));
jest.mock('@/hooks/useMiniPlayerPad', () => ({ useMiniPlayerPad: () => 0 }));
jest.mock('@/components/navigation/BottomNavBar', () => ({ BOTTOM_NAV_CLEARANCE: 70 }));

describe('hifz guide video card', () => {
  it('stays hidden in the guide while there is no link', async () => {
    if (VIDEO.url) return; // once the link is set, the second test covers the card
    await render(<Guide />);
    expect(screen.queryByText(VIDEO.title)).toBeNull();
    expect(screen.getByText('رفيقك في حفظ القرآن ومراجعته')).toBeTruthy();
  });

  it('shows the title and the need for a connection, and opens the link', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    await render(<GuideVideo url="https://youtu.be/abcdefghijk" />);
    expect(screen.getByText('شاهد الشرح')).toBeTruthy();
    expect(screen.getByText(/يحتاج اتصالًا/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(/شاهد الشرح/));
    expect(open).toHaveBeenCalledWith('https://youtu.be/abcdefghijk');
  });
});
