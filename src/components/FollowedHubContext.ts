import { createContext } from 'react';

/** One set of header actions for the active source, without lifting the source's local state. */
export const FollowedHubContext = createContext<{
  actions: HTMLDivElement | null;
  search: HTMLDivElement | null;
} | null>(null);
