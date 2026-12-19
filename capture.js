class Collector extends AudioWorkletProcessor {
  constructor(){super();this.chunk=new Float32Array(sampleRate*5);this.n=0}
  process(inputs){
    const channel=inputs[0]?.[0]
    if(channel) for(const v of channel){
      this.chunk[this.n++]=v
      if(this.n===this.chunk.length){
        this.port.postMessage(this.chunk,[this.chunk.buffer])
        this.n=0
        this.chunk=new Float32Array(sampleRate*5)
      }
    }
    return true
  }
}
registerProcessor('collector',Collector)
