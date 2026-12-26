'use client';

import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';

/** False for people who switched movement off, and where nothing can be watched. */
export const canMove = (): boolean =>
  typeof IntersectionObserver !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === false;

/** Whether something is on screen, so that nothing moves where nobody looks. */
export function useOnScreen(ref: RefObject<Element | null>): boolean {
  const [isOnScreen, setIsOnScreen] = useState(false);
  useEffect(() => {
    if (!ref.current || !canMove()) return;
    const observer = new IntersectionObserver(([entry]) => setIsOnScreen(entry.isIntersecting));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref]);
  return isOnScreen;
}

/** Lets the movements inside it that never end run only while it is on screen. */
export function WhileSeen({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div ref={ref} data-moving={useOnScreen(ref)}>
      {children}
    </div>
  );
}

/** `plain` is the finished page, also without scripts. Only what is still below the screen waits. */
type Stage = 'plain' | 'waiting' | 'shown';

function useEntrance(ref: RefObject<Element | null>): Stage {
  const [stage, setStage] = useState<Stage>('plain');
  useEffect(() => {
    const element = ref.current;
    if (!element || !canMove() || element.getBoundingClientRect().top < window.innerHeight * 0.85) return;
    setStage('waiting');
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setStage('shown');
        observer.disconnect();
      },
      { rootMargin: '0px 0px -18% 0px' }
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return stage;
}

/** Starts the movements inside it (see app/landing.css) when it comes into view. */
export function Entrance({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div ref={ref} data-entrance={useEntrance(ref)} className={className}>
      {children}
    </div>
  );
}

const COUNT_MS = 1_100;

export function CountUp({ to }: { to: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const stage = useEntrance(ref);
  const [value, setValue] = useState(to);
  useEffect(() => {
    if (stage === 'waiting') setValue(0);
    if (stage !== 'shown') return;
    const start = performance.now();
    let frame = requestAnimationFrame(function count(now) {
      const share = Math.min((now - start) / COUNT_MS, 1);
      setValue(Math.round(to * (1 - (1 - share) ** 3)));
      if (share < 1) frame = requestAnimationFrame(count);
    });
    return () => cancelAnimationFrame(frame);
  }, [stage, to]);
  return <span ref={ref}>{value.toLocaleString('en-US')}</span>;
}
