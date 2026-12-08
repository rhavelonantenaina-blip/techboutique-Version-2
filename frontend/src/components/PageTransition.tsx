import React, { useEffect, useState } from 'react';

interface PageTransitionProps {
  children: React.ReactNode;
  className?: string;
}

export function PageTransition({ children, className }: PageTransitionProps) {
  const [isEntering, setIsEntering] = useState(true);
  const [isExiting, setIsExiting] = useState(false);

  useEffect(() => {
    const handleEnter = () => setIsEntering(false);
    document.addEventListener('tb:route-enter', handleEnter);
    return () => document.removeEventListener('tb:route-enter', handleEnter);
  }, []);

  const handleExit = (): Promise<void> => {
    setIsExiting(true);
    return new Promise((resolve) => setTimeout(resolve, 250));
  };

  return (
    <div
      className={`relative overflow-hidden ${className ?? ''}`}
      style={{
        transition: 'opacity 0.3s ease, transform 0.3s ease',
        opacity: isEntering || isExiting ? 0 : 1,
        transform: isEntering || isExiting ? 'translateY(8px)' : 'translateY(0)',
      }}
    >
      {children}
    </div>
  );
}

export function emitRouteEnter() {
  document.dispatchEvent(new CustomEvent('tb:route-enter'));
}

export function emitRouteExit(): Promise<void> {
  document.dispatchEvent(new CustomEvent('tb:route-exit'));
  return new Promise((resolve) => setTimeout(resolve, 250));
}
