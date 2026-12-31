import type {ReactNode} from 'react';
import {SectionPicker} from './SectionControls';

export function FollowedFilter<T extends string>({label,value,onChange,options,summary,extra}:{
 label:string;value:T;onChange:(value:T)=>void;
 options:readonly {id:T;label:string}[];summary:ReactNode;extra?:ReactNode;
}){
 const all=options[0];if(!all)return null;
 const current=options.find(o=>o.id===value)??all;
 return <div data-no-pull-refresh className="space-y-2"><div className="flex items-center gap-2"><SectionPicker title={label} label={current.id===all.id?'Tutti':current.label} selected={current.id===all.id?'all':'item:'+current.id} groups={[{label:'Filtri',items:options.slice(1).map(o=>({id:'item:'+o.id,label:o.label}))}]} onChange={id=>{const next=id==='all'?all:options.find(o=>'item:'+o.id===id);if(next)onChange(next.id);}}/>{extra}</div><span className="block text-xs text-pal-muted dark:text-pal-lilac">{summary}</span></div>;
}
