/**
 * A tab press counts by what was pressed last, not by what is drawn
 * (Equoria-tce2d). A controlled value that lives in the address arrives a
 * moment after the press, so a press back to the tab just left met the old
 * value and was dropped.
 */
import * as React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Tabs, TabsList, TabsTrigger } from '../tabs';

function Bar(props: React.ComponentProps<typeof Tabs>) {
  return (
    <Tabs {...props}>
      <TabsList>
        <TabsTrigger value="a">A</TabsTrigger>
        <TabsTrigger value="b">B</TabsTrigger>
        <TabsTrigger value="c">C</TabsTrigger>
      </TabsList>
    </Tabs>
  );
}

const tab = (name: string) => screen.getByRole('tab', { name });
const press = (...names: string[]) => names.forEach((name) => fireEvent.click(tab(name)));
const asked = (spy: ReturnType<typeof vi.fn>) => spy.mock.calls.map(([value]) => value);

/** A parent that takes every change at once, as a useState parent does. */
function Taking({ onAsk }: { onAsk: (value: string) => void }) {
  const [value, setValue] = React.useState('a');
  return (
    <Bar
      value={value}
      onValueChange={(next) => {
        onAsk(next);
        setValue(next);
      }}
    />
  );
}

describe('Tabs: the value arrives after the press', () => {
  it('hears a press back to the tab still drawn', () => {
    const spy = vi.fn();
    render(<Bar value="a" onValueChange={spy} />);

    press('B', 'A');

    expect(asked(spy)).toEqual(['b', 'a']);
  });

  it('hears each of three quick presses', () => {
    const spy = vi.fn();
    render(<Bar value="a" onValueChange={spy} />);

    press('B', 'A', 'B');

    expect(asked(spy)).toEqual(['b', 'a', 'b']);
  });

  it('hears a press on the tab just drawn while a third is still on its way', () => {
    const spy = vi.fn();
    const { rerender } = render(<Bar value="a" onValueChange={spy} />);

    press('B', 'C');
    rerender(<Bar value="b" onValueChange={spy} />);
    press('B');

    expect(asked(spy)).toEqual(['b', 'c', 'b']);
  });

  it('hears there, back, there when the first press is drawn before the third', () => {
    const spy = vi.fn();
    const { rerender } = render(<Bar value="a" onValueChange={spy} />);

    press('B', 'A');
    rerender(<Bar value="b" onValueChange={spy} />);
    press('B');

    expect(asked(spy)).toEqual(['b', 'a', 'b']);

    // The other two are drawn in turn; the open tab is then the last one asked.
    rerender(<Bar value="a" onValueChange={spy} />);
    rerender(<Bar value="b" onValueChange={spy} />);
    press('B');

    expect(asked(spy)).toEqual(['b', 'a', 'b']);
  });

  it('hears the arrow keys go there and back', () => {
    const spy = vi.fn();
    render(<Bar value="a" onValueChange={spy} />);

    fireEvent.keyDown(tab('A'), { key: 'ArrowRight' });
    fireEvent.keyDown(tab('B'), { key: 'ArrowLeft' });

    expect(asked(spy)).toEqual(['b', 'a']);
  });

  it('asks for the open tab only once after the parent refuses a change', () => {
    const spy = vi.fn();
    render(<Bar value="a" onValueChange={spy} />);

    press('B', 'A', 'A', 'A');

    expect(asked(spy)).toEqual(['b', 'a']);
  });
});

describe('Tabs: every other tab bar is as before', () => {
  it('calls nothing for a press on the open tab with nothing pending', () => {
    const spy = vi.fn();
    render(<Bar value="a" onValueChange={spy} />);

    press('A', 'A');

    expect(asked(spy)).toEqual([]);
  });

  it('calls once per real change when the parent takes it at once', () => {
    const spy = vi.fn();
    render(<Taking onAsk={spy} />);

    press('A', 'B', 'B', 'A', 'A');

    expect(asked(spy)).toEqual(['b', 'a']);
  });

  it('calls once per real change when it keeps its own value', () => {
    const spy = vi.fn();
    render(<Bar defaultValue="a" onValueChange={spy} />);

    press('A', 'B', 'B', 'A', 'A');

    expect(asked(spy)).toEqual(['b', 'a']);
    expect(tab('A')).toHaveAttribute('aria-selected', 'true');
  });

  it('forgets an earlier press once another value is drawn', () => {
    const spy = vi.fn();
    const { rerender } = render(<Bar value="a" onValueChange={spy} />);

    press('B');
    rerender(<Bar value="c" onValueChange={spy} />);
    press('C');

    expect(asked(spy)).toEqual(['b']);
  });

  it('keeps nothing waiting when Back returns to a tab after presses were drawn', () => {
    const spy = vi.fn();
    const { rerender } = render(<Bar value="a" onValueChange={spy} />);

    press('B');
    rerender(<Bar value="b" onValueChange={spy} />);
    press('C');
    rerender(<Bar value="c" onValueChange={spy} />);
    rerender(<Bar value="a" onValueChange={spy} />);
    press('A');

    expect(asked(spy)).toEqual(['b', 'c']);
  });
});
