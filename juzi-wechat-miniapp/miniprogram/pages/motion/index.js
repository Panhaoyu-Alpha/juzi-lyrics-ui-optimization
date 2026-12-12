const {MotionSession}=require('../../utils/motion-session');
Page({
  data:{environment:'正在识别运行环境',simulator:false,appid:'wx118ded46a66b05a4',running:false,seconds:12,events:0,valid:0,changes:0,axes:'等待数据',summary:'等待开始，不会自动读取传感器。',error:'',details:false,report:'尚未开始检测'},
  onLoad(){
    this.alive=true;
    let device={},base={},account={};
    try{device=wx.getDeviceInfo?wx.getDeviceInfo():wx.getSystemInfoSync();}catch(e){}
    try{base=wx.getAppBaseInfo?wx.getAppBaseInfo():{};}catch(e){}
    try{account=wx.getAccountInfoSync().miniProgram||{};}catch(e){}
    this.metadata={platform:device.platform||'未知',system:device.system||'未知',version:base.version||'未知',SDKVersion:base.SDKVersion||'未知',appid:account.appId||this.data.appid};
    const simulator=device.platform==='devtools';this.setData({simulator,environment:simulator?'开发者工具 · 仅模拟':device.platform?device.platform+' · 请在此手机轻摇测试':'运行环境未确定',appid:this.metadata.appid});
    this.session=new MotionSession(wx,state=>{if(!this.alive)return;this.lastState=state;this.setData({...state,axes:state.axes?state.axes.map(v=>v.toFixed(3)).join(' / '):'等待有效数据',report:this.makeReport(state)});});
  },
  onStart(){this.session.start();},
  onStop(){this.session.stop('manual');},
  onHide(){if(this.session)this.session.stop('background');},
  onUnload(){this.alive=false;if(this.session)this.session.stop('unload');},
  onDetails(){this.setData({details:!this.data.details});},
  makeReport(s){const m=this.metadata;return ['桔子好声音 · 原生摇动检测 v0.1.0','AppID：'+m.appid,'检测时间：'+new Date().toISOString(),'运行环境：'+m.platform,'系统：'+m.system,'微信版本：'+m.version,'基础库：'+m.SDKVersion,'模拟器：'+(m.platform==='devtools'?'是（不能证明真机可用）':m.platform==='未知'?'未确定':'否（设备上报）'),'接口成功回调：'+s.apiStarted,'收到回调：'+s.events,'有效坐标：'+s.valid,'数据变化：'+s.changes,'最大相邻变化（接口原值）：'+s.maxDelta.toFixed(4),'结束原因：'+s.reason,'错误：'+(s.error||'无'),'结论：'+s.summary].join('\n');},
  onCopy(){if(!this.lastState){wx.showToast({title:'请先开始检测',icon:'none'});return;}wx.setClipboardData({data:this.makeReport(this.lastState),success:()=>wx.showToast({title:'检测结果已复制',icon:'none'}),fail:()=>{this.setData({details:true});wx.showToast({title:'复制失败，请查看记录',icon:'none'});}});}
});
