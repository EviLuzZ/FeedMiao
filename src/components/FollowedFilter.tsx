import { ChevronDown, ListFilter } from 'lucide-react';
import type { ReactNode } from 'react';

export function FollowedFilter<T extends string>({label,value,onChange,options,summary,extra}:{
  label:string;value:T;onChange:(value:T)=>void;
  options:readonly {id:T;label:string}[];summary:ReactNode;extra?:ReactNode;
}) {
  return <div data-no-pull-refresh className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 min-w-0">
    <span className="text-xs text-pal-muted dark:text-pal-lilac min-w-0">{summary}</span>
    <div className="flex items-center gap-1 min-w-0 max-w-full">
      <div className="relative min-w-0 max-w-full">
        <ListFilter className="absolute left-2 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none text-pal-royal dark:text-pal-lilac" aria-hidden="true"/>
        <select aria-label={label} value={value} onChange={event=>{const next=options.find(o=>o.id===event.target.value);if(next)onChange(next.id);}}
          className="appearance-none min-h-[44px] max-w-full pl-8 pr-7 rounded-xl text-xs font-semibold bg-pal-lilac/25 dark:bg-pal-dark-card text-pal-deep dark:text-pal-mist">
          {options.map(o=><option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
        <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 pointer-events-none text-pal-muted dark:text-pal-lilac" aria-hidden="true"/>
      </div>
      {extra}
    </div>
  </div>;
}
