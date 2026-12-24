import Image from 'next/image';
import { PLATFORM_NAMES } from '@/lib/platforms';
import type { Media, SocialAccount } from '@/types/api';

interface PostPreviewProps {
  account: Pick<SocialAccount, 'platform' | 'accountName'>;
  caption: string | null;
  media: Media[];
}

/** Roughly how a post will look. Nothing is imitated that the platforms do not document. */
export function PostPreview({ account, caption, media }: PostPreviewProps) {
  const original = media.length === 1 && media[0].type === 'image' ? media[0] : undefined;
  const image = (account.platform === 'instagram' && original?.instagram) || original;
  const text = caption && (
    <p className="whitespace-pre-wrap break-words p-3 text-sm text-gray-900">{caption}</p>
  );
  return (
    <figure aria-label={`${PLATFORM_NAMES[account.platform]} preview`} className="overflow-hidden rounded-lg border border-gray-200 bg-white">
      <p className="border-b border-gray-100 p-3 text-sm font-semibold text-gray-900">{account.accountName}</p>
      {account.platform === 'facebook' && text}
      {image && (
        <Image
          src={image.url}
          alt="The image of this post"
          width={image.width ?? 1080}
          height={image.height ?? 1080}
          unoptimized
          className="max-h-80 w-full bg-gray-100 object-contain"
        />
      )}
      {account.platform === 'instagram' && text}
      <figcaption className="border-t border-gray-100 px-3 py-2 text-xs text-gray-500">
        Approximate. {PLATFORM_NAMES[account.platform]} may show it slightly differently.
      </figcaption>
    </figure>
  );
}
