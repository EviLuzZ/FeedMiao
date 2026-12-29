import { useId, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';

interface FollowedSearchProps {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder: string;
}

// Render directly inside a wrapping toolbar: the field occupies its own row
// only while searching, so actions never move off-screen at narrow widths.
export function FollowedSearch({ value, onChange, label, placeholder }: FollowedSearchProps) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const [expanded, setExpanded] = useState(false);
  const open = expanded || value.length > 0;
  const close = () => {
    onChange('');
    setExpanded(false);
    button.current?.focus();
  };
  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={open ? 'Chiudi ricerca: ' + label : label}
        title={open ? 'Chiudi ricerca' : label}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => open ? close() : setExpanded(true)}
        className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-pal-royal dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/50 transition-colors"
      >
        {open ? <X className="w-4 h-4" aria-hidden="true" /> : <Search className="w-4 h-4" aria-hidden="true" />}
      </button>
      <div id={id} hidden={!open} className={open ? 'order-last basis-full min-w-0' : 'hidden'}>
        {open && <input
          autoFocus
          type="search"
          value={value}
          onChange={event => onChange(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
          }}
          aria-label={label}
          placeholder={placeholder}
          className="w-full min-h-[44px] px-3 rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-sm text-pal-deep dark:text-pal-mist placeholder:text-pal-subtle focus:outline-none focus:ring-2 focus:ring-pal-amethyst"
        />}
      </div>
    </>
  );
}
