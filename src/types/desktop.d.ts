export interface FeedMiaoDesktopState {
  alwaysOnTop: boolean;
  expanded: boolean;
  autoStart: boolean;
}

export interface FeedMiaoDesktopFetchResponse {
  ok: boolean;
  status?: number;
  retryAfter?: string;
  finalUrl?: string;
  contentType?: string;
  text?: string;
  error?: string;
}

export interface FeedMiaoDesktopBridge {
  isDesktop: boolean;
  getState: () => Promise<FeedMiaoDesktopState>;
  togglePin: () => Promise<FeedMiaoDesktopState>;
  toggleExpand: () => Promise<FeedMiaoDesktopState>;
  toggleAutoStart: () => Promise<FeedMiaoDesktopState>;
  minimize: () => Promise<void>;
  hide: () => Promise<void>;
  openExternal: (url: string) => Promise<boolean>;
  syncTheme: (theme: 'light' | 'dark' | 'amoled') => Promise<void>;
  setOpacity?: (opacity: number) => Promise<void>;
  fetchUrl: (url: string, acceptHeader: string) => Promise<FeedMiaoDesktopFetchResponse>;
  onStateChanged: (callback: (state: FeedMiaoDesktopState) => void) => () => void;
}

declare global {
  interface Window {
    FeedMiaoDesktop?: FeedMiaoDesktopBridge;
  }
}

export {};
