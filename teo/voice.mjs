// Relay the microphone to a single authorised exercise. No browser-side Vapi key.
export async function openMicrophone({signal,create,status}){
 if(signal.aborted)return
 if(!window.AudioContext||!window.AudioWorkletNode||!navigator.mediaDevices?.getUserMedia)throw Error('audio')
 const context=new AudioContext({sampleRate:16000})
 let input,node,stream,socket,connectTimer,deadline,clock,stopped=false,done
 const off=()=>{
  if(stopped)return
  stopped=true
  clearTimeout(connectTimer);clearTimeout(deadline);clearInterval(clock)
  stream?.getTracks().forEach(t=>t.stop())
  input?.disconnect();node?.disconnect();node?.port.close()
  if(socket&&socket.readyState<2)socket.close()
  context.close().catch(()=>{})
  done?.()
 }
 signal.addEventListener('abort',off,{once:true})
 try{
  if(!context.audioWorklet||context.sampleRate!==16000)throw Error('audio')
  await Promise.all([
   context.resume(),
   context.audioWorklet.addModule(new URL('./pcm.mjs?v=20261224-3',import.meta.url)),
   navigator.mediaDevices.getUserMedia({video:false,audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}})
    .then(s=>{if(stopped)s.getTracks().forEach(t=>t.stop());else stream=s})
  ])
  if(stopped)return
  if(context.state!=='running'||stream.getAudioTracks()[0]?.readyState!=='live')throw Error('microphone')
  input=context.createMediaStreamSource(stream)
  node=new AudioWorkletNode(context,'teo-pcm',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1]})
  stream.getAudioTracks()[0].addEventListener('ended',off,{once:true})
  status('Connexion à Téo…')
  const url=await create()
  if(stopped)return
  if(!/^wss:\/\/api\.vapi\.ai\/[a-f0-9-]{36}\/transport$/i.test(url))throw Error('transport')
  await new Promise((resolve,reject)=>{
   done=resolve
   const fail=()=>reject(Error('voice'))
   connectTimer=setTimeout(fail,12000)
   socket=new WebSocket(url)
   socket.binaryType='arraybuffer'
   socket.onerror=fail
   socket.onclose=e=>e.wasClean||stopped?resolve():fail()
   node.onprocessorerror=fail
   node.port.onmessage=e=>{if(!stopped&&socket.readyState===1&&socket.bufferedAmount<64000)socket.send(e.data)}
   socket.onmessage=({data})=>{
    if(stopped)return
    if(data instanceof ArrayBuffer){
     if(data.byteLength&&data.byteLength%2===0&&data.byteLength<=256000)node.port.postMessage(data,[data])
    }else{
     try{if(JSON.parse(data).type==='user-interrupted')node.port.postMessage('clear')}catch{}
    }
   }
   socket.onopen=()=>{
    if(stopped)return
    clearTimeout(connectTimer)
    try{input.connect(node);node.connect(context.destination)}catch{return fail()}
    const begin=Date.now()
    const tick=()=>{
     const s=Math.floor((Date.now()-begin)/1000)
     status('Micro ouvert · '+Math.floor(s/60)+':'+String(s%60).padStart(2,'0')+' / 3:00')
    }
    tick();clock=setInterval(tick,1000);deadline=setTimeout(off,180000)
   }
  })
 }catch(e){if(!signal.aborted)throw e}
 finally{signal.removeEventListener('abort',off);off()}
}
