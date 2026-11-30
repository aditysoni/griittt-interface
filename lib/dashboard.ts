export type DashboardDomain='habits'|'physical'|'health';
export type DashboardSection='overview'|'direction'|'patterns';
export type DashboardPoint={id:string;title:string;text:string;kind:'recorded'|'pattern'|'missing';sample:number};
export type DomainDetails={id:DashboardDomain;label:string;summary:string;dataDays:number;recordCount:number;points:DashboardPoint[];score:null|{label:string;value:number;unit:string;sample:number;source:string}};
export type DashboardPayload={section:DashboardSection;window:{from:string;to:string;days:number;timezone:string};domains:DomainDetails[];direction:{title:string|null;domain:DashboardDomain|'all';source:string};patternPreview:{state:'ready'|'forming';text:string};limits:string[];generatedAt:string};
const BASE=`${process.env.EXPO_PUBLIC_API_BASE??'http://192.168.1.6:3001'}/api/dashboard`;
export class DashboardApiError extends Error{constructor(public status:number,message:string){super(message)}}
async function request<T>(token:string,path:string,method='GET',body?:unknown,signal?:AbortSignal):Promise<T>{
 const controller=new AbortController(),abort=()=>controller.abort();signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();const timer=setTimeout(abort,15000);
 try{const r=await fetch(BASE+path,{method,headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},signal:controller.signal,...(body===undefined?{}:{body:JSON.stringify(body)})});if(r.status===204)return null as T;const data=await r.json().catch(()=>null);if(!r.ok)throw new DashboardApiError(r.status,r.status===404?'The new dashboard needs the latest server update. Your detailed overview is still available.':data?.error??'Could not load your dashboard');return data as T}finally{clearTimeout(timer);signal?.removeEventListener('abort',abort)}
}
export const dashboard={
 read:async(token:string,section:DashboardSection,endDate:string,timezone:string,signal?:AbortSignal)=>{const data=await request<DashboardPayload>(token,`/${section}?endDate=${encodeURIComponent(endDate)}&timezone=${encodeURIComponent(timezone)}`,'GET',undefined,signal);if(!data||!Array.isArray(data.domains)||['habits','physical','health'].some(id=>!data.domains.some(d=>d.id===id))||!data.direction||!data.window)throw new Error('Could not read your dashboard');return data},
 direction:(token:string,title:string,domain:DashboardDomain|'all')=>request(token,'/direction','PUT',{title,domain}),
};
export function dashboardTimezone(){try{return Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC'}catch{return 'UTC'}}

export type ConversationSection='want'|'becoming'|'change';
export type DashboardExperience={direction:DashboardPayload['direction'];window:{from:string;to:string;days:number;timezone:string};observationWindow:{from:string;to:string;days:number};scores:{id:'physical'|'discipline'|'food';value:number|null;sample:number;series:{date:string;value:number|null}[]}[];cards:{id:ConversationSection;label:string;title:string;opening:string;suggestions:string[]}[];evidence:{id:DashboardDomain;label:string;summary:string;points:DashboardPoint[]}[]};
export const dashboardExperience=(token:string,period:'day'|'week'|'month',signal?:AbortSignal)=>request<DashboardExperience>(token,`/experience?endDate=${new Date().toLocaleDateString('en-CA')}&timezone=${encodeURIComponent(dashboardTimezone())}&period=${period}`,'GET',undefined,signal);
