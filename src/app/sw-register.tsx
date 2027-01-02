'use client';

import { useEffect } from 'react';

export function SwRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    // Si había una versión anterior controlando la página, recargar al activarse la nueva.
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    const onChange = () => {
      if (!hadController || reloaded) return;
      reloaded = true;
      location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', onChange);
    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        const check = () => {
          if (document.visibilityState !== 'visible') return;
          reg.update().catch(() => undefined);
          // Nueva versión desplegada: recargar para usarla (sin perder datos: viven en IndexedDB).
          fetch('/api/version', { cache: 'no-store' })
            .then((r) => (r.ok ? r.json() : null))
            .then((v: { build?: string } | null) => {
              if (v?.build && v.build !== process.env.NEXT_PUBLIC_BUILD_ID && !reloaded && !document.querySelector('[role=dialog]')) {
                reloaded = true;
                location.reload();
              }
            })
            .catch(() => undefined);
        };
        document.addEventListener('visibilitychange', check);
        check();
      })
      .catch(() => undefined);
    return () => navigator.serviceWorker.removeEventListener('controllerchange', onChange);
  }, []);
  return null;
}
