import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { FishingEquipmentPicker } from '../../src/features/fishing/FishingEquipmentPicker';
import { FREE_WORM, gearOptions, type EquipmentItem } from '../../src/features/fishing/fishingEquipment';

const owned = (sku: string, index: number, options: Partial<EquipmentItem> = {}): EquipmentItem => ({
  sku, index, stackId: sku + index, qty: 1, reserved: false, protected: false, ...options,
});

it('presents real stacks with sprites, remaining durability and selectable equipment', () => {
  const rod = owned('rod_basic', 9, { durability: 55 });
  const line = owned('line_basic', 1);
  const heavy = owned('line_heavy', 10);
  const hook = owned('hook_standard', 2);
  const shrimp = owned('bait_shrimp', 3, { qty: 8, protected: true });
  const inventory = [rod, line, heavy, hook, shrimp];
  const options = {
    rod: gearOptions('rod', inventory), line: gearOptions('line', inventory),
    hook: gearOptions('hook', inventory), bait: gearOptions('bait', inventory),
  };
  const onSelect = vi.fn();
  const onOpen = vi.fn();
  const selected = { rod, line, hook, bait: FREE_WORM };
  const { container, rerender } = render(<FishingEquipmentPicker options={options} selected={selected}
    open={null} onOpen={onOpen} onSelect={onSelect} busy={false} />);
  expect(container.querySelectorAll('select')).toHaveLength(0);
  expect(screen.getByText(/Độ bền 55\/80/)).toBeVisible();
  expect(container.querySelector('img.fishing-gear__icon')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /Dây câu: Dây thường/ }));
  expect(onOpen).toHaveBeenCalledWith('line');
  rerender(<FishingEquipmentPicker options={options} selected={selected}
    open="line" onOpen={onOpen} onSelect={onSelect} busy={false} />);
  const picker = within(screen.getByRole('group', { name: 'Chọn dây câu' }));
  expect(picker.getByRole('button', { name: /Dây tải nặng/ })).toBeDisabled();
  fireEvent.click(picker.getByRole('button', { name: 'Dây thường' }));
  expect(onSelect).toHaveBeenCalledWith('line', line);
  rerender(<FishingEquipmentPicker options={options} selected={selected}
    open="bait" onOpen={onOpen} onSelect={onSelect} busy={false} />);
  expect(screen.getByRole('button', { name: /Mồi tép/ })).toBeDisabled();
  expect(screen.getByText('8')).toBeVisible();
});
