function key(subject){return 'juziInteractiveProfile:'+subject;}
function load(api,subject){try{return api.getStorageSync(key(subject))||{};}catch{return {};}}
function save(api,subject,profile){if(!subject)return;try{api.setStorageSync(key(subject),{name:profile.name||'',avatarFileID:profile.avatarFileID||''});}catch{}}
function upload(api,subject,path){return new Promise((resolve,reject)=>{
 if(!/^W[0-9a-f]{40}$/.test(subject))return reject(Error('请先连接微信身份，再选择头像。'));
 if(!path||!api.cloud||typeof api.cloud.uploadFile!=='function')return reject(Error('当前微信暂不支持头像上传，请更新微信。'));
 api.cloud.uploadFile({cloudPath:'audience-avatar/'+subject+'/'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,9)+'.jpg',filePath:path,success:r=>r.fileID?resolve(r.fileID):reject(Error('头像保存未完成，请重试。')),fail:e=>reject(Error('头像保存失败：'+(e.errMsg||'请检查云存储权限或网络。')))});
});}
function imageUrl(api,fileID){return new Promise((resolve,reject)=>{
 if(!fileID)return resolve('');
 api.cloud.getTempFileURL({fileList:[fileID],success:r=>{const f=r.fileList&&r.fileList[0];if(f&&f.tempFileURL)resolve(f.tempFileURL);else reject(Error('头像暂时无法读取'));},fail:reject});
});}
module.exports={load,save,upload,imageUrl};
