import { Moon, Sun } from 'lucide-react';

import { Toggle } from '@/components/ui/toggle';

export function ThemeToggle() {
  const toggle = () => {
    const dark = document.documentElement.classList.contains('dark');
    const next = dark ? 'light' : 'dark';
    document.documentElement.classList.remove('light', 'dark');
    document.documentElement.classList.add(next);
    localStorage.setItem('theme', next);
  };

  return (
    <Toggle type="button" aria-label="Toggle theme" onClick={toggle}>
      <Sun className="hidden size-4 dark:block" />
      <Moon className="size-4 dark:hidden" />
    </Toggle>
  );
}
