// Standalone server adapter for the topic API used by the two event pages.
window.mqtt = {
  connect(_url, options) {
    const listeners = new Map(), topics = new Set();
    function emit(name,...args) { for(const fn of listeners.get(name)||[]) fn(...args); }
    let socket, timer, stopped=false;
    const client={
      connected:false,
      on(name,fn){if(!listeners.has(name))listeners.set(name,[]);listeners.get(name).push(fn);return client;},
      subscribe(topic,opts,done){topics.add(topic);(typeof opts==='function'?opts:done)?.(null);},
      publish(topic,data){if(socket.readyState===WebSocket.OPEN) socket.send(JSON.stringify([topic,String(data)]));},
      end(){stopped=true;clearTimeout(timer);socket.close();}
    };
    function open(){
      const url=new URL('/ws',location.href);
      url.protocol=location.protocol==='https:'?'wss:':'ws:';
      url.searchParams.set('room',options.room);
      url.searchParams.set('event','1');
      socket=new WebSocket(url);
      socket.onopen=()=>{client.connected=true;emit('connect');};
      socket.onmessage=e=>{
        let packet;
        try{packet=JSON.parse(e.data);}catch{return;}
        if(Array.isArray(packet)&&topics.has(packet[0]))emit('message',...packet);
      };
      socket.onclose=()=>{
        client.connected=false;emit('close');
        if(!stopped)timer=setTimeout(()=>{emit('reconnect');open();},2000);
      };
    }
    open();return client;
  }
};
