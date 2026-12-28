import { beginMeasuredRefresh, recordDiagnosticError } from '../lib/diagnosticCounters';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchBatchFeeds } from '../lib/clientRss';
import { formatFriendlyError } from '../lib/statusFormatting';
import { loadCachedYouTubeVideos, mergeYouTubeVideos, saveCachedYouTubeVideos, failedYouTubeChannels, shouldRetryYouTube } from '../lib/youtube';
import type { FeedSource } from '../types/feed';

/** One shared video cache across Oggi, Feed and the YouTube source page. */
export function useYouTubeContent(feeds: FeedSource[]) {
  const enabled = useMemo(() => feeds.filter(f => f.enabled), [feeds]);
  const scope = useMemo(()=>enabled.map(f => JSON.stringify([f.id,f.url,f.name,f.category])).sort().join(';'),[enabled]);
  const [cached, setCached] = useState(loadCachedYouTubeVideos);
  const cacheRef = useRef(cached);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string|null>(null);
  const [lastUpdated, setLastUpdated] = useState<string|null>(null);
  const request = useRef<{scope:string; controller:AbortController}|null>(null);
  const videos = useMemo(() => {
    const ids = new Set(enabled.map(f=>f.id));
    return cached.filter(v=>ids.has(v.channelId));
  }, [cached, enabled]);
  const clear = useCallback(() => {
    request.current?.controller.abort();
    request.current = null;
    cacheRef.current = [];
    setCached([]);
    saveCachedYouTubeVideos([]);
    setLoading(false);
    setLoadError(null);
    setLastUpdated(null);
  }, []);
  const refresh = useCallback(async (force = false) => {
    if (request.current?.scope === scope) return;
    request.current?.controller.abort();
    request.current = null;
    if (!enabled.length) {
      clear();
      return;
    }
    const running = {scope, controller:new AbortController()};
    request.current = running;
    const finishMeasurement=beginMeasuredRefresh('youtube');
    let failedCount=enabled.length;
    setLoading(true);
    setLoadError(null);
    try {
      let {articles, feedStatuses, fetchedAt} = await fetchBatchFeeds(enabled, force, running.controller.signal);
      const initialFailures=failedYouTubeChannels(enabled.map(f=>f.id),feedStatuses??[]);
      const retryIds=new Set(initialFailures.filter(s=>shouldRetryYouTube(s.error)).map(s=>s.feedId));
      if(retryIds.size && !running.controller.signal.aborted){
        // Retry only transient server failures, once. Never retry quota/permission errors.
        await new Promise(resolve=>setTimeout(resolve,750));
        if(running.controller.signal.aborted)return;
        try{
          const retry=await fetchBatchFeeds(enabled.filter(f=>retryIds.has(f.id)),true,running.controller.signal);
          articles=[...articles,...retry.articles];
          feedStatuses=[...(feedStatuses??[]).filter(s=>!retryIds.has(s.feedId)),...(retry.feedStatuses??[])];
        }catch(error){if(running.controller.signal.aborted)return;recordDiagnosticError('youtube',error);}
      }
      if (request.current !== running || running.controller.signal.aborted) return;
      const failed = failedYouTubeChannels(enabled.map(f=>f.id),feedStatuses??[]);
      for(const status of failed)recordDiagnosticError('youtube',status.error);
      failedCount=failed.length;
      const next = mergeYouTubeVideos(cacheRef.current, articles, enabled.map(f=>f.id), failed.map(f=>f.feedId));
      if(next!==cacheRef.current){cacheRef.current=next;setCached(next);saveCachedYouTubeVideos(next);}
      if (failed.length < enabled.length) setLastUpdated(fetchedAt || new Date().toISOString());
      if (failed.length) setLoadError(failed.length===1 ? formatFriendlyError(failed[0].error,'Un canale YouTube non ha risposto.') : `${failed.length} canali YouTube non hanno risposto.`);
    } catch (error) {
      if (request.current !== running || running.controller.signal.aborted) return;
      recordDiagnosticError('youtube',error);
      setLoadError(formatFriendlyError(error instanceof Error ? error.message : null,'Impossibile aggiornare i canali YouTube in questo momento.'));
    } finally {
      finishMeasurement(Math.max(0,enabled.length-failedCount),failedCount,request.current!==running||running.controller.signal.aborted);
      if (request.current === running) { request.current = null; setLoading(false); }
    }
  }, [enabled, scope, clear]);
  useEffect(() => {
    void refresh();
    return () => { request.current?.controller.abort(); request.current = null; };
    // Refresh on changes to source configuration, not unrelated settings edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope]);
  return {videos, loading, loadError, lastUpdated, refresh, clear};
}
