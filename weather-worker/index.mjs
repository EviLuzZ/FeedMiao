import { DurableObject } from 'cloudflare:workers';
import { coordinates, gateway, WeatherService } from './weather.mjs';
import {SqlStore} from './store.mjs';

export class WeatherCache extends DurableObject {
  constructor(ctx,env) {
    super(ctx,env);
    this.weather=new WeatherService(new SqlStore(ctx.storage.sql,ctx.storage),{agent:env.MET_USER_AGENT,enabled:env.MET_TERMS_ACCEPTED});
  }
  async fetch(request) {
    const url=new URL(request.url);
    const p=url.pathname==='/forecast'&&request.method==='GET'?coordinates(url):null;
    return p?this.weather.forecast(p):new Response('Not found',{status:404});
  }
}
export default {fetch:gateway};
