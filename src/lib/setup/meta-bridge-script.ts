function normalizeTrackerBaseUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error("Tracker base URL must be a valid URL.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("Tracker base URL must use HTTP or HTTPS.");
  }
  url.search = "";
  url.hash = "";
  return url.toString().replace(/\/$/, "");
}

/** Build the single <head> script tag pasted on a Meta Ads money site. */
export function buildMetaBridgeTag(trackerBaseUrl: string): string {
  const baseUrl = normalizeTrackerBaseUrl(trackerBaseUrl);
  return `<script src="${baseUrl}/g/meta.js"></script>`;
}

/** Build the compact, try/catch-safe browser bridge served from GET /g/meta.js. */
export function buildMetaBridgeScript(trackerBaseUrl: string): string {
  const baseUrl = normalizeTrackerBaseUrl(trackerBaseUrl);
  const serializedBase = JSON.stringify(baseUrl);

  return `(function(w,d){try{
var BASE=${serializedBase};
var CID_KEY="trackin_cid";
var FBCLID_KEY="trackin_fbclid";
var ZERO_DEC={BIF:1,CLP:1,DJF:1,GNF:1,IDR:1,JPY:1,KMF:1,KRW:1,MGA:1,PYG:1,RWF:1,UGX:1,VND:1,VUV:1,XAF:1,XOF:1,XPF:1};
w.trackIn=w.trackIn||{};
if(w.trackIn.metaBridgeLoaded)return;
w.trackIn.metaBridgeLoaded=true;

var cid=null;
var clickInFlight=false;
var landedSent=false;
var pending=[];
var inHook=false;
var wrappedMap=typeof WeakMap==="function"?new WeakMap():null;

function getCookie(name){
  try{
    var list=d.cookie?d.cookie.split("; "):[];
    var prefix=name+"=";
    for(var i=0;i<list.length;i++){
      if(list[i].indexOf(prefix)===0)return decodeURIComponent(list[i].slice(prefix.length));
    }
  }catch(_e){}
  return null;
}

function setCid(value){
  if(!value||typeof value!=="string")return;
  cid=value;
  w.trackIn.cid=value;
  try{
    var secure=w.location&&w.location.protocol==="https:"?"; Secure":"";
    d.cookie=CID_KEY+"="+encodeURIComponent(value)+"; Max-Age=2592000; Path=/; SameSite=Lax"+secure;
  }catch(_e){}
  try{w.localStorage.setItem(CID_KEY,value);}catch(_e){}
}

function getStoredCid(){
  var fromCookie=getCookie(CID_KEY);
  if(fromCookie)return fromCookie;
  try{return w.localStorage.getItem(CID_KEY);}catch(_e){}
  return null;
}

function saveFbclid(value){
  if(!value)return;
  try{w.sessionStorage.setItem(FBCLID_KEY,value);}catch(_e){}
  try{w.localStorage.setItem(FBCLID_KEY,value);}catch(_e){}
}

function getStoredFbclid(){
  try{var s=w.sessionStorage.getItem(FBCLID_KEY);if(s)return s;}catch(_e){}
  try{var l=w.localStorage.getItem(FBCLID_KEY);if(l)return l;}catch(_e){}
  return null;
}

function sendBeaconUrl(url){
  try{
    if(typeof w.fetch==="function"){
      var req=w.fetch(url,{method:"GET",mode:"no-cors",keepalive:true});
      if(req&&typeof req.catch==="function"){
        req.catch(function(){try{var img=new Image();img.src=url;}catch(_e){}});
      }
      return;
    }
  }catch(_e){}
  try{var img=new Image();img.src=url;}catch(_e){}
}

function genEventId(){
  return "tk_"+Date.now().toString(36)+"_"+Math.random().toString(36).slice(2,10);
}

function getEventSourceUrl(){
  try{
    if(w.location&&w.location.origin&&w.location.pathname)return w.location.origin+w.location.pathname;
  }catch(_e){}
  return "";
}

function dispatchEvent(item){
  if(!cid)return;
  if(item.kind==="land"){
    if(landedSent)return;
    landedSent=true;
    sendBeaconUrl(BASE+"/g/land?cid="+encodeURIComponent(cid));
    return;
  }
  var q="cid="+encodeURIComponent(cid)
    +"&et="+encodeURIComponent(item.eventName)
    +"&txid="+encodeURIComponent(item.eventId);
  if(item.valueMinor!==null)q+="&value_minor="+encodeURIComponent(String(item.valueMinor));
  if(item.currency)q+="&currency="+encodeURIComponent(item.currency);
  var fbp=getCookie("_fbp");
  if(fbp)q+="&fbp="+encodeURIComponent(fbp);
  var fbc=getCookie("_fbc");
  if(!fbc){
    var fbclid=getStoredFbclid();
    if(fbclid)fbc="fb.1."+Date.now()+"."+fbclid;
  }
  if(fbc)q+="&fbc="+encodeURIComponent(fbc);
  var srcUrl=getEventSourceUrl();
  if(srcUrl)q+="&src_url="+encodeURIComponent(srcUrl);
  sendBeaconUrl(BASE+"/postback?"+q);
}

function flushPending(){
  var items=pending.slice();
  pending.length=0;
  for(var i=0;i<items.length;i++)dispatchEvent(items[i]);
}

function handleFbqArgs(argList){
  if(!cid&&!clickInFlight)return argList;
  var method=argList[0];
  if(method!=="track"&&method!=="trackCustom")return argList;
  var rawName=typeof argList[1]==="string"?argList[1].trim():"";
  if(!rawName)return argList;
  if(rawName.toLowerCase()==="pageview"){
    if(cid)dispatchEvent({kind:"land"});
    else pending.push({kind:"land"});
    return argList;
  }
  var params=argList[2]&&typeof argList[2]==="object"?argList[2]:{};
  var options=argList[3]&&typeof argList[3]==="object"?argList[3]:null;
  var eventId=options&&typeof options.eventID==="string"&&options.eventID.trim()?options.eventID.trim():genEventId();
  var nextOptions={};
  if(options){for(var k in options){if(Object.prototype.hasOwnProperty.call(options,k))nextOptions[k]=options[k];}}
  nextOptions.eventID=eventId;
  var nextArgs=Array.prototype.slice.call(argList);
  if(nextArgs.length<3)nextArgs[2]=params;
  nextArgs[3]=nextOptions;

  var currency=typeof params.currency==="string"?params.currency.trim().toUpperCase():"";
  if(!/^[A-Z]{3}$/.test(currency))currency="";
  var valueMinor=null;
  if(params.value!==undefined&&params.value!==null&&params.value!==""){
    var numeric=Number(params.value);
    if(isFinite(numeric)&&numeric>=0){
      valueMinor=ZERO_DEC[currency]?Math.round(numeric):Math.round(numeric*100);
    }
  }
  var safeEventName=rawName.replace(/\\s+/g,"_");
  var record={kind:"event",eventName:safeEventName,eventId:eventId,valueMinor:valueMinor,currency:currency};
  if(cid)dispatchEvent(record);
  else pending.push(record);
  return nextArgs;
}

function wrapFbq(fn){
  if(typeof fn!=="function")return fn;
  if(fn.__tkMetaBridgeProxy)return fn;
  if(wrappedMap&&wrappedMap.has(fn))return wrappedMap.get(fn);
  var wrapped;
  if(typeof Proxy==="function"){
    wrapped=new Proxy(fn,{
      get:function(target,prop,receiver){
        if(prop==="__tkMetaBridgeProxy")return true;
        return Reflect.get(target,prop,receiver);
      },
      apply:function(target,thisArg,argArray){
        if(inHook)return Reflect.apply(target,thisArg,argArray);
        inHook=true;
        try{
          var nextArgs=handleFbqArgs(argArray);
          return Reflect.apply(target,thisArg,nextArgs);
        }catch(_e){
          return Reflect.apply(target,thisArg,argArray);
        }finally{
          inHook=false;
        }
      }
    });
  }else{
    wrapped=function(){
      if(inHook)return fn.apply(this,arguments);
      inHook=true;
      try{
        var nextArgs=handleFbqArgs(arguments);
        return fn.apply(this,nextArgs);
      }catch(_e){
        return fn.apply(this,arguments);
      }finally{
        inHook=false;
      }
    };
    wrapped.__tkMetaBridgeProxy=true;
  }
  if(wrappedMap)wrappedMap.set(fn,wrapped);
  return wrapped;
}

var search=w.location&&typeof w.location.search==="string"?w.location.search:"";
var params=new URLSearchParams(search);
var urlFbclid=params.get("fbclid");
if(urlFbclid)saveFbclid(urlFbclid.trim());

var cpid=params.get("cpid");
if(cpid&&cpid.trim()){
  clickInFlight=true;
  var queryString=search.charAt(0)==="?"?search.slice(1):search;
  if(typeof w.fetch==="function"){
    w.fetch(BASE+"/g/click?"+queryString,{method:"GET"}).then(function(res){
      return res&&res.ok?res.json():null;
    }).then(function(data){
      clickInFlight=false;
      if(data&&typeof data.cid==="string"&&data.cid){
        setCid(data.cid);
        flushPending();
      }else{
        pending.length=0;
      }
    }).catch(function(){
      clickInFlight=false;
      pending.length=0;
    });
  }else{
    clickInFlight=false;
  }
}else{
  var existingCid=getStoredCid();
  if(existingCid){
    cid=existingCid;
    w.trackIn.cid=existingCid;
  }
}

var currentFbq=typeof w.fbq==="function"?wrapFbq(w.fbq):w.fbq;
if(typeof w.fbq==="function"&&Array.isArray(w.fbq.queue)){
  for(var qi=0;qi<w.fbq.queue.length;qi++){
    try{
      var updated=handleFbqArgs(w.fbq.queue[qi]);
      if(updated!==w.fbq.queue[qi])w.fbq.queue[qi]=updated;
    }catch(_e){}
  }
}
try{
  Object.defineProperty(w,"fbq",{
    configurable:true,
    enumerable:true,
    get:function(){return currentFbq;},
    set:function(next){currentFbq=typeof next==="function"?wrapFbq(next):next;}
  });
}catch(_e){
  if(typeof currentFbq==="function")w.fbq=currentFbq;
}
}catch(_e){}})(window,document);`;
}
