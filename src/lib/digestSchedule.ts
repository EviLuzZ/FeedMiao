/** Schedule to the next local wall-clock target, not a repeating minute timer.
 * If eligible delivery failed (quiet hours/permissions), keep the previous minute retry.
 * Local Date arithmetic deliberately handles daylight-saving transitions.
 */
export function nextDigestDelay(settings:{hour:number;minute:number;lastSentDate:string},now:Date,delivered=false):number {
  const localDate=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
  const target=new Date(now);
  target.setHours(Math.max(0,Math.min(23,settings.hour)),Math.max(0,Math.min(59,settings.minute)),0,0);
  if(delivered||settings.lastSentDate===localDate){
    target.setDate(target.getDate()+1);
    target.setHours(Math.max(0,Math.min(23,settings.hour)),Math.max(0,Math.min(59,settings.minute)),0,0);
  }
  return target.getTime()>now.getTime()?Math.max(500,target.getTime()-now.getTime()):60_000;
}
