// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useTap } from './tap';

function Button({ onTap }: { onTap: () => void }) {
  return <button {...useTap(onTap)}>talk</button>;
}

afterEach(cleanup);

describe('useTap', () => {
  it('a tap in place calls through', () => {
    const onTap = vi.fn();
    render(<Button onTap={onTap} />);
    const b = screen.getByText('talk');
    fireEvent.pointerDown(b, { clientX: 100, clientY: 100 });
    fireEvent.click(b, { clientX: 104, clientY: 102 });
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it('the click that ends a swipe does not', () => {
    const onTap = vi.fn();
    render(<Button onTap={onTap} />);
    const b = screen.getByText('talk');
    fireEvent.pointerDown(b, { clientX: 100, clientY: 100 });
    fireEvent.click(b, { clientX: 100, clientY: 260 });
    expect(onTap).not.toHaveBeenCalled();
  });
});
