import { useEffect, useRef, useState } from "react";
import { Hash, CheckCircle2 } from "lucide-react";
import { autocompleteHashtags, autocompleteMentions } from "./tagging.api";

/**
 * RichTextarea with live @mention and #hashtag autocomplete, debouncing,
 * AbortController cancellation, and keyboard navigation.
 */
export default function MentionHashtagInput({
  value,
  onChange,
  placeholder = "",
  rows = 4,
  className = "",
  maxLength = 5000,
  singleLine = false,
  onKeyDown: externalKeyDown,
}) {
  const inputRef = useRef(null);
  const abortRef = useRef(null);
  const [trigger, setTrigger] = useState(null); // { type: '@' | '#', query, start, end }
  const [suggestions, setSuggestions] = useState([]);
  const [activeIndex, setActiveIndex] = useState(0);

  const detectTrigger = (text, caretPos) => {
    const before = text.slice(0, caretPos);
    const match = before.match(/(^|[\s,.;:!?()[\]{}"'])([@#])([a-zA-Z0-9_.]*)$/);
    if (!match) return null;
    const symbol = match[2];
    const query = match[3];
    const start = caretPos - query.length - 1;
    return { type: symbol, query, start, end: caretPos };
  };

  useEffect(() => {
    if (!trigger) {
      setSuggestions([]);
      return;
    }

    const timer = setTimeout(async () => {
      if (abortRef.current) abortRef.current.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      try {
        if (trigger.type === "@") {
          const users = await autocompleteMentions(trigger.query, 7, controller.signal);
          setSuggestions(users.map((u) => ({ kind: "mention", item: u })));
        } else {
          const tags = await autocompleteHashtags(trigger.query, 7, controller.signal);
          setSuggestions(tags.map((t) => ({ kind: "hashtag", item: t })));
        }
        setActiveIndex(0);
      } catch (err) {
        if (err.name !== "CanceledError" && err.name !== "AbortError") {
          setSuggestions([]);
        }
      }
    }, 180);

    return () => {
      clearTimeout(timer);
      if (abortRef.current) abortRef.current.abort();
    };
  }, [trigger]);

  const applySuggestion = (entry) => {
    if (!trigger) return;
    const replacement =
      entry.kind === "mention"
        ? `@${entry.item.username} `
        : `#${entry.item.displayTag || entry.item.tag} `;

    const nextText =
      value.slice(0, trigger.start) + replacement + value.slice(trigger.end);
    onChange(nextText);
    setTrigger(null);
    setSuggestions([]);

    requestAnimationFrame(() => {
      if (inputRef.current) {
        const pos = trigger.start + replacement.length;
        inputRef.current.focus();
        inputRef.current.setSelectionRange(pos, pos);
      }
    });
  };

  const handleChange = (e) => {
    const nextVal = e.target.value;
    onChange(nextVal);
    const caret = e.target.selectionStart ?? nextVal.length;
    setTrigger(detectTrigger(nextVal, caret));
  };

  const handleKeyDown = (e) => {
    if (suggestions.length > 0 && trigger) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((i) => (i + 1) % suggestions.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((i) => (i - 1 + suggestions.length) % suggestions.length);
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        applySuggestion(suggestions[activeIndex]);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setSuggestions([]);
        setTrigger(null);
        return;
      }
    }
    if (externalKeyDown) externalKeyDown(e);
  };

  const sharedProps = {
    ref: inputRef,
    value,
    onChange: handleChange,
    onKeyDown: handleKeyDown,
    placeholder,
    maxLength,
    className,
  };

  return (
    <div className="relative w-full">
      {singleLine ? (
        <input type="text" {...sharedProps} />
      ) : (
        <textarea rows={rows} {...sharedProps} />
      )}

      {suggestions.length > 0 && trigger && (
        <div
          role="listbox"
          className="absolute left-0 right-0 z-50 mt-1 max-h-56 overflow-y-auto rounded-2xl border border-[#ece8de] bg-white p-1.5 shadow-xl dark:border-neutral-800 dark:bg-neutral-900"
        >
          {suggestions.map((entry, idx) => {
            const isSelected = idx === activeIndex;
            if (entry.kind === "mention") {
              const u = entry.item;
              return (
                <button
                  key={u._id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    applySuggestion(entry);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition ${
                    isSelected
                      ? "bg-[#f3f0e8] dark:bg-neutral-800"
                      : "hover:bg-[#faf8f4] dark:hover:bg-neutral-800/60"
                  }`}
                >
                  <img
                    src={u.avatar || "/default-avatar.svg"}
                    alt={u.username}
                    className="h-8 w-8 rounded-full object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      <span className="truncate text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                        @{u.username}
                      </span>
                      {u.isVerified && (
                        <CheckCircle2 className="h-3.5 w-3.5 text-blue-500 shrink-0" />
                      )}
                    </div>
                    {u.fullName && (
                      <p className="truncate text-[11px] text-neutral-500">
                        {u.fullName}
                      </p>
                    )}
                  </div>
                  {u.isFollowing && (
                    <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                      Following
                    </span>
                  )}
                </button>
              );
            }

            const ht = entry.item;
            return (
              <button
                key={ht.tag}
                type="button"
                role="option"
                aria-selected={isSelected}
                onMouseDown={(e) => {
                  e.preventDefault();
                  applySuggestion(entry);
                }}
                className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left transition ${
                  isSelected
                    ? "bg-[#f3f0e8] dark:bg-neutral-800"
                    : "hover:bg-[#faf8f4] dark:hover:bg-neutral-800/60"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <div className="flex h-7 w-7 items-center justify-center rounded-full bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                    <Hash className="h-3.5 w-3.5" />
                  </div>
                  <span className="truncate text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                    #{ht.displayTag || ht.tag}
                  </span>
                </div>
                <span className="text-[11px] text-neutral-500">
                  {ht.totalUsageCount || 0} posts
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
