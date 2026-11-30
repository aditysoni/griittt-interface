import React,{useState} from 'react';
import {Text,View,TouchableOpacity} from 'react-native';
import {LinearGradient} from 'expo-linear-gradient';
import {DashboardExperience} from '../lib/dashboard';
export function DashboardScoreCard({data}:{data:DashboardExperience}){
 const [domain,setDomain]=useState('physical');const score=data.scores.find(s=>s.id===domain);
 return <LinearGradient colors={['#303B17','#171A11','#171A11']} start={{x:1,y:0}} end={{x:0,y:1}} style={{borderRadius:20,borderWidth:1,borderColor:'#373B2A',padding:16}}>
 <View style={{flexDirection:'row',alignItems:'center',gap:6}}><Text style={{flex:1,color:'#FAF9F3',fontFamily:'Inter_700Bold',fontSize:14}}>Your score</Text><View style={{flexDirection:'row',borderRadius:22,backgroundColor:'#393D2D',padding:2}}>{(['physical','discipline','food'] as const).map(id=><TouchableOpacity key={id} accessibilityRole="tab" accessibilityState={{selected:domain===id}} onPress={()=>setDomain(id)} style={{minHeight:44,paddingHorizontal:9,borderRadius:22,justifyContent:'center',backgroundColor:domain===id?'#FBF9F2':'transparent'}}><Text style={{fontFamily:'Inter_600SemiBold',fontSize:10,color:domain===id?'#14110D':'#CFD1C5'}}>{id[0].toUpperCase()+id.slice(1)}</Text></TouchableOpacity>)}</View></View>
 <View style={{flexDirection:'row',alignItems:'baseline',gap:8,marginTop:4}}><Text style={{fontSize:60,fontFamily:'Inter_800ExtraBold',color:score?.value===0?'#EF4444':'#EBA22B',letterSpacing:-2}}>{score?.value??'—'}</Text><Text style={{color:'#929787',fontSize:14}}>/100</Text></View>
 <Text style={{color:'#A9AD9C',fontSize:12,marginBottom:18}}>{score?.sample?`${data.window.days===1?'Today':data.window.days===7?'Weekly average':'Past 30 days average'} · ${score.sample} recorded ${score.sample===1?'day':'days'}`:'No score recorded yet'}</Text>
 <View style={{flexDirection:'row',alignItems:'flex-end',gap:data.window.days>7?3:12,height:73}}>{score?.series.map((day,i)=><View key={day.date} style={{flex:1,alignItems:'center',height:73,justifyContent:'flex-end'}}><View accessibilityLabel={`${day.date}: ${day.value===null?'not recorded':day.value}`} style={{height:day.value===null?2:Math.max(3,day.value*.47),width:'75%',maxWidth:30,borderRadius:3,backgroundColor:day.value===null?'#393D2D':'#B8F23A'}}/><Text style={{height:20,marginTop:5,fontSize:10,color:'#A9AD9C'}}>{data.window.days<8||i%5===0?Number(day.date.slice(-2)):''}</Text></View>)}</View>
 </LinearGradient>;
}
