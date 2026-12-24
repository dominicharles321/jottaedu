'use client';

import React, { useEffect, useState } from 'react';

interface AvatarCircleProps {
  src?: string | null;
  name: string;
  className?: string;
  textClassName?: string;
}

export function getAvatarInitials(name: string): string {
  const clean = name.replace(/^@/, '').trim();
  if (!clean) return 'St';
  return clean.slice(0, 2).charAt(0).toUpperCase() + clean.slice(1, 2).toLowerCase();
}

export function AvatarCircle({
  src,
  name,
  className = 'h-10 w-10',
  textClassName = '',
}: AvatarCircleProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const showImg = Boolean(src && !failed);

  return (
    <span
      className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-full ${className}`}
    >
      {showImg ? (
        <img
          src={src as string}
          alt={name}
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <span className={textClassName}>{getAvatarInitials(name)}</span>
      )}
    </span>
  );
}
