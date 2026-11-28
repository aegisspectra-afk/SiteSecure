import { useId, useRef, useState, type KeyboardEvent } from "react";

/**
 * WAI-ARIA tabs with roving tabindex. Page is RTL, so ArrowLeft moves to the next tab.
 * Selection follows focus (panels are light, no fetch).
 */
export function useRovingTabs<K extends string>(keys: readonly K[], initial: K = keys[0]!) {
  const baseId = useId();
  const [active, setActive] = useState<K>(initial);
  const refs = useRef(new Map<K, HTMLButtonElement | null>());

  const focusAt = (index: number) => {
    const key = keys[(index + keys.length) % keys.length]!;
    setActive(key);
    refs.current.get(key)?.focus();
  };

  const onKeyDown = (ev: KeyboardEvent<HTMLButtonElement>, from: K) => {
    const i = keys.indexOf(from);
    if (ev.key === "ArrowLeft") focusAt(i + 1);
    else if (ev.key === "ArrowRight") focusAt(i - 1);
    else if (ev.key === "Home") focusAt(0);
    else if (ev.key === "End") focusAt(keys.length - 1);
    else return;
    ev.preventDefault();
  };

  const tabId = (key: K) => `${baseId}-tab-${key}`;
  const panelId = `${baseId}-panel`;

  const tabProps = (key: K) => ({
    ref: (el: HTMLButtonElement | null) => {
      refs.current.set(key, el);
    },
    id: tabId(key),
    type: "button" as const,
    role: "tab" as const,
    "aria-selected": active === key,
    "aria-controls": panelId,
    tabIndex: active === key ? 0 : -1,
    onKeyDown: (ev: KeyboardEvent<HTMLButtonElement>) => onKeyDown(ev, key),
  });

  const panelProps = {
    id: panelId,
    role: "tabpanel" as const,
    "aria-labelledby": tabId(active),
    tabIndex: 0,
  };

  return { active, setActive, tabProps, panelProps };
}
