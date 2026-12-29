import { latestVerifiedTimestamp, advanceVerifiedTimestamp } from '../lib/statusFormatting';
import { beginMeasuredRefresh, recordDiagnosticError } from '../lib/diagnosticCounters';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchBatchFeeds } from '../lib/clientRss';
import { formatFriendlyError } from '../lib/statusFormatting';
import { loadCachedYouTubeVideos, mergeYouTubeVideos, saveCachedYouTubeVideos, failedYouTubeChannels } from '../lib/youtube';
import type { FeedSource, FeedFetchStatus } from '../types/feed';

/** One shared video cache across Oggi, Feed and the YouTube source page. */
export function useYouTubeContent(feeds: FeedSource[]) {
  const enabled = useMemo(() => feeds.filter(f => f.enabled), [feeds]);
  const scope = useMemo(()=>feeds.map(f => JSON.stringify([f.id,f.url,f.name,f.category,f.enabled])).sort().join(';'),[feeds]);
  const pausedIds=useMemo(()=>feeds.filter(f=>!f.enabled).map(f=>f.id),[feeds]);
  const [cached, setCached] = useState(loadCachedYouTubeVideos);
  const cacheRef = useRef(cached);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string|null>(null);
  const [statuses,setStatuses]=useState<Record<string,FeedFetchStatus>>({});
  const [lastUpdated, setLastUpdated] = useState<string|null>(null);
  const request = useRef<{scope:string; force:boolean; controller:AbortController}|null>(null);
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
    setStatuses({});
    setLastUpdated(null);
  }, []);
  const refresh = useCallback(async (force = false) => {
    if (request.current?.scope === scope) return;
    request.current?.controller.abort();
    request.current = null;
    if (!enabled.length) {
      const next=mergeYouTubeVideos(cacheRef.current,[],[],[],pausedIds);
      if(next!==cacheRef.current){cacheRef.current=next;setCached(next);saveCachedYouTubeVideos(next);}
      setLoading(false);setLoadError(null);setStatuses({});
      return;
    }
    const running = {scope, force, controller:new AbortController()};
    request.current = running;
    const finishMeasurement=beginMeasuredRefresh('youtube');
    let failedCount=enabled.length;
    setLoading(true);
    setLoadError(null);
    try {
      // Native transport applies per-URL exponential backoff; avoid a second burst of
      // identical requests after a 503. Keep the existing videos on failure.
      const {articles, feedStatuses, fetchedAt} = await fetchBatchFeeds(enabled, force, running.controller.signal);
      if (request.current !== running || running.controller.signal.aborted) return;
      const failed = failedYouTubeChannels(enabled.map(f=>f.id),feedStatuses??[]);
      for(const status of failed)recordDiagnosticError('youtube',status.error);
      failedCount=failed.length;
      setStatuses(Object.fromEntries([...(feedStatuses??[]),...failed].map(s=>[s.feedId,s])));
      const next = mergeYouTubeVideos(cacheRef.current, articles, enabled.map(f=>f.id), failed.map(f=>f.feedId),pausedIds);
      if(next!==cacheRef.current){cacheRef.current=next;setCached(next);saveCachedYouTubeVideos(next);}
      const verified=latestVerifiedTimestamp(feedStatuses??[],fetchedAt);
      if (verified) setLastUpdated(prev=>advanceVerifiedTimestamp(prev,verified));
      if (failed.length) setLoadError(failed.length===1 ? formatFriendlyError(failed[0].error,'Un canale YouTube non ha risposto.') : `${failed.length} canali YouTube non hanno risposto.`);
    } catch (error) {
      if (request.current !== running || running.controller.signal.aborted) return;
      recordDiagnosticError('youtube',error);
      setStatuses(Object.fromEntries(enabled.map(f=>[f.id,{feedId:f.id,ok:false,count:0,error:formatFriendlyError(error instanceof Error?error.message:null,'Canale temporaneamente non raggiungibile.')}])));
      setLoadError(formatFriendlyError(error instanceof Error ? error.message : null,'Impossibile aggiornare i canali YouTube in questo momento.'));
    } finally {
      finishMeasurement(Math.max(0,enabled.length-failedCount),failedCount,request.current!==running||running.controller.signal.aborted);
      if (request.current === running) { request.current = null; setLoading(false); }
    }
  }, [enabled, scope, pausedIds]);
  useEffect(() => {
    void refresh();
    return () => { request.current?.controller.abort(); request.current = null; };
    // Refresh on changes to source configuration, not unrelated settings edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope]);
  return {videos, loading, loadError, lastUpdated, statuses, refresh, clear};
}
