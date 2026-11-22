const BASE=`${process.env.EXPO_PUBLIC_API_BASE??'http://192.168.1.6:3001'}/api`;
export type GrindItem={id:string;type:string;text:string;occurredOn:string;value:number;unit:string;publishedAt:string};
export type GrindPage={items:GrindItem[];nextCursor:string|null;communityTimezone:string};
export type GrindSharing={anonymousActivityTotals:boolean;offerMilestones:boolean};
export type GrindMilestone=Omit<GrindItem,'publishedAt'>&{status:'pending'|'published'|'withdrawn'};
export class GrindApiError extends Error{constructor(public status:number,message:string){super(message)}}
async function request<T>(token:string,path:string,method='GET',body?:unknown,signal?:AbortSignal):Promise<T>{
 const controller=new AbortController();const abort=()=>controller.abort();signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)controller.abort();
 const timer=setTimeout(abort,12000);
 try{
  const response=await fetch(BASE+'/grind'+path,{method,headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},signal:controller.signal,...(body===undefined?{}:{body:JSON.stringify(body)})});
  if(response.status===204)return null as T;
  const data=await response.json().catch(()=>null);
  if(!response.ok)throw new GrindApiError(response.status,response.status===404?'Community updates will be available after the server update.':data?.error??'Could not load community updates.');
  return data as T;
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort)}
}
export function mergeGrindItems(current:GrindItem[],incoming:GrindItem[]):GrindItem[]{
 const map=new Map(current.map(item=>[item.id,item]));for(const item of incoming)map.set(item.id,item);return [...map.values()];
}
export function winTimestamp(item:GrindItem,now=new Date()):string{
 // Achieved date stays visible: a historical achievement shared now isn't "just now".
 const day=now.toISOString().slice(0,10);
 if(item.occurredOn!==day){const date=new Date(item.occurredOn+'T12:00:00Z');return Number.isFinite(date.getTime())?date.toLocaleDateString(undefined,{month:'short',day:'numeric',timeZone:'UTC'}):item.occurredOn;}
 if(item.type==='community_run')return 'Today · UTC';
 const minutes=Math.max(0,Math.floor((now.getTime()-Date.parse(item.publishedAt))/60000));
 if(!Number.isFinite(minutes))return 'Today';if(minutes<1)return 'Just shared';if(minutes<60)return `${minutes}m ago`;if(minutes<1440)return `${Math.floor(minutes/60)}h ago`;return 'Today';
}
export const grind={
 feed:async(token:string,cursor?:string,signal?:AbortSignal):Promise<GrindPage>=>{
  const data=await request<GrindPage>(token,'/feed?limit=15'+(cursor?'&cursor='+encodeURIComponent(cursor):''),'GET',undefined,signal);
  if(!data||!Array.isArray(data.items)||(data.nextCursor!==null&&typeof data.nextCursor!=='string')||data.items.some(item=>!item||typeof item.id!=='string'||typeof item.text!=='string'||typeof item.type!=='string'||typeof item.occurredOn!=='string'||typeof item.publishedAt!=='string'))throw new Error('Could not read community updates.');
  return data;
 },
 sharing:(t:string)=>request<GrindSharing>(t,'/sharing'),
 updateSharing:(t:string,body:Partial<GrindSharing>)=>request<GrindSharing>(t,'/sharing','PATCH',body),
 milestones:(t:string)=>request<{items:GrindMilestone[];sharingEnabled:boolean}>(t,'/milestones'),
 share:(t:string,item:GrindMilestone)=>request<GrindMilestone>(t,`/milestones/${encodeURIComponent(item.id)}/share`,'POST',{expectedText:item.text}),
 withdraw:(t:string,id:string)=>request<null>(t,`/milestones/${encodeURIComponent(id)}/share`,'DELETE'),
};

// Keep the reading order during polling, but remove cached rows that the latest
// page proves are no longer eligible. New IDs are offered through "New wins".
export function updateVisibleWins(current:GrindItem[],page:GrindPage):GrindItem[]{
 const updates=new Map(page.items.map(item=>[item.id,item]));const last=page.items[page.items.length-1];
 return current.filter(item=>{
  if(updates.has(item.id))return true;
  if(!page.nextCursor||!last)return false;
  const at=Date.parse(item.publishedAt),cutoff=Date.parse(last.publishedAt);
  return at<cutoff||(at===cutoff&&item.id<last.id);
 }).map(item=>updates.get(item.id)??item);
}
