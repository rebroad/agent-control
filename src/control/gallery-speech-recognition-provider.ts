import type {CapabilityHealth, SpeechMetrics, SpeechRecognitionProvider} from './social-voice-providers.js';
import {readBoundedResponse, validateAudio} from './social-voice-providers.js';

/** Gallery transcription over a loopback-only SSH forward to an authorized private device. */
export class GallerySpeechRecognitionProvider implements SpeechRecognitionProvider {
  constructor(private readonly url: string, private readonly model: string, private readonly request: typeof fetch = fetch) {
    const endpoint=new URL(url);
    if(!['127.0.0.1','localhost','[::1]'].includes(endpoint.hostname)||endpoint.protocol!=='http:'||endpoint.username||endpoint.password||endpoint.search||endpoint.hash||!model.trim()||model.length>256)throw new Error('gallery_speech_configuration_invalid');
  }
  readonly id='gallery';
  capabilities(){return {transcribe:true,languages:['en']};}
  async health():Promise<CapabilityHealth>{
    try{
      const response=await this.request(this.url.replace(/\/$/,'')+'/health',{signal:AbortSignal.timeout(3000),redirect:'error'});
      if(!response.ok)throw new Error('gallery_unavailable');
      await readBoundedResponse(response,16*1024);
      return {state:'ready',checkedAt:new Date().toISOString()};
    }catch{return {state:'unavailable',checkedAt:new Date().toISOString(),reason:'gallery_unavailable'};}
  }
  async transcribe(input:{bytes:Uint8Array;mime:string;signal:AbortSignal}){
    validateAudio(input.bytes,input.mime);
    const started=Date.now(),response=await this.request(this.url.replace(/\/$/,'')+'/v1/audio/transcriptions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:this.model,prompt:'Transcribe the audio exactly.',audio_base64:Buffer.from(input.bytes).toString('base64')}),signal:input.signal,redirect:'error'});
    if(!response.ok)throw new Error('gallery_transcription_failed');
    let result:any;try{result=JSON.parse((await readBoundedResponse(response,64*1024)).toString('utf8'));}catch{throw new Error('gallery_transcription_invalid');}
    if(typeof result.text!=='string'||!result.text.trim()||result.text.length>12000)throw new Error('gallery_transcription_invalid');
    const metrics:SpeechMetrics={provider:'gallery',host:'flip7-private-network',model:this.model,elapsedMs:Date.now()-started,audioSeconds:null,rtf:null,firstAudioMs:null,memoryBytes:null};
    return {text:result.text,confidence:null,metrics};
  }
}
