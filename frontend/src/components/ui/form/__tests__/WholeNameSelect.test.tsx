import React, { useState } from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { WholeNameSelect } from '../WholeNameSelect';

const options = [
  { value: '', label: 'Choose a horse' },
  { value: '7', label: 'Starlight Sovereign' },
  { value: '9', label: 'Comet (already with this trainer)', disabled: true },
];

function Harness() {
  const [value, setValue] = useState('');
  return (
    <div>
      <label htmlFor="horse-select">Which horse?</label>
      <WholeNameSelect
        id="horse-select"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        options={options}
      />
    </div>
  );
}

describe('WholeNameSelect (Equoria-xn02e)', () => {
  it('mirrors the selected option text in the aria-hidden wrapping label and updates on selection', async () => {
    const user = userEvent.setup();
    const { container } = render(<Harness />);

    const select = screen.getByLabelText('Which horse?') as HTMLSelectElement;
    const mirrored = container.querySelector('.whole-name-select__label');

    expect(select.value).toBe('');
    expect(mirrored).toHaveAttribute('aria-hidden', 'true');
    expect(mirrored).toHaveTextContent('Choose a horse');

    await user.selectOptions(select, '7');
    expect(select.value).toBe('7');
    expect(mirrored).toHaveTextContent('Starlight Sovereign');
  });

  it('preserves disabled options on the native select', () => {
    render(
      <WholeNameSelect
        aria-label="Which horse?"
        value=""
        onChange={() => undefined}
        options={options}
      />
    );
    const disabledOption = screen.getByRole('option', {
      name: 'Comet (already with this trainer)',
    }) as HTMLOptionElement;
    expect(disabledOption.disabled).toBe(true);
  });
});
