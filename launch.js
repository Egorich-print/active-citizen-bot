// Keep state in the current Chrome session, isolated by the sender's tab.
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  if(msg?.type==="ag8-health"&&sender.id===chrome.runtime.id&&sender.url?.startsWith(chrome.runtime.getURL("popup.html"))){
    chrome.storage.session.get("ag8-health").then(()=>reply({ok:true}),()=>reply({ok:false}));
    return true;
  }
  const id=sender.tab?.id;
  if(!Number.isInteger(id)||sender.frameId!==0||!sender.url?.startsWith("https://ag.mos.ru/"))return;
  if(msg?.type==="ag8-id"){reply(id);return}
  if(msg?.type!=="ag8-state"||!["get","set","remove"].includes(msg.op))return;
  const key="route8:"+id;
  if(![key,key+":open",key+":draft"].includes(msg.key))return;
  const arg=msg.op==="set"?{[msg.key]:msg.value}:msg.key;
  chrome.storage.session[msg.op](arg).then(data=>reply({ok:true,data}),()=>reply({ok:false}));
  return true;
});
chrome.tabs.onRemoved.addListener(id=>chrome.storage.session.remove(["route8:"+id,"route8:"+id+":open","route8:"+id+":draft"]));
// Show the same independent launcher once when the user installs the package.
chrome.runtime.onInstalled.addListener(({reason})=>{
  if(reason==="install")chrome.tabs.create({url:chrome.runtime.getURL("popup.html?welcome")}).catch(()=>{});
});
