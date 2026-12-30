export type FeedAdInterval=0|8|10|12;
export type FeedRow<T>={kind:'article';item:T;articleIndex:number}|{kind:'ad';afterArticle:number};
export function buildFeedRows<T>(articles:readonly T[],interval:FeedAdInterval):FeedRow<T>[] {
  const rows:FeedRow<T>[]=[];
  for(let i=0;i<articles.length;i++){
    rows.push({kind:'article',item:articles[i],articleIndex:i});
    if(interval>0&&(i+1)%interval===0&&i+1<articles.length)rows.push({kind:'ad',afterArticle:i+1});
  }
  return rows;
}
export function feedRowFocusIndex<T>(rows:readonly FeedRow<T>[],articleIndex:number):number {
  return articleIndex<0?-1:rows.findIndex(r=>r.kind==='article'&&r.articleIndex===articleIndex);
}
