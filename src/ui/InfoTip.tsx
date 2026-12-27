import React, { useEffect, useRef, useState } from 'react';

export interface InfoTipProps {
  text: string;
  label?: string;
}

const HOVER_DELAY_MS = 260;

export const InfoTip: React.FC<InfoTipProps> = ({ text, label = 'Info' }) => {
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const btnRef = useRef<HTMLSpanElement | null>(null);
  const timerRef = useRef<number | null>(null);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const openTip = () => {
    clearTimer();
    timerRef.current = window.setTimeout(() => {
      const el = btnRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const tipW = 228;
      const tipH = 72;
      let left = r.left + r.width * 0.5 - tipW * 0.5;
      left = Math.max(10, Math.min(window.innerWidth - tipW - 10, left));
      let top = r.top - 8;
      if (top - tipH < 8) {
        top = r.bottom + 8;
      } else {
        top = r.top - 8;
      }
      setPos({ left, top });
    }, HOVER_DELAY_MS);
  };

  const closeTip = () => {
    clearTimer();
    setPos(null);
  };

  useEffect(() => () => clearTimer(), []);

  return (
    <>
      <span
        ref={btnRef}
        className="info-tip-btn"
        role="button"
        tabIndex={0}
        aria-label={label}
        onMouseEnter={openTip}
        onMouseLeave={closeTip}
        onFocus={openTip}
        onBlur={closeTip}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        ?
      </span>
      {pos && (
        <div
          className="info-tip-pop"
          role="tooltip"
          style={{
            left: pos.left,
            top: pos.top,
            transform: pos.top > 120 ? 'translateY(-100%)' : 'none',
          }}
        >
          {text}
        </div>
      )}
    </>
  );
};
