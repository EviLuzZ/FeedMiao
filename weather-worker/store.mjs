import {reserveGate} from './weather.mjs';

export class SqlStore {
  constructor(sql,storage) {
    this.sql=sql;this.storage=storage;
    sql.exec('CREATE TABLE IF NOT EXISTS forecasts (key TEXT PRIMARY KEY, payload TEXT, expires INTEGER NOT NULL, modified TEXT, retry INTEGER NOT NULL)');
    sql.exec('CREATE INDEX IF NOT EXISTS forecasts_expiry ON forecasts(expires)');
    sql.exec('CREATE TABLE IF NOT EXISTS gate (id INTEGER PRIMARY KEY, day INTEGER NOT NULL, count INTEGER NOT NULL, next INTEGER NOT NULL, blocked INTEGER NOT NULL)');
  }
  get(key) {
    const row=this.sql.exec('SELECT payload, expires, modified, retry FROM forecasts WHERE key=?',key).toArray()[0];
    return row?{data:row.payload?JSON.parse(row.payload):null,expires:row.expires,modified:row.modified,retry:row.retry}:null;
  }
  put(key,r) {
    this.sql.exec('INSERT INTO forecasts(key,payload,expires,modified,retry) VALUES(?,?,?,?,?) ON CONFLICT(key) DO UPDATE SET payload=excluded.payload,expires=excluded.expires,modified=excluded.modified,retry=excluded.retry',
      key,r.data?JSON.stringify(r.data):null,r.expires,r.modified??null,r.retry??0);
  }
  reserve(now) {
    return this.storage.transactionSync(()=>{
      const old=this.sql.exec('SELECT day,count,next,blocked FROM gate WHERE id=1').toArray()[0];
      const result=reserveGate(old,now),s=result.state;
      if(!result.allowed)return result;
      if(!old||old.day!==s.day) this.sql.exec('DELETE FROM forecasts WHERE expires<? AND retry<?',now-7*86400000,now-7*86400000);
      this.sql.exec('INSERT INTO gate(id,day,count,next,blocked) VALUES(1,?,?,?,?) ON CONFLICT(id) DO UPDATE SET day=excluded.day,count=excluded.count,next=excluded.next,blocked=excluded.blocked',
        s.day,s.count,s.next,s.blocked);
      return result;
    });
  }
  block(until) {this.sql.exec('UPDATE gate SET blocked=MAX(blocked,?) WHERE id=1',until);}
}
