import { useState } from 'react';
import { artPresetFor } from '../lib/constants';

interface GoalImageProps {
  image: string;
  className?: string;
  iconSize?: number;
}

/**
 * Renders a goal's artwork: a built-in preset (line icon over a blood/gold
 * gradient tile with a sunburst) or a user-supplied URL / uploaded image.
 * Falls back to the default preset if a custom image fails to load.
 */
export function GoalImage({ image, className = '', iconSize = 64 }: GoalImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const isCustom = /^(https?:\/\/|data:image\/)/i.test(image) && failedSrc !== image;

  if (isCustom) {
    return (
      <div className={`art bg-ink-800 ${className}`}>
        <img
          src={image}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
          loading="lazy"
          onError={() => setFailedSrc(image)}
        />
        <div className="art-veil" aria-hidden="true" />
      </div>
    );
  }

  const preset = artPresetFor(image);
  const Icon = preset.icon;
  return (
    <div className={`art ${preset.art} ${className}`}>
      <div className="art-rays" aria-hidden="true" />
      <div className="absolute inset-0 grid place-items-center">
        <Icon size={iconSize} strokeWidth={1.25} className="art-icon" aria-hidden="true" />
      </div>
      <div className="art-veil" aria-hidden="true" />
    </div>
  );
}
