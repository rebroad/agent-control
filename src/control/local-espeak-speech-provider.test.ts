import assert from 'node:assert/strict';
import {chmod, mkdtemp, rm, writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {LocalEspeakSpeechProvider} from './local-espeak-speech-provider.js';
import type {VoiceIdentity} from './social-voice-providers.js';

const voice:VoiceIdentity={id:'en-gb',kind:'generic',provider:'local-espeak',modelRevision:'espeak-ng-test',seed:0};

test('local eSpeak passes text on stdin and returns bounded WAV audio',async()=>{
  const root=await mkdtemp(path.join(process.platform==='linux'?'/var/tmp':os.tmpdir(),'agent-control-espeak-test-'));
  try{
    const command=path.join(root,'fake-espeak');
    await writeFile(command,`#!/usr/bin/env node\nconst fs=require('node:fs');const a=process.argv;const out=a[a.indexOf('-w')+1];let text='';process.stdin.setEncoding('utf8');process.stdin.on('data',x=>text+=x);process.stdin.on('end',()=>{if(!a.includes('--stdin')||text!=='Mallow test')process.exit(2);const wav=Buffer.alloc(44);wav.write('RIFF',0);wav.write('WAVE',8);fs.writeFileSync(out,wav)});\n`,{mode:0o700});
    await chmod(command,0o700);
    const provider=new LocalEspeakSpeechProvider(command,voice,'en-gb',165);
    const result=await provider.synthesize({text:'Mallow test',voice,signal:AbortSignal.timeout(2000)});
    assert.equal(result.mime,'audio/wav');
    assert.equal(Buffer.from(result.bytes).subarray(0,4).toString(),'RIFF');
    assert.equal(result.metrics.provider,'local-espeak');
    assert.deepEqual(await provider.health().then(x=>x.state),'ready');
  }finally{await rm(root,{recursive:true,force:true});}
});

test('local eSpeak rejects an unconfigured voice before spawning',async()=>{
  const provider=new LocalEspeakSpeechProvider('/no/such/espeak-ng',voice);
  await assert.rejects(()=>provider.synthesize({text:'Mallow test',voice:{...voice,seed:1},signal:new AbortController().signal}),/local_espeak_voice_not_configured/);
  assert.equal((await provider.health()).state,'unavailable');
});
