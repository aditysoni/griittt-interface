import React,{useState} from 'react';
import {ActionSheetIOS,Alert,Platform,TouchableOpacity} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {VoiceLogModal} from './VoiceLogButton';
import {useTheme} from './ThemeContext';
import type {VoiceDomain} from '../lib/voiceApi';
import {today} from '../lib/api';
export function GrindVoiceButton({token,onSaved}:{token:string|null;onSaved:()=>void}){
 const {theme}=useTheme();const [domain,setDomain]=useState<VoiceDomain|null>(null);
 function choose(){if(Platform.OS==='ios')ActionSheetIOS.showActionSheetWithOptions({title:'What would you like to log?',options:['Cancel','Food','Physical activity'],cancelButtonIndex:0},index=>{if(index===1)setDomain('food');if(index===2)setDomain('physical')});else Alert.alert('Voice Log','What would you like to log?',[{text:'Food',onPress:()=>setDomain('food')},{text:'Physical activity',onPress:()=>setDomain('physical')},{text:'Cancel',style:'cancel'}]);}
 return <><TouchableOpacity accessibilityRole="button" accessibilityLabel="Voice Log. Choose food or physical activity" disabled={!token} onPress={choose} style={{width:44,height:44,borderRadius:22,alignItems:'center',justifyContent:'center',backgroundColor:theme.accent,opacity:token?1:.5}}><Ionicons name="mic-outline" size={23} color={theme.accentText}/></TouchableOpacity>
 {domain&&<VoiceLogModal domain={domain} token={token} date={today()} onClose={()=>setDomain(null)} onSaved={()=>onSaved()}/>}
 </>;
}
