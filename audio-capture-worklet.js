class JuziCapture extends AudioWorkletProcessor{
 constructor(){super();this.samples=new Float32Array(2048);this.used=0;}
 process(inputs){
  const input=inputs[0];if(!input?.[0])return true;
  for(let i=0;i<input[0].length;i++){
   let value=0;for(const channel of input)value+=channel[i]||0;
   this.samples[this.used++]=value/input.length;
   if(this.used===this.samples.length){this.port.postMessage(this.samples,[this.samples.buffer]);this.samples=new Float32Array(2048);this.used=0;}
  }
  return true;
 }
}
registerProcessor('juzi-capture',JuziCapture);
