import { useEffect, useRef } from 'react';

const plain = ({ label, sep, keys, disabled, on, items }) =>
  (sep ? { sep } : { label, keys, disabled, on, items: items?.map(plain) });

/**
 * Give the desktop window the same menus the app's own bar has, for Alt.
 * In a browser there is no such menu, and this does nothing. See
 * electron/menu.cjs for the other half.
 */
export function useWindowMenu(menus) {
  const bridge = typeof window !== 'undefined' ? window.kirukals?.menu : null;
  const latest = useRef(menus);
  latest.current = menus;

  // The list is rebuilt on every keystroke and says something new on few.
  const text = bridge ? JSON.stringify(menus.map(plain)) : '';
  useEffect(() => {
    if (!bridge) return undefined;
    const t = setTimeout(() => bridge.set(JSON.parse(text)), 120);
    return () => clearTimeout(t);
  }, [bridge, text]);

  useEffect(() => {
    if (!bridge) return undefined;
    window.__kirukalsMenu = (path) => {
      const item = path.reduce((at, i) => at?.items?.[i], { items: latest.current });
      if (item && !item.disabled) item.run?.();
    };
    return () => {
      delete window.__kirukalsMenu;
      bridge.set(null);
    };
  }, [bridge]);
}
