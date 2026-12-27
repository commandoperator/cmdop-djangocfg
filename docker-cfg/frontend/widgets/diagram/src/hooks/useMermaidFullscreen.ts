/**
 * Hook for managing Mermaid fullscreen modal
 */

import { useEffect, useRef, useState } from 'react';

import { useBodyScrollLock } from '@djangocfg/ui-core/hooks';

export function useMermaidFullscreen() {
    const [isFullscreen, setIsFullscreen] = useState(false);
    const fullscreenRef = useRef<HTMLDivElement>(null);

    const openFullscreen = () => setIsFullscreen(true);
    const closeFullscreen = () => setIsFullscreen(false);

    const handleBackdropClick = (e: React.MouseEvent) => {
        if (e.target === e.currentTarget) {
            closeFullscreen();
        }
    };

    useBodyScrollLock(isFullscreen);

    // Handle ESC key
    useEffect(() => {
        const handleEscKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape' && isFullscreen) {
                closeFullscreen();
            }
        };

        if (isFullscreen) {
            document.addEventListener('keydown', handleEscKey);
        }

        return () => {
            document.removeEventListener('keydown', handleEscKey);
        };
    }, [isFullscreen]);

    return {
        isFullscreen,
        fullscreenRef,
        openFullscreen,
        closeFullscreen,
        handleBackdropClick,
    };
}
