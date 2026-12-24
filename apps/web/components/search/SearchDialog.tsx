'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  BookOpen,
  CalendarClock,
  CornerDownLeft,
  FileText,
  FolderKanban,
  Highlighter,
  ListChecks,
  MessageSquare,
  Milestone,
  Paperclip,
  Plus,
  Search,
  type LucideIcon,
} from 'lucide-react';

import type { SearchResultType } from '@nexus/types';

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Kbd } from '@/components/ui/kbd';
import { Skeleton } from '@/components/ui/skeleton';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useSearch } from '@/hooks/useSearch';
import { cn } from '@/lib/utils';

type SearchMode = 'global' | 'project';
type ResultType = SearchResultType['type'];
type TabType = 'all' | ResultType;

export type SearchAction = 'new-chat' | 'projects' | 'planner' | 'artifacts' | 'knowledge';

const TYPE_META: Record<ResultType, { label: string; icon: LucideIcon }> = {
  project: { label: 'Projects', icon: FolderKanban },
  artifact: { label: 'Artifacts', icon: FileText },
  attachment: { label: 'Attachments', icon: Paperclip },
  chat: { label: 'Chats', icon: MessageSquare },
  task: { label: 'Tasks', icon: ListChecks },
  milestone: { label: 'Milestones', icon: Milestone },
  knowledge: { label: 'Knowledge', icon: BookOpen },
};

const ACTION_META: Record<SearchAction, { label: string; icon: LucideIcon }> = {
  'new-chat': { label: 'New chat', icon: Plus },
  projects: { label: 'Projects', icon: FolderKanban },
  planner: { label: 'Planner', icon: CalendarClock },
  artifacts: { label: 'Artifacts', icon: FileText },
  knowledge: { label: 'Knowledge', icon: BookOpen },
};

const MODE_TABS: Record<SearchMode, readonly TabType[]> = {
  global: ['all', 'project', 'artifact', 'attachment', 'chat', 'task', 'milestone', 'knowledge'],
  project: ['all', 'artifact', 'attachment', 'chat', 'task', 'milestone'],
};

const MODE_TYPES: Record<SearchMode, ResultType[]> = {
  global: ['project', 'artifact', 'attachment', 'chat', 'task', 'milestone', 'knowledge'],
  project: ['artifact', 'attachment', 'chat', 'task', 'milestone'],
};

const MODE_ACTIONS: Record<SearchMode, SearchAction[]> = {
  global: ['projects', 'planner', 'artifacts', 'knowledge'],
  project: ['new-chat'],
};

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

type HighlightedTextProps = {
  text: string;
  query: string;
  enabled: boolean;
};

const HighlightedText = ({ text, query, enabled }: HighlightedTextProps) => {
  if (!enabled || !query) return text;

  const pattern = new RegExp(`(${escapeRegExp(query)})`, 'gi');
  const parts = text.split(pattern);

  return parts.map((part, index) =>
    // A capturing group in split() puts matches at odd indices, keeping original casing.
    index % 2 === 1 ? (
      <mark
        key={index}
        className="rounded-sm bg-accent-soft px-0.5 text-accent-foreground [box-decoration-break:clone]"
      >
        {part}
      </mark>
    ) : (
      part
    ),
  );
};

const resultMatchesQuery = (result: SearchResultType, query: string) => {
  const needle = query.toLowerCase();
  // Attachment snippets hold the conversation title, but the server only matches filenames.
  if (result.type === 'attachment') return result.title.toLowerCase().includes(needle);
  return (
    result.title.toLowerCase().includes(needle) ||
    (result.snippet?.toLowerCase().includes(needle) ?? false)
  );
};

type SearchInputProps = {
  mode: SearchMode;
  onDebouncedChange: (value: string) => void;
};

const SearchInput = ({ mode, onDebouncedChange }: SearchInputProps) => {
  const [value, setValue] = useState('');
  const trimmed = value.trim();
  const debounced = useDebouncedValue(trimmed, 250);

  useEffect(() => {
    onDebouncedChange(debounced);
  }, [debounced, onDebouncedChange]);

  return (
    <div className="flex min-w-0 flex-1 items-center gap-2.5 rounded-input border border-input-border bg-input-background px-3 shadow-2xs focus-within:border-focus-ring focus-within:ring-2 focus-within:ring-focus-ring/20">
      <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <CommandInput
        autoFocus
        value={value}
        onValueChange={setValue}
        placeholder={
          mode === 'project'
            ? 'Search artifacts, attachments, chats, tasks, milestones...'
            : 'Search projects, artifacts, attachments, chats, knowledge...'
        }
        aria-label="Search"
      />
    </div>
  );
};

type SearchDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: SearchMode;
  projectId?: string;
  onSelect: (result: SearchResultType) => void;
  onAction?: (action: SearchAction) => void;
};

export const SearchDialog = ({
  open,
  onOpenChange,
  mode,
  projectId,
  onSelect,
  onAction,
}: SearchDialogProps) => {
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [activeTab, setActiveTab] = useState<TabType>('all');
  const [highlightMatches, setHighlightMatches] = useState(true);

  const { data, isLoading, isError, isPlaceholderData } = useSearch(
    {
      q: debouncedQuery,
      ...(mode === 'project' && projectId ? { projectId } : {}),
      types: MODE_TYPES[mode],
    },
    { enabled: open },
  );

  // Each open starts clean so a previous search never flashes on reopen.
  useEffect(() => {
    if (open) return;
    setDebouncedQuery('');
    setActiveTab('all');
  }, [open]);

  const tabs = MODE_TABS[mode];
  const groupOrder = tabs.filter((tab): tab is ResultType => tab !== 'all');
  const results = data ?? [];
  // While a new query loads, keep the previous results only where they already match it.
  const displayResults = isPlaceholderData
    ? results.filter((result) => resultMatchesQuery(result, debouncedQuery))
    : results;
  const visible =
    activeTab === 'all' ? displayResults : displayResults.filter((item) => item.type === activeTab);
  const isEmptyQuery = debouncedQuery.length === 0;
  const isSearching =
    isLoading || (debouncedQuery.length > 0 && isPlaceholderData && visible.length === 0);
  const actions = MODE_ACTIONS[mode];
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const selectTabAt = (index: number, direction: 1 | -1) => {
    const nextIndex = (index + direction + tabs.length) % tabs.length;
    const nextTab = tabs[nextIndex];
    if (!nextTab) return;

    setActiveTab(nextTab);
    tabRefs.current[nextIndex]?.focus();
  };

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      selectTabAt(index, event.key === 'ArrowRight' ? 1 : -1);
      return;
    }
    // cmdk listens for Enter at the root and would open the highlighted result.
    if (event.key === 'Enter') event.stopPropagation();
  };

  const selectResult = (result: SearchResultType) => {
    onSelect(result);
    onOpenChange(false);
  };

  const selectAction = (action: SearchAction) => {
    onAction?.(action);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[85vh] max-w-2xl min-w-0 overflow-hidden rounded-card"
        contentClassName="flex flex-col gap-0 p-0 sm:p-0"
        aria-describedby={undefined}
      >
        <DialogTitle className="sr-only">Search</DialogTitle>

        <Command shouldFilter={false} loop className="min-w-0">
          <div className="shrink-0 pl-5 pr-16 pt-5">
            <div className="flex items-center gap-2">
              <SearchInput mode={mode} onDebouncedChange={setDebouncedQuery} />
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => setHighlightMatches((current) => !current)}
                aria-label="Highlight matches"
                aria-pressed={highlightMatches}
                title="Highlight matches"
                className={cn(
                  'flex size-9 shrink-0 items-center justify-center rounded-pill transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring/70',
                  highlightMatches
                    ? 'bg-accent-soft text-accent-foreground'
                    : 'bg-surface-secondary text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                <Highlighter className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="no-scrollbar mt-3 flex shrink-0 items-center gap-1 overflow-x-auto px-4">
            {tabs.map((tab, index) => {
              const active = tab === activeTab;

              return (
                <button
                  key={tab}
                  ref={(element) => {
                    tabRefs.current[index] = element;
                  }}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                  onKeyDown={(event) => handleTabKeyDown(event, index)}
                  aria-pressed={active}
                  className={cn(
                    'h-8 shrink-0 rounded-pill px-3 text-xs font-semibold transition-colors',
                    active
                      ? 'bg-action text-action-foreground shadow-xs'
                      : 'border border-border bg-surface text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  {tab === 'all' ? 'All' : TYPE_META[tab].label}
                </button>
              );
            })}
          </div>

          <div className="mt-2 border-t border-border">
            <div className="max-h-[min(420px,45dvh)] overflow-y-auto">
              <CommandList className="max-h-none overflow-x-visible overflow-y-visible">
                {isSearching ? (
                  <div role="status" aria-label="Searching" className="space-y-1 p-1">
                    {['w-2/3', 'w-1/2', 'w-3/5', 'w-2/5'].map((width) => (
                      <div
                        key={width}
                        aria-hidden="true"
                        className="flex items-center gap-2.5 px-2.5 py-2"
                      >
                        <Skeleton className="size-4 shrink-0 rounded" />
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <Skeleton className={cn('h-3.5 motion-reduce:animate-none', width)} />
                          <Skeleton className="h-2.5 w-2/5 motion-reduce:animate-none" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : isError ? (
                  <CommandEmpty>Search failed. Try again.</CommandEmpty>
                ) : visible.length === 0 ? (
                  <CommandEmpty>
                    {isEmptyQuery ? 'No results yet.' : `No results for “${debouncedQuery}”.`}
                  </CommandEmpty>
                ) : (
                  groupOrder.map((type) => {
                    const items = visible.filter((item) => item.type === type);
                    if (items.length === 0) return null;

                    const meta = TYPE_META[type];
                    const Icon = meta.icon;

                    return (
                      <CommandGroup key={type} heading={meta.label}>
                        {items.map((result) => {
                          const showProject =
                            mode === 'global' && result.type !== 'project'
                              ? result.projectName
                              : null;

                          return (
                            <CommandItem
                              key={`${result.type}:${result.id}`}
                              value={`${result.type}:${result.id}`}
                              onSelect={() => selectResult(result)}
                            >
                              <Icon
                                className="size-4 shrink-0 text-muted-foreground"
                                aria-hidden="true"
                              />
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-medium text-foreground">
                                  <HighlightedText
                                    text={result.title}
                                    query={debouncedQuery}
                                    enabled={highlightMatches}
                                  />
                                </span>
                                {result.snippet ? (
                                  <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                                    <HighlightedText
                                      text={result.snippet}
                                      query={debouncedQuery}
                                      enabled={highlightMatches}
                                    />
                                  </span>
                                ) : showProject ? (
                                  <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                                    in{' '}
                                    <HighlightedText
                                      text={showProject}
                                      query={debouncedQuery}
                                      enabled={highlightMatches}
                                    />
                                  </span>
                                ) : null}
                              </span>
                              {showProject && result.snippet && (
                                <span className="max-w-40 shrink-0 truncate rounded-pill bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                                  <HighlightedText
                                    text={showProject}
                                    query={debouncedQuery}
                                    enabled={highlightMatches}
                                  />
                                </span>
                              )}
                              <CornerDownLeft
                                className="size-3.5 shrink-0 text-placeholder"
                                aria-hidden="true"
                              />
                            </CommandItem>
                          );
                        })}
                      </CommandGroup>
                    );
                  })
                )}

                {isEmptyQuery && (
                  <CommandGroup heading="Actions">
                    {actions.map((action) => {
                      const meta = ACTION_META[action];
                      const Icon = meta.icon;

                      return (
                        <CommandItem
                          key={action}
                          value={`action:${action}`}
                          onSelect={() => selectAction(action)}
                        >
                          <Icon
                            className="size-4 shrink-0 text-muted-foreground"
                            aria-hidden="true"
                          />
                          <span className="flex-1 text-sm font-medium">{meta.label}</span>
                        </CommandItem>
                      );
                    })}
                  </CommandGroup>
                )}
              </CommandList>
            </div>
          </div>
        </Command>

        <footer className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-t border-border px-4 py-2.5 text-[11px] font-medium text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            Close <Kbd className="h-4 px-1 text-[10px]">Esc</Kbd>
          </span>
          <span className="inline-flex items-center gap-1.5">
            Change type{' '}
            <span className="inline-flex items-center gap-0.5">
              <Kbd className="h-4 px-1 text-[10px]">←</Kbd>
              <Kbd className="h-4 px-1 text-[10px]">→</Kbd>
            </span>
          </span>
          <span className="ml-auto inline-flex items-center gap-1.5">
            Open <Kbd className="h-4 px-1 text-[10px]">↵</Kbd>
          </span>
        </footer>
      </DialogContent>
    </Dialog>
  );
};
