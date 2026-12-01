import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { FishingEquipmentPicker } from '../../src/features/fishing/FishingEquipmentPicker';
import { chooseGear, gearOptions, type EquipmentItem } from '../../src/features/fishing/fishingEquipment';

const owned = (sku: string, index: number, options: Partial<EquipmentItem> = {}): EquipmentItem => ({
  sku, index, stackId: sku + index, qty: 1, quality: 'normal', reserved: false, protected: false, ...options,
});

it('presents real stacks with sprites, remaining durability and selectable equipment', () => {
  const rod = owned('rod_basic', 9, { durability: 55 });
  const line = owned('line_basic', 1);
  const heavy = owned('line_heavy', 10);
  const hook = owned('hook_standard', 2);
  const shrimp = owned('bait_shrimp', 3, { qty: 8, protected: true });
  const worm = owned('bait_free_worm', 4);
  const inventory = [rod, line, heavy, hook, shrimp, worm];
  const options = {
    rod: gearOptions('rod', inventory), line: gearOptions('line', inventory),
    hook: gearOptions('hook', inventory), bait: gearOptions('bait', inventory),
  };
  const onSelect = vi.fn();
  const onOpen = vi.fn();
  const selected = { rod, line, hook, bait: worm };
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

it('defaults to the best usable quality and grade while respecting manual choices', () => {
  const starter = owned('rod_basic', 0);
  const coral = owned('rod_coral', 2);
  const swift = owned('rod_swift', 3, { durability: 50 });
  const gold = owned('rod_sturdy', 4, { quality: 'gold', durability: 100 });
  const broken = owned('rod_crafted', 5, { quality: 'gold', durability: 0 });
  const rods = gearOptions('rod', [starter, coral, swift, gold, broken]);
  expect(chooseGear(rods)).toBe(gold);
  expect(chooseGear(rods, broken.stackId)).toBe(gold);
  expect(chooseGear(rods, swift.stackId)).toBe(swift);
  expect(chooseGear(gearOptions('rod', [swift, starter, coral]))).toBe(coral);

  const heavy = owned('line_heavy', 8, { quality: 'gold' });
  const regular = owned('line_basic', 9);
  const lines = gearOptions('line', [regular, heavy]);
  expect(chooseGear(lines, heavy.stackId, gold)).toBe(regular);
  expect(chooseGear(lines, undefined, coral)).toBe(heavy);

  const worm = owned('bait_free_worm', 10);
  const shrimp = owned('bait_shrimp', 11);
  const lure = owned('bait_lure', 12, { quality: 'gold', durability: 0 });
  const protectedBait = owned('bait_deep', 13, { quality: 'gold', protected: true });
  expect(chooseGear(gearOptions('bait', [worm, shrimp, lure, protectedBait]))).toBe(shrimp);
  expect(chooseGear(gearOptions('bait', []))).toBeUndefined();
});
