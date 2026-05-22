'use client';

import { type ElementType, type JSX, memo } from 'react';
import { motion } from 'motion/react';
import { cn } from '@/lib/shadcn/utils';

export type TextShimmerProps = {
  children: string;
  as?: ElementType;
  className?: string;
};

const ShimmerComponent = ({ children, as: Component = 'p', className }: TextShimmerProps) => {
  const MotionComponent = motion.create(Component as keyof JSX.IntrinsicElements);

  return (
    <MotionComponent
      animate={{ opacity: [0.65, 1, 0.65] }}
      className={cn('relative inline-block text-[var(--text-secondary)]', className)}
      transition={{
        repeat: Number.POSITIVE_INFINITY,
        duration: 1.6,
        ease: 'linear',
      }}
    >
      {children}
    </MotionComponent>
  );
};

export const Shimmer = memo(ShimmerComponent);
