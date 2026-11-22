import {useCallback,useEffect,useRef,useState} from 'react';
import {grind,GrindApiError,GrindItem,GrindPage,mergeGrindItems,updateVisibleWins} from '../lib/grind';
export function useGrindFeed(token:string|null,active:boolean){
 const [items,setItems]=useState<GrindItem[]>([]),[cursor,setCursor]=useState<string|null>(null),[pending,setPending]=useState<GrindPage|null>(null);
 const [loading,setLoading]=useState(true),[fetching,setFetching]=useState(false),[refreshing,setRefreshing]=useState(false),[loadingMore,setLoadingMore]=useState(false);
 const [error,setError]=useState<string|null>(null),[moreError,setMoreError]=useState(false);
 const atTop=useRef(true),current=useRef<GrindItem[]>([]),next=useRef<string|null>(null),busy=useRef(false),generation=useRef(0),controller=useRef<AbortController|null>(null);
 const replace=useCallback((page:GrindPage)=>{current.current=page.items;next.current=page.nextCursor;setItems(page.items);setCursor(page.nextCursor);setPending(null);setMoreError(false)},[]);
 const load=useCallback(async(mode:'refresh'|'poll'|'more')=>{
  if(!token||busy.current||(mode==='more'&&!next.current))return;
  busy.current=true;const version=generation.current;const abort=new AbortController();controller.current=abort;
  setFetching(true);if(mode==='refresh')setRefreshing(true);if(mode==='more')setLoadingMore(true);
  try{
   const page=await grind.feed(token,mode==='more'?next.current??undefined:undefined,abort.signal);
   if(version!==generation.current)return;
   if(mode==='more'){current.current=mergeGrindItems(current.current,page.items);setItems(current.current);next.current=page.nextCursor;setCursor(page.nextCursor);setMoreError(false);}
   else if(mode==='refresh'||atTop.current||current.current.length===0)replace(page);
   else{
    const known=new Set(current.current.map(item=>item.id));
    setPending(previous=>page.items.length>0&&(previous||page.items.some(item=>!known.has(item.id)))?page:null);
    current.current=updateVisibleWins(current.current,page);setItems(current.current);
   }
   setError(null);
  }catch(e){if(version!==generation.current||abort.signal.aborted)return;if(mode==='more')setMoreError(true);else setError(e instanceof GrindApiError?e.message:'Couldn’t refresh community wins. Try again.');}
  finally{if(version===generation.current){busy.current=false;setLoading(false);setFetching(false);setRefreshing(false);setLoadingMore(false)}}
 },[token,replace]);
 useEffect(()=>{current.current=[];next.current=null;setItems([]);setCursor(null);setPending(null);setError(null);setLoading(!!token);atTop.current=true},[token]);
 useEffect(()=>{
  if(!active||!token)return;
  void load('poll');const timer=setInterval(()=>void load('poll'),30000);
  return()=>{clearInterval(timer);generation.current++;controller.current?.abort();busy.current=false;setFetching(false);setRefreshing(false);setLoadingMore(false)};
 },[active,token,load]);
 return {items,cursor,pending,loading,fetching,refreshing,loadingMore,error,moreError,atTop,
  refresh:()=>load('refresh'),loadMore:()=>load('more'),applyPending:()=>{if(pending)replace(pending)}};
}
