import {constants} from 'node:fs';
import {access, mkdtemp, mkdir, readFile, rm, stat} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {tmpdir} from 'node:os';
import path from 'node:path';
import type {CapabilityHealth, SpeechMetrics, SpeechProvider, VoiceIdentity} from './social-voice-providers.js';
import {validateAudio, validateVoice} from './social-voice-providers.js';

const MAX_SPOKEN_TEXT=4_000,MAX_AUDIO_BYTES=8*1024*1024;
const PLAYBACK_PREROLL_MS=1_000;

function addPlaybackPreroll(bytes:Buffer){
  if(bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,12)!=='WAVE')throw new Error('local_espeak_audio_invalid');
  let format:number|undefined,sampleRate:number|undefined,blockAlign:number|undefined,dataOffset=-1,dataLength=-1;
  for(let offset=12;offset+8<=bytes.length;){
    const id=bytes.toString('ascii',offset,offset+4),length=bytes.readUInt32LE(offset+4),start=offset+8;
    if(start+length>bytes.length)throw new Error('local_espeak_audio_invalid');
    if(id==='fmt '&&length>=16){format=bytes.readUInt16LE(start);sampleRate=bytes.readUInt32LE(start+4);blockAlign=bytes.readUInt16LE(start+12);}
    if(id==='data'){dataOffset=start;dataLength=length;break;}
    offset=start+length+(length%2);
  }
  if(format!==1||!sampleRate||!blockAlign||dataOffset<0||dataLength<0)throw new Error('local_espeak_audio_invalid');
  const silenceLength=Math.ceil(PLAYBACK_PREROLL_MS*sampleRate/1000/blockAlign)*blockAlign;
  if(bytes.length+silenceLength>MAX_AUDIO_BYTES)throw new Error('local_espeak_audio_invalid');
  const output=Buffer.concat([bytes.subarray(0,dataOffset),Buffer.alloc(silenceLength),bytes.subarray(dataOffset)]);
  output.writeUInt32LE(output.length-8,4);
  output.writeUInt32LE(dataLength+silenceLength,dataOffset-4);
  return output;
}

function temporaryRoot(){
  if(process.env.PREFIX)return path.join(process.env.PREFIX,'tmp');
  if(process.platform==='linux')return '/var/tmp';
  return tmpdir();
}

/** Local eSpeak NG synthesis for installations without a browser or remote TTS service. */
export class LocalEspeakSpeechProvider implements SpeechProvider {
  readonly id='local-espeak';

  constructor(private readonly command:string,private readonly voice:VoiceIdentity,private readonly voiceName='en-gb',private readonly speed=165){
    validateVoice(voice);
    if(!path.isAbsolute(command)||command.length>2048||voice.provider!==this.id||! /^[A-Za-z0-9][A-Za-z0-9_-]{0,40}$/.test(voiceName)||!Number.isInteger(speed)||speed<80||speed>450)throw new Error('local_espeak_configuration_invalid');
  }

  capabilities(){return {synthesize:true,design:false,clone:false,streaming:false};}

  async health():Promise<CapabilityHealth>{
    try{await access(this.command,process.platform==='win32'?undefined:constants.X_OK);return {state:'ready',checkedAt:new Date().toISOString()};}
    catch{return {state:'unavailable',checkedAt:new Date().toISOString(),reason:'local_espeak_unavailable'};}
  }

  async voices(){return [structuredClone(this.voice)];}

  async synthesize(input:{text:string;voice:VoiceIdentity;signal:AbortSignal}){
    validateVoice(input.voice);
    if(input.voice.id!==this.voice.id||input.voice.provider!==this.voice.provider||input.voice.modelRevision!==this.voice.modelRevision||input.voice.seed!==this.voice.seed)throw new Error('local_espeak_voice_not_configured');
    if(!input.text.trim()||input.text.length>MAX_SPOKEN_TEXT)throw new Error('local_espeak_text_invalid');
    if(input.signal.aborted)throw new Error('local_espeak_aborted');
    const root=temporaryRoot();await mkdir(root,{recursive:true});
    const directory=await mkdtemp(path.join(root,'agent-control-espeak-')),output=path.join(directory,'speech.wav'),started=Date.now();
    try{
      await new Promise<void>((resolve,reject)=>{
        const child=spawn(this.command,['-v',this.voiceName,'-s',String(this.speed),'-w',output,'--stdin'],{stdio:['pipe','ignore','ignore'],detached:process.platform!=='win32'});
        let settled=false,aborted=false,killTimer:NodeJS.Timeout|undefined;
        const finish=(error?:Error)=>{if(settled)return;settled=true;if(killTimer)clearTimeout(killTimer);input.signal.removeEventListener('abort',abort);if(error)reject(error);else resolve();};
        const stop=()=>{if(child.exitCode!==null||child.signalCode!==null)return;aborted=true;try{if(process.platform!=='win32'&&child.pid)process.kill(-child.pid,'SIGTERM');else child.kill('SIGTERM');}catch{}killTimer=setTimeout(()=>{try{if(process.platform!=='win32'&&child.pid)process.kill(-child.pid,'SIGKILL');else child.kill('SIGKILL');}catch{}},5000);killTimer.unref();};
        const abort=()=>stop();
        input.signal.addEventListener('abort',abort,{once:true});
        child.once('error',()=>finish(new Error('local_espeak_unavailable')));
        child.once('close',code=>finish(aborted?new Error('local_espeak_aborted'):code===0?undefined:new Error('local_espeak_failed')));
        child.stdin.on('error',()=>{});
        child.stdin.end(input.text);
        if(input.signal.aborted)abort();
      });
      const info=await stat(output);if(info.size<44||info.size>MAX_AUDIO_BYTES)throw new Error('local_espeak_audio_invalid');
      const bytes=addPlaybackPreroll(await readFile(output));validateAudio(bytes,'audio/wav');
      const metrics:SpeechMetrics={provider:this.id,host:'controller-local',model:this.voice.modelRevision,elapsedMs:Date.now()-started,audioSeconds:null,rtf:null,firstAudioMs:null,memoryBytes:null};
      return {bytes,mime:'audio/wav',metrics};
    }finally{await rm(directory,{recursive:true,force:true});}
  }
}
