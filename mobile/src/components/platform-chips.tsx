import type { Platform } from '@/lib/contracts';
import { platformName } from '@/lib/format';
import { Chips } from './ui';

export function PlatformChips({
  platforms,
  value,
  onChange,
}: {
  platforms: Platform[];
  value: Platform;
  onChange: (value: Platform) => void;
}) {
  return (
    <Chips
      options={platforms.map((platform) => ({ value: platform, label: platformName[platform] }))}
      value={value}
      onChange={onChange}
    />
  );
}
