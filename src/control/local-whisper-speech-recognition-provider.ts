import {constants} from 'node:fs';
import {access, mkdtemp, mkdir, readFile, rm, stat, writeFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {tmpdir} from 'node:os';
import path from 'node:path';
import type {CapabilityHealth, SpeechMetrics, SpeechRecognitionProvider} from './social-voice-providers.js';
import {validateAudio} from './social-voice-providers.js';

const MAX_TRANSCRIPT_BYTES=12_000;

function audioExtension(mime:string){
  switch(mime.split(';',1)[0]){
    case 'audio/wav':case 'audio/x-wav':return '.wav';
    case 'audio/ogg':return '.ogg';
    case 'audio/mpeg':return '.mp3';
    case 'audio/mp4':return '.m4a';
    case 'audio/webm':return '.webm';
    default:throw new Error('audio_format_or_size_rejected');
  }
}

function temporaryRoot(){
  if(process.env.PREFIX)return path.join(process.env.PREFIX,'tmp');
  if(process.platform==='linux')return '/var/tmp';
  return tmpdir();
}

/** Local faster-whisper through the compatible `transcribe` command-line tool. */
export class LocalWhisperSpeechRecognitionProvider implements SpeechRecognitionProvider {
  readonly id='local-whisper';

  constructor(private readonly command:string,private readonly model='base'){
    if(!path.isAbsolute(command)||command.length>2048||!model.trim()||model.length>64||!/^[A-Za-z0-9._-]+$/.test(model))throw new Error('local_whisper_configuration_invalid');
  }

  capabilities(){return {transcribe:true,languages:['auto']};}

  async health():Promise<CapabilityHealth>{
    try{
      await access(this.command,process.platform==='win32'?undefined:constants.X_OK);
      return {state:'ready',checkedAt:new Date().toISOString()};
    }catch{return {state:'unavailable',checkedAt:new Date().toISOString(),reason:'local_whisper_unavailable'};}
  }

  async transcribe(input:{bytes:Uint8Array;mime:string;signal:AbortSignal}){
    validateAudio(input.bytes,input.mime);
    if(input.signal.aborted)throw new Error('local_whisper_aborted');
    const root=temporaryRoot();
    await mkdir(root,{recursive:true});
    const directory=await mkdtemp(path.join(root,'agent-control-whisper-'));
    const source=path.join(directory,`audio${audioExtension(input.mime)}`),output=path.join(directory,'transcript.txt');
    const started=Date.now();
    try{
      await writeFile(source,input.bytes,{mode:0o600});
      await new Promise<void>((resolve,reject)=>{
        const child=spawn(this.command,[source,this.model,'txt',output],{stdio:'ignore',detached:process.platform!=='win32'});
        let settled=false,aborted=false,killTimer:NodeJS.Timeout|undefined;
        const finish=(error?:Error)=>{if(settled)return;settled=true;if(killTimer)clearTimeout(killTimer);input.signal.removeEventListener('abort',abort);if(error)reject(error);else resolve();};
        const stop=()=>{
          if(child.exitCode!==null||child.signalCode!==null)return;
          aborted=true;
          try{if(process.platform!=='win32'&&child.pid)process.kill(-child.pid,'SIGTERM');else child.kill('SIGTERM');}catch{}
          killTimer=setTimeout(()=>{try{if(process.platform!=='win32'&&child.pid)process.kill(-child.pid,'SIGKILL');else child.kill('SIGKILL');}catch{}},5000);
          killTimer.unref();
        };
        const abort=()=>stop();
        input.signal.addEventListener('abort',abort,{once:true});
        child.once('error',()=>finish(new Error('local_whisper_unavailable')));
        child.once('close',code=>finish(aborted?new Error('local_whisper_aborted'):code===0?undefined:new Error('local_whisper_failed')));
        if(input.signal.aborted)abort();
      });
      const outputInfo=await stat(output);
      if(outputInfo.size>MAX_TRANSCRIPT_BYTES)throw new Error('local_whisper_transcript_too_large');
      const text=(await readFile(output,'utf8')).trim();
      if(!text||text.length>MAX_TRANSCRIPT_BYTES)throw new Error('local_whisper_transcript_invalid');
      const metrics:SpeechMetrics={provider:this.id,host:'controller-local',model:this.model,elapsedMs:Date.now()-started,audioSeconds:null,rtf:null,firstAudioMs:null,memoryBytes:null};
      return {text,confidence:null,metrics};
    }finally{await rm(directory,{recursive:true,force:true});}
  }
}
