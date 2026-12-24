// Raw mono PCM, 16 kHz. Send 20 ms frames, with a bounded playback buffer.
class TeoPCM extends AudioWorkletProcessor{
 constructor(){
  super()
  this.frame=new Int16Array(320)
  this.i=0
  this.queue=new Int16Array(16000*8)
  this.first=this.count=0
  this.port.onmessage=({data})=>{
   if(data==='clear'){this.first=this.count=0;return}
   const q=this.queue
   for(const sample of new Int16Array(data)){
    if(this.count===q.length){this.first=(this.first+1)%q.length;this.count--}
    q[(this.first+this.count++)%q.length]=sample
   }
  }
 }
 process(inputs,outputs){
  const mic=inputs[0]?.[0],out=outputs[0][0]
  for(let j=0;j<out.length;j++){
   if(mic){
    this.frame[this.i++]=Math.max(-32768,Math.min(32767,Math.round(mic[j]*32768)))
    if(this.i===this.frame.length){
     const b=this.frame.buffer
     this.port.postMessage(b,[b])
     this.frame=new Int16Array(320);this.i=0
    }
   }
   if(this.count){
    out[j]=this.queue[this.first]/32768
    this.first=(this.first+1)%this.queue.length
    this.count--
   }else out[j]=0
  }
  return true
 }
}
registerProcessor('teo-pcm',TeoPCM)
