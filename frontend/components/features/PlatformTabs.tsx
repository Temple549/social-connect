import { PLATFORM_ICONS, PLATFORM_NAMES } from '@/lib/analytics/metrics';
import type { Platform } from '@/types/api';

const ACTIVE: Record<Platform, string> = {
  facebook: 'border-blue-500 text-blue-600',
  instagram: 'border-pink-500 text-pink-600',
};

interface PlatformTabsProps {
  platforms: Platform[];
  selected: Platform;
  onSelect: (platform: Platform) => void;
}

/** Tabs for the platforms a post was published to. */
export function PlatformTabs({ platforms, selected, onSelect }: PlatformTabsProps) {
  return (
    <div className="mb-4 flex gap-2 border-b border-gray-200">
      {platforms.map((platform) => (
        <button
          key={platform}
          type="button"
          aria-pressed={platform === selected}
          onClick={() => onSelect(platform)}
          className={`-mb-px flex items-center gap-2 border-b-2 px-4 py-2 text-sm font-medium transition-colors ${
            platform === selected ? ACTIVE[platform] : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
        >
          <span>{PLATFORM_ICONS[platform]}</span>
          {PLATFORM_NAMES[platform]}
        </button>
      ))}
    </div>
  );
}
