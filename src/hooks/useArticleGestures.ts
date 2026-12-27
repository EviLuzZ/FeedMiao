import { createContext, useContext } from 'react';
import { DEFAULT_GESTURE_PREFS, type GesturePreferences } from '../lib/articleGestures';

export const ArticleGestureContext = createContext<GesturePreferences>(DEFAULT_GESTURE_PREFS);
export const useArticleGesturePreferences = () => useContext(ArticleGestureContext);
