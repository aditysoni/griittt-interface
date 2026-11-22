import React,{useEffect,useRef,useState} from 'react';
import {ActivityIndicator,FlatList,Platform,StyleSheet,Text,TouchableOpacity,useWindowDimensions,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import type {Challenge} from '../lib/api';
import {useTheme} from './ThemeContext';
const serif=Platform.OS==='ios'?'Georgia':'serif';
const numeral=Platform.OS==='ios'?'Didot':'serif';
type Props={challenges:Challenge[];loading:boolean;error:boolean;onRetry:()=>void;onBrowse:()=>void;onOpen:(c:Challenge)=>void;onLog:(c:Challenge)=>void};
export function GrindChallengeCarousel({challenges,loading,error,onRetry,onBrowse,onOpen,onLog}:Props){
 const {theme}=useTheme();const {width}=useWindowDimensions();const pages=useRef<FlatList<Challenge>>(null);const [selected,setSelected]=useState(0);
 const safeIndex=Math.min(selected,Math.max(0,challenges.length-1));
 const ids=challenges.map(c=>c.id).join(':');
 useEffect(()=>{setSelected(0);pages.current?.scrollToOffset({offset:0,animated:false})},[ids,width]);
 function next(){const index=(safeIndex+1)%challenges.length;setSelected(index);pages.current?.scrollToOffset({offset:index*width,animated:true})}
 if(loading)return <View style={{height:270,justifyContent:'center'}}><ActivityIndicator color={theme.text}/></View>;
 if(!challenges.length)return <View style={{marginHorizontal:22,marginBottom:24,padding:20,borderRadius:24,borderWidth:1,borderColor:theme.borderStrong,backgroundColor:theme.card,gap:16}}><Text style={{fontSize:10,letterSpacing:1.4,color:theme.textSecondary,fontFamily:'Inter_600SemiBold'}}>YOUR NEXT CHALLENGE</Text><Text style={{fontSize:32,lineHeight:39,fontFamily:serif,color:theme.text}}>Start something worth showing up for.</Text><Text style={{fontSize:14,lineHeight:21,color:theme.textSecondary}}>{error?'Your challenges couldn’t be loaded. Try refreshing.':'Choose a challenge that fits your next small step.'}</Text><TouchableOpacity accessibilityRole="button" onPress={error?onRetry:onBrowse} style={[styles.action,{backgroundColor:theme.inverse,flex:0,paddingHorizontal:22,alignSelf:'flex-start'}]}><Text style={{fontSize:14,fontFamily:'Inter_700Bold',color:theme.inverseText}}>{error?'Try again':'View challenges'}</Text></TouchableOpacity></View>;
 return <View style={{marginBottom:20}}>
  <FlatList ref={pages} horizontal pagingEnabled data={challenges} keyExtractor={c=>c.id} showsHorizontalScrollIndicator={false} directionalLockEnabled scrollEnabled={challenges.length>1}
   getItemLayout={(_,index)=>({length:width,offset:index*width,index})} extraData={width}
   onMomentumScrollEnd={event=>setSelected(Math.max(0,Math.min(challenges.length-1,Math.round(event.nativeEvent.contentOffset.x/width))))}
   renderItem={({item:c,index})=><View style={{width,paddingHorizontal:22}}><View style={{padding:18,borderRadius:24,borderWidth:1,borderColor:theme.borderStrong,backgroundColor:theme.card}}>
    <Text style={{fontSize:10,letterSpacing:1.3,color:theme.textSecondary,fontFamily:'Inter_600SemiBold'}}>YOUR CURRENT CHALLENGE</Text>
    <View style={{flexDirection:'row',alignItems:'center',gap:14,marginVertical:5}}><Text adjustsFontSizeToFit minimumFontScale={.7} style={{fontSize:c.daysDone>=100?76:90,lineHeight:96,fontFamily:numeral,letterSpacing:-4,color:theme.text}}>{c.daysDone}</Text><Text style={{fontSize:22,lineHeight:27,fontFamily:serif,color:theme.text}}>days{'\n'}showing up</Text></View>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Open ${c.title} challenge details`} onPress={()=>onOpen(c)} style={{flexDirection:'row',alignItems:'center',gap:8,minHeight:44}}><Text numberOfLines={2} style={{flexShrink:1,fontSize:21,lineHeight:27,letterSpacing:-.5,fontFamily:'Inter_800ExtraBold',color:theme.text}}>{c.title}</Text><Ionicons name="arrow-up-outline" size={24} color={theme.text} style={{transform:[{rotate:'45deg'}]}}/></TouchableOpacity>
    <Text style={{fontSize:13,lineHeight:18,color:theme.textSecondary,marginTop:2}}>{c.daysDone} of {c.durationDays} days recorded</Text>
    <View accessible accessibilityRole="progressbar" accessibilityLabel={`${c.title} progress`} accessibilityValue={{min:0,max:c.durationDays,now:Math.min(c.durationDays,c.daysDone)}} style={{height:4,backgroundColor:theme.surfaceStrong,borderRadius:2,marginTop:13,overflow:'hidden'}}><View style={{height:4,borderRadius:2,backgroundColor:theme.accent,width:`${Math.min(100,Math.max(0,c.daysDone/Math.max(1,c.durationDays)*100))}%`}}/></View>
    <View style={{flexDirection:'row',gap:10,marginTop:18}}><TouchableOpacity accessibilityRole="button" onPress={()=>onLog(c)} style={[styles.action,{backgroundColor:theme.inverse}]}><Text style={{fontSize:13,fontFamily:'Inter_700Bold',color:theme.inverseText}}>Log today</Text></TouchableOpacity><TouchableOpacity accessibilityRole="button" onPress={onBrowse} style={[styles.action,{borderWidth:1,borderColor:theme.text}]}><Text style={{fontSize:13,fontFamily:'Inter_700Bold',color:theme.text}}>View challenges</Text></TouchableOpacity></View>
   </View></View>}
  />
  {challenges.length>1&&<View style={{alignItems:'center',marginTop:9,gap:5}}><TouchableOpacity accessibilityRole="button" accessibilityLabel={`Challenge ${safeIndex+1} of ${challenges.length}. Swipe or tap to show the next challenge`} onPress={next} style={{minHeight:44,paddingHorizontal:15,borderRadius:22,borderWidth:1,borderColor:theme.border,flexDirection:'row',alignItems:'center',gap:8}}><Ionicons name="swap-horizontal-outline" size={16} color={theme.textSecondary}/><Text style={{fontSize:12,color:theme.textSecondary,fontFamily:'Inter_500Medium'}}>Swipe for other challenges</Text><Text style={{fontSize:11,color:theme.textSecondary}}>{safeIndex+1}/{challenges.length}</Text></TouchableOpacity></View>}
  {error&&<TouchableOpacity accessibilityRole="button" onPress={onRetry} style={{minHeight:44,justifyContent:'center',paddingHorizontal:22}}><Text style={{fontSize:12,color:theme.textSecondary}}>Couldn’t refresh your challenges · Retry</Text></TouchableOpacity>}
 </View>;
}
const styles=StyleSheet.create({action:{flex:1,minHeight:44,borderRadius:24,alignItems:'center',justifyContent:'center',paddingHorizontal:10,paddingVertical:10}});
