import {Fragment,useEffect,useRef,useState,type ReactNode} from 'react';

const CHUNK_SIZE=12;
interface WindowedGridProps<T> {
  items:readonly T[];
  itemKey:(item:T)=>string;
  renderItem:(item:T,index:number)=>ReactNode;
  gridClassName:string;
  gapClassName?:string;
  estimatedRowHeight:number;
  twoColumnBreakpoint?:'sm'|'lg';
  focusIndex?:number;
}

/** Keep only nearby groups mounted. Each group retains its measured height, so
 * unmounting off-screen cards or decoded images does not collapse the scroll area.
 * Without IntersectionObserver (or in server rendering), render all groups.
 */
function GridChunk({children,initial,estimatedHeight,columnsAt,rows,force,gridClassName}:{children:()=>ReactNode;initial:boolean;estimatedHeight:number;columnsAt:number;rows:number;force:boolean;gridClassName:string}) {
  const ref=useRef<HTMLDivElement>(null);
  const [near,setNear]=useState(initial||typeof IntersectionObserver==='undefined');
  const [focused,setFocused]=useState(false);
  const [height,setHeight]=useState(0);
  const measured=useRef<{width:number;height:number}|null>(null);
  const mounted=near||focused||force;
  useEffect(()=>{
    const node=ref.current;
    if(!node||typeof IntersectionObserver==='undefined')return;
    const observer=new IntersectionObserver(([entry])=>setNear(entry.isIntersecting),{rootMargin:'850px 0px'});
    observer.observe(node);
    return()=>observer.disconnect();
  },[]);
  useEffect(()=>{
    const node=ref.current;
    if(!node)return;
    const measure=()=>{
      if(mounted){
        const h=node.getBoundingClientRect().height;
        if(h>0){ measured.current={width:node.clientWidth,height:h};setHeight(h); }
      }else{
        const saved=measured.current;
        const estimate=Math.ceil(rows/(window.innerWidth>=columnsAt?2:1))*estimatedHeight;
        setHeight(saved&&Math.abs(saved.width-node.clientWidth)<2?saved.height:estimate);
      }
    };
    measure();
    if(typeof ResizeObserver==='undefined'){window.addEventListener('resize',measure);return()=>window.removeEventListener('resize',measure);}
    const observer=new ResizeObserver(measure);observer.observe(node);
    return()=>observer.disconnect();
  },[mounted,rows,estimatedHeight,columnsAt]);
  const estimated=Math.ceil(rows/(typeof window!=='undefined'&&window.innerWidth>=columnsAt?2:1))*estimatedHeight;
  return <div ref={ref} className={mounted?gridClassName:undefined} style={mounted?undefined:{height:height||estimated}} onFocusCapture={()=>setFocused(true)} onBlurCapture={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))setFocused(false);}}>{mounted?children():null}</div>;
}

export function WindowedGrid<T>({items,itemKey,renderItem,gridClassName,gapClassName='gap-3.5',estimatedRowHeight,twoColumnBreakpoint='lg',focusIndex=-1}:WindowedGridProps<T>) {
  const groups=[];
  for(let offset=0;offset<items.length;offset+=CHUNK_SIZE){
    const chunk=items.slice(offset,offset+CHUNK_SIZE);
    groups.push(<GridChunk key={itemKey(chunk[0])+':'+offset} initial={offset===0} estimatedHeight={estimatedRowHeight} rows={chunk.length} columnsAt={twoColumnBreakpoint==='sm'?640:1024} force={focusIndex>=offset&&focusIndex<offset+chunk.length} gridClassName={gridClassName}>{()=>chunk.map((item,i)=><Fragment key={itemKey(item)}>{renderItem(item,offset+i)}</Fragment>)}</GridChunk>);
  }
  return <div className={`flex flex-col ${gapClassName}`}>{groups}</div>;
}
