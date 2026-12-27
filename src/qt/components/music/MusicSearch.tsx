import { Search, X } from 'lucide-react';
import { useRef } from 'react';
import { tc } from '../../lib/i18n.ts';
import { IconButton } from '../ui';

/** The search field at the top of a page of Music: what is typed is looked for at once, Enter gives it an address. */
export function MusicSearch({
  text,
  onChange,
  onSubmit,
  placeholder,
  label,
}: {
  text: string;
  onChange: (text: string) => void;
  onSubmit: (text: string) => void;
  placeholder: string;
  label: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <form
      className="input-wrap mu-search"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        input.current?.blur();
        onSubmit(text);
      }}
    >
      <Search aria-hidden="true" />
      <input
        ref={input}
        className="input"
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        spellCheck={false}
        maxLength={200}
        placeholder={placeholder}
        aria-label={label}
        value={text}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Escape' || !text) return;
          e.preventDefault();
          e.stopPropagation();
          onChange('');
        }}
      />
      {text && (
        <span className="input-trail">
          <IconButton
            label={tc('a search box', 'Clear')}
            size="sm"
            onClick={() => {
              onChange('');
              input.current?.focus();
            }}
          >
            <X />
          </IconButton>
        </span>
      )}
    </form>
  );
}
