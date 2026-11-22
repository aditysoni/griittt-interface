import React,{useCallback,useEffect,useState} from 'react';
import {ActivityIndicator,Alert,AppState,Modal,Platform,RefreshControl,ScrollView,Text,TouchableOpacity,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useIsFocused} from '@react-navigation/native';
import {useRouter} from 'expo-router';
import {Ionicons} from '@expo/vector-icons';
import {useAuth} from '../../lib/auth';
import {today} from '../../lib/api';
import {dashboard,DashboardDomain,DashboardPayload,DashboardSection,dashboardTimezone} from '../../lib/dashboard';
import {useTheme} from '../../components/ThemeContext';
import {AskGritttButton} from '../../components/AskGritttButton';
import {DashboardDetails} from '../../components/DashboardDetails';
const serif=Platform.OS==='ios'?'Georgia':'serif';
export default function ProfileScreen(){
 const {token,logout}=useAuth(),{theme,toggleMode}=useTheme();const router=useRouter(),focused=useIsFocused();
 const [foreground,setForeground]=useState(AppState.currentState==='active'),[data,setData]=useState<DashboardPayload|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState<string|null>(null),[refreshing,setRefreshing]=useState(false),[version,setVersion]=useState(0),[section,setSection]=useState<DashboardSection|null>(null),[settings,setSettings]=useState(false);
 useEffect(()=>{const sub=AppState.addEventListener('change',value=>setForeground(value==='active'));return()=>sub.remove()},[]);
 useEffect(()=>{setData(null);setError(null);setLoading(!!token)},[token]);
 useEffect(()=>{if(!token||!focused||!foreground)return;const abort=new AbortController();dashboard.read(token,'overview',today(),dashboardTimezone(),abort.signal).then(result=>{if(!abort.signal.aborted){setData(result);setError(null)}}).catch(e=>{if(!abort.signal.aborted)setError(e.message??'Could not load your dashboard')}).finally(()=>{if(!abort.signal.aborted){setLoading(false);setRefreshing(false)}});return()=>abort.abort()},[token,focused,foreground,version]);
 const refresh=()=>{setRefreshing(true);setVersion(v=>v+1)};
 const advanced=()=>{setSection(null);setSettings(false);router.push('/dashboard-details')};
 function open(domain:DashboardDomain){setSection(null);router.push(domain==='habits'?'/(tabs)':domain==='physical'?'/(tabs)/strength':'/(tabs)/fuel')}
 function signOut(){setSettings(false);Alert.alert('Sign out?','Your saved records will remain in your account.',[{text:'Cancel',style:'cancel'},{text:'Sign out',style:'destructive',onPress:()=>void logout()}])}
 const mirrorDomain=data?.domains.find(d=>d.id===data.direction.domain)??data?.domains.find(d=>d.recordCount>0);
 const card={marginBottom:16,padding:20,borderRadius:24,borderWidth:1,borderColor:theme.border,backgroundColor:theme.card};
 return <SafeAreaView edges={['top']} style={{flex:1,backgroundColor:theme.bg}}>
  <View style={{paddingHorizontal:20,paddingTop:8,paddingBottom:16,flexDirection:'row',alignItems:'center',gap:10}}><Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit style={{flex:1,fontSize:25,fontFamily:'Inter_800ExtraBold',letterSpacing:-.5,color:theme.text}}>Your overview</Text><AskGritttButton screen="progress" compact appearance="outline"/><TouchableOpacity accessibilityRole="button" accessibilityLabel="Open settings" onPress={()=>setSettings(true)} style={{width:44,height:44,borderRadius:22,borderWidth:1,borderColor:theme.borderStrong,alignItems:'center',justifyContent:'center'}}><Ionicons name="settings-outline" size={21} color={theme.text}/></TouchableOpacity></View>
  <ScrollView contentContainerStyle={{paddingHorizontal:18,paddingBottom:28}} showsVerticalScrollIndicator={false} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.text}/>}>
   {error&&<View style={{padding:18,marginBottom:16,borderWidth:1,borderColor:theme.border,borderRadius:18,gap:10}}><Text style={{fontSize:13,lineHeight:20,color:theme.textSecondary}}>{error}</Text><TouchableOpacity accessibilityRole="button" onPress={refresh} style={{minHeight:44,justifyContent:'center'}}><Text style={{color:theme.text,fontSize:13,fontFamily:'Inter_700Bold'}}>Try again</Text></TouchableOpacity>{!data&&<TouchableOpacity accessibilityRole="button" onPress={advanced} style={{minHeight:44,justifyContent:'center'}}><Text style={{color:theme.text,fontSize:13}}>Open detailed overview ↗</Text></TouchableOpacity>}</View>}
   {loading&&!data?<View style={{height:250,justifyContent:'center'}}><ActivityIndicator color={theme.text}/></View>:data&&<>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel="Hawk Eye. View Habits, Physical and Health" onPress={()=>setSection('overview')} activeOpacity={.85} style={card}>
     <View style={{flexDirection:'row',alignItems:'center',gap:12}}><Text style={{flex:1,fontSize:24,fontFamily:serif,color:theme.text}}>Hawk Eye</Text><Ionicons name="arrow-up-outline" style={{transform:[{rotate:'45deg'}]}} size={22} color={theme.text}/></View>
     <Text style={{fontSize:12,color:theme.textSecondary,marginTop:5,marginBottom:16}}>Your week at a glance · past 7 days</Text>
     {data.domains.map((domain,index)=><View key={domain.id} style={{flexDirection:'row',alignItems:'center',gap:12,paddingVertical:10,borderTopWidth:index?1:0,borderColor:theme.border}}><Text style={{width:64,fontSize:13,fontFamily:'Inter_700Bold',color:theme.text}}>{domain.label}</Text><Text style={{flex:1,fontSize:13,lineHeight:19,color:theme.textSecondary}}>{domain.summary}</Text></View>)}
    </TouchableOpacity>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel="Your direction and a reflection of your recorded actions" onPress={()=>setSection('direction')} activeOpacity={.85} style={card}>
     <Text style={{fontSize:10,letterSpacing:1.4,fontFamily:'Inter_600SemiBold',color:theme.textSecondary}}>WHAT YOU’RE WORKING TOWARD</Text><Text style={{fontSize:22,lineHeight:29,fontFamily:serif,color:theme.text,marginTop:11}}>{data.direction.title??'Choose what matters to you.'}</Text>
     <View style={{marginTop:18,paddingTop:16,borderTopWidth:1,borderColor:theme.border,gap:7}}><Text style={{fontSize:11,color:theme.textSecondary}}>Your week, reflected</Text><Text style={{fontSize:14,lineHeight:21,color:theme.text}}>{mirrorDomain?`${mirrorDomain.label}: ${mirrorDomain.summary}.`:'Your recorded actions will appear here as you begin logging.'}</Text></View>
     <View style={{flexDirection:'row',alignItems:'center',gap:10,marginTop:17}}><View style={{width:5,height:5,borderRadius:3,backgroundColor:theme.accent}}/><Text style={{flex:1,fontSize:13,fontFamily:'Inter_700Bold',color:theme.text}}>{data.direction.title?'Choose your next small step':'Set your direction'}</Text><Ionicons name="arrow-forward" size={17} color={theme.text}/></View>
    </TouchableOpacity>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel="Explore patterns across Habits, Physical and Health" onPress={()=>setSection('patterns')} activeOpacity={.85} style={card}><View style={{flexDirection:'row',alignItems:'center',gap:12}}><Text style={{flex:1,fontSize:24,fontFamily:serif,color:theme.text}}>Your patterns</Text><Ionicons name="arrow-up-outline" style={{transform:[{rotate:'45deg'}]}} size={22} color={theme.text}/></View><Text numberOfLines={3} style={{fontSize:13,lineHeight:20,color:theme.textSecondary,marginTop:10}}>{data.patternPreview.text}</Text></TouchableOpacity>
   </>}
  </ScrollView>
  {section&&token&&<DashboardDetails token={token} section={section} summary={data} onClose={()=>setSection(null)} onChanged={()=>setVersion(v=>v+1)} onOpen={open} onAdvanced={advanced}/>}
  <Modal visible={settings} animationType="slide" presentationStyle="pageSheet" onRequestClose={()=>setSettings(false)}><SafeAreaView edges={['bottom']} style={{flex:1,backgroundColor:theme.bg,padding:22}}><View style={{flexDirection:'row',alignItems:'center',marginBottom:15}}><Text style={{flex:1,fontSize:24,fontFamily:'Inter_800ExtraBold',color:theme.text}}>Settings</Text><TouchableOpacity accessibilityRole="button" accessibilityLabel="Close settings" onPress={()=>setSettings(false)} style={{width:44,height:44,alignItems:'center',justifyContent:'center'}}><Ionicons name="close" size={23} color={theme.text}/></TouchableOpacity></View>{[{label:'Edit profile',action:()=>{setSettings(false);router.push('/edit-profile')}},{label:'Detailed charts & Apple Health',action:advanced},{label:'Your plans',action:()=>{setSettings(false);router.push('/plans')}},{label:theme.isDark?'Use light appearance':'Use dark appearance',action:toggleMode},{label:'Sign out',action:signOut}].map(option=><TouchableOpacity key={option.label} accessibilityRole="button" onPress={option.action} style={{minHeight:58,justifyContent:'center',borderBottomWidth:1,borderColor:theme.border}}><Text style={{fontSize:15,color:theme.text}}>{option.label}</Text></TouchableOpacity>)}</SafeAreaView></Modal>
 </SafeAreaView>;
}
