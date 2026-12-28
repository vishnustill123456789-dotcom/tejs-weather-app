import React from 'react';
import { Moon, Sun } from 'lucide-react';

export default function ThemeMoonSwitch({ theme, onToggle }) {
  const isDark = theme === 'dark';

  return (
    <button
      id="theme-moon-switch"
      type="button"
      className={`moon-switch ${isDark ? 'is-dark' : 'is-light'}`}
      onClick={onToggle}
      role="switch"
      aria-checked={isDark}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark moon mode'}
      title={isDark ? 'Dark Moon Mode — Click for Light Day' : 'Light Day Mode — Click for Dark Moon'}
    >
      <span className="moon-switch-track">
        <span className="moon-stars" aria-hidden="true">
          <i className="star s1" />
          <i className="star s2" />
          <i className="star s3" />
        </span>
        <span className="moon-clouds" aria-hidden="true">
          <i className="mini-cloud c1" />
          <i className="mini-cloud c2" />
        </span>
        <span className="moon-thumb">
          <span className="moon-thumb-icon">
            {isDark ? <Moon size={14} strokeWidth={2.2} /> : <Sun size={15} strokeWidth={2.2} />}
          </span>
        </span>
      </span>
    </button>
  );
}
