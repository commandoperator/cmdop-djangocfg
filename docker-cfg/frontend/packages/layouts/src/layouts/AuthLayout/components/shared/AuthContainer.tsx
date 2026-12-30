'use client';

import React, { memo, useEffect, useState, useSyncExternalStore } from 'react';

import { AUTH } from '../../constants';
import type { AuthStep } from '../../types';

export interface AuthContainerProps {
  children: React.ReactNode;
  step: AuthStep;
  className?: string;
}

const never = () => () => {};

/** True while React takes over HTML that the server drew. */
const useServerDrawn = () => useSyncExternalStore(never, () => false, () => true);

/**
 * AuthContainer - Apple-style minimal container with step animations.
 *
 * The step that came with the page does not animate: the entrance begins
 * transparent, so the words of the form, though in the HTML, were seen only
 * after it. A step that follows, or a page opened from within the app, does.
 *
 * Memoised: re-renders only when `step`, `className` or `children`
 * reference change. Internal animation state is isolated and does
 * not propagate upward.
 */
function AuthContainerRaw({
  children,
  step,
  className = '',
}: AuthContainerProps) {
  const serverDrawn = useServerDrawn();
  const [isEntering, setIsEntering] = useState(!serverDrawn);
  const [currentStep, setCurrentStep] = useState(step);

  // Trigger animation on step change
  useEffect(() => {
    if (step !== currentStep) {
      setIsEntering(true);
      setCurrentStep(step);
    }
  }, [step, currentStep]);

  // Reset entering state after animation
  useEffect(() => {
    if (isEntering) {
      const timer = setTimeout(() => setIsEntering(false), AUTH.ANIMATION_DURATION);
      return () => clearTimeout(timer);
    }
  }, [isEntering]);

  return (
    <div
      className={`auth-container ${className}`}
      data-entering={isEntering}
      data-step={step}
    >
      {children}
    </div>
  );
}

export const AuthContainer = memo(AuthContainerRaw);
