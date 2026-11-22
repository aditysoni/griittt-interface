import React,{useCallback,useEffect,useRef,useState} from 'react';
import {ActivityIndicator,Alert,AppState,FlatList,Platform,RefreshControl,StyleSheet,Text,TouchableOpacity,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useIsFocused} from '@react-navigation/native';
import {useRouter} from 'expo-router';
import {Ionicons} from '@expo/vector-icons';
import {useAuth} from '../../lib/auth';
import {Challenge,challenges,today} from '../../lib/api';
import {GrindItem,winTimestamp} from '../../lib/grind';
import {useGrindFeed} from '../../hooks/useGrindFeed';
import {useTheme} from '../../components/ThemeContext';
import {AskGritttButton} from '../../components/AskGritttButton';
import {ChallengeDetailModal} from '../../components/ChallengeLibraryScreen';
import {GrindVoiceButton} from '../../components/GrindVoiceButton';
import {GrindSharingSheet} from '../../components/GrindSharingSheet';
import {GrindChallengeCarousel} from '../../components/GrindChallengeCarousel';
const editorial=Platform.OS==='ios'?'Georgia':'serif';

function WinRow({item}:{item:GrindItem}){
 const {theme}=useTheme();
 const chunks=item.text.split(/(\d+(?:\.\d+)?(?:[ -](?:day|days|km))?)/g);
 return <View style={[s.row,{backgroundColor:theme.card}]}>
  <View style={[s.orb,{backgroundColor:theme.accent+'44',shadowColor:theme.accent}]}><View style={{width:8,height:8,borderRadius:4,backgroundColor:theme.accent}}/></View>
  <View style={{flex:1,minWidth:0,gap:4}}><Text style={{fontSize:14,lineHeight:20,fontFamily:'Inter_400Regular',color:theme.text}}>{chunks.map((chunk,i)=><Text key={i} style={/^\d/.test(chunk)?{fontFamily:'Inter_700Bold'}:undefined}>{chunk}</Text>)}</Text><Text style={{fontSize:11,lineHeight:16,color:theme.textSecondary}}>{winTimestamp(item)}</Text></View>
 </View>;
}
export default function GrindScreen(){
 const {token}=useAuth(),{theme}=useTheme();const router=useRouter(),focused=useIsFocused();
 const [foreground,setForeground]=useState(AppState.currentState==='active');
 const [list,setList]=useState<Challenge[]>([]),[challengeLoading,setChallengeLoading]=useState(true),[challengeError,setChallengeError]=useState(false),[refreshing,setRefreshing]=useState(false);
 const [detail,setDetail]=useState<Challenge|null>(null),[sharing,setSharing]=useState(false);
 const viewRef=useRef<FlatList<GrindItem>>(null),challengeGeneration=useRef(0);
 const feed=useGrindFeed(token,focused&&foreground&&!detail&&!sharing);
 useEffect(()=>{const sub=AppState.addEventListener('change',state=>setForeground(state==='active'));return()=>sub.remove()},[]);
 const loadChallenges=useCallback(async()=>{if(!token)return;const version=++challengeGeneration.current;try{const data=await challenges.list(token);if(version===challengeGeneration.current){setList(data);setChallengeError(false)}}catch{if(version===challengeGeneration.current)setChallengeError(true)}finally{if(version===challengeGeneration.current)setChallengeLoading(false)}},[token]);
 useEffect(()=>{setList([]);setChallengeLoading(!!token);setChallengeError(false);return()=>{challengeGeneration.current++}},[token]);
 useEffect(()=>{if(focused&&foreground)void loadChallenges();return()=>{challengeGeneration.current++}},[focused,foreground,loadChallenges]);
 const active=list.filter(item=>item.joined&&item.status==='active');
 async function refresh(){setRefreshing(true);try{await Promise.allSettled([loadChallenges(),feed.refresh()])}finally{setRefreshing(false)}}
 function logToday(current:Challenge){const source=current.verifySource??(/\b(run|workout|gym|exercise|sport|training)\b/i.test(current.title)?'workout':current.domain==='food'?'fuel':'habit');router.push(source==='workout'?'/(tabs)/strength':source==='fuel'?'/(tabs)/fuel':'/(tabs)');}
 async function join(c:Challenge){if(!token)return;try{await challenges.join(token,c.id);setDetail(null);await loadChallenges()}catch(e:any){Alert.alert('Could not join challenge',e.message??'Please try again')}}
 function abandon(c:Challenge){Alert.alert('Leave this challenge?',c.title,[{text:'Cancel',style:'cancel'},{text:'Leave challenge',style:'destructive',onPress:async()=>{if(!token)return;try{await challenges.abandon(token,c.id);setDetail(null);await loadChallenges()}catch(e:any){Alert.alert('Could not leave challenge',e.message??'Please try again')}}}]);}
 const browse=()=>router.push('/challenge-library');
 return <SafeAreaView edges={['top']} style={{flex:1,backgroundColor:theme.bg}}>
  <View style={s.header}>
   <TouchableOpacity accessibilityRole="button" accessibilityLabel="Open profile and settings" onPress={()=>router.push('/(tabs)/profile')} style={[s.profile,{borderColor:theme.borderStrong}]}><Ionicons name="person-outline" size={23} color={theme.text}/></TouchableOpacity>
   <View style={{flex:1}}/><AskGritttButton screen="progress" date={today()} compact appearance="outline"/><GrindVoiceButton token={token} onSaved={()=>{void refresh()}}/>
  </View>
  <FlatList ref={viewRef} data={feed.items} keyExtractor={item=>item.id} renderItem={({item})=><WinRow item={item}/>}
   contentContainerStyle={{flexGrow:1}} maintainVisibleContentPosition={{minIndexForVisible:0}} showsVerticalScrollIndicator={false}
   onScroll={event=>{feed.atTop.current=event.nativeEvent.contentOffset.y<40}} scrollEventThrottle={100}
   refreshControl={<RefreshControl refreshing={refreshing||feed.refreshing} onRefresh={()=>void refresh()} tintColor={theme.text}/>}
   onEndReached={()=>{if(!feed.loading&&!feed.moreError)void feed.loadMore()}} onEndReachedThreshold={.35}
   ItemSeparatorComponent={()=><View style={{backgroundColor:theme.card,paddingHorizontal:22}}><View style={{height:StyleSheet.hairlineWidth,backgroundColor:theme.border}}/></View>}
   ListHeaderComponent={<>
    <GrindChallengeCarousel challenges={active} loading={challengeLoading} error={challengeError} onRetry={()=>void loadChallenges()} onBrowse={browse} onOpen={setDetail} onLog={logToday}/>
    <View style={[s.feedHeader,{backgroundColor:theme.card}]}>
     <View style={{flexDirection:'row',alignItems:'center',gap:8}}><Text accessibilityRole="header" style={{flex:1,fontSize:24,lineHeight:30,fontFamily:editorial,color:theme.text}}>Around GRITTT</Text><View style={{width:5,height:5,borderRadius:3,backgroundColor:feed.error?theme.textTertiary:theme.accent}}/><Text style={{fontSize:10,color:theme.textSecondary}}>{feed.fetching?'Updating':feed.error?'Retry':'Recent wins'}</Text></View>
     <Text style={{fontSize:12,lineHeight:18,color:theme.textSecondary,marginTop:4}}>Small wins. Real progress.</Text>
     {feed.error&&!!feed.items.length&&<TouchableOpacity accessibilityRole="button" onPress={()=>void feed.refresh()} style={{minHeight:44,justifyContent:'center'}}><Text style={{fontSize:12,color:theme.textSecondary}}>Couldn’t refresh · Retry</Text></TouchableOpacity>}
    </View>
   </>}
   ListEmptyComponent={<View style={{backgroundColor:theme.card,paddingHorizontal:22,paddingTop:14,paddingBottom:28,minHeight:150}}>{feed.loading?<ActivityIndicator color={theme.text}/>:<><Text style={{fontSize:15,fontFamily:'Inter_700Bold',color:theme.text,marginBottom:7}}>{feed.error?'Community updates are unavailable':'The next small win belongs here.'}</Text><Text style={{fontSize:13,lineHeight:20,color:theme.textSecondary}}>{feed.error??'Shared milestones will appear here as members make progress.'}</Text>{feed.error&&<TouchableOpacity accessibilityRole="button" onPress={()=>void feed.refresh()} style={{minHeight:44,justifyContent:'center',marginTop:6}}><Text style={{color:theme.text,fontSize:13,fontFamily:'Inter_700Bold'}}>Try again</Text></TouchableOpacity>}</>}</View>}
   ListFooterComponentStyle={{flexGrow:1,backgroundColor:theme.card}}
   ListFooterComponent={<View style={{backgroundColor:theme.card,paddingHorizontal:22,paddingBottom:28,paddingTop:8,flexGrow:1}}>{feed.loadingMore&&<ActivityIndicator color={theme.text}/>} {feed.moreError&&<TouchableOpacity accessibilityRole="button" onPress={()=>void feed.loadMore()} style={{minHeight:44,justifyContent:'center'}}><Text style={{color:theme.text,fontSize:12}}>Couldn’t load more wins · Retry</Text></TouchableOpacity>}{token&&<TouchableOpacity accessibilityRole="button" onPress={()=>setSharing(true)} style={{minHeight:44,justifyContent:'center',alignSelf:'flex-start'}}><Text style={{fontSize:12,color:theme.textSecondary}}>Community sharing <Ionicons name="arrow-forward" size={12}/></Text></TouchableOpacity>}</View>}
  />
  {!!feed.pending&&<TouchableOpacity accessibilityRole="button" accessibilityLabel="Load new community wins and return to the top" onPress={()=>{feed.applyPending();feed.atTop.current=true;viewRef.current?.scrollToOffset({offset:0,animated:true})}} style={{position:'absolute',top:70,right:22,minHeight:44,justifyContent:'center',paddingHorizontal:18,borderRadius:22,backgroundColor:theme.accent,shadowColor:theme.text,shadowOpacity:.12,shadowRadius:8,shadowOffset:{width:0,height:3}}}><Text style={{fontSize:12,fontFamily:'Inter_700Bold',color:theme.accentText}}>New wins ↑</Text></TouchableOpacity>}
  <ChallengeDetailModal challenge={detail} theme={theme} token={token} onClose={()=>setDetail(null)} onJoin={c=>void join(c)} onAbandon={abandon}/>
  {sharing&&token&&<GrindSharingSheet token={token} onClose={()=>setSharing(false)} onChanged={()=>{}}/>}

 </SafeAreaView>;
}
const s=StyleSheet.create({
 header:{paddingHorizontal:22,paddingTop:8,paddingBottom:12,flexDirection:'row',alignItems:'center',gap:10},
 profile:{width:44,height:44,borderRadius:22,borderWidth:1,alignItems:'center',justifyContent:'center'},
 hero:{paddingHorizontal:22,paddingTop:6,paddingBottom:26},
 action:{flex:1,minHeight:44,borderRadius:24,alignItems:'center',justifyContent:'center',paddingHorizontal:12,paddingVertical:10},
 feedHeader:{borderTopLeftRadius:28,borderTopRightRadius:28,paddingHorizontal:22,paddingTop:23,paddingBottom:14},
 row:{paddingHorizontal:22,paddingVertical:12,flexDirection:'row',alignItems:'flex-start',gap:14},
 orb:{width:20,height:20,borderRadius:10,alignItems:'center',justifyContent:'center',marginTop:5,shadowOpacity:.7,shadowRadius:7,shadowOffset:{width:0,height:0}},
});
