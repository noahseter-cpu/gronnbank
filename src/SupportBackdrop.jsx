import React, { useEffect, useRef } from 'react';

function SupportBackdrop() {
  const sceneRef = useRef(null);

  useEffect(() => {
    const scene = sceneRef.current;
    const intro = scene.parentElement;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = null;

    function updateScene() {
      frame = null;
      if (intro.getBoundingClientRect().bottom <= 0) return;

      const shift = Math.min(Math.max(window.scrollY, 0) * 0.22, 120);
      scene.style.setProperty('--scene-shift', `${shift}px`);
    }

    function scheduleUpdate() {
      if (frame !== null || reducedMotion.matches) return;
      frame = window.requestAnimationFrame(updateScene);
    }

    function syncMotion() {
      if (reducedMotion.matches) {
        if (frame !== null) window.cancelAnimationFrame(frame);
        frame = null;
        scene.style.removeProperty('--scene-shift');
      } else {
        scheduleUpdate();
      }
    }

    syncMotion();
    window.addEventListener('scroll', scheduleUpdate, { passive: true });
    reducedMotion.addEventListener('change', syncMotion);

    return () => {
      window.removeEventListener('scroll', scheduleUpdate);
      reducedMotion.removeEventListener('change', syncMotion);
      if (frame !== null) window.cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div className="support-scene" ref={sceneRef} aria-hidden="true">
      <div className="support-scene-base" />
      <div className="support-scene-stars" />
    </div>
  );
}

export default SupportBackdrop;

/*
scheduleUpdate samler rullehendelser, slik at vi oppdaterer bakgrunnen én gang per bilde.
--scene-shift forteller CSS hvor langt bakgrunnen kan flyttes. Teksten står stille i forhold til siden.
syncMotion fjerner forskyvningen når brukeren foretrekker mindre bevegelse.
*/
