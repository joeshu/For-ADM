/* GENERATED from universal/templates.json and universal/src; revision 7efd51f546f3. Do not edit. */
(function(){
// Shared operations. No host discovery, logging, network calls or player interception.
function __admRead(root, path) {
  var parts = path ? path.split('.') : [], value = root;
  for (var i=0;i<parts.length;i++) {
    if (!value || typeof value !== 'object' || !Object.prototype.hasOwnProperty.call(value,parts[i])) return undefined;
    value=value[parts[i]];
  }
  return value;
}
function __admGuard(root, guard) {
  if (!guard) return true;
  if (guard.all) return guard.all.every(function(g){return __admGuard(root,g);});
  if (guard.any) return guard.any.some(function(g){return __admGuard(root,g);});
  var value=__admRead(root,guard.path);
  if (guard.type==='array' && !Array.isArray(value)) return false;
  if (guard.type==='object' && (!value || typeof value!=='object' || Array.isArray(value))) return false;
  if (guard.exists!==undefined && (value!==undefined)!==guard.exists) return false;
  if (Object.prototype.hasOwnProperty.call(guard,'equals') && value!==guard.equals) return false;
  return true;
}
function __admWrite(root, path, value, create) {
  var parts=path.split('.');
  function put(node,i) {
    if (!node || typeof node!=='object') {if (!create || node!==undefined) return node; node={};}
    var key=parts[i];
    if (key==='__proto__'||key==='constructor'||key==='prototype') return node;
    var own=Object.prototype.hasOwnProperty.call(node,key), prev=own?node[key]:undefined;
    if (!own&&!create) return node;
    var next=i===parts.length-1?value:put(prev,i+1);
    if (next===prev || (own && JSON.stringify(next)===JSON.stringify(prev))) return node;
    var copy=Array.isArray(node)?node.slice():Object.assign({},node);copy[key]=next;return copy;
  }
  return put(root,0);
}
function __admOps(root, operations) {
  var next=root;
  operations.forEach(function(op){
    if (!__admGuard(next,op.when)) return;
    var prev=__admRead(next,op.path), value;
    if (op.op==='set') value=op.value;
    else if (op.op==='clearArray') {if (!Array.isArray(prev)||!prev.length) return;value=[];}
    else if (op.op==='filterArray') {
      if (!Array.isArray(prev)) return;
      value=prev.filter(function(item){var field=__admRead(item,op.field);if(op.numeric)field=Number(field);return op.exclude.indexOf(field)<0;});
      if(value.length===prev.length)return;
    } else if (op.op==='mapArray') {
      if (!Array.isArray(prev)) return;
      value=prev.map(function(item){return __admGuard(item,op.itemWhen)?__admOps(item,op.ops||[]):item;});
      if(value.every(function(item,i){return item===prev[i];}))return;
    } else return;
    next=__admWrite(next,op.path,value,!!op.create);
  });return next;
}
function __admEnvelope(raw, endpoint, policies, rootGuard) {
  var root=typeof raw==='string'?JSON.parse(raw):raw;
  if(!root||typeof root!=='object'||(rootGuard?!__admGuard(root,rootGuard):(root.result!==true||!root.data)))return root;
  var path=endpoint.split('?')[0];
  for(var i=0;i<policies.length;i++) {
    var policy=policies[i];
    if(new RegExp(policy.endpoint).test(path)&&__admGuard(root,policy.when))return __admOps(root,policy.ops);
  }
  return root;
}
function admVisit(root, test, ops, depth) {
  if(!root||typeof root!=='object'||depth>12)return root;
  var next=__admGuard(root,test)?__admOps(root,ops):root;
  Object.keys(next).forEach(function(key){
    var value=admVisit(next[key],test,ops,depth+1);
    if(value!==next[key]) {var copy=Array.isArray(next)?next.slice():Object.assign({},next);copy[key]=value;next=copy;}
  });return next;
}
function admGroup(source, pairs) {
  if(!pairs.every(function(p){return source.split(p[0]).length-1===(p[2]||1);}))return source;
  return pairs.reduce(function(s,p){return s.split(p[0]).join(p[1]);},source);
}
function admHas(source, markers) {return (markers||[]).every(function(s){return source.indexOf(s)>=0;});}
// Scan actual HTML tags. Quoted attributes, comments and raw-text contents are
// never treated as markup. An unfinished token leaves the response untouched.
function admHtmlTokens(body) {
  var tokens=[], pos=0, stacks={}, raw={script:1,style:1,textarea:1,title:1};
  while(pos<body.length) {
    var start=body.indexOf('<',pos);if(start<0)break;
    if(body.slice(start,start+4)==='<!--') {var commentEnd=body.indexOf('-->',start+4);if(commentEnd<0)return null;pos=commentEnd+3;continue;}
    var head=body.slice(start).match(/^<(\/?)([a-z][\w:-]*)(?=[\s/>])/i);
    if(!head){pos=start+1;continue;}
    var quote='', end=start+head[0].length;
    for(;end<body.length;end++) {var ch=body.charAt(end);if(quote){if(ch===quote)quote='';}else if(ch==='"'||ch==="'")quote=ch;else if(ch==='>')break;}
    if(end===body.length)return null;
    var token={start:start,end:end+1,name:head[2].toLowerCase(),close:!!head[1],attrs:[]};
    if(!token.close) {
      var at=start+head[0].length;
      while(at<end) {
        var tail=body.slice(at,end);if(/^\s*\/?\s*$/.test(tail))break;
        var attr=tail.match(/^\s*([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>`]+)))?/);
        if(!attr)return null;
        token.attrs.push({name:attr[1].toLowerCase(),value:attr[2]!==undefined?attr[2]:attr[3]!==undefined?attr[3]:attr[4]||'',start:at,end:at+attr[0].length});at+=attr[0].length;
      }
    }
    tokens.push(token);pos=token.end;
    if(raw[token.name]&&!token.close) {
      var closeRe=new RegExp('</'+token.name+'\\s*>','ig');closeRe.lastIndex=pos;var close=closeRe.exec(body);if(!close)return null;
      token.stop=closeRe.lastIndex;pos=token.stop;continue;
    }
    var stack=stacks[token.name]||(stacks[token.name]=[]);
    if(token.close){if(stack.length)stack.pop().stop=token.end;}
    else if(!/^(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/.test(token.name))stack.push(token);
  }return tokens;
}
function admHtmlAttr(token,name) {
  for(var i=0;i<token.attrs.length;i++)if(token.attrs[i].name===name)return token.attrs[i].value;
  return null;
}
function admHtmlMatch(token,selector) {
  if(token.close||token.name!==selector.tag)return false;
  var value=admHtmlAttr(token,selector.attr);if(value===null)return false;
  if(selector.token!==undefined)return value.split(/\s+/).indexOf(selector.token)>=0;
  if(selector.exact!==undefined)return value===selector.exact;
  return !!selector.pattern&&new RegExp(selector.pattern,'i').test(value);
}
function admCutRanges(body,ranges) {
  ranges.sort(function(a,b){return a.start-b.start||b.end-a.end;});var pos=0,out='';
  ranges.forEach(function(r){if(r.start<pos)return;out+=body.slice(pos,r.start)+(r.value===undefined?'':r.value);pos=r.end;});return out+body.slice(pos);
}
function admHtmlAction(body,rule) {
  var tokens=admHtmlTokens(body);if(!tokens)return body;var ranges=[];
  tokens.forEach(function(t){
    if(rule.op==='removeInlineScripts'&&!t.close&&t.name==='script'&&t.stop&&admHtmlAttr(t,'src')===null&&admHas(body.slice(t.end,t.stop),rule.scriptRequires))ranges.push({start:t.start,end:t.stop});
    if(rule.op==='replaceInlineScripts'&&!t.close&&t.name==='script'&&t.stop&&admHtmlAttr(t,'src')===null) {
      var source=body.slice(t.end,t.stop);
      if(admHas(source,rule.scriptRequires)){var next=admGroup(source,rule.pairs);if(next!==source)ranges.push({start:t.end,end:t.stop,value:next});}
    }
    if(rule.op==='removeElements'&&admHtmlMatch(t,rule.selector)&&t.stop)ranges.push({start:t.start,end:t.stop});
    if(rule.op==='setQueryParameter'&&admHtmlMatch(t,rule.selector)&&!t.close)t.attrs.forEach(function(a){if(a.name.toLowerCase()!==rule.selector.attr)return;var value=a.value.replace(/&amp;/g,'&'),query=new RegExp('([?&])'+rule.key+'=[^&]*'),part=rule.key+'='+encodeURIComponent(rule.value),next=query.test(value)?value.replace(query,'$1'+part):value+(value.indexOf('?')<0?'?':'&')+part;if(next!==value)ranges.push({start:a.start,end:a.end,value:' '+a.name+'="'+next.replace(/&/g,'&amp;').replace(/"/g,'&quot;')+'"'});});
    if(rule.op==='removeAttributes'&&!t.close)t.attrs.forEach(function(a){if(new RegExp(rule.attributePattern,'i').test(a.name))ranges.push({start:a.start,end:a.end});});
  });return ranges.length?admCutRanges(body,ranges):body;
}
function cleanDeclarative(ctx,template) {
  var body=ctx.body,helpers=[];
  var audit=ctx.audit; if(audit){audit.groups=0;audit.changedGroups=0;audit.pairs=0;audit.failedGroups=0;}
  if(ctx.kind==='json') {
    if(!admHas(body,template.jsonRequires))return body;
    var original=JSON.parse(body),cleaned=__admEnvelope(original,ctx.path,template.jsonPolicies||[],template.jsonRootGuard);
    return cleaned===original?body:JSON.stringify(cleaned);
  }
  (template.actions||[]).forEach(function(rule){
    if(rule.kind!==ctx.kind||(rule.pathPattern&&!new RegExp(rule.pathPattern,'i').test(ctx.path))||!admHas(body,rule.requires)||(rule.bodyPattern&&!new RegExp(rule.bodyPattern,'i').test(body)))return;
    var before=body;if(audit)audit.groups++;
    if(rule.op==='replaceRegex')body=body.replace(new RegExp(rule.pattern,rule.flags||'g'),rule.value);
    else if(rule.op==='replaceGroup'){var next=admGroup(body,rule.pairs);if(next!==body&&rule.helper&&helpers.indexOf(rule.helper)<0)helpers.push(rule.helper);body=next;}
    else if(rule.op==='setQueryParameter'||rule.op==='removeElements'||rule.op==='removeAttributes'||rule.op==='removeInlineScripts'||rule.op==='replaceInlineScripts')body=admHtmlAction(body,rule);
    else if(rule.op==='setBody')body=rule.value;
    if(audit){if(body!==before){audit.changedGroups++;if(rule.pairs)audit.pairs+=rule.pairs.length;}else if(rule.op==='replaceGroup')audit.failedGroups++;}
  });
  if(ctx.kind==='js'&&template.structuralRules&&typeof admMediaStructural==='function'){
    var structural=admMediaStructural(body,template.structuralRules,audit);body=structural.body;
    structural.helpers.forEach(function(name){if(helpers.indexOf(name)<0)helpers.push(name);});
    var semantic=admMediaSemantic(body,audit,template.id,structural.adReadsRemaining);body=semantic.body;
    semantic.helpers.forEach(function(name){if(helpers.indexOf(name)<0)helpers.push(name);});
  }
  if(ctx.kind==='js')helpers.forEach(function(name){var helper=template.jsHelpers&&template.jsHelpers[name];if(helper&&body.indexOf(helper.marker)<0)body=helper.source+'\n'+body;});
  return body;
}
function admResponseAllowed(kind,body,response) {
  var rawStatus=response.statusCode!==undefined?response.statusCode:response.status;
  var code=typeof rawStatus==='number'?rawStatus:typeof rawStatus==='string'?(rawStatus.match(/^(?:HTTP\/\S+\s+)?(\d{3})(?:\s|$)/)||[])[1]:undefined;
  if(code!==undefined&&(+code<200||+code>=300))return false;
  var headers=response.headers||{},type='';Object.keys(headers).forEach(function(k){if(k.toLowerCase()==='content-type')type=String(headers[k]).toLowerCase();});
  var prefix=body.replace(/^\s*\uFEFF?/,'');
  // Gateways can put comments in front of their HTML error documents.
  while(true){var comment=prefix.match(/^(?:<!--[\s\S]*?-->|\/\*[\s\S]*?\*\/|\/\/[^\r\n]*(?:\r?\n|$))\s*/);if(!comment)break;prefix=prefix.slice(comment[0].length);}
  var html=/^<(?:!doctype\s+html|html|head|body)(?:[\s>])/i.test(prefix);
  if(kind==='js')return !html&&!/html|json|xml/.test(type);
  if(kind==='json')return !html&&!/html|javascript|ecmascript/.test(type)&&/^[\[{]/.test(prefix);
  return !/json|javascript|ecmascript/.test(type)&&!/^\s*[\[{]/.test(prefix);
}
function admJsonRuntime(policies) {
  return [__admRead,__admGuard,__admWrite,__admOps,__admEnvelope].map(function(f){return f.toString();}).join('\n')+
    '\nvar __forAdmYqkPolicies='+JSON.stringify(policies)+';\nfunction __forAdmYqkClean(raw,endpoint){return __admEnvelope(raw,endpoint,__forAdmYqkPolicies);}\n';
}
function admRun(templates,processors,revision) {
  var original=$response.body||'', output=original,debug=false,report=null;
  try{debug=typeof $prefs!=='undefined'&&Number($prefs.valueForKey('ForADM.DebugUntil'))>Date.now();}catch(ignore){}
  try {
    var url=($request&&$request.url)||'',method=String(($request&&$request.method)||'').toUpperCase();
    var status=$response.statusCode;
    var match=url.match(/^https?:\/\/([^/:?#]+)(?:\:(\d+))?(\/[^#]*)?/i);
    if(match&&original&&method!=='OPTIONS'&&method!=='HEAD'&&!(typeof status==='number'&&status>=400)) {
      var host=match[1].toLowerCase(),port=match[2]?Number(match[2]):null,path=match[3]||'/',selected=null;
      for(var i=0;i<templates.length&&!selected;i++)for(var j=0;j<templates[i].bindings.length&&!selected;j++) {
        var b=templates[i].bindings[j];if(b.ports&&port!==null&&b.ports.indexOf(port)<0)continue;if(!new RegExp('^'+b.host+'$','i').test(host))continue;
        for(var k=0;k<b.routes.length;k++)if(new RegExp('^'+b.routes[k].path,'i').test(path)){selected={template:templates[i],kind:b.routes[k].kind};break;}
      }
      if(selected){
        var allowed=admResponseAllowed(selected.kind,original,$response),audit=debug?{}:null;
        if(allowed)output=processors[selected.template.adapter]({body:original,url:url,host:host,path:path,kind:selected.kind,audit:audit},selected.template);
        if(debug&&selected.template.diagnostics===true)report={checkedAt:Date.now(),site:selected.template.id,revision:revision,host:host,path:path.split('?')[0],probe:/(?:[?&])for_adm_probe=/.test(path),kind:selected.kind,status:allowed?(output!==original?'modified':'unchanged'):'response-preserved',groups:audit&&audit.groups||0,changedGroups:audit&&audit.changedGroups||0,pairs:audit&&audit.pairs||0,failedGroups:audit&&audit.failedGroups||0,downloadProtection:output.indexOf('function __forAdmDownloadData(')>=0,playbackProtection:output.indexOf('function __forAdmDylsProbe(')>=0,adCacheProtection:output.indexOf('function __forAdmDylsClearAds(')>=0};
        if(report&&audit&&audit.structuralStatus){report.structuralStatus=audit.structuralStatus;report.structuralPairs=audit.structuralPairs||0;}
        if(report&&audit&&audit.semanticStatus){report.semanticStatus=audit.semanticStatus;report.semanticUnits=audit.semanticUnits||0;report.semanticDownloadGroups=audit.semanticDownloadGroups||0;report.semanticAdFunctions=audit.semanticAdFunctions||0;report.semanticEdits=audit.semanticEdits||0;}
      }
    }
  }catch(_){output=original;if(debug){report={checkedAt:Date.now(),status:'runtime-error',revision:revision};if(selected&&selected.template.diagnostics===true){report.site=selected.template.id;report.host=host;report.path=path.split('?')[0];report.kind=selected.kind;report.probe=/(?:[?&])for_adm_probe=/.test(path);}}}
  if(report)try{console.log('[For-ADM] '+JSON.stringify(report));if(report.site){$prefs.setValueForKey(JSON.stringify(report),'ForADM.Debug.'+report.site);var historyKey='ForADM.DebugHistory.'+report.site,history=[];try{history=JSON.parse($prefs.valueForKey(historyKey)||'[]');if(!Array.isArray(history))history=[];}catch(ignore){}history=history.filter(function(item){return item&&!(item.path===report.path&&item.probe===report.probe);});history.push(report);$prefs.setValueForKey(JSON.stringify(history.slice(-16)),historyKey);}}catch(ignore){}
  $done(typeof output==='string'&&output!==original?{body:output}:{});
}

// Function patches remain guarded by explicit template markers.
  function admFunctionBounds(source, name, fromIndex) {
    const matcher = new RegExp("\\bfunction\\s+" + name + "\\s*\\(", "g");
    matcher.lastIndex = fromIndex || 0;
    const match = matcher.exec(source);
    if (!match) return null;

    let parameterDepth = 1;
    let parameterQuote = "";
    let parameterEscape = false;
    let parameterLineComment = false;
    let parameterBlockComment = false;
    let parameterEnd = -1;

    for (let i = matcher.lastIndex; i < source.length; i++) {
      const ch = source[i];
      const next = source[i + 1];

      if (parameterLineComment) {
        if (ch === "\n") parameterLineComment = false;
        continue;
      }
      if (parameterBlockComment) {
        if (ch === "*" && next === "/") {
          parameterBlockComment = false;
          i++;
        }
        continue;
      }
      if (parameterQuote) {
        if (parameterEscape) {
          parameterEscape = false;
          continue;
        }
        if (ch === "\\") {
          parameterEscape = true;
          continue;
        }
        if (ch === parameterQuote) parameterQuote = "";
        continue;
      }
      if (ch === "/" && next === "/") {
        parameterLineComment = true;
        i++;
        continue;
      }
      if (ch === "/" && next === "*") {
        parameterBlockComment = true;
        i++;
        continue;
      }
      if (ch === "'" || ch === '"' || ch === "`") {
        parameterQuote = ch;
        continue;
      }
      if (ch === "(") parameterDepth++;
      if (ch === ")" && --parameterDepth === 0) {
        parameterEnd = i;
        break;
      }
    }

    if (parameterEnd < 0) return null;
    const open = source.indexOf("{", parameterEnd + 1);
    if (open < 0) return null;

    let depth = 0;
    let quote = "";
    let escaped = false;
    let lineComment = false;
    let blockComment = false;

    for (let i = open; i < source.length; i++) {
      const ch = source[i];
      const next = source[i + 1];

      if (lineComment) {
        if (ch === "\n") lineComment = false;
        continue;
      }
      if (blockComment) {
        if (ch === "*" && next === "/") {
          blockComment = false;
          i++;
        }
        continue;
      }
      if (quote) {
        if (escaped) {
          escaped = false;
          continue;
        }
        if (ch === "\\") {
          escaped = true;
          continue;
        }
        if (ch === quote) quote = "";
        continue;
      }
      if (ch === "/" && next === "/") {
        lineComment = true;
        i++;
        continue;
      }
      if (ch === "/" && next === "*") {
        blockComment = true;
        i++;
        continue;
      }
      if (ch === "'" || ch === '"' || ch === "`") {
        quote = ch;
        continue;
      }
      if (ch === "{") depth++;
      if (ch === "}" && --depth === 0) {
        return { start: match.index, end: i + 1, text: source.slice(match.index, i + 1) };
      }
    }
    return null;
  }

  function admReplaceFunction(source, name, predicate, replacement) {
    let cursor = 0;
    while (cursor < source.length) {
      const bounds = admFunctionBounds(source, name, cursor);
      if (!bounds) return { source, changed: false };
      if (predicate(bounds.text)) {
        return {
          source: source.slice(0, bounds.start) + replacement + source.slice(bounds.end),
          changed: true
        };
      }
      cursor = bounds.end;
    }
    return { source, changed: false };
  }


// Custom function boundaries; field operations and fingerprints live in the manifest.
function cleanSouju(ctx, template) {
  var source=ctx.body;
  if(ctx.kind==='json') {
    var payload=JSON.parse(source),next=admVisit(payload,template.snapshotWhen,template.snapshotOps,0);
    return next===payload?source:JSON.stringify(next);
  }
  var match=ctx.path.match(/^\/assets\/(global-player-host-[^/?]+|movie-card-runtime-[^/?]+|main-[^/?]+)\.js(?:[?#].*)?$/i);
  if(!match)return source;
  var asset=match[1];
  template.components.forEach(function(c){
    if(asset.indexOf(c.prefix)!==0)return;
    source=admReplaceFunction(source,c.name,function(text){return admHas(text,c.requires);},c.replacement||'function '+c.name+'(){return null}').source;
  });
  var r=template.runtime;
  if(asset.indexOf(r.prefix)===0) {
    var bounds=admFunctionBounds(source,r.name,0);
    while(bounds&&!admHas(bounds.text,r.requires))bounds=admFunctionBounds(source,r.name,bounds.end);
    if(bounds) {
      var patched=admGroup(bounds.text,r.pairs);
      if(patched!==bounds.text)source=source.slice(0,bounds.start)+patched+source.slice(bounds.end);
    }
  }
  return source;
}

// Shared JSON policy runner; the same policy is injected into verified Nuxt entry bundles.
function cleanYqk(ctx, template) {
  var source=ctx.body;
  if(ctx.kind==='json') {
    var payload=JSON.parse(source),next=__admEnvelope(payload,ctx.path,template.jsonPolicies);
    return next===payload?source:JSON.stringify(next);
  }
  var asset=ctx.path.match(/^\/_nuxt\/(entry|_play_)\./i);
  if(!asset)return source;
  var rule=template.jsRules.filter(function(r){return r.asset===asset[1].toLowerCase();})[0];
  if(!rule||!admHas(source,rule.requires))return source;
  rule.groups.forEach(function(group){source=admGroup(source,group);});
  if(rule.inject&&source.indexOf('__forAdmYqkClean')<0) {
    var patched=admGroup(source,rule.inject);
    if(patched!==source)source=patched+'\n'+admJsonRuntime(template.jsonPolicies);
  }
  return source;
}

function admMediaAcorn(){if(!admMediaAcorn.instance){var exports={},module={exports:exports};
/*
MIT License

Copyright (C) 2012-2022 by various contributors (see AUTHORS)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.

*/
(function (global, factory) {
  typeof exports === 'object' && typeof module !== 'undefined' ? factory(exports) :
  typeof define === 'function' && define.amd ? define(['exports'], factory) :
  (global = typeof globalThis !== 'undefined' ? globalThis : global || self, factory(global.acorn = {}));
})(this, (function (exports) { 'use strict';

  // This file was generated. Do not modify manually!
  var astralIdentifierCodes = [509, 0, 227, 0, 150, 4, 294, 9, 1368, 2, 2, 1, 6, 3, 41, 2, 5, 0, 166, 1, 574, 3, 9, 9, 7, 9, 32, 4, 318, 1, 80, 3, 71, 10, 50, 3, 123, 2, 54, 14, 32, 10, 3, 1, 11, 3, 46, 10, 8, 0, 46, 9, 7, 2, 37, 13, 2, 9, 6, 1, 45, 0, 13, 2, 49, 13, 9, 3, 2, 11, 83, 11, 7, 0, 3, 0, 158, 11, 6, 9, 7, 3, 56, 1, 2, 6, 3, 1, 3, 2, 10, 0, 11, 1, 3, 6, 4, 4, 68, 8, 2, 0, 3, 0, 2, 3, 2, 4, 2, 0, 15, 1, 83, 17, 10, 9, 5, 0, 82, 19, 13, 9, 214, 6, 3, 8, 28, 1, 83, 16, 16, 9, 82, 12, 9, 9, 7, 19, 58, 14, 5, 9, 243, 14, 166, 9, 71, 5, 2, 1, 3, 3, 2, 0, 2, 1, 13, 9, 120, 6, 3, 6, 4, 0, 29, 9, 41, 6, 2, 3, 9, 0, 10, 10, 47, 15, 343, 9, 54, 7, 2, 7, 17, 9, 57, 21, 2, 13, 123, 5, 4, 0, 2, 1, 2, 6, 2, 0, 9, 9, 49, 4, 2, 1, 2, 4, 9, 9, 330, 3, 10, 1, 2, 0, 49, 6, 4, 4, 14, 10, 5350, 0, 7, 14, 11465, 27, 2343, 9, 87, 9, 39, 4, 60, 6, 26, 9, 535, 9, 470, 0, 2, 54, 8, 3, 82, 0, 12, 1, 19628, 1, 4178, 9, 519, 45, 3, 22, 543, 4, 4, 5, 9, 7, 3, 6, 31, 3, 149, 2, 1418, 49, 513, 54, 5, 49, 9, 0, 15, 0, 23, 4, 2, 14, 1361, 6, 2, 16, 3, 6, 2, 1, 2, 4, 101, 0, 161, 6, 10, 9, 357, 0, 62, 13, 499, 13, 245, 1, 2, 9, 726, 6, 110, 6, 6, 9, 4759, 9, 787719, 239];

  // This file was generated. Do not modify manually!
  var astralIdentifierStartCodes = [0, 11, 2, 25, 2, 18, 2, 1, 2, 14, 3, 13, 35, 122, 70, 52, 268, 28, 4, 48, 48, 31, 14, 29, 6, 37, 11, 29, 3, 35, 5, 7, 2, 4, 43, 157, 19, 35, 5, 35, 5, 39, 9, 51, 13, 10, 2, 14, 2, 6, 2, 1, 2, 10, 2, 14, 2, 6, 2, 1, 4, 51, 13, 310, 10, 21, 11, 7, 25, 5, 2, 41, 2, 8, 70, 5, 3, 0, 2, 43, 2, 1, 4, 0, 3, 22, 11, 22, 10, 30, 66, 18, 2, 1, 11, 21, 11, 25, 71, 55, 7, 1, 65, 0, 16, 3, 2, 2, 2, 28, 43, 28, 4, 28, 36, 7, 2, 27, 28, 53, 11, 21, 11, 18, 14, 17, 111, 72, 56, 50, 14, 50, 14, 35, 39, 27, 10, 22, 251, 41, 7, 1, 17, 2, 60, 28, 11, 0, 9, 21, 43, 17, 47, 20, 28, 22, 13, 52, 58, 1, 3, 0, 14, 44, 33, 24, 27, 35, 30, 0, 3, 0, 9, 34, 4, 0, 13, 47, 15, 3, 22, 0, 2, 0, 36, 17, 2, 24, 20, 1, 64, 6, 2, 0, 2, 3, 2, 14, 2, 9, 8, 46, 39, 7, 3, 1, 3, 21, 2, 6, 2, 1, 2, 4, 4, 0, 19, 0, 13, 4, 31, 9, 2, 0, 3, 0, 2, 37, 2, 0, 26, 0, 2, 0, 45, 52, 19, 3, 21, 2, 31, 47, 21, 1, 2, 0, 185, 46, 42, 3, 37, 47, 21, 0, 60, 42, 14, 0, 72, 26, 38, 6, 186, 43, 117, 63, 32, 7, 3, 0, 3, 7, 2, 1, 2, 23, 16, 0, 2, 0, 95, 7, 3, 38, 17, 0, 2, 0, 29, 0, 11, 39, 8, 0, 22, 0, 12, 45, 20, 0, 19, 72, 200, 32, 32, 8, 2, 36, 18, 0, 50, 29, 113, 6, 2, 1, 2, 37, 22, 0, 26, 5, 2, 1, 2, 31, 15, 0, 328, 18, 16, 0, 2, 12, 2, 33, 125, 0, 80, 921, 103, 110, 18, 195, 2637, 96, 16, 1071, 18, 5, 26, 3994, 6, 582, 6842, 29, 1763, 568, 8, 30, 18, 78, 18, 29, 19, 47, 17, 3, 32, 20, 6, 18, 433, 44, 212, 63, 129, 74, 6, 0, 67, 12, 65, 1, 2, 0, 29, 6135, 9, 1237, 42, 9, 8936, 3, 2, 6, 2, 1, 2, 290, 16, 0, 30, 2, 3, 0, 15, 3, 9, 395, 2309, 106, 6, 12, 4, 8, 8, 9, 5991, 84, 2, 70, 2, 1, 3, 0, 3, 1, 3, 3, 2, 11, 2, 0, 2, 6, 2, 64, 2, 3, 3, 7, 2, 6, 2, 27, 2, 3, 2, 4, 2, 0, 4, 6, 2, 339, 3, 24, 2, 24, 2, 30, 2, 24, 2, 30, 2, 24, 2, 30, 2, 24, 2, 30, 2, 24, 2, 7, 1845, 30, 7, 5, 262, 61, 147, 44, 11, 6, 17, 0, 322, 29, 19, 43, 485, 27, 229, 29, 3, 0, 496, 6, 2, 3, 2, 1, 2, 14, 2, 196, 60, 67, 8, 0, 1205, 3, 2, 26, 2, 1, 2, 0, 3, 0, 2, 9, 2, 3, 2, 0, 2, 0, 7, 0, 5, 0, 2, 0, 2, 0, 2, 2, 2, 1, 2, 0, 3, 0, 2, 0, 2, 0, 2, 0, 2, 0, 2, 1, 2, 0, 3, 3, 2, 6, 2, 3, 2, 3, 2, 0, 2, 9, 2, 16, 6, 2, 2, 4, 2, 16, 4421, 42719, 33, 4153, 7, 221, 3, 5761, 15, 7472, 16, 621, 2467, 541, 1507, 4938, 6, 4191];

  // This file was generated. Do not modify manually!
  var nonASCIIidentifierChars = "\u200c\u200d\xb7\u0300-\u036f\u0387\u0483-\u0487\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7\u0610-\u061a\u064b-\u0669\u0670\u06d6-\u06dc\u06df-\u06e4\u06e7\u06e8\u06ea-\u06ed\u06f0-\u06f9\u0711\u0730-\u074a\u07a6-\u07b0\u07c0-\u07c9\u07eb-\u07f3\u07fd\u0816-\u0819\u081b-\u0823\u0825-\u0827\u0829-\u082d\u0859-\u085b\u0897-\u089f\u08ca-\u08e1\u08e3-\u0903\u093a-\u093c\u093e-\u094f\u0951-\u0957\u0962\u0963\u0966-\u096f\u0981-\u0983\u09bc\u09be-\u09c4\u09c7\u09c8\u09cb-\u09cd\u09d7\u09e2\u09e3\u09e6-\u09ef\u09fe\u0a01-\u0a03\u0a3c\u0a3e-\u0a42\u0a47\u0a48\u0a4b-\u0a4d\u0a51\u0a66-\u0a71\u0a75\u0a81-\u0a83\u0abc\u0abe-\u0ac5\u0ac7-\u0ac9\u0acb-\u0acd\u0ae2\u0ae3\u0ae6-\u0aef\u0afa-\u0aff\u0b01-\u0b03\u0b3c\u0b3e-\u0b44\u0b47\u0b48\u0b4b-\u0b4d\u0b55-\u0b57\u0b62\u0b63\u0b66-\u0b6f\u0b82\u0bbe-\u0bc2\u0bc6-\u0bc8\u0bca-\u0bcd\u0bd7\u0be6-\u0bef\u0c00-\u0c04\u0c3c\u0c3e-\u0c44\u0c46-\u0c48\u0c4a-\u0c4d\u0c55\u0c56\u0c62\u0c63\u0c66-\u0c6f\u0c81-\u0c83\u0cbc\u0cbe-\u0cc4\u0cc6-\u0cc8\u0cca-\u0ccd\u0cd5\u0cd6\u0ce2\u0ce3\u0ce6-\u0cef\u0cf3\u0d00-\u0d03\u0d3b\u0d3c\u0d3e-\u0d44\u0d46-\u0d48\u0d4a-\u0d4d\u0d57\u0d62\u0d63\u0d66-\u0d6f\u0d81-\u0d83\u0dca\u0dcf-\u0dd4\u0dd6\u0dd8-\u0ddf\u0de6-\u0def\u0df2\u0df3\u0e31\u0e34-\u0e3a\u0e47-\u0e4e\u0e50-\u0e59\u0eb1\u0eb4-\u0ebc\u0ec8-\u0ece\u0ed0-\u0ed9\u0f18\u0f19\u0f20-\u0f29\u0f35\u0f37\u0f39\u0f3e\u0f3f\u0f71-\u0f84\u0f86\u0f87\u0f8d-\u0f97\u0f99-\u0fbc\u0fc6\u102b-\u103e\u1040-\u1049\u1056-\u1059\u105e-\u1060\u1062-\u1064\u1067-\u106d\u1071-\u1074\u1082-\u108d\u108f-\u109d\u135d-\u135f\u1369-\u1371\u1712-\u1715\u1732-\u1734\u1752\u1753\u1772\u1773\u17b4-\u17d3\u17dd\u17e0-\u17e9\u180b-\u180d\u180f-\u1819\u18a9\u1920-\u192b\u1930-\u193b\u1946-\u194f\u19d0-\u19da\u1a17-\u1a1b\u1a55-\u1a5e\u1a60-\u1a7c\u1a7f-\u1a89\u1a90-\u1a99\u1ab0-\u1abd\u1abf-\u1ace\u1b00-\u1b04\u1b34-\u1b44\u1b50-\u1b59\u1b6b-\u1b73\u1b80-\u1b82\u1ba1-\u1bad\u1bb0-\u1bb9\u1be6-\u1bf3\u1c24-\u1c37\u1c40-\u1c49\u1c50-\u1c59\u1cd0-\u1cd2\u1cd4-\u1ce8\u1ced\u1cf4\u1cf7-\u1cf9\u1dc0-\u1dff\u200c\u200d\u203f\u2040\u2054\u20d0-\u20dc\u20e1\u20e5-\u20f0\u2cef-\u2cf1\u2d7f\u2de0-\u2dff\u302a-\u302f\u3099\u309a\u30fb\ua620-\ua629\ua66f\ua674-\ua67d\ua69e\ua69f\ua6f0\ua6f1\ua802\ua806\ua80b\ua823-\ua827\ua82c\ua880\ua881\ua8b4-\ua8c5\ua8d0-\ua8d9\ua8e0-\ua8f1\ua8ff-\ua909\ua926-\ua92d\ua947-\ua953\ua980-\ua983\ua9b3-\ua9c0\ua9d0-\ua9d9\ua9e5\ua9f0-\ua9f9\uaa29-\uaa36\uaa43\uaa4c\uaa4d\uaa50-\uaa59\uaa7b-\uaa7d\uaab0\uaab2-\uaab4\uaab7\uaab8\uaabe\uaabf\uaac1\uaaeb-\uaaef\uaaf5\uaaf6\uabe3-\uabea\uabec\uabed\uabf0-\uabf9\ufb1e\ufe00-\ufe0f\ufe20-\ufe2f\ufe33\ufe34\ufe4d-\ufe4f\uff10-\uff19\uff3f\uff65";

  // This file was generated. Do not modify manually!
  var nonASCIIidentifierStartChars = "\xaa\xb5\xba\xc0-\xd6\xd8-\xf6\xf8-\u02c1\u02c6-\u02d1\u02e0-\u02e4\u02ec\u02ee\u0370-\u0374\u0376\u0377\u037a-\u037d\u037f\u0386\u0388-\u038a\u038c\u038e-\u03a1\u03a3-\u03f5\u03f7-\u0481\u048a-\u052f\u0531-\u0556\u0559\u0560-\u0588\u05d0-\u05ea\u05ef-\u05f2\u0620-\u064a\u066e\u066f\u0671-\u06d3\u06d5\u06e5\u06e6\u06ee\u06ef\u06fa-\u06fc\u06ff\u0710\u0712-\u072f\u074d-\u07a5\u07b1\u07ca-\u07ea\u07f4\u07f5\u07fa\u0800-\u0815\u081a\u0824\u0828\u0840-\u0858\u0860-\u086a\u0870-\u0887\u0889-\u088e\u08a0-\u08c9\u0904-\u0939\u093d\u0950\u0958-\u0961\u0971-\u0980\u0985-\u098c\u098f\u0990\u0993-\u09a8\u09aa-\u09b0\u09b2\u09b6-\u09b9\u09bd\u09ce\u09dc\u09dd\u09df-\u09e1\u09f0\u09f1\u09fc\u0a05-\u0a0a\u0a0f\u0a10\u0a13-\u0a28\u0a2a-\u0a30\u0a32\u0a33\u0a35\u0a36\u0a38\u0a39\u0a59-\u0a5c\u0a5e\u0a72-\u0a74\u0a85-\u0a8d\u0a8f-\u0a91\u0a93-\u0aa8\u0aaa-\u0ab0\u0ab2\u0ab3\u0ab5-\u0ab9\u0abd\u0ad0\u0ae0\u0ae1\u0af9\u0b05-\u0b0c\u0b0f\u0b10\u0b13-\u0b28\u0b2a-\u0b30\u0b32\u0b33\u0b35-\u0b39\u0b3d\u0b5c\u0b5d\u0b5f-\u0b61\u0b71\u0b83\u0b85-\u0b8a\u0b8e-\u0b90\u0b92-\u0b95\u0b99\u0b9a\u0b9c\u0b9e\u0b9f\u0ba3\u0ba4\u0ba8-\u0baa\u0bae-\u0bb9\u0bd0\u0c05-\u0c0c\u0c0e-\u0c10\u0c12-\u0c28\u0c2a-\u0c39\u0c3d\u0c58-\u0c5a\u0c5d\u0c60\u0c61\u0c80\u0c85-\u0c8c\u0c8e-\u0c90\u0c92-\u0ca8\u0caa-\u0cb3\u0cb5-\u0cb9\u0cbd\u0cdd\u0cde\u0ce0\u0ce1\u0cf1\u0cf2\u0d04-\u0d0c\u0d0e-\u0d10\u0d12-\u0d3a\u0d3d\u0d4e\u0d54-\u0d56\u0d5f-\u0d61\u0d7a-\u0d7f\u0d85-\u0d96\u0d9a-\u0db1\u0db3-\u0dbb\u0dbd\u0dc0-\u0dc6\u0e01-\u0e30\u0e32\u0e33\u0e40-\u0e46\u0e81\u0e82\u0e84\u0e86-\u0e8a\u0e8c-\u0ea3\u0ea5\u0ea7-\u0eb0\u0eb2\u0eb3\u0ebd\u0ec0-\u0ec4\u0ec6\u0edc-\u0edf\u0f00\u0f40-\u0f47\u0f49-\u0f6c\u0f88-\u0f8c\u1000-\u102a\u103f\u1050-\u1055\u105a-\u105d\u1061\u1065\u1066\u106e-\u1070\u1075-\u1081\u108e\u10a0-\u10c5\u10c7\u10cd\u10d0-\u10fa\u10fc-\u1248\u124a-\u124d\u1250-\u1256\u1258\u125a-\u125d\u1260-\u1288\u128a-\u128d\u1290-\u12b0\u12b2-\u12b5\u12b8-\u12be\u12c0\u12c2-\u12c5\u12c8-\u12d6\u12d8-\u1310\u1312-\u1315\u1318-\u135a\u1380-\u138f\u13a0-\u13f5\u13f8-\u13fd\u1401-\u166c\u166f-\u167f\u1681-\u169a\u16a0-\u16ea\u16ee-\u16f8\u1700-\u1711\u171f-\u1731\u1740-\u1751\u1760-\u176c\u176e-\u1770\u1780-\u17b3\u17d7\u17dc\u1820-\u1878\u1880-\u18a8\u18aa\u18b0-\u18f5\u1900-\u191e\u1950-\u196d\u1970-\u1974\u1980-\u19ab\u19b0-\u19c9\u1a00-\u1a16\u1a20-\u1a54\u1aa7\u1b05-\u1b33\u1b45-\u1b4c\u1b83-\u1ba0\u1bae\u1baf\u1bba-\u1be5\u1c00-\u1c23\u1c4d-\u1c4f\u1c5a-\u1c7d\u1c80-\u1c8a\u1c90-\u1cba\u1cbd-\u1cbf\u1ce9-\u1cec\u1cee-\u1cf3\u1cf5\u1cf6\u1cfa\u1d00-\u1dbf\u1e00-\u1f15\u1f18-\u1f1d\u1f20-\u1f45\u1f48-\u1f4d\u1f50-\u1f57\u1f59\u1f5b\u1f5d\u1f5f-\u1f7d\u1f80-\u1fb4\u1fb6-\u1fbc\u1fbe\u1fc2-\u1fc4\u1fc6-\u1fcc\u1fd0-\u1fd3\u1fd6-\u1fdb\u1fe0-\u1fec\u1ff2-\u1ff4\u1ff6-\u1ffc\u2071\u207f\u2090-\u209c\u2102\u2107\u210a-\u2113\u2115\u2118-\u211d\u2124\u2126\u2128\u212a-\u2139\u213c-\u213f\u2145-\u2149\u214e\u2160-\u2188\u2c00-\u2ce4\u2ceb-\u2cee\u2cf2\u2cf3\u2d00-\u2d25\u2d27\u2d2d\u2d30-\u2d67\u2d6f\u2d80-\u2d96\u2da0-\u2da6\u2da8-\u2dae\u2db0-\u2db6\u2db8-\u2dbe\u2dc0-\u2dc6\u2dc8-\u2dce\u2dd0-\u2dd6\u2dd8-\u2dde\u3005-\u3007\u3021-\u3029\u3031-\u3035\u3038-\u303c\u3041-\u3096\u309b-\u309f\u30a1-\u30fa\u30fc-\u30ff\u3105-\u312f\u3131-\u318e\u31a0-\u31bf\u31f0-\u31ff\u3400-\u4dbf\u4e00-\ua48c\ua4d0-\ua4fd\ua500-\ua60c\ua610-\ua61f\ua62a\ua62b\ua640-\ua66e\ua67f-\ua69d\ua6a0-\ua6ef\ua717-\ua71f\ua722-\ua788\ua78b-\ua7cd\ua7d0\ua7d1\ua7d3\ua7d5-\ua7dc\ua7f2-\ua801\ua803-\ua805\ua807-\ua80a\ua80c-\ua822\ua840-\ua873\ua882-\ua8b3\ua8f2-\ua8f7\ua8fb\ua8fd\ua8fe\ua90a-\ua925\ua930-\ua946\ua960-\ua97c\ua984-\ua9b2\ua9cf\ua9e0-\ua9e4\ua9e6-\ua9ef\ua9fa-\ua9fe\uaa00-\uaa28\uaa40-\uaa42\uaa44-\uaa4b\uaa60-\uaa76\uaa7a\uaa7e-\uaaaf\uaab1\uaab5\uaab6\uaab9-\uaabd\uaac0\uaac2\uaadb-\uaadd\uaae0-\uaaea\uaaf2-\uaaf4\uab01-\uab06\uab09-\uab0e\uab11-\uab16\uab20-\uab26\uab28-\uab2e\uab30-\uab5a\uab5c-\uab69\uab70-\uabe2\uac00-\ud7a3\ud7b0-\ud7c6\ud7cb-\ud7fb\uf900-\ufa6d\ufa70-\ufad9\ufb00-\ufb06\ufb13-\ufb17\ufb1d\ufb1f-\ufb28\ufb2a-\ufb36\ufb38-\ufb3c\ufb3e\ufb40\ufb41\ufb43\ufb44\ufb46-\ufbb1\ufbd3-\ufd3d\ufd50-\ufd8f\ufd92-\ufdc7\ufdf0-\ufdfb\ufe70-\ufe74\ufe76-\ufefc\uff21-\uff3a\uff41-\uff5a\uff66-\uffbe\uffc2-\uffc7\uffca-\uffcf\uffd2-\uffd7\uffda-\uffdc";

  // These are a run-length and offset encoded representation of the
  // >0xffff code points that are a valid part of identifiers. The
  // offset starts at 0x10000, and each pair of numbers represents an
  // offset to the next range, and then a size of the range.

  // Reserved word lists for various dialects of the language

  var reservedWords = {
    3: "abstract boolean byte char class double enum export extends final float goto implements import int interface long native package private protected public short static super synchronized throws transient volatile",
    5: "class enum extends super const export import",
    6: "enum",
    strict: "implements interface let package private protected public static yield",
    strictBind: "eval arguments"
  };

  // And the keywords

  var ecma5AndLessKeywords = "break case catch continue debugger default do else finally for function if return switch throw try var while with null true false instanceof typeof void delete new in this";

  var keywords$1 = {
    5: ecma5AndLessKeywords,
    "5module": ecma5AndLessKeywords + " export import",
    6: ecma5AndLessKeywords + " const class extends export import super"
  };

  var keywordRelationalOperator = /^in(stanceof)?$/;

  // ## Character categories

  var nonASCIIidentifierStart = new RegExp("[" + nonASCIIidentifierStartChars + "]");
  var nonASCIIidentifier = new RegExp("[" + nonASCIIidentifierStartChars + nonASCIIidentifierChars + "]");

  // This has a complexity linear to the value of the code. The
  // assumption is that looking up astral identifier characters is
  // rare.
  function isInAstralSet(code, set) {
    var pos = 0x10000;
    for (var i = 0; i < set.length; i += 2) {
      pos += set[i];
      if (pos > code) { return false }
      pos += set[i + 1];
      if (pos >= code) { return true }
    }
    return false
  }

  // Test whether a given character code starts an identifier.

  function isIdentifierStart(code, astral) {
    if (code < 65) { return code === 36 }
    if (code < 91) { return true }
    if (code < 97) { return code === 95 }
    if (code < 123) { return true }
    if (code <= 0xffff) { return code >= 0xaa && nonASCIIidentifierStart.test(String.fromCharCode(code)) }
    if (astral === false) { return false }
    return isInAstralSet(code, astralIdentifierStartCodes)
  }

  // Test whether a given character is part of an identifier.

  function isIdentifierChar(code, astral) {
    if (code < 48) { return code === 36 }
    if (code < 58) { return true }
    if (code < 65) { return false }
    if (code < 91) { return true }
    if (code < 97) { return code === 95 }
    if (code < 123) { return true }
    if (code <= 0xffff) { return code >= 0xaa && nonASCIIidentifier.test(String.fromCharCode(code)) }
    if (astral === false) { return false }
    return isInAstralSet(code, astralIdentifierStartCodes) || isInAstralSet(code, astralIdentifierCodes)
  }

  // ## Token types

  // The assignment of fine-grained, information-carrying type objects
  // allows the tokenizer to store the information it has about a
  // token in a way that is very cheap for the parser to look up.

  // All token type variables start with an underscore, to make them
  // easy to recognize.

  // The `beforeExpr` property is used to disambiguate between regular
  // expressions and divisions. It is set on all token types that can
  // be followed by an expression (thus, a slash after them would be a
  // regular expression).
  //
  // The `startsExpr` property is used to check if the token ends a
  // `yield` expression. It is set on all token types that either can
  // directly start an expression (like a quotation mark) or can
  // continue an expression (like the body of a string).
  //
  // `isLoop` marks a keyword as starting a loop, which is important
  // to know when parsing a label, in order to allow or disallow
  // continue jumps to that label.

  var TokenType = function TokenType(label, conf) {
    if ( conf === void 0 ) conf = {};

    this.label = label;
    this.keyword = conf.keyword;
    this.beforeExpr = !!conf.beforeExpr;
    this.startsExpr = !!conf.startsExpr;
    this.isLoop = !!conf.isLoop;
    this.isAssign = !!conf.isAssign;
    this.prefix = !!conf.prefix;
    this.postfix = !!conf.postfix;
    this.binop = conf.binop || null;
    this.updateContext = null;
  };

  function binop(name, prec) {
    return new TokenType(name, {beforeExpr: true, binop: prec})
  }
  var beforeExpr = {beforeExpr: true}, startsExpr = {startsExpr: true};

  // Map keyword names to token types.

  var keywords = {};

  // Succinct definitions of keyword token types
  function kw(name, options) {
    if ( options === void 0 ) options = {};

    options.keyword = name;
    return keywords[name] = new TokenType(name, options)
  }

  var types$1 = {
    num: new TokenType("num", startsExpr),
    regexp: new TokenType("regexp", startsExpr),
    string: new TokenType("string", startsExpr),
    name: new TokenType("name", startsExpr),
    privateId: new TokenType("privateId", startsExpr),
    eof: new TokenType("eof"),

    // Punctuation token types.
    bracketL: new TokenType("[", {beforeExpr: true, startsExpr: true}),
    bracketR: new TokenType("]"),
    braceL: new TokenType("{", {beforeExpr: true, startsExpr: true}),
    braceR: new TokenType("}"),
    parenL: new TokenType("(", {beforeExpr: true, startsExpr: true}),
    parenR: new TokenType(")"),
    comma: new TokenType(",", beforeExpr),
    semi: new TokenType(";", beforeExpr),
    colon: new TokenType(":", beforeExpr),
    dot: new TokenType("."),
    question: new TokenType("?", beforeExpr),
    questionDot: new TokenType("?."),
    arrow: new TokenType("=>", beforeExpr),
    template: new TokenType("template"),
    invalidTemplate: new TokenType("invalidTemplate"),
    ellipsis: new TokenType("...", beforeExpr),
    backQuote: new TokenType("`", startsExpr),
    dollarBraceL: new TokenType("${", {beforeExpr: true, startsExpr: true}),

    // Operators. These carry several kinds of properties to help the
    // parser use them properly (the presence of these properties is
    // what categorizes them as operators).
    //
    // `binop`, when present, specifies that this operator is a binary
    // operator, and will refer to its precedence.
    //
    // `prefix` and `postfix` mark the operator as a prefix or postfix
    // unary operator.
    //
    // `isAssign` marks all of `=`, `+=`, `-=` etcetera, which act as
    // binary operators with a very low precedence, that should result
    // in AssignmentExpression nodes.

    eq: new TokenType("=", {beforeExpr: true, isAssign: true}),
    assign: new TokenType("_=", {beforeExpr: true, isAssign: true}),
    incDec: new TokenType("++/--", {prefix: true, postfix: true, startsExpr: true}),
    prefix: new TokenType("!/~", {beforeExpr: true, prefix: true, startsExpr: true}),
    logicalOR: binop("||", 1),
    logicalAND: binop("&&", 2),
    bitwiseOR: binop("|", 3),
    bitwiseXOR: binop("^", 4),
    bitwiseAND: binop("&", 5),
    equality: binop("==/!=/===/!==", 6),
    relational: binop("</>/<=/>=", 7),
    bitShift: binop("<</>>/>>>", 8),
    plusMin: new TokenType("+/-", {beforeExpr: true, binop: 9, prefix: true, startsExpr: true}),
    modulo: binop("%", 10),
    star: binop("*", 10),
    slash: binop("/", 10),
    starstar: new TokenType("**", {beforeExpr: true}),
    coalesce: binop("??", 1),

    // Keyword token types.
    _break: kw("break"),
    _case: kw("case", beforeExpr),
    _catch: kw("catch"),
    _continue: kw("continue"),
    _debugger: kw("debugger"),
    _default: kw("default", beforeExpr),
    _do: kw("do", {isLoop: true, beforeExpr: true}),
    _else: kw("else", beforeExpr),
    _finally: kw("finally"),
    _for: kw("for", {isLoop: true}),
    _function: kw("function", startsExpr),
    _if: kw("if"),
    _return: kw("return", beforeExpr),
    _switch: kw("switch"),
    _throw: kw("throw", beforeExpr),
    _try: kw("try"),
    _var: kw("var"),
    _const: kw("const"),
    _while: kw("while", {isLoop: true}),
    _with: kw("with"),
    _new: kw("new", {beforeExpr: true, startsExpr: true}),
    _this: kw("this", startsExpr),
    _super: kw("super", startsExpr),
    _class: kw("class", startsExpr),
    _extends: kw("extends", beforeExpr),
    _export: kw("export"),
    _import: kw("import", startsExpr),
    _null: kw("null", startsExpr),
    _true: kw("true", startsExpr),
    _false: kw("false", startsExpr),
    _in: kw("in", {beforeExpr: true, binop: 7}),
    _instanceof: kw("instanceof", {beforeExpr: true, binop: 7}),
    _typeof: kw("typeof", {beforeExpr: true, prefix: true, startsExpr: true}),
    _void: kw("void", {beforeExpr: true, prefix: true, startsExpr: true}),
    _delete: kw("delete", {beforeExpr: true, prefix: true, startsExpr: true})
  };

  // Matches a whole line break (where CRLF is considered a single
  // line break). Used to count lines.

  var lineBreak = /\r\n?|\n|\u2028|\u2029/;
  var lineBreakG = new RegExp(lineBreak.source, "g");

  function isNewLine(code) {
    return code === 10 || code === 13 || code === 0x2028 || code === 0x2029
  }

  function nextLineBreak(code, from, end) {
    if ( end === void 0 ) end = code.length;

    for (var i = from; i < end; i++) {
      var next = code.charCodeAt(i);
      if (isNewLine(next))
        { return i < end - 1 && next === 13 && code.charCodeAt(i + 1) === 10 ? i + 2 : i + 1 }
    }
    return -1
  }

  var nonASCIIwhitespace = /[\u1680\u2000-\u200a\u202f\u205f\u3000\ufeff]/;

  var skipWhiteSpace = /(?:\s|\/\/.*|\/\*[^]*?\*\/)*/g;

  var ref = Object.prototype;
  var hasOwnProperty = ref.hasOwnProperty;
  var toString = ref.toString;

  var hasOwn = Object.hasOwn || (function (obj, propName) { return (
    hasOwnProperty.call(obj, propName)
  ); });

  var isArray = Array.isArray || (function (obj) { return (
    toString.call(obj) === "[object Array]"
  ); });

  var regexpCache = Object.create(null);

  function wordsRegexp(words) {
    return regexpCache[words] || (regexpCache[words] = new RegExp("^(?:" + words.replace(/ /g, "|") + ")$"))
  }

  function codePointToString(code) {
    // UTF-16 Decoding
    if (code <= 0xFFFF) { return String.fromCharCode(code) }
    code -= 0x10000;
    return String.fromCharCode((code >> 10) + 0xD800, (code & 1023) + 0xDC00)
  }

  var loneSurrogate = /(?:[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?:[^\uD800-\uDBFF]|^)[\uDC00-\uDFFF])/;

  // These are used when `options.locations` is on, for the
  // `startLoc` and `endLoc` properties.

  var Position = function Position(line, col) {
    this.line = line;
    this.column = col;
  };

  Position.prototype.offset = function offset (n) {
    return new Position(this.line, this.column + n)
  };

  var SourceLocation = function SourceLocation(p, start, end) {
    this.start = start;
    this.end = end;
    if (p.sourceFile !== null) { this.source = p.sourceFile; }
  };

  // The `getLineInfo` function is mostly useful when the
  // `locations` option is off (for performance reasons) and you
  // want to find the line/column position for a given character
  // offset. `input` should be the code string that the offset refers
  // into.

  function getLineInfo(input, offset) {
    for (var line = 1, cur = 0;;) {
      var nextBreak = nextLineBreak(input, cur, offset);
      if (nextBreak < 0) { return new Position(line, offset - cur) }
      ++line;
      cur = nextBreak;
    }
  }

  // A second argument must be given to configure the parser process.
  // These options are recognized (only `ecmaVersion` is required):

  var defaultOptions = {
    // `ecmaVersion` indicates the ECMAScript version to parse. Must be
    // either 3, 5, 6 (or 2015), 7 (2016), 8 (2017), 9 (2018), 10
    // (2019), 11 (2020), 12 (2021), 13 (2022), 14 (2023), or `"latest"`
    // (the latest version the library supports). This influences
    // support for strict mode, the set of reserved words, and support
    // for new syntax features.
    ecmaVersion: null,
    // `sourceType` indicates the mode the code should be parsed in.
    // Can be either `"script"` or `"module"`. This influences global
    // strict mode and parsing of `import` and `export` declarations.
    sourceType: "script",
    // `onInsertedSemicolon` can be a callback that will be called when
    // a semicolon is automatically inserted. It will be passed the
    // position of the inserted semicolon as an offset, and if
    // `locations` is enabled, it is given the location as a `{line,
    // column}` object as second argument.
    onInsertedSemicolon: null,
    // `onTrailingComma` is similar to `onInsertedSemicolon`, but for
    // trailing commas.
    onTrailingComma: null,
    // By default, reserved words are only enforced if ecmaVersion >= 5.
    // Set `allowReserved` to a boolean value to explicitly turn this on
    // an off. When this option has the value "never", reserved words
    // and keywords can also not be used as property names.
    allowReserved: null,
    // When enabled, a return at the top level is not considered an
    // error.
    allowReturnOutsideFunction: false,
    // When enabled, import/export statements are not constrained to
    // appearing at the top of the program, and an import.meta expression
    // in a script isn't considered an error.
    allowImportExportEverywhere: false,
    // By default, await identifiers are allowed to appear at the top-level scope only if ecmaVersion >= 2022.
    // When enabled, await identifiers are allowed to appear at the top-level scope,
    // but they are still not allowed in non-async functions.
    allowAwaitOutsideFunction: null,
    // When enabled, super identifiers are not constrained to
    // appearing in methods and do not raise an error when they appear elsewhere.
    allowSuperOutsideMethod: null,
    // When enabled, hashbang directive in the beginning of file is
    // allowed and treated as a line comment. Enabled by default when
    // `ecmaVersion` >= 2023.
    allowHashBang: false,
    // By default, the parser will verify that private properties are
    // only used in places where they are valid and have been declared.
    // Set this to false to turn such checks off.
    checkPrivateFields: true,
    // When `locations` is on, `loc` properties holding objects with
    // `start` and `end` properties in `{line, column}` form (with
    // line being 1-based and column 0-based) will be attached to the
    // nodes.
    locations: false,
    // A function can be passed as `onToken` option, which will
    // cause Acorn to call that function with object in the same
    // format as tokens returned from `tokenizer().getToken()`. Note
    // that you are not allowed to call the parser from the
    // callback—that will corrupt its internal state.
    onToken: null,
    // A function can be passed as `onComment` option, which will
    // cause Acorn to call that function with `(block, text, start,
    // end)` parameters whenever a comment is skipped. `block` is a
    // boolean indicating whether this is a block (`/* */`) comment,
    // `text` is the content of the comment, and `start` and `end` are
    // character offsets that denote the start and end of the comment.
    // When the `locations` option is on, two more parameters are
    // passed, the full `{line, column}` locations of the start and
    // end of the comments. Note that you are not allowed to call the
    // parser from the callback—that will corrupt its internal state.
    // When this option has an array as value, objects representing the
    // comments are pushed to it.
    onComment: null,
    // Nodes have their start and end characters offsets recorded in
    // `start` and `end` properties (directly on the node, rather than
    // the `loc` object, which holds line/column data. To also add a
    // [semi-standardized][range] `range` property holding a `[start,
    // end]` array with the same numbers, set the `ranges` option to
    // `true`.
    //
    // [range]: https://bugzilla.mozilla.org/show_bug.cgi?id=745678
    ranges: false,
    // It is possible to parse multiple files into a single AST by
    // passing the tree produced by parsing the first file as
    // `program` option in subsequent parses. This will add the
    // toplevel forms of the parsed file to the `Program` (top) node
    // of an existing parse tree.
    program: null,
    // When `locations` is on, you can pass this to record the source
    // file in every node's `loc` object.
    sourceFile: null,
    // This value, if given, is stored in every node, whether
    // `locations` is on or off.
    directSourceFile: null,
    // When enabled, parenthesized expressions are represented by
    // (non-standard) ParenthesizedExpression nodes
    preserveParens: false
  };

  // Interpret and default an options object

  var warnedAboutEcmaVersion = false;

  function getOptions(opts) {
    var options = {};

    for (var opt in defaultOptions)
      { options[opt] = opts && hasOwn(opts, opt) ? opts[opt] : defaultOptions[opt]; }

    if (options.ecmaVersion === "latest") {
      options.ecmaVersion = 1e8;
    } else if (options.ecmaVersion == null) {
      if (!warnedAboutEcmaVersion && typeof console === "object" && console.warn) {
        warnedAboutEcmaVersion = true;
        console.warn("Since Acorn 8.0.0, options.ecmaVersion is required.\nDefaulting to 2020, but this will stop working in the future.");
      }
      options.ecmaVersion = 11;
    } else if (options.ecmaVersion >= 2015) {
      options.ecmaVersion -= 2009;
    }

    if (options.allowReserved == null)
      { options.allowReserved = options.ecmaVersion < 5; }

    if (!opts || opts.allowHashBang == null)
      { options.allowHashBang = options.ecmaVersion >= 14; }

    if (isArray(options.onToken)) {
      var tokens = options.onToken;
      options.onToken = function (token) { return tokens.push(token); };
    }
    if (isArray(options.onComment))
      { options.onComment = pushComment(options, options.onComment); }

    return options
  }

  function pushComment(options, array) {
    return function(block, text, start, end, startLoc, endLoc) {
      var comment = {
        type: block ? "Block" : "Line",
        value: text,
        start: start,
        end: end
      };
      if (options.locations)
        { comment.loc = new SourceLocation(this, startLoc, endLoc); }
      if (options.ranges)
        { comment.range = [start, end]; }
      array.push(comment);
    }
  }

  // Each scope gets a bitset that may contain these flags
  var
      SCOPE_TOP = 1,
      SCOPE_FUNCTION = 2,
      SCOPE_ASYNC = 4,
      SCOPE_GENERATOR = 8,
      SCOPE_ARROW = 16,
      SCOPE_SIMPLE_CATCH = 32,
      SCOPE_SUPER = 64,
      SCOPE_DIRECT_SUPER = 128,
      SCOPE_CLASS_STATIC_BLOCK = 256,
      SCOPE_CLASS_FIELD_INIT = 512,
      SCOPE_VAR = SCOPE_TOP | SCOPE_FUNCTION | SCOPE_CLASS_STATIC_BLOCK;

  function functionFlags(async, generator) {
    return SCOPE_FUNCTION | (async ? SCOPE_ASYNC : 0) | (generator ? SCOPE_GENERATOR : 0)
  }

  // Used in checkLVal* and declareName to determine the type of a binding
  var
      BIND_NONE = 0, // Not a binding
      BIND_VAR = 1, // Var-style binding
      BIND_LEXICAL = 2, // Let- or const-style binding
      BIND_FUNCTION = 3, // Function declaration
      BIND_SIMPLE_CATCH = 4, // Simple (identifier pattern) catch binding
      BIND_OUTSIDE = 5; // Special case for function names as bound inside the function

  var Parser = function Parser(options, input, startPos) {
    this.options = options = getOptions(options);
    this.sourceFile = options.sourceFile;
    this.keywords = wordsRegexp(keywords$1[options.ecmaVersion >= 6 ? 6 : options.sourceType === "module" ? "5module" : 5]);
    var reserved = "";
    if (options.allowReserved !== true) {
      reserved = reservedWords[options.ecmaVersion >= 6 ? 6 : options.ecmaVersion === 5 ? 5 : 3];
      if (options.sourceType === "module") { reserved += " await"; }
    }
    this.reservedWords = wordsRegexp(reserved);
    var reservedStrict = (reserved ? reserved + " " : "") + reservedWords.strict;
    this.reservedWordsStrict = wordsRegexp(reservedStrict);
    this.reservedWordsStrictBind = wordsRegexp(reservedStrict + " " + reservedWords.strictBind);
    this.input = String(input);

    // Used to signal to callers of `readWord1` whether the word
    // contained any escape sequences. This is needed because words with
    // escape sequences must not be interpreted as keywords.
    this.containsEsc = false;

    // Set up token state

    // The current position of the tokenizer in the input.
    if (startPos) {
      this.pos = startPos;
      this.lineStart = this.input.lastIndexOf("\n", startPos - 1) + 1;
      this.curLine = this.input.slice(0, this.lineStart).split(lineBreak).length;
    } else {
      this.pos = this.lineStart = 0;
      this.curLine = 1;
    }

    // Properties of the current token:
    // Its type
    this.type = types$1.eof;
    // For tokens that include more information than their type, the value
    this.value = null;
    // Its start and end offset
    this.start = this.end = this.pos;
    // And, if locations are used, the {line, column} object
    // corresponding to those offsets
    this.startLoc = this.endLoc = this.curPosition();

    // Position information for the previous token
    this.lastTokEndLoc = this.lastTokStartLoc = null;
    this.lastTokStart = this.lastTokEnd = this.pos;

    // The context stack is used to superficially track syntactic
    // context to predict whether a regular expression is allowed in a
    // given position.
    this.context = this.initialContext();
    this.exprAllowed = true;

    // Figure out if it's a module code.
    this.inModule = options.sourceType === "module";
    this.strict = this.inModule || this.strictDirective(this.pos);

    // Used to signify the start of a potential arrow function
    this.potentialArrowAt = -1;
    this.potentialArrowInForAwait = false;

    // Positions to delayed-check that yield/await does not exist in default parameters.
    this.yieldPos = this.awaitPos = this.awaitIdentPos = 0;
    // Labels in scope.
    this.labels = [];
    // Thus-far undefined exports.
    this.undefinedExports = Object.create(null);

    // If enabled, skip leading hashbang line.
    if (this.pos === 0 && options.allowHashBang && this.input.slice(0, 2) === "#!")
      { this.skipLineComment(2); }

    // Scope tracking for duplicate variable names (see scope.js)
    this.scopeStack = [];
    this.enterScope(SCOPE_TOP);

    // For RegExp validation
    this.regexpState = null;

    // The stack of private names.
    // Each element has two properties: 'declared' and 'used'.
    // When it exited from the outermost class definition, all used private names must be declared.
    this.privateNameStack = [];
  };

  var prototypeAccessors = { inFunction: { configurable: true },inGenerator: { configurable: true },inAsync: { configurable: true },canAwait: { configurable: true },allowSuper: { configurable: true },allowDirectSuper: { configurable: true },treatFunctionsAsVar: { configurable: true },allowNewDotTarget: { configurable: true },inClassStaticBlock: { configurable: true } };

  Parser.prototype.parse = function parse () {
    var node = this.options.program || this.startNode();
    this.nextToken();
    return this.parseTopLevel(node)
  };

  prototypeAccessors.inFunction.get = function () { return (this.currentVarScope().flags & SCOPE_FUNCTION) > 0 };

  prototypeAccessors.inGenerator.get = function () { return (this.currentVarScope().flags & SCOPE_GENERATOR) > 0 };

  prototypeAccessors.inAsync.get = function () { return (this.currentVarScope().flags & SCOPE_ASYNC) > 0 };

  prototypeAccessors.canAwait.get = function () {
    for (var i = this.scopeStack.length - 1; i >= 0; i--) {
      var ref = this.scopeStack[i];
        var flags = ref.flags;
      if (flags & (SCOPE_CLASS_STATIC_BLOCK | SCOPE_CLASS_FIELD_INIT)) { return false }
      if (flags & SCOPE_FUNCTION) { return (flags & SCOPE_ASYNC) > 0 }
    }
    return (this.inModule && this.options.ecmaVersion >= 13) || this.options.allowAwaitOutsideFunction
  };

  prototypeAccessors.allowSuper.get = function () {
    var ref = this.currentThisScope();
      var flags = ref.flags;
    return (flags & SCOPE_SUPER) > 0 || this.options.allowSuperOutsideMethod
  };

  prototypeAccessors.allowDirectSuper.get = function () { return (this.currentThisScope().flags & SCOPE_DIRECT_SUPER) > 0 };

  prototypeAccessors.treatFunctionsAsVar.get = function () { return this.treatFunctionsAsVarInScope(this.currentScope()) };

  prototypeAccessors.allowNewDotTarget.get = function () {
    for (var i = this.scopeStack.length - 1; i >= 0; i--) {
      var ref = this.scopeStack[i];
        var flags = ref.flags;
      if (flags & (SCOPE_CLASS_STATIC_BLOCK | SCOPE_CLASS_FIELD_INIT) ||
          ((flags & SCOPE_FUNCTION) && !(flags & SCOPE_ARROW))) { return true }
    }
    return false
  };

  prototypeAccessors.inClassStaticBlock.get = function () {
    return (this.currentVarScope().flags & SCOPE_CLASS_STATIC_BLOCK) > 0
  };

  Parser.extend = function extend () {
      var plugins = [], len = arguments.length;
      while ( len-- ) plugins[ len ] = arguments[ len ];

    var cls = this;
    for (var i = 0; i < plugins.length; i++) { cls = plugins[i](cls); }
    return cls
  };

  Parser.parse = function parse (input, options) {
    return new this(options, input).parse()
  };

  Parser.parseExpressionAt = function parseExpressionAt (input, pos, options) {
    var parser = new this(options, input, pos);
    parser.nextToken();
    return parser.parseExpression()
  };

  Parser.tokenizer = function tokenizer (input, options) {
    return new this(options, input)
  };

  Object.defineProperties( Parser.prototype, prototypeAccessors );

  var pp$9 = Parser.prototype;

  // ## Parser utilities

  var literal = /^(?:'((?:\\[^]|[^'\\])*?)'|"((?:\\[^]|[^"\\])*?)")/;
  pp$9.strictDirective = function(start) {
    if (this.options.ecmaVersion < 5) { return false }
    for (;;) {
      // Try to find string literal.
      skipWhiteSpace.lastIndex = start;
      start += skipWhiteSpace.exec(this.input)[0].length;
      var match = literal.exec(this.input.slice(start));
      if (!match) { return false }
      if ((match[1] || match[2]) === "use strict") {
        skipWhiteSpace.lastIndex = start + match[0].length;
        var spaceAfter = skipWhiteSpace.exec(this.input), end = spaceAfter.index + spaceAfter[0].length;
        var next = this.input.charAt(end);
        return next === ";" || next === "}" ||
          (lineBreak.test(spaceAfter[0]) &&
           !(/[(`.[+\-/*%<>=,?^&]/.test(next) || next === "!" && this.input.charAt(end + 1) === "="))
      }
      start += match[0].length;

      // Skip semicolon, if any.
      skipWhiteSpace.lastIndex = start;
      start += skipWhiteSpace.exec(this.input)[0].length;
      if (this.input[start] === ";")
        { start++; }
    }
  };

  // Predicate that tests whether the next token is of the given
  // type, and if yes, consumes it as a side effect.

  pp$9.eat = function(type) {
    if (this.type === type) {
      this.next();
      return true
    } else {
      return false
    }
  };

  // Tests whether parsed token is a contextual keyword.

  pp$9.isContextual = function(name) {
    return this.type === types$1.name && this.value === name && !this.containsEsc
  };

  // Consumes contextual keyword if possible.

  pp$9.eatContextual = function(name) {
    if (!this.isContextual(name)) { return false }
    this.next();
    return true
  };

  // Asserts that following token is given contextual keyword.

  pp$9.expectContextual = function(name) {
    if (!this.eatContextual(name)) { this.unexpected(); }
  };

  // Test whether a semicolon can be inserted at the current position.

  pp$9.canInsertSemicolon = function() {
    return this.type === types$1.eof ||
      this.type === types$1.braceR ||
      lineBreak.test(this.input.slice(this.lastTokEnd, this.start))
  };

  pp$9.insertSemicolon = function() {
    if (this.canInsertSemicolon()) {
      if (this.options.onInsertedSemicolon)
        { this.options.onInsertedSemicolon(this.lastTokEnd, this.lastTokEndLoc); }
      return true
    }
  };

  // Consume a semicolon, or, failing that, see if we are allowed to
  // pretend that there is a semicolon at this position.

  pp$9.semicolon = function() {
    if (!this.eat(types$1.semi) && !this.insertSemicolon()) { this.unexpected(); }
  };

  pp$9.afterTrailingComma = function(tokType, notNext) {
    if (this.type === tokType) {
      if (this.options.onTrailingComma)
        { this.options.onTrailingComma(this.lastTokStart, this.lastTokStartLoc); }
      if (!notNext)
        { this.next(); }
      return true
    }
  };

  // Expect a token of a given type. If found, consume it, otherwise,
  // raise an unexpected token error.

  pp$9.expect = function(type) {
    this.eat(type) || this.unexpected();
  };

  // Raise an unexpected token error.

  pp$9.unexpected = function(pos) {
    this.raise(pos != null ? pos : this.start, "Unexpected token");
  };

  var DestructuringErrors = function DestructuringErrors() {
    this.shorthandAssign =
    this.trailingComma =
    this.parenthesizedAssign =
    this.parenthesizedBind =
    this.doubleProto =
      -1;
  };

  pp$9.checkPatternErrors = function(refDestructuringErrors, isAssign) {
    if (!refDestructuringErrors) { return }
    if (refDestructuringErrors.trailingComma > -1)
      { this.raiseRecoverable(refDestructuringErrors.trailingComma, "Comma is not permitted after the rest element"); }
    var parens = isAssign ? refDestructuringErrors.parenthesizedAssign : refDestructuringErrors.parenthesizedBind;
    if (parens > -1) { this.raiseRecoverable(parens, isAssign ? "Assigning to rvalue" : "Parenthesized pattern"); }
  };

  pp$9.checkExpressionErrors = function(refDestructuringErrors, andThrow) {
    if (!refDestructuringErrors) { return false }
    var shorthandAssign = refDestructuringErrors.shorthandAssign;
    var doubleProto = refDestructuringErrors.doubleProto;
    if (!andThrow) { return shorthandAssign >= 0 || doubleProto >= 0 }
    if (shorthandAssign >= 0)
      { this.raise(shorthandAssign, "Shorthand property assignments are valid only in destructuring patterns"); }
    if (doubleProto >= 0)
      { this.raiseRecoverable(doubleProto, "Redefinition of __proto__ property"); }
  };

  pp$9.checkYieldAwaitInDefaultParams = function() {
    if (this.yieldPos && (!this.awaitPos || this.yieldPos < this.awaitPos))
      { this.raise(this.yieldPos, "Yield expression cannot be a default value"); }
    if (this.awaitPos)
      { this.raise(this.awaitPos, "Await expression cannot be a default value"); }
  };

  pp$9.isSimpleAssignTarget = function(expr) {
    if (expr.type === "ParenthesizedExpression")
      { return this.isSimpleAssignTarget(expr.expression) }
    return expr.type === "Identifier" || expr.type === "MemberExpression"
  };

  var pp$8 = Parser.prototype;

  // ### Statement parsing

  // Parse a program. Initializes the parser, reads any number of
  // statements, and wraps them in a Program node.  Optionally takes a
  // `program` argument.  If present, the statements will be appended
  // to its body instead of creating a new node.

  pp$8.parseTopLevel = function(node) {
    var exports = Object.create(null);
    if (!node.body) { node.body = []; }
    while (this.type !== types$1.eof) {
      var stmt = this.parseStatement(null, true, exports);
      node.body.push(stmt);
    }
    if (this.inModule)
      { for (var i = 0, list = Object.keys(this.undefinedExports); i < list.length; i += 1)
        {
          var name = list[i];

          this.raiseRecoverable(this.undefinedExports[name].start, ("Export '" + name + "' is not defined"));
        } }
    this.adaptDirectivePrologue(node.body);
    this.next();
    node.sourceType = this.options.sourceType;
    return this.finishNode(node, "Program")
  };

  var loopLabel = {kind: "loop"}, switchLabel = {kind: "switch"};

  pp$8.isLet = function(context) {
    if (this.options.ecmaVersion < 6 || !this.isContextual("let")) { return false }
    skipWhiteSpace.lastIndex = this.pos;
    var skip = skipWhiteSpace.exec(this.input);
    var next = this.pos + skip[0].length, nextCh = this.input.charCodeAt(next);
    // For ambiguous cases, determine if a LexicalDeclaration (or only a
    // Statement) is allowed here. If context is not empty then only a Statement
    // is allowed. However, `let [` is an explicit negative lookahead for
    // ExpressionStatement, so special-case it first.
    if (nextCh === 91 || nextCh === 92) { return true } // '[', '\'
    if (context) { return false }

    if (nextCh === 123 || nextCh > 0xd7ff && nextCh < 0xdc00) { return true } // '{', astral
    if (isIdentifierStart(nextCh, true)) {
      var pos = next + 1;
      while (isIdentifierChar(nextCh = this.input.charCodeAt(pos), true)) { ++pos; }
      if (nextCh === 92 || nextCh > 0xd7ff && nextCh < 0xdc00) { return true }
      var ident = this.input.slice(next, pos);
      if (!keywordRelationalOperator.test(ident)) { return true }
    }
    return false
  };

  // check 'async [no LineTerminator here] function'
  // - 'async /*foo*/ function' is OK.
  // - 'async /*\n*/ function' is invalid.
  pp$8.isAsyncFunction = function() {
    if (this.options.ecmaVersion < 8 || !this.isContextual("async"))
      { return false }

    skipWhiteSpace.lastIndex = this.pos;
    var skip = skipWhiteSpace.exec(this.input);
    var next = this.pos + skip[0].length, after;
    return !lineBreak.test(this.input.slice(this.pos, next)) &&
      this.input.slice(next, next + 8) === "function" &&
      (next + 8 === this.input.length ||
       !(isIdentifierChar(after = this.input.charCodeAt(next + 8)) || after > 0xd7ff && after < 0xdc00))
  };

  pp$8.isUsingKeyword = function(isAwaitUsing, isFor) {
    if (this.options.ecmaVersion < 17 || !this.isContextual(isAwaitUsing ? "await" : "using"))
      { return false }

    skipWhiteSpace.lastIndex = this.pos;
    var skip = skipWhiteSpace.exec(this.input);
    var next = this.pos + skip[0].length;

    if (lineBreak.test(this.input.slice(this.pos, next))) { return false }

    if (isAwaitUsing) {
      var awaitEndPos = next + 5 /* await */, after;
      if (this.input.slice(next, awaitEndPos) !== "using" ||
        awaitEndPos === this.input.length ||
        isIdentifierChar(after = this.input.charCodeAt(awaitEndPos)) ||
        (after > 0xd7ff && after < 0xdc00)
      ) { return false }

      skipWhiteSpace.lastIndex = awaitEndPos;
      var skipAfterUsing = skipWhiteSpace.exec(this.input);
      if (skipAfterUsing && lineBreak.test(this.input.slice(awaitEndPos, awaitEndPos + skipAfterUsing[0].length))) { return false }
    }

    if (isFor) {
      var ofEndPos = next + 2 /* of */, after$1;
      if (this.input.slice(next, ofEndPos) === "of") {
        if (ofEndPos === this.input.length ||
          (!isIdentifierChar(after$1 = this.input.charCodeAt(ofEndPos)) && !(after$1 > 0xd7ff && after$1 < 0xdc00))) { return false }
      }
    }

    var ch = this.input.charCodeAt(next);
    return isIdentifierStart(ch, true) || ch === 92 // '\'
  };

  pp$8.isAwaitUsing = function(isFor) {
    return this.isUsingKeyword(true, isFor)
  };

  pp$8.isUsing = function(isFor) {
    return this.isUsingKeyword(false, isFor)
  };

  // Parse a single statement.
  //
  // If expecting a statement and finding a slash operator, parse a
  // regular expression literal. This is to handle cases like
  // `if (foo) /blah/.exec(foo)`, where looking at the previous token
  // does not help.

  pp$8.parseStatement = function(context, topLevel, exports) {
    var starttype = this.type, node = this.startNode(), kind;

    if (this.isLet(context)) {
      starttype = types$1._var;
      kind = "let";
    }

    // Most types of statements are recognized by the keyword they
    // start with. Many are trivial to parse, some require a bit of
    // complexity.

    switch (starttype) {
    case types$1._break: case types$1._continue: return this.parseBreakContinueStatement(node, starttype.keyword)
    case types$1._debugger: return this.parseDebuggerStatement(node)
    case types$1._do: return this.parseDoStatement(node)
    case types$1._for: return this.parseForStatement(node)
    case types$1._function:
      // Function as sole body of either an if statement or a labeled statement
      // works, but not when it is part of a labeled statement that is the sole
      // body of an if statement.
      if ((context && (this.strict || context !== "if" && context !== "label")) && this.options.ecmaVersion >= 6) { this.unexpected(); }
      return this.parseFunctionStatement(node, false, !context)
    case types$1._class:
      if (context) { this.unexpected(); }
      return this.parseClass(node, true)
    case types$1._if: return this.parseIfStatement(node)
    case types$1._return: return this.parseReturnStatement(node)
    case types$1._switch: return this.parseSwitchStatement(node)
    case types$1._throw: return this.parseThrowStatement(node)
    case types$1._try: return this.parseTryStatement(node)
    case types$1._const: case types$1._var:
      kind = kind || this.value;
      if (context && kind !== "var") { this.unexpected(); }
      return this.parseVarStatement(node, kind)
    case types$1._while: return this.parseWhileStatement(node)
    case types$1._with: return this.parseWithStatement(node)
    case types$1.braceL: return this.parseBlock(true, node)
    case types$1.semi: return this.parseEmptyStatement(node)
    case types$1._export:
    case types$1._import:
      if (this.options.ecmaVersion > 10 && starttype === types$1._import) {
        skipWhiteSpace.lastIndex = this.pos;
        var skip = skipWhiteSpace.exec(this.input);
        var next = this.pos + skip[0].length, nextCh = this.input.charCodeAt(next);
        if (nextCh === 40 || nextCh === 46) // '(' or '.'
          { return this.parseExpressionStatement(node, this.parseExpression()) }
      }

      if (!this.options.allowImportExportEverywhere) {
        if (!topLevel)
          { this.raise(this.start, "'import' and 'export' may only appear at the top level"); }
        if (!this.inModule)
          { this.raise(this.start, "'import' and 'export' may appear only with 'sourceType: module'"); }
      }
      return starttype === types$1._import ? this.parseImport(node) : this.parseExport(node, exports)

      // If the statement does not start with a statement keyword or a
      // brace, it's an ExpressionStatement or LabeledStatement. We
      // simply start parsing an expression, and afterwards, if the
      // next token is a colon and the expression was a simple
      // Identifier node, we switch to interpreting it as a label.
    default:
      if (this.isAsyncFunction()) {
        if (context) { this.unexpected(); }
        this.next();
        return this.parseFunctionStatement(node, true, !context)
      }

      var usingKind = this.isAwaitUsing(false) ? "await using" : this.isUsing(false) ? "using" : null;
      if (usingKind) {
        if (topLevel && this.options.sourceType === "script") {
          this.raise(this.start, "Using declaration cannot appear in the top level when source type is `script`");
        }
        if (usingKind === "await using") {
          if (!this.canAwait) {
            this.raise(this.start, "Await using cannot appear outside of async function");
          }
          this.next();
        }
        this.next();
        this.parseVar(node, false, usingKind);
        this.semicolon();
        return this.finishNode(node, "VariableDeclaration")
      }

      var maybeName = this.value, expr = this.parseExpression();
      if (starttype === types$1.name && expr.type === "Identifier" && this.eat(types$1.colon))
        { return this.parseLabeledStatement(node, maybeName, expr, context) }
      else { return this.parseExpressionStatement(node, expr) }
    }
  };

  pp$8.parseBreakContinueStatement = function(node, keyword) {
    var isBreak = keyword === "break";
    this.next();
    if (this.eat(types$1.semi) || this.insertSemicolon()) { node.label = null; }
    else if (this.type !== types$1.name) { this.unexpected(); }
    else {
      node.label = this.parseIdent();
      this.semicolon();
    }

    // Verify that there is an actual destination to break or
    // continue to.
    var i = 0;
    for (; i < this.labels.length; ++i) {
      var lab = this.labels[i];
      if (node.label == null || lab.name === node.label.name) {
        if (lab.kind != null && (isBreak || lab.kind === "loop")) { break }
        if (node.label && isBreak) { break }
      }
    }
    if (i === this.labels.length) { this.raise(node.start, "Unsyntactic " + keyword); }
    return this.finishNode(node, isBreak ? "BreakStatement" : "ContinueStatement")
  };

  pp$8.parseDebuggerStatement = function(node) {
    this.next();
    this.semicolon();
    return this.finishNode(node, "DebuggerStatement")
  };

  pp$8.parseDoStatement = function(node) {
    this.next();
    this.labels.push(loopLabel);
    node.body = this.parseStatement("do");
    this.labels.pop();
    this.expect(types$1._while);
    node.test = this.parseParenExpression();
    if (this.options.ecmaVersion >= 6)
      { this.eat(types$1.semi); }
    else
      { this.semicolon(); }
    return this.finishNode(node, "DoWhileStatement")
  };

  // Disambiguating between a `for` and a `for`/`in` or `for`/`of`
  // loop is non-trivial. Basically, we have to parse the init `var`
  // statement or expression, disallowing the `in` operator (see
  // the second parameter to `parseExpression`), and then check
  // whether the next token is `in` or `of`. When there is no init
  // part (semicolon immediately after the opening parenthesis), it
  // is a regular `for` loop.

  pp$8.parseForStatement = function(node) {
    this.next();
    var awaitAt = (this.options.ecmaVersion >= 9 && this.canAwait && this.eatContextual("await")) ? this.lastTokStart : -1;
    this.labels.push(loopLabel);
    this.enterScope(0);
    this.expect(types$1.parenL);
    if (this.type === types$1.semi) {
      if (awaitAt > -1) { this.unexpected(awaitAt); }
      return this.parseFor(node, null)
    }
    var isLet = this.isLet();
    if (this.type === types$1._var || this.type === types$1._const || isLet) {
      var init$1 = this.startNode(), kind = isLet ? "let" : this.value;
      this.next();
      this.parseVar(init$1, true, kind);
      this.finishNode(init$1, "VariableDeclaration");
      return this.parseForAfterInit(node, init$1, awaitAt)
    }
    var startsWithLet = this.isContextual("let"), isForOf = false;

    var usingKind = this.isUsing(true) ? "using" : this.isAwaitUsing(true) ? "await using" : null;
    if (usingKind) {
      var init$2 = this.startNode();
      this.next();
      if (usingKind === "await using") { this.next(); }
      this.parseVar(init$2, true, usingKind);
      this.finishNode(init$2, "VariableDeclaration");
      return this.parseForAfterInit(node, init$2, awaitAt)
    }
    var containsEsc = this.containsEsc;
    var refDestructuringErrors = new DestructuringErrors;
    var initPos = this.start;
    var init = awaitAt > -1
      ? this.parseExprSubscripts(refDestructuringErrors, "await")
      : this.parseExpression(true, refDestructuringErrors);
    if (this.type === types$1._in || (isForOf = this.options.ecmaVersion >= 6 && this.isContextual("of"))) {
      if (awaitAt > -1) { // implies `ecmaVersion >= 9` (see declaration of awaitAt)
        if (this.type === types$1._in) { this.unexpected(awaitAt); }
        node.await = true;
      } else if (isForOf && this.options.ecmaVersion >= 8) {
        if (init.start === initPos && !containsEsc && init.type === "Identifier" && init.name === "async") { this.unexpected(); }
        else if (this.options.ecmaVersion >= 9) { node.await = false; }
      }
      if (startsWithLet && isForOf) { this.raise(init.start, "The left-hand side of a for-of loop may not start with 'let'."); }
      this.toAssignable(init, false, refDestructuringErrors);
      this.checkLValPattern(init);
      return this.parseForIn(node, init)
    } else {
      this.checkExpressionErrors(refDestructuringErrors, true);
    }
    if (awaitAt > -1) { this.unexpected(awaitAt); }
    return this.parseFor(node, init)
  };

  // Helper method to parse for loop after variable initialization
  pp$8.parseForAfterInit = function(node, init, awaitAt) {
    if ((this.type === types$1._in || (this.options.ecmaVersion >= 6 && this.isContextual("of"))) && init.declarations.length === 1) {
      if (this.options.ecmaVersion >= 9) {
        if (this.type === types$1._in) {
          if (awaitAt > -1) { this.unexpected(awaitAt); }
        } else { node.await = awaitAt > -1; }
      }
      return this.parseForIn(node, init)
    }
    if (awaitAt > -1) { this.unexpected(awaitAt); }
    return this.parseFor(node, init)
  };

  pp$8.parseFunctionStatement = function(node, isAsync, declarationPosition) {
    this.next();
    return this.parseFunction(node, FUNC_STATEMENT | (declarationPosition ? 0 : FUNC_HANGING_STATEMENT), false, isAsync)
  };

  pp$8.parseIfStatement = function(node) {
    this.next();
    node.test = this.parseParenExpression();
    // allow function declarations in branches, but only in non-strict mode
    node.consequent = this.parseStatement("if");
    node.alternate = this.eat(types$1._else) ? this.parseStatement("if") : null;
    return this.finishNode(node, "IfStatement")
  };

  pp$8.parseReturnStatement = function(node) {
    if (!this.inFunction && !this.options.allowReturnOutsideFunction)
      { this.raise(this.start, "'return' outside of function"); }
    this.next();

    // In `return` (and `break`/`continue`), the keywords with
    // optional arguments, we eagerly look for a semicolon or the
    // possibility to insert one.

    if (this.eat(types$1.semi) || this.insertSemicolon()) { node.argument = null; }
    else { node.argument = this.parseExpression(); this.semicolon(); }
    return this.finishNode(node, "ReturnStatement")
  };

  pp$8.parseSwitchStatement = function(node) {
    this.next();
    node.discriminant = this.parseParenExpression();
    node.cases = [];
    this.expect(types$1.braceL);
    this.labels.push(switchLabel);
    this.enterScope(0);

    // Statements under must be grouped (by label) in SwitchCase
    // nodes. `cur` is used to keep the node that we are currently
    // adding statements to.

    var cur;
    for (var sawDefault = false; this.type !== types$1.braceR;) {
      if (this.type === types$1._case || this.type === types$1._default) {
        var isCase = this.type === types$1._case;
        if (cur) { this.finishNode(cur, "SwitchCase"); }
        node.cases.push(cur = this.startNode());
        cur.consequent = [];
        this.next();
        if (isCase) {
          cur.test = this.parseExpression();
        } else {
          if (sawDefault) { this.raiseRecoverable(this.lastTokStart, "Multiple default clauses"); }
          sawDefault = true;
          cur.test = null;
        }
        this.expect(types$1.colon);
      } else {
        if (!cur) { this.unexpected(); }
        cur.consequent.push(this.parseStatement(null));
      }
    }
    this.exitScope();
    if (cur) { this.finishNode(cur, "SwitchCase"); }
    this.next(); // Closing brace
    this.labels.pop();
    return this.finishNode(node, "SwitchStatement")
  };

  pp$8.parseThrowStatement = function(node) {
    this.next();
    if (lineBreak.test(this.input.slice(this.lastTokEnd, this.start)))
      { this.raise(this.lastTokEnd, "Illegal newline after throw"); }
    node.argument = this.parseExpression();
    this.semicolon();
    return this.finishNode(node, "ThrowStatement")
  };

  // Reused empty array added for node fields that are always empty.

  var empty$1 = [];

  pp$8.parseCatchClauseParam = function() {
    var param = this.parseBindingAtom();
    var simple = param.type === "Identifier";
    this.enterScope(simple ? SCOPE_SIMPLE_CATCH : 0);
    this.checkLValPattern(param, simple ? BIND_SIMPLE_CATCH : BIND_LEXICAL);
    this.expect(types$1.parenR);

    return param
  };

  pp$8.parseTryStatement = function(node) {
    this.next();
    node.block = this.parseBlock();
    node.handler = null;
    if (this.type === types$1._catch) {
      var clause = this.startNode();
      this.next();
      if (this.eat(types$1.parenL)) {
        clause.param = this.parseCatchClauseParam();
      } else {
        if (this.options.ecmaVersion < 10) { this.unexpected(); }
        clause.param = null;
        this.enterScope(0);
      }
      clause.body = this.parseBlock(false);
      this.exitScope();
      node.handler = this.finishNode(clause, "CatchClause");
    }
    node.finalizer = this.eat(types$1._finally) ? this.parseBlock() : null;
    if (!node.handler && !node.finalizer)
      { this.raise(node.start, "Missing catch or finally clause"); }
    return this.finishNode(node, "TryStatement")
  };

  pp$8.parseVarStatement = function(node, kind, allowMissingInitializer) {
    this.next();
    this.parseVar(node, false, kind, allowMissingInitializer);
    this.semicolon();
    return this.finishNode(node, "VariableDeclaration")
  };

  pp$8.parseWhileStatement = function(node) {
    this.next();
    node.test = this.parseParenExpression();
    this.labels.push(loopLabel);
    node.body = this.parseStatement("while");
    this.labels.pop();
    return this.finishNode(node, "WhileStatement")
  };

  pp$8.parseWithStatement = function(node) {
    if (this.strict) { this.raise(this.start, "'with' in strict mode"); }
    this.next();
    node.object = this.parseParenExpression();
    node.body = this.parseStatement("with");
    return this.finishNode(node, "WithStatement")
  };

  pp$8.parseEmptyStatement = function(node) {
    this.next();
    return this.finishNode(node, "EmptyStatement")
  };

  pp$8.parseLabeledStatement = function(node, maybeName, expr, context) {
    for (var i$1 = 0, list = this.labels; i$1 < list.length; i$1 += 1)
      {
      var label = list[i$1];

      if (label.name === maybeName)
        { this.raise(expr.start, "Label '" + maybeName + "' is already declared");
    } }
    var kind = this.type.isLoop ? "loop" : this.type === types$1._switch ? "switch" : null;
    for (var i = this.labels.length - 1; i >= 0; i--) {
      var label$1 = this.labels[i];
      if (label$1.statementStart === node.start) {
        // Update information about previous labels on this node
        label$1.statementStart = this.start;
        label$1.kind = kind;
      } else { break }
    }
    this.labels.push({name: maybeName, kind: kind, statementStart: this.start});
    node.body = this.parseStatement(context ? context.indexOf("label") === -1 ? context + "label" : context : "label");
    this.labels.pop();
    node.label = expr;
    return this.finishNode(node, "LabeledStatement")
  };

  pp$8.parseExpressionStatement = function(node, expr) {
    node.expression = expr;
    this.semicolon();
    return this.finishNode(node, "ExpressionStatement")
  };

  // Parse a semicolon-enclosed block of statements, handling `"use
  // strict"` declarations when `allowStrict` is true (used for
  // function bodies).

  pp$8.parseBlock = function(createNewLexicalScope, node, exitStrict) {
    if ( createNewLexicalScope === void 0 ) createNewLexicalScope = true;
    if ( node === void 0 ) node = this.startNode();

    node.body = [];
    this.expect(types$1.braceL);
    if (createNewLexicalScope) { this.enterScope(0); }
    while (this.type !== types$1.braceR) {
      var stmt = this.parseStatement(null);
      node.body.push(stmt);
    }
    if (exitStrict) { this.strict = false; }
    this.next();
    if (createNewLexicalScope) { this.exitScope(); }
    return this.finishNode(node, "BlockStatement")
  };

  // Parse a regular `for` loop. The disambiguation code in
  // `parseStatement` will already have parsed the init statement or
  // expression.

  pp$8.parseFor = function(node, init) {
    node.init = init;
    this.expect(types$1.semi);
    node.test = this.type === types$1.semi ? null : this.parseExpression();
    this.expect(types$1.semi);
    node.update = this.type === types$1.parenR ? null : this.parseExpression();
    this.expect(types$1.parenR);
    node.body = this.parseStatement("for");
    this.exitScope();
    this.labels.pop();
    return this.finishNode(node, "ForStatement")
  };

  // Parse a `for`/`in` and `for`/`of` loop, which are almost
  // same from parser's perspective.

  pp$8.parseForIn = function(node, init) {
    var isForIn = this.type === types$1._in;
    this.next();

    if (
      init.type === "VariableDeclaration" &&
      init.declarations[0].init != null &&
      (
        !isForIn ||
        this.options.ecmaVersion < 8 ||
        this.strict ||
        init.kind !== "var" ||
        init.declarations[0].id.type !== "Identifier"
      )
    ) {
      this.raise(
        init.start,
        ((isForIn ? "for-in" : "for-of") + " loop variable declaration may not have an initializer")
      );
    }
    node.left = init;
    node.right = isForIn ? this.parseExpression() : this.parseMaybeAssign();
    this.expect(types$1.parenR);
    node.body = this.parseStatement("for");
    this.exitScope();
    this.labels.pop();
    return this.finishNode(node, isForIn ? "ForInStatement" : "ForOfStatement")
  };

  // Parse a list of variable declarations.

  pp$8.parseVar = function(node, isFor, kind, allowMissingInitializer) {
    node.declarations = [];
    node.kind = kind;
    for (;;) {
      var decl = this.startNode();
      this.parseVarId(decl, kind);
      if (this.eat(types$1.eq)) {
        decl.init = this.parseMaybeAssign(isFor);
      } else if (!allowMissingInitializer && kind === "const" && !(this.type === types$1._in || (this.options.ecmaVersion >= 6 && this.isContextual("of")))) {
        this.unexpected();
      } else if (!allowMissingInitializer && (kind === "using" || kind === "await using") && this.options.ecmaVersion >= 17 && this.type !== types$1._in && !this.isContextual("of")) {
        this.raise(this.lastTokEnd, ("Missing initializer in " + kind + " declaration"));
      } else if (!allowMissingInitializer && decl.id.type !== "Identifier" && !(isFor && (this.type === types$1._in || this.isContextual("of")))) {
        this.raise(this.lastTokEnd, "Complex binding patterns require an initialization value");
      } else {
        decl.init = null;
      }
      node.declarations.push(this.finishNode(decl, "VariableDeclarator"));
      if (!this.eat(types$1.comma)) { break }
    }
    return node
  };

  pp$8.parseVarId = function(decl, kind) {
    decl.id = kind === "using" || kind === "await using"
      ? this.parseIdent()
      : this.parseBindingAtom();

    this.checkLValPattern(decl.id, kind === "var" ? BIND_VAR : BIND_LEXICAL, false);
  };

  var FUNC_STATEMENT = 1, FUNC_HANGING_STATEMENT = 2, FUNC_NULLABLE_ID = 4;

  // Parse a function declaration or literal (depending on the
  // `statement & FUNC_STATEMENT`).

  // Remove `allowExpressionBody` for 7.0.0, as it is only called with false
  pp$8.parseFunction = function(node, statement, allowExpressionBody, isAsync, forInit) {
    this.initFunction(node);
    if (this.options.ecmaVersion >= 9 || this.options.ecmaVersion >= 6 && !isAsync) {
      if (this.type === types$1.star && (statement & FUNC_HANGING_STATEMENT))
        { this.unexpected(); }
      node.generator = this.eat(types$1.star);
    }
    if (this.options.ecmaVersion >= 8)
      { node.async = !!isAsync; }

    if (statement & FUNC_STATEMENT) {
      node.id = (statement & FUNC_NULLABLE_ID) && this.type !== types$1.name ? null : this.parseIdent();
      if (node.id && !(statement & FUNC_HANGING_STATEMENT))
        // If it is a regular function declaration in sloppy mode, then it is
        // subject to Annex B semantics (BIND_FUNCTION). Otherwise, the binding
        // mode depends on properties of the current scope (see
        // treatFunctionsAsVar).
        { this.checkLValSimple(node.id, (this.strict || node.generator || node.async) ? this.treatFunctionsAsVar ? BIND_VAR : BIND_LEXICAL : BIND_FUNCTION); }
    }

    var oldYieldPos = this.yieldPos, oldAwaitPos = this.awaitPos, oldAwaitIdentPos = this.awaitIdentPos;
    this.yieldPos = 0;
    this.awaitPos = 0;
    this.awaitIdentPos = 0;
    this.enterScope(functionFlags(node.async, node.generator));

    if (!(statement & FUNC_STATEMENT))
      { node.id = this.type === types$1.name ? this.parseIdent() : null; }

    this.parseFunctionParams(node);
    this.parseFunctionBody(node, allowExpressionBody, false, forInit);

    this.yieldPos = oldYieldPos;
    this.awaitPos = oldAwaitPos;
    this.awaitIdentPos = oldAwaitIdentPos;
    return this.finishNode(node, (statement & FUNC_STATEMENT) ? "FunctionDeclaration" : "FunctionExpression")
  };

  pp$8.parseFunctionParams = function(node) {
    this.expect(types$1.parenL);
    node.params = this.parseBindingList(types$1.parenR, false, this.options.ecmaVersion >= 8);
    this.checkYieldAwaitInDefaultParams();
  };

  // Parse a class declaration or literal (depending on the
  // `isStatement` parameter).

  pp$8.parseClass = function(node, isStatement) {
    this.next();

    // ecma-262 14.6 Class Definitions
    // A class definition is always strict mode code.
    var oldStrict = this.strict;
    this.strict = true;

    this.parseClassId(node, isStatement);
    this.parseClassSuper(node);
    var privateNameMap = this.enterClassBody();
    var classBody = this.startNode();
    var hadConstructor = false;
    classBody.body = [];
    this.expect(types$1.braceL);
    while (this.type !== types$1.braceR) {
      var element = this.parseClassElement(node.superClass !== null);
      if (element) {
        classBody.body.push(element);
        if (element.type === "MethodDefinition" && element.kind === "constructor") {
          if (hadConstructor) { this.raiseRecoverable(element.start, "Duplicate constructor in the same class"); }
          hadConstructor = true;
        } else if (element.key && element.key.type === "PrivateIdentifier" && isPrivateNameConflicted(privateNameMap, element)) {
          this.raiseRecoverable(element.key.start, ("Identifier '#" + (element.key.name) + "' has already been declared"));
        }
      }
    }
    this.strict = oldStrict;
    this.next();
    node.body = this.finishNode(classBody, "ClassBody");
    this.exitClassBody();
    return this.finishNode(node, isStatement ? "ClassDeclaration" : "ClassExpression")
  };

  pp$8.parseClassElement = function(constructorAllowsSuper) {
    if (this.eat(types$1.semi)) { return null }

    var ecmaVersion = this.options.ecmaVersion;
    var node = this.startNode();
    var keyName = "";
    var isGenerator = false;
    var isAsync = false;
    var kind = "method";
    var isStatic = false;

    if (this.eatContextual("static")) {
      // Parse static init block
      if (ecmaVersion >= 13 && this.eat(types$1.braceL)) {
        this.parseClassStaticBlock(node);
        return node
      }
      if (this.isClassElementNameStart() || this.type === types$1.star) {
        isStatic = true;
      } else {
        keyName = "static";
      }
    }
    node.static = isStatic;
    if (!keyName && ecmaVersion >= 8 && this.eatContextual("async")) {
      if ((this.isClassElementNameStart() || this.type === types$1.star) && !this.canInsertSemicolon()) {
        isAsync = true;
      } else {
        keyName = "async";
      }
    }
    if (!keyName && (ecmaVersion >= 9 || !isAsync) && this.eat(types$1.star)) {
      isGenerator = true;
    }
    if (!keyName && !isAsync && !isGenerator) {
      var lastValue = this.value;
      if (this.eatContextual("get") || this.eatContextual("set")) {
        if (this.isClassElementNameStart()) {
          kind = lastValue;
        } else {
          keyName = lastValue;
        }
      }
    }

    // Parse element name
    if (keyName) {
      // 'async', 'get', 'set', or 'static' were not a keyword contextually.
      // The last token is any of those. Make it the element name.
      node.computed = false;
      node.key = this.startNodeAt(this.lastTokStart, this.lastTokStartLoc);
      node.key.name = keyName;
      this.finishNode(node.key, "Identifier");
    } else {
      this.parseClassElementName(node);
    }

    // Parse element value
    if (ecmaVersion < 13 || this.type === types$1.parenL || kind !== "method" || isGenerator || isAsync) {
      var isConstructor = !node.static && checkKeyName(node, "constructor");
      var allowsDirectSuper = isConstructor && constructorAllowsSuper;
      // Couldn't move this check into the 'parseClassMethod' method for backward compatibility.
      if (isConstructor && kind !== "method") { this.raise(node.key.start, "Constructor can't have get/set modifier"); }
      node.kind = isConstructor ? "constructor" : kind;
      this.parseClassMethod(node, isGenerator, isAsync, allowsDirectSuper);
    } else {
      this.parseClassField(node);
    }

    return node
  };

  pp$8.isClassElementNameStart = function() {
    return (
      this.type === types$1.name ||
      this.type === types$1.privateId ||
      this.type === types$1.num ||
      this.type === types$1.string ||
      this.type === types$1.bracketL ||
      this.type.keyword
    )
  };

  pp$8.parseClassElementName = function(element) {
    if (this.type === types$1.privateId) {
      if (this.value === "constructor") {
        this.raise(this.start, "Classes can't have an element named '#constructor'");
      }
      element.computed = false;
      element.key = this.parsePrivateIdent();
    } else {
      this.parsePropertyName(element);
    }
  };

  pp$8.parseClassMethod = function(method, isGenerator, isAsync, allowsDirectSuper) {
    // Check key and flags
    var key = method.key;
    if (method.kind === "constructor") {
      if (isGenerator) { this.raise(key.start, "Constructor can't be a generator"); }
      if (isAsync) { this.raise(key.start, "Constructor can't be an async method"); }
    } else if (method.static && checkKeyName(method, "prototype")) {
      this.raise(key.start, "Classes may not have a static property named prototype");
    }

    // Parse value
    var value = method.value = this.parseMethod(isGenerator, isAsync, allowsDirectSuper);

    // Check value
    if (method.kind === "get" && value.params.length !== 0)
      { this.raiseRecoverable(value.start, "getter should have no params"); }
    if (method.kind === "set" && value.params.length !== 1)
      { this.raiseRecoverable(value.start, "setter should have exactly one param"); }
    if (method.kind === "set" && value.params[0].type === "RestElement")
      { this.raiseRecoverable(value.params[0].start, "Setter cannot use rest params"); }

    return this.finishNode(method, "MethodDefinition")
  };

  pp$8.parseClassField = function(field) {
    if (checkKeyName(field, "constructor")) {
      this.raise(field.key.start, "Classes can't have a field named 'constructor'");
    } else if (field.static && checkKeyName(field, "prototype")) {
      this.raise(field.key.start, "Classes can't have a static field named 'prototype'");
    }

    if (this.eat(types$1.eq)) {
      // To raise SyntaxError if 'arguments' exists in the initializer.
      this.enterScope(SCOPE_CLASS_FIELD_INIT | SCOPE_SUPER);
      field.value = this.parseMaybeAssign();
      this.exitScope();
    } else {
      field.value = null;
    }
    this.semicolon();

    return this.finishNode(field, "PropertyDefinition")
  };

  pp$8.parseClassStaticBlock = function(node) {
    node.body = [];

    var oldLabels = this.labels;
    this.labels = [];
    this.enterScope(SCOPE_CLASS_STATIC_BLOCK | SCOPE_SUPER);
    while (this.type !== types$1.braceR) {
      var stmt = this.parseStatement(null);
      node.body.push(stmt);
    }
    this.next();
    this.exitScope();
    this.labels = oldLabels;

    return this.finishNode(node, "StaticBlock")
  };

  pp$8.parseClassId = function(node, isStatement) {
    if (this.type === types$1.name) {
      node.id = this.parseIdent();
      if (isStatement)
        { this.checkLValSimple(node.id, BIND_LEXICAL, false); }
    } else {
      if (isStatement === true)
        { this.unexpected(); }
      node.id = null;
    }
  };

  pp$8.parseClassSuper = function(node) {
    node.superClass = this.eat(types$1._extends) ? this.parseExprSubscripts(null, false) : null;
  };

  pp$8.enterClassBody = function() {
    var element = {declared: Object.create(null), used: []};
    this.privateNameStack.push(element);
    return element.declared
  };

  pp$8.exitClassBody = function() {
    var ref = this.privateNameStack.pop();
    var declared = ref.declared;
    var used = ref.used;
    if (!this.options.checkPrivateFields) { return }
    var len = this.privateNameStack.length;
    var parent = len === 0 ? null : this.privateNameStack[len - 1];
    for (var i = 0; i < used.length; ++i) {
      var id = used[i];
      if (!hasOwn(declared, id.name)) {
        if (parent) {
          parent.used.push(id);
        } else {
          this.raiseRecoverable(id.start, ("Private field '#" + (id.name) + "' must be declared in an enclosing class"));
        }
      }
    }
  };

  function isPrivateNameConflicted(privateNameMap, element) {
    var name = element.key.name;
    var curr = privateNameMap[name];

    var next = "true";
    if (element.type === "MethodDefinition" && (element.kind === "get" || element.kind === "set")) {
      next = (element.static ? "s" : "i") + element.kind;
    }

    // `class { get #a(){}; static set #a(_){} }` is also conflict.
    if (
      curr === "iget" && next === "iset" ||
      curr === "iset" && next === "iget" ||
      curr === "sget" && next === "sset" ||
      curr === "sset" && next === "sget"
    ) {
      privateNameMap[name] = "true";
      return false
    } else if (!curr) {
      privateNameMap[name] = next;
      return false
    } else {
      return true
    }
  }

  function checkKeyName(node, name) {
    var computed = node.computed;
    var key = node.key;
    return !computed && (
      key.type === "Identifier" && key.name === name ||
      key.type === "Literal" && key.value === name
    )
  }

  // Parses module export declaration.

  pp$8.parseExportAllDeclaration = function(node, exports) {
    if (this.options.ecmaVersion >= 11) {
      if (this.eatContextual("as")) {
        node.exported = this.parseModuleExportName();
        this.checkExport(exports, node.exported, this.lastTokStart);
      } else {
        node.exported = null;
      }
    }
    this.expectContextual("from");
    if (this.type !== types$1.string) { this.unexpected(); }
    node.source = this.parseExprAtom();
    if (this.options.ecmaVersion >= 16)
      { node.attributes = this.parseWithClause(); }
    this.semicolon();
    return this.finishNode(node, "ExportAllDeclaration")
  };

  pp$8.parseExport = function(node, exports) {
    this.next();
    // export * from '...'
    if (this.eat(types$1.star)) {
      return this.parseExportAllDeclaration(node, exports)
    }
    if (this.eat(types$1._default)) { // export default ...
      this.checkExport(exports, "default", this.lastTokStart);
      node.declaration = this.parseExportDefaultDeclaration();
      return this.finishNode(node, "ExportDefaultDeclaration")
    }
    // export var|const|let|function|class ...
    if (this.shouldParseExportStatement()) {
      node.declaration = this.parseExportDeclaration(node);
      if (node.declaration.type === "VariableDeclaration")
        { this.checkVariableExport(exports, node.declaration.declarations); }
      else
        { this.checkExport(exports, node.declaration.id, node.declaration.id.start); }
      node.specifiers = [];
      node.source = null;
      if (this.options.ecmaVersion >= 16)
        { node.attributes = []; }
    } else { // export { x, y as z } [from '...']
      node.declaration = null;
      node.specifiers = this.parseExportSpecifiers(exports);
      if (this.eatContextual("from")) {
        if (this.type !== types$1.string) { this.unexpected(); }
        node.source = this.parseExprAtom();
        if (this.options.ecmaVersion >= 16)
          { node.attributes = this.parseWithClause(); }
      } else {
        for (var i = 0, list = node.specifiers; i < list.length; i += 1) {
          // check for keywords used as local names
          var spec = list[i];

          this.checkUnreserved(spec.local);
          // check if export is defined
          this.checkLocalExport(spec.local);

          if (spec.local.type === "Literal") {
            this.raise(spec.local.start, "A string literal cannot be used as an exported binding without `from`.");
          }
        }

        node.source = null;
        if (this.options.ecmaVersion >= 16)
          { node.attributes = []; }
      }
      this.semicolon();
    }
    return this.finishNode(node, "ExportNamedDeclaration")
  };

  pp$8.parseExportDeclaration = function(node) {
    return this.parseStatement(null)
  };

  pp$8.parseExportDefaultDeclaration = function() {
    var isAsync;
    if (this.type === types$1._function || (isAsync = this.isAsyncFunction())) {
      var fNode = this.startNode();
      this.next();
      if (isAsync) { this.next(); }
      return this.parseFunction(fNode, FUNC_STATEMENT | FUNC_NULLABLE_ID, false, isAsync)
    } else if (this.type === types$1._class) {
      var cNode = this.startNode();
      return this.parseClass(cNode, "nullableID")
    } else {
      var declaration = this.parseMaybeAssign();
      this.semicolon();
      return declaration
    }
  };

  pp$8.checkExport = function(exports, name, pos) {
    if (!exports) { return }
    if (typeof name !== "string")
      { name = name.type === "Identifier" ? name.name : name.value; }
    if (hasOwn(exports, name))
      { this.raiseRecoverable(pos, "Duplicate export '" + name + "'"); }
    exports[name] = true;
  };

  pp$8.checkPatternExport = function(exports, pat) {
    var type = pat.type;
    if (type === "Identifier")
      { this.checkExport(exports, pat, pat.start); }
    else if (type === "ObjectPattern")
      { for (var i = 0, list = pat.properties; i < list.length; i += 1)
        {
          var prop = list[i];

          this.checkPatternExport(exports, prop);
        } }
    else if (type === "ArrayPattern")
      { for (var i$1 = 0, list$1 = pat.elements; i$1 < list$1.length; i$1 += 1) {
        var elt = list$1[i$1];

          if (elt) { this.checkPatternExport(exports, elt); }
      } }
    else if (type === "Property")
      { this.checkPatternExport(exports, pat.value); }
    else if (type === "AssignmentPattern")
      { this.checkPatternExport(exports, pat.left); }
    else if (type === "RestElement")
      { this.checkPatternExport(exports, pat.argument); }
  };

  pp$8.checkVariableExport = function(exports, decls) {
    if (!exports) { return }
    for (var i = 0, list = decls; i < list.length; i += 1)
      {
      var decl = list[i];

      this.checkPatternExport(exports, decl.id);
    }
  };

  pp$8.shouldParseExportStatement = function() {
    return this.type.keyword === "var" ||
      this.type.keyword === "const" ||
      this.type.keyword === "class" ||
      this.type.keyword === "function" ||
      this.isLet() ||
      this.isAsyncFunction()
  };

  // Parses a comma-separated list of module exports.

  pp$8.parseExportSpecifier = function(exports) {
    var node = this.startNode();
    node.local = this.parseModuleExportName();

    node.exported = this.eatContextual("as") ? this.parseModuleExportName() : node.local;
    this.checkExport(
      exports,
      node.exported,
      node.exported.start
    );

    return this.finishNode(node, "ExportSpecifier")
  };

  pp$8.parseExportSpecifiers = function(exports) {
    var nodes = [], first = true;
    // export { x, y as z } [from '...']
    this.expect(types$1.braceL);
    while (!this.eat(types$1.braceR)) {
      if (!first) {
        this.expect(types$1.comma);
        if (this.afterTrailingComma(types$1.braceR)) { break }
      } else { first = false; }

      nodes.push(this.parseExportSpecifier(exports));
    }
    return nodes
  };

  // Parses import declaration.

  pp$8.parseImport = function(node) {
    this.next();

    // import '...'
    if (this.type === types$1.string) {
      node.specifiers = empty$1;
      node.source = this.parseExprAtom();
    } else {
      node.specifiers = this.parseImportSpecifiers();
      this.expectContextual("from");
      node.source = this.type === types$1.string ? this.parseExprAtom() : this.unexpected();
    }
    if (this.options.ecmaVersion >= 16)
      { node.attributes = this.parseWithClause(); }
    this.semicolon();
    return this.finishNode(node, "ImportDeclaration")
  };

  // Parses a comma-separated list of module imports.

  pp$8.parseImportSpecifier = function() {
    var node = this.startNode();
    node.imported = this.parseModuleExportName();

    if (this.eatContextual("as")) {
      node.local = this.parseIdent();
    } else {
      this.checkUnreserved(node.imported);
      node.local = node.imported;
    }
    this.checkLValSimple(node.local, BIND_LEXICAL);

    return this.finishNode(node, "ImportSpecifier")
  };

  pp$8.parseImportDefaultSpecifier = function() {
    // import defaultObj, { x, y as z } from '...'
    var node = this.startNode();
    node.local = this.parseIdent();
    this.checkLValSimple(node.local, BIND_LEXICAL);
    return this.finishNode(node, "ImportDefaultSpecifier")
  };

  pp$8.parseImportNamespaceSpecifier = function() {
    var node = this.startNode();
    this.next();
    this.expectContextual("as");
    node.local = this.parseIdent();
    this.checkLValSimple(node.local, BIND_LEXICAL);
    return this.finishNode(node, "ImportNamespaceSpecifier")
  };

  pp$8.parseImportSpecifiers = function() {
    var nodes = [], first = true;
    if (this.type === types$1.name) {
      nodes.push(this.parseImportDefaultSpecifier());
      if (!this.eat(types$1.comma)) { return nodes }
    }
    if (this.type === types$1.star) {
      nodes.push(this.parseImportNamespaceSpecifier());
      return nodes
    }
    this.expect(types$1.braceL);
    while (!this.eat(types$1.braceR)) {
      if (!first) {
        this.expect(types$1.comma);
        if (this.afterTrailingComma(types$1.braceR)) { break }
      } else { first = false; }

      nodes.push(this.parseImportSpecifier());
    }
    return nodes
  };

  pp$8.parseWithClause = function() {
    var nodes = [];
    if (!this.eat(types$1._with)) {
      return nodes
    }
    this.expect(types$1.braceL);
    var attributeKeys = {};
    var first = true;
    while (!this.eat(types$1.braceR)) {
      if (!first) {
        this.expect(types$1.comma);
        if (this.afterTrailingComma(types$1.braceR)) { break }
      } else { first = false; }

      var attr = this.parseImportAttribute();
      var keyName = attr.key.type === "Identifier" ? attr.key.name : attr.key.value;
      if (hasOwn(attributeKeys, keyName))
        { this.raiseRecoverable(attr.key.start, "Duplicate attribute key '" + keyName + "'"); }
      attributeKeys[keyName] = true;
      nodes.push(attr);
    }
    return nodes
  };

  pp$8.parseImportAttribute = function() {
    var node = this.startNode();
    node.key = this.type === types$1.string ? this.parseExprAtom() : this.parseIdent(this.options.allowReserved !== "never");
    this.expect(types$1.colon);
    if (this.type !== types$1.string) {
      this.unexpected();
    }
    node.value = this.parseExprAtom();
    return this.finishNode(node, "ImportAttribute")
  };

  pp$8.parseModuleExportName = function() {
    if (this.options.ecmaVersion >= 13 && this.type === types$1.string) {
      var stringLiteral = this.parseLiteral(this.value);
      if (loneSurrogate.test(stringLiteral.value)) {
        this.raise(stringLiteral.start, "An export name cannot include a lone surrogate.");
      }
      return stringLiteral
    }
    return this.parseIdent(true)
  };

  // Set `ExpressionStatement#directive` property for directive prologues.
  pp$8.adaptDirectivePrologue = function(statements) {
    for (var i = 0; i < statements.length && this.isDirectiveCandidate(statements[i]); ++i) {
      statements[i].directive = statements[i].expression.raw.slice(1, -1);
    }
  };
  pp$8.isDirectiveCandidate = function(statement) {
    return (
      this.options.ecmaVersion >= 5 &&
      statement.type === "ExpressionStatement" &&
      statement.expression.type === "Literal" &&
      typeof statement.expression.value === "string" &&
      // Reject parenthesized strings.
      (this.input[statement.start] === "\"" || this.input[statement.start] === "'")
    )
  };

  var pp$7 = Parser.prototype;

  // Convert existing expression atom to assignable pattern
  // if possible.

  pp$7.toAssignable = function(node, isBinding, refDestructuringErrors) {
    if (this.options.ecmaVersion >= 6 && node) {
      switch (node.type) {
      case "Identifier":
        if (this.inAsync && node.name === "await")
          { this.raise(node.start, "Cannot use 'await' as identifier inside an async function"); }
        break

      case "ObjectPattern":
      case "ArrayPattern":
      case "AssignmentPattern":
      case "RestElement":
        break

      case "ObjectExpression":
        node.type = "ObjectPattern";
        if (refDestructuringErrors) { this.checkPatternErrors(refDestructuringErrors, true); }
        for (var i = 0, list = node.properties; i < list.length; i += 1) {
          var prop = list[i];

        this.toAssignable(prop, isBinding);
          // Early error:
          //   AssignmentRestProperty[Yield, Await] :
          //     `...` DestructuringAssignmentTarget[Yield, Await]
          //
          //   It is a Syntax Error if |DestructuringAssignmentTarget| is an |ArrayLiteral| or an |ObjectLiteral|.
          if (
            prop.type === "RestElement" &&
            (prop.argument.type === "ArrayPattern" || prop.argument.type === "ObjectPattern")
          ) {
            this.raise(prop.argument.start, "Unexpected token");
          }
        }
        break

      case "Property":
        // AssignmentProperty has type === "Property"
        if (node.kind !== "init") { this.raise(node.key.start, "Object pattern can't contain getter or setter"); }
        this.toAssignable(node.value, isBinding);
        break

      case "ArrayExpression":
        node.type = "ArrayPattern";
        if (refDestructuringErrors) { this.checkPatternErrors(refDestructuringErrors, true); }
        this.toAssignableList(node.elements, isBinding);
        break

      case "SpreadElement":
        node.type = "RestElement";
        this.toAssignable(node.argument, isBinding);
        if (node.argument.type === "AssignmentPattern")
          { this.raise(node.argument.start, "Rest elements cannot have a default value"); }
        break

      case "AssignmentExpression":
        if (node.operator !== "=") { this.raise(node.left.end, "Only '=' operator can be used for specifying default value."); }
        node.type = "AssignmentPattern";
        delete node.operator;
        this.toAssignable(node.left, isBinding);
        break

      case "ParenthesizedExpression":
        this.toAssignable(node.expression, isBinding, refDestructuringErrors);
        break

      case "ChainExpression":
        this.raiseRecoverable(node.start, "Optional chaining cannot appear in left-hand side");
        break

      case "MemberExpression":
        if (!isBinding) { break }

      default:
        this.raise(node.start, "Assigning to rvalue");
      }
    } else if (refDestructuringErrors) { this.checkPatternErrors(refDestructuringErrors, true); }
    return node
  };

  // Convert list of expression atoms to binding list.

  pp$7.toAssignableList = function(exprList, isBinding) {
    var end = exprList.length;
    for (var i = 0; i < end; i++) {
      var elt = exprList[i];
      if (elt) { this.toAssignable(elt, isBinding); }
    }
    if (end) {
      var last = exprList[end - 1];
      if (this.options.ecmaVersion === 6 && isBinding && last && last.type === "RestElement" && last.argument.type !== "Identifier")
        { this.unexpected(last.argument.start); }
    }
    return exprList
  };

  // Parses spread element.

  pp$7.parseSpread = function(refDestructuringErrors) {
    var node = this.startNode();
    this.next();
    node.argument = this.parseMaybeAssign(false, refDestructuringErrors);
    return this.finishNode(node, "SpreadElement")
  };

  pp$7.parseRestBinding = function() {
    var node = this.startNode();
    this.next();

    // RestElement inside of a function parameter must be an identifier
    if (this.options.ecmaVersion === 6 && this.type !== types$1.name)
      { this.unexpected(); }

    node.argument = this.parseBindingAtom();

    return this.finishNode(node, "RestElement")
  };

  // Parses lvalue (assignable) atom.

  pp$7.parseBindingAtom = function() {
    if (this.options.ecmaVersion >= 6) {
      switch (this.type) {
      case types$1.bracketL:
        var node = this.startNode();
        this.next();
        node.elements = this.parseBindingList(types$1.bracketR, true, true);
        return this.finishNode(node, "ArrayPattern")

      case types$1.braceL:
        return this.parseObj(true)
      }
    }
    return this.parseIdent()
  };

  pp$7.parseBindingList = function(close, allowEmpty, allowTrailingComma, allowModifiers) {
    var elts = [], first = true;
    while (!this.eat(close)) {
      if (first) { first = false; }
      else { this.expect(types$1.comma); }
      if (allowEmpty && this.type === types$1.comma) {
        elts.push(null);
      } else if (allowTrailingComma && this.afterTrailingComma(close)) {
        break
      } else if (this.type === types$1.ellipsis) {
        var rest = this.parseRestBinding();
        this.parseBindingListItem(rest);
        elts.push(rest);
        if (this.type === types$1.comma) { this.raiseRecoverable(this.start, "Comma is not permitted after the rest element"); }
        this.expect(close);
        break
      } else {
        elts.push(this.parseAssignableListItem(allowModifiers));
      }
    }
    return elts
  };

  pp$7.parseAssignableListItem = function(allowModifiers) {
    var elem = this.parseMaybeDefault(this.start, this.startLoc);
    this.parseBindingListItem(elem);
    return elem
  };

  pp$7.parseBindingListItem = function(param) {
    return param
  };

  // Parses assignment pattern around given atom if possible.

  pp$7.parseMaybeDefault = function(startPos, startLoc, left) {
    left = left || this.parseBindingAtom();
    if (this.options.ecmaVersion < 6 || !this.eat(types$1.eq)) { return left }
    var node = this.startNodeAt(startPos, startLoc);
    node.left = left;
    node.right = this.parseMaybeAssign();
    return this.finishNode(node, "AssignmentPattern")
  };

  // The following three functions all verify that a node is an lvalue —
  // something that can be bound, or assigned to. In order to do so, they perform
  // a variety of checks:
  //
  // - Check that none of the bound/assigned-to identifiers are reserved words.
  // - Record name declarations for bindings in the appropriate scope.
  // - Check duplicate argument names, if checkClashes is set.
  //
  // If a complex binding pattern is encountered (e.g., object and array
  // destructuring), the entire pattern is recursively checked.
  //
  // There are three versions of checkLVal*() appropriate for different
  // circumstances:
  //
  // - checkLValSimple() shall be used if the syntactic construct supports
  //   nothing other than identifiers and member expressions. Parenthesized
  //   expressions are also correctly handled. This is generally appropriate for
  //   constructs for which the spec says
  //
  //   > It is a Syntax Error if AssignmentTargetType of [the production] is not
  //   > simple.
  //
  //   It is also appropriate for checking if an identifier is valid and not
  //   defined elsewhere, like import declarations or function/class identifiers.
  //
  //   Examples where this is used include:
  //     a += …;
  //     import a from '…';
  //   where a is the node to be checked.
  //
  // - checkLValPattern() shall be used if the syntactic construct supports
  //   anything checkLValSimple() supports, as well as object and array
  //   destructuring patterns. This is generally appropriate for constructs for
  //   which the spec says
  //
  //   > It is a Syntax Error if [the production] is neither an ObjectLiteral nor
  //   > an ArrayLiteral and AssignmentTargetType of [the production] is not
  //   > simple.
  //
  //   Examples where this is used include:
  //     (a = …);
  //     const a = …;
  //     try { … } catch (a) { … }
  //   where a is the node to be checked.
  //
  // - checkLValInnerPattern() shall be used if the syntactic construct supports
  //   anything checkLValPattern() supports, as well as default assignment
  //   patterns, rest elements, and other constructs that may appear within an
  //   object or array destructuring pattern.
  //
  //   As a special case, function parameters also use checkLValInnerPattern(),
  //   as they also support defaults and rest constructs.
  //
  // These functions deliberately support both assignment and binding constructs,
  // as the logic for both is exceedingly similar. If the node is the target of
  // an assignment, then bindingType should be set to BIND_NONE. Otherwise, it
  // should be set to the appropriate BIND_* constant, like BIND_VAR or
  // BIND_LEXICAL.
  //
  // If the function is called with a non-BIND_NONE bindingType, then
  // additionally a checkClashes object may be specified to allow checking for
  // duplicate argument names. checkClashes is ignored if the provided construct
  // is an assignment (i.e., bindingType is BIND_NONE).

  pp$7.checkLValSimple = function(expr, bindingType, checkClashes) {
    if ( bindingType === void 0 ) bindingType = BIND_NONE;

    var isBind = bindingType !== BIND_NONE;

    switch (expr.type) {
    case "Identifier":
      if (this.strict && this.reservedWordsStrictBind.test(expr.name))
        { this.raiseRecoverable(expr.start, (isBind ? "Binding " : "Assigning to ") + expr.name + " in strict mode"); }
      if (isBind) {
        if (bindingType === BIND_LEXICAL && expr.name === "let")
          { this.raiseRecoverable(expr.start, "let is disallowed as a lexically bound name"); }
        if (checkClashes) {
          if (hasOwn(checkClashes, expr.name))
            { this.raiseRecoverable(expr.start, "Argument name clash"); }
          checkClashes[expr.name] = true;
        }
        if (bindingType !== BIND_OUTSIDE) { this.declareName(expr.name, bindingType, expr.start); }
      }
      break

    case "ChainExpression":
      this.raiseRecoverable(expr.start, "Optional chaining cannot appear in left-hand side");
      break

    case "MemberExpression":
      if (isBind) { this.raiseRecoverable(expr.start, "Binding member expression"); }
      break

    case "ParenthesizedExpression":
      if (isBind) { this.raiseRecoverable(expr.start, "Binding parenthesized expression"); }
      return this.checkLValSimple(expr.expression, bindingType, checkClashes)

    default:
      this.raise(expr.start, (isBind ? "Binding" : "Assigning to") + " rvalue");
    }
  };

  pp$7.checkLValPattern = function(expr, bindingType, checkClashes) {
    if ( bindingType === void 0 ) bindingType = BIND_NONE;

    switch (expr.type) {
    case "ObjectPattern":
      for (var i = 0, list = expr.properties; i < list.length; i += 1) {
        var prop = list[i];

      this.checkLValInnerPattern(prop, bindingType, checkClashes);
      }
      break

    case "ArrayPattern":
      for (var i$1 = 0, list$1 = expr.elements; i$1 < list$1.length; i$1 += 1) {
        var elem = list$1[i$1];

      if (elem) { this.checkLValInnerPattern(elem, bindingType, checkClashes); }
      }
      break

    default:
      this.checkLValSimple(expr, bindingType, checkClashes);
    }
  };

  pp$7.checkLValInnerPattern = function(expr, bindingType, checkClashes) {
    if ( bindingType === void 0 ) bindingType = BIND_NONE;

    switch (expr.type) {
    case "Property":
      // AssignmentProperty has type === "Property"
      this.checkLValInnerPattern(expr.value, bindingType, checkClashes);
      break

    case "AssignmentPattern":
      this.checkLValPattern(expr.left, bindingType, checkClashes);
      break

    case "RestElement":
      this.checkLValPattern(expr.argument, bindingType, checkClashes);
      break

    default:
      this.checkLValPattern(expr, bindingType, checkClashes);
    }
  };

  // The algorithm used to determine whether a regexp can appear at a
  // given point in the program is loosely based on sweet.js' approach.
  // See https://github.com/mozilla/sweet.js/wiki/design


  var TokContext = function TokContext(token, isExpr, preserveSpace, override, generator) {
    this.token = token;
    this.isExpr = !!isExpr;
    this.preserveSpace = !!preserveSpace;
    this.override = override;
    this.generator = !!generator;
  };

  var types = {
    b_stat: new TokContext("{", false),
    b_expr: new TokContext("{", true),
    b_tmpl: new TokContext("${", false),
    p_stat: new TokContext("(", false),
    p_expr: new TokContext("(", true),
    q_tmpl: new TokContext("`", true, true, function (p) { return p.tryReadTemplateToken(); }),
    f_stat: new TokContext("function", false),
    f_expr: new TokContext("function", true),
    f_expr_gen: new TokContext("function", true, false, null, true),
    f_gen: new TokContext("function", false, false, null, true)
  };

  var pp$6 = Parser.prototype;

  pp$6.initialContext = function() {
    return [types.b_stat]
  };

  pp$6.curContext = function() {
    return this.context[this.context.length - 1]
  };

  pp$6.braceIsBlock = function(prevType) {
    var parent = this.curContext();
    if (parent === types.f_expr || parent === types.f_stat)
      { return true }
    if (prevType === types$1.colon && (parent === types.b_stat || parent === types.b_expr))
      { return !parent.isExpr }

    // The check for `tt.name && exprAllowed` detects whether we are
    // after a `yield` or `of` construct. See the `updateContext` for
    // `tt.name`.
    if (prevType === types$1._return || prevType === types$1.name && this.exprAllowed)
      { return lineBreak.test(this.input.slice(this.lastTokEnd, this.start)) }
    if (prevType === types$1._else || prevType === types$1.semi || prevType === types$1.eof || prevType === types$1.parenR || prevType === types$1.arrow)
      { return true }
    if (prevType === types$1.braceL)
      { return parent === types.b_stat }
    if (prevType === types$1._var || prevType === types$1._const || prevType === types$1.name)
      { return false }
    return !this.exprAllowed
  };

  pp$6.inGeneratorContext = function() {
    for (var i = this.context.length - 1; i >= 1; i--) {
      var context = this.context[i];
      if (context.token === "function")
        { return context.generator }
    }
    return false
  };

  pp$6.updateContext = function(prevType) {
    var update, type = this.type;
    if (type.keyword && prevType === types$1.dot)
      { this.exprAllowed = false; }
    else if (update = type.updateContext)
      { update.call(this, prevType); }
    else
      { this.exprAllowed = type.beforeExpr; }
  };

  // Used to handle edge cases when token context could not be inferred correctly during tokenization phase

  pp$6.overrideContext = function(tokenCtx) {
    if (this.curContext() !== tokenCtx) {
      this.context[this.context.length - 1] = tokenCtx;
    }
  };

  // Token-specific context update code

  types$1.parenR.updateContext = types$1.braceR.updateContext = function() {
    if (this.context.length === 1) {
      this.exprAllowed = true;
      return
    }
    var out = this.context.pop();
    if (out === types.b_stat && this.curContext().token === "function") {
      out = this.context.pop();
    }
    this.exprAllowed = !out.isExpr;
  };

  types$1.braceL.updateContext = function(prevType) {
    this.context.push(this.braceIsBlock(prevType) ? types.b_stat : types.b_expr);
    this.exprAllowed = true;
  };

  types$1.dollarBraceL.updateContext = function() {
    this.context.push(types.b_tmpl);
    this.exprAllowed = true;
  };

  types$1.parenL.updateContext = function(prevType) {
    var statementParens = prevType === types$1._if || prevType === types$1._for || prevType === types$1._with || prevType === types$1._while;
    this.context.push(statementParens ? types.p_stat : types.p_expr);
    this.exprAllowed = true;
  };

  types$1.incDec.updateContext = function() {
    // tokExprAllowed stays unchanged
  };

  types$1._function.updateContext = types$1._class.updateContext = function(prevType) {
    if (prevType.beforeExpr && prevType !== types$1._else &&
        !(prevType === types$1.semi && this.curContext() !== types.p_stat) &&
        !(prevType === types$1._return && lineBreak.test(this.input.slice(this.lastTokEnd, this.start))) &&
        !((prevType === types$1.colon || prevType === types$1.braceL) && this.curContext() === types.b_stat))
      { this.context.push(types.f_expr); }
    else
      { this.context.push(types.f_stat); }
    this.exprAllowed = false;
  };

  types$1.colon.updateContext = function() {
    if (this.curContext().token === "function") { this.context.pop(); }
    this.exprAllowed = true;
  };

  types$1.backQuote.updateContext = function() {
    if (this.curContext() === types.q_tmpl)
      { this.context.pop(); }
    else
      { this.context.push(types.q_tmpl); }
    this.exprAllowed = false;
  };

  types$1.star.updateContext = function(prevType) {
    if (prevType === types$1._function) {
      var index = this.context.length - 1;
      if (this.context[index] === types.f_expr)
        { this.context[index] = types.f_expr_gen; }
      else
        { this.context[index] = types.f_gen; }
    }
    this.exprAllowed = true;
  };

  types$1.name.updateContext = function(prevType) {
    var allowed = false;
    if (this.options.ecmaVersion >= 6 && prevType !== types$1.dot) {
      if (this.value === "of" && !this.exprAllowed ||
          this.value === "yield" && this.inGeneratorContext())
        { allowed = true; }
    }
    this.exprAllowed = allowed;
  };

  // A recursive descent parser operates by defining functions for all
  // syntactic elements, and recursively calling those, each function
  // advancing the input stream and returning an AST node. Precedence
  // of constructs (for example, the fact that `!x[1]` means `!(x[1])`
  // instead of `(!x)[1]` is handled by the fact that the parser
  // function that parses unary prefix operators is called first, and
  // in turn calls the function that parses `[]` subscripts — that
  // way, it'll receive the node for `x[1]` already parsed, and wraps
  // *that* in the unary operator node.
  //
  // Acorn uses an [operator precedence parser][opp] to handle binary
  // operator precedence, because it is much more compact than using
  // the technique outlined above, which uses different, nesting
  // functions to specify precedence, for all of the ten binary
  // precedence levels that JavaScript defines.
  //
  // [opp]: http://en.wikipedia.org/wiki/Operator-precedence_parser


  var pp$5 = Parser.prototype;

  // Check if property name clashes with already added.
  // Object/class getters and setters are not allowed to clash —
  // either with each other or with an init property — and in
  // strict mode, init properties are also not allowed to be repeated.

  pp$5.checkPropClash = function(prop, propHash, refDestructuringErrors) {
    if (this.options.ecmaVersion >= 9 && prop.type === "SpreadElement")
      { return }
    if (this.options.ecmaVersion >= 6 && (prop.computed || prop.method || prop.shorthand))
      { return }
    var key = prop.key;
    var name;
    switch (key.type) {
    case "Identifier": name = key.name; break
    case "Literal": name = String(key.value); break
    default: return
    }
    var kind = prop.kind;
    if (this.options.ecmaVersion >= 6) {
      if (name === "__proto__" && kind === "init") {
        if (propHash.proto) {
          if (refDestructuringErrors) {
            if (refDestructuringErrors.doubleProto < 0) {
              refDestructuringErrors.doubleProto = key.start;
            }
          } else {
            this.raiseRecoverable(key.start, "Redefinition of __proto__ property");
          }
        }
        propHash.proto = true;
      }
      return
    }
    name = "$" + name;
    var other = propHash[name];
    if (other) {
      var redefinition;
      if (kind === "init") {
        redefinition = this.strict && other.init || other.get || other.set;
      } else {
        redefinition = other.init || other[kind];
      }
      if (redefinition)
        { this.raiseRecoverable(key.start, "Redefinition of property"); }
    } else {
      other = propHash[name] = {
        init: false,
        get: false,
        set: false
      };
    }
    other[kind] = true;
  };

  // ### Expression parsing

  // These nest, from the most general expression type at the top to
  // 'atomic', nondivisible expression types at the bottom. Most of
  // the functions will simply let the function(s) below them parse,
  // and, *if* the syntactic construct they handle is present, wrap
  // the AST node that the inner parser gave them in another node.

  // Parse a full expression. The optional arguments are used to
  // forbid the `in` operator (in for loops initalization expressions)
  // and provide reference for storing '=' operator inside shorthand
  // property assignment in contexts where both object expression
  // and object pattern might appear (so it's possible to raise
  // delayed syntax error at correct position).

  pp$5.parseExpression = function(forInit, refDestructuringErrors) {
    var startPos = this.start, startLoc = this.startLoc;
    var expr = this.parseMaybeAssign(forInit, refDestructuringErrors);
    if (this.type === types$1.comma) {
      var node = this.startNodeAt(startPos, startLoc);
      node.expressions = [expr];
      while (this.eat(types$1.comma)) { node.expressions.push(this.parseMaybeAssign(forInit, refDestructuringErrors)); }
      return this.finishNode(node, "SequenceExpression")
    }
    return expr
  };

  // Parse an assignment expression. This includes applications of
  // operators like `+=`.

  pp$5.parseMaybeAssign = function(forInit, refDestructuringErrors, afterLeftParse) {
    if (this.isContextual("yield")) {
      if (this.inGenerator) { return this.parseYield(forInit) }
      // The tokenizer will assume an expression is allowed after
      // `yield`, but this isn't that kind of yield
      else { this.exprAllowed = false; }
    }

    var ownDestructuringErrors = false, oldParenAssign = -1, oldTrailingComma = -1, oldDoubleProto = -1;
    if (refDestructuringErrors) {
      oldParenAssign = refDestructuringErrors.parenthesizedAssign;
      oldTrailingComma = refDestructuringErrors.trailingComma;
      oldDoubleProto = refDestructuringErrors.doubleProto;
      refDestructuringErrors.parenthesizedAssign = refDestructuringErrors.trailingComma = -1;
    } else {
      refDestructuringErrors = new DestructuringErrors;
      ownDestructuringErrors = true;
    }

    var startPos = this.start, startLoc = this.startLoc;
    if (this.type === types$1.parenL || this.type === types$1.name) {
      this.potentialArrowAt = this.start;
      this.potentialArrowInForAwait = forInit === "await";
    }
    var left = this.parseMaybeConditional(forInit, refDestructuringErrors);
    if (afterLeftParse) { left = afterLeftParse.call(this, left, startPos, startLoc); }
    if (this.type.isAssign) {
      var node = this.startNodeAt(startPos, startLoc);
      node.operator = this.value;
      if (this.type === types$1.eq)
        { left = this.toAssignable(left, false, refDestructuringErrors); }
      if (!ownDestructuringErrors) {
        refDestructuringErrors.parenthesizedAssign = refDestructuringErrors.trailingComma = refDestructuringErrors.doubleProto = -1;
      }
      if (refDestructuringErrors.shorthandAssign >= left.start)
        { refDestructuringErrors.shorthandAssign = -1; } // reset because shorthand default was used correctly
      if (this.type === types$1.eq)
        { this.checkLValPattern(left); }
      else
        { this.checkLValSimple(left); }
      node.left = left;
      this.next();
      node.right = this.parseMaybeAssign(forInit);
      if (oldDoubleProto > -1) { refDestructuringErrors.doubleProto = oldDoubleProto; }
      return this.finishNode(node, "AssignmentExpression")
    } else {
      if (ownDestructuringErrors) { this.checkExpressionErrors(refDestructuringErrors, true); }
    }
    if (oldParenAssign > -1) { refDestructuringErrors.parenthesizedAssign = oldParenAssign; }
    if (oldTrailingComma > -1) { refDestructuringErrors.trailingComma = oldTrailingComma; }
    return left
  };

  // Parse a ternary conditional (`?:`) operator.

  pp$5.parseMaybeConditional = function(forInit, refDestructuringErrors) {
    var startPos = this.start, startLoc = this.startLoc;
    var expr = this.parseExprOps(forInit, refDestructuringErrors);
    if (this.checkExpressionErrors(refDestructuringErrors)) { return expr }
    if (this.eat(types$1.question)) {
      var node = this.startNodeAt(startPos, startLoc);
      node.test = expr;
      node.consequent = this.parseMaybeAssign();
      this.expect(types$1.colon);
      node.alternate = this.parseMaybeAssign(forInit);
      return this.finishNode(node, "ConditionalExpression")
    }
    return expr
  };

  // Start the precedence parser.

  pp$5.parseExprOps = function(forInit, refDestructuringErrors) {
    var startPos = this.start, startLoc = this.startLoc;
    var expr = this.parseMaybeUnary(refDestructuringErrors, false, false, forInit);
    if (this.checkExpressionErrors(refDestructuringErrors)) { return expr }
    return expr.start === startPos && expr.type === "ArrowFunctionExpression" ? expr : this.parseExprOp(expr, startPos, startLoc, -1, forInit)
  };

  // Parse binary operators with the operator precedence parsing
  // algorithm. `left` is the left-hand side of the operator.
  // `minPrec` provides context that allows the function to stop and
  // defer further parser to one of its callers when it encounters an
  // operator that has a lower precedence than the set it is parsing.

  pp$5.parseExprOp = function(left, leftStartPos, leftStartLoc, minPrec, forInit) {
    var prec = this.type.binop;
    if (prec != null && (!forInit || this.type !== types$1._in)) {
      if (prec > minPrec) {
        var logical = this.type === types$1.logicalOR || this.type === types$1.logicalAND;
        var coalesce = this.type === types$1.coalesce;
        if (coalesce) {
          // Handle the precedence of `tt.coalesce` as equal to the range of logical expressions.
          // In other words, `node.right` shouldn't contain logical expressions in order to check the mixed error.
          prec = types$1.logicalAND.binop;
        }
        var op = this.value;
        this.next();
        var startPos = this.start, startLoc = this.startLoc;
        var right = this.parseExprOp(this.parseMaybeUnary(null, false, false, forInit), startPos, startLoc, prec, forInit);
        var node = this.buildBinary(leftStartPos, leftStartLoc, left, right, op, logical || coalesce);
        if ((logical && this.type === types$1.coalesce) || (coalesce && (this.type === types$1.logicalOR || this.type === types$1.logicalAND))) {
          this.raiseRecoverable(this.start, "Logical expressions and coalesce expressions cannot be mixed. Wrap either by parentheses");
        }
        return this.parseExprOp(node, leftStartPos, leftStartLoc, minPrec, forInit)
      }
    }
    return left
  };

  pp$5.buildBinary = function(startPos, startLoc, left, right, op, logical) {
    if (right.type === "PrivateIdentifier") { this.raise(right.start, "Private identifier can only be left side of binary expression"); }
    var node = this.startNodeAt(startPos, startLoc);
    node.left = left;
    node.operator = op;
    node.right = right;
    return this.finishNode(node, logical ? "LogicalExpression" : "BinaryExpression")
  };

  // Parse unary operators, both prefix and postfix.

  pp$5.parseMaybeUnary = function(refDestructuringErrors, sawUnary, incDec, forInit) {
    var startPos = this.start, startLoc = this.startLoc, expr;
    if (this.isContextual("await") && this.canAwait) {
      expr = this.parseAwait(forInit);
      sawUnary = true;
    } else if (this.type.prefix) {
      var node = this.startNode(), update = this.type === types$1.incDec;
      node.operator = this.value;
      node.prefix = true;
      this.next();
      node.argument = this.parseMaybeUnary(null, true, update, forInit);
      this.checkExpressionErrors(refDestructuringErrors, true);
      if (update) { this.checkLValSimple(node.argument); }
      else if (this.strict && node.operator === "delete" && isLocalVariableAccess(node.argument))
        { this.raiseRecoverable(node.start, "Deleting local variable in strict mode"); }
      else if (node.operator === "delete" && isPrivateFieldAccess(node.argument))
        { this.raiseRecoverable(node.start, "Private fields can not be deleted"); }
      else { sawUnary = true; }
      expr = this.finishNode(node, update ? "UpdateExpression" : "UnaryExpression");
    } else if (!sawUnary && this.type === types$1.privateId) {
      if ((forInit || this.privateNameStack.length === 0) && this.options.checkPrivateFields) { this.unexpected(); }
      expr = this.parsePrivateIdent();
      // only could be private fields in 'in', such as #x in obj
      if (this.type !== types$1._in) { this.unexpected(); }
    } else {
      expr = this.parseExprSubscripts(refDestructuringErrors, forInit);
      if (this.checkExpressionErrors(refDestructuringErrors)) { return expr }
      while (this.type.postfix && !this.canInsertSemicolon()) {
        var node$1 = this.startNodeAt(startPos, startLoc);
        node$1.operator = this.value;
        node$1.prefix = false;
        node$1.argument = expr;
        this.checkLValSimple(expr);
        this.next();
        expr = this.finishNode(node$1, "UpdateExpression");
      }
    }

    if (!incDec && this.eat(types$1.starstar)) {
      if (sawUnary)
        { this.unexpected(this.lastTokStart); }
      else
        { return this.buildBinary(startPos, startLoc, expr, this.parseMaybeUnary(null, false, false, forInit), "**", false) }
    } else {
      return expr
    }
  };

  function isLocalVariableAccess(node) {
    return (
      node.type === "Identifier" ||
      node.type === "ParenthesizedExpression" && isLocalVariableAccess(node.expression)
    )
  }

  function isPrivateFieldAccess(node) {
    return (
      node.type === "MemberExpression" && node.property.type === "PrivateIdentifier" ||
      node.type === "ChainExpression" && isPrivateFieldAccess(node.expression) ||
      node.type === "ParenthesizedExpression" && isPrivateFieldAccess(node.expression)
    )
  }

  // Parse call, dot, and `[]`-subscript expressions.

  pp$5.parseExprSubscripts = function(refDestructuringErrors, forInit) {
    var startPos = this.start, startLoc = this.startLoc;
    var expr = this.parseExprAtom(refDestructuringErrors, forInit);
    if (expr.type === "ArrowFunctionExpression" && this.input.slice(this.lastTokStart, this.lastTokEnd) !== ")")
      { return expr }
    var result = this.parseSubscripts(expr, startPos, startLoc, false, forInit);
    if (refDestructuringErrors && result.type === "MemberExpression") {
      if (refDestructuringErrors.parenthesizedAssign >= result.start) { refDestructuringErrors.parenthesizedAssign = -1; }
      if (refDestructuringErrors.parenthesizedBind >= result.start) { refDestructuringErrors.parenthesizedBind = -1; }
      if (refDestructuringErrors.trailingComma >= result.start) { refDestructuringErrors.trailingComma = -1; }
    }
    return result
  };

  pp$5.parseSubscripts = function(base, startPos, startLoc, noCalls, forInit) {
    var maybeAsyncArrow = this.options.ecmaVersion >= 8 && base.type === "Identifier" && base.name === "async" &&
        this.lastTokEnd === base.end && !this.canInsertSemicolon() && base.end - base.start === 5 &&
        this.potentialArrowAt === base.start;
    var optionalChained = false;

    while (true) {
      var element = this.parseSubscript(base, startPos, startLoc, noCalls, maybeAsyncArrow, optionalChained, forInit);

      if (element.optional) { optionalChained = true; }
      if (element === base || element.type === "ArrowFunctionExpression") {
        if (optionalChained) {
          var chainNode = this.startNodeAt(startPos, startLoc);
          chainNode.expression = element;
          element = this.finishNode(chainNode, "ChainExpression");
        }
        return element
      }

      base = element;
    }
  };

  pp$5.shouldParseAsyncArrow = function() {
    return !this.canInsertSemicolon() && this.eat(types$1.arrow)
  };

  pp$5.parseSubscriptAsyncArrow = function(startPos, startLoc, exprList, forInit) {
    return this.parseArrowExpression(this.startNodeAt(startPos, startLoc), exprList, true, forInit)
  };

  pp$5.parseSubscript = function(base, startPos, startLoc, noCalls, maybeAsyncArrow, optionalChained, forInit) {
    var optionalSupported = this.options.ecmaVersion >= 11;
    var optional = optionalSupported && this.eat(types$1.questionDot);
    if (noCalls && optional) { this.raise(this.lastTokStart, "Optional chaining cannot appear in the callee of new expressions"); }

    var computed = this.eat(types$1.bracketL);
    if (computed || (optional && this.type !== types$1.parenL && this.type !== types$1.backQuote) || this.eat(types$1.dot)) {
      var node = this.startNodeAt(startPos, startLoc);
      node.object = base;
      if (computed) {
        node.property = this.parseExpression();
        this.expect(types$1.bracketR);
      } else if (this.type === types$1.privateId && base.type !== "Super") {
        node.property = this.parsePrivateIdent();
      } else {
        node.property = this.parseIdent(this.options.allowReserved !== "never");
      }
      node.computed = !!computed;
      if (optionalSupported) {
        node.optional = optional;
      }
      base = this.finishNode(node, "MemberExpression");
    } else if (!noCalls && this.eat(types$1.parenL)) {
      var refDestructuringErrors = new DestructuringErrors, oldYieldPos = this.yieldPos, oldAwaitPos = this.awaitPos, oldAwaitIdentPos = this.awaitIdentPos;
      this.yieldPos = 0;
      this.awaitPos = 0;
      this.awaitIdentPos = 0;
      var exprList = this.parseExprList(types$1.parenR, this.options.ecmaVersion >= 8, false, refDestructuringErrors);
      if (maybeAsyncArrow && !optional && this.shouldParseAsyncArrow()) {
        this.checkPatternErrors(refDestructuringErrors, false);
        this.checkYieldAwaitInDefaultParams();
        if (this.awaitIdentPos > 0)
          { this.raise(this.awaitIdentPos, "Cannot use 'await' as identifier inside an async function"); }
        this.yieldPos = oldYieldPos;
        this.awaitPos = oldAwaitPos;
        this.awaitIdentPos = oldAwaitIdentPos;
        return this.parseSubscriptAsyncArrow(startPos, startLoc, exprList, forInit)
      }
      this.checkExpressionErrors(refDestructuringErrors, true);
      this.yieldPos = oldYieldPos || this.yieldPos;
      this.awaitPos = oldAwaitPos || this.awaitPos;
      this.awaitIdentPos = oldAwaitIdentPos || this.awaitIdentPos;
      var node$1 = this.startNodeAt(startPos, startLoc);
      node$1.callee = base;
      node$1.arguments = exprList;
      if (optionalSupported) {
        node$1.optional = optional;
      }
      base = this.finishNode(node$1, "CallExpression");
    } else if (this.type === types$1.backQuote) {
      if (optional || optionalChained) {
        this.raise(this.start, "Optional chaining cannot appear in the tag of tagged template expressions");
      }
      var node$2 = this.startNodeAt(startPos, startLoc);
      node$2.tag = base;
      node$2.quasi = this.parseTemplate({isTagged: true});
      base = this.finishNode(node$2, "TaggedTemplateExpression");
    }
    return base
  };

  // Parse an atomic expression — either a single token that is an
  // expression, an expression started by a keyword like `function` or
  // `new`, or an expression wrapped in punctuation like `()`, `[]`,
  // or `{}`.

  pp$5.parseExprAtom = function(refDestructuringErrors, forInit, forNew) {
    // If a division operator appears in an expression position, the
    // tokenizer got confused, and we force it to read a regexp instead.
    if (this.type === types$1.slash) { this.readRegexp(); }

    var node, canBeArrow = this.potentialArrowAt === this.start;
    switch (this.type) {
    case types$1._super:
      if (!this.allowSuper)
        { this.raise(this.start, "'super' keyword outside a method"); }
      node = this.startNode();
      this.next();
      if (this.type === types$1.parenL && !this.allowDirectSuper)
        { this.raise(node.start, "super() call outside constructor of a subclass"); }
      // The `super` keyword can appear at below:
      // SuperProperty:
      //     super [ Expression ]
      //     super . IdentifierName
      // SuperCall:
      //     super ( Arguments )
      if (this.type !== types$1.dot && this.type !== types$1.bracketL && this.type !== types$1.parenL)
        { this.unexpected(); }
      return this.finishNode(node, "Super")

    case types$1._this:
      node = this.startNode();
      this.next();
      return this.finishNode(node, "ThisExpression")

    case types$1.name:
      var startPos = this.start, startLoc = this.startLoc, containsEsc = this.containsEsc;
      var id = this.parseIdent(false);
      if (this.options.ecmaVersion >= 8 && !containsEsc && id.name === "async" && !this.canInsertSemicolon() && this.eat(types$1._function)) {
        this.overrideContext(types.f_expr);
        return this.parseFunction(this.startNodeAt(startPos, startLoc), 0, false, true, forInit)
      }
      if (canBeArrow && !this.canInsertSemicolon()) {
        if (this.eat(types$1.arrow))
          { return this.parseArrowExpression(this.startNodeAt(startPos, startLoc), [id], false, forInit) }
        if (this.options.ecmaVersion >= 8 && id.name === "async" && this.type === types$1.name && !containsEsc &&
            (!this.potentialArrowInForAwait || this.value !== "of" || this.containsEsc)) {
          id = this.parseIdent(false);
          if (this.canInsertSemicolon() || !this.eat(types$1.arrow))
            { this.unexpected(); }
          return this.parseArrowExpression(this.startNodeAt(startPos, startLoc), [id], true, forInit)
        }
      }
      return id

    case types$1.regexp:
      var value = this.value;
      node = this.parseLiteral(value.value);
      node.regex = {pattern: value.pattern, flags: value.flags};
      return node

    case types$1.num: case types$1.string:
      return this.parseLiteral(this.value)

    case types$1._null: case types$1._true: case types$1._false:
      node = this.startNode();
      node.value = this.type === types$1._null ? null : this.type === types$1._true;
      node.raw = this.type.keyword;
      this.next();
      return this.finishNode(node, "Literal")

    case types$1.parenL:
      var start = this.start, expr = this.parseParenAndDistinguishExpression(canBeArrow, forInit);
      if (refDestructuringErrors) {
        if (refDestructuringErrors.parenthesizedAssign < 0 && !this.isSimpleAssignTarget(expr))
          { refDestructuringErrors.parenthesizedAssign = start; }
        if (refDestructuringErrors.parenthesizedBind < 0)
          { refDestructuringErrors.parenthesizedBind = start; }
      }
      return expr

    case types$1.bracketL:
      node = this.startNode();
      this.next();
      node.elements = this.parseExprList(types$1.bracketR, true, true, refDestructuringErrors);
      return this.finishNode(node, "ArrayExpression")

    case types$1.braceL:
      this.overrideContext(types.b_expr);
      return this.parseObj(false, refDestructuringErrors)

    case types$1._function:
      node = this.startNode();
      this.next();
      return this.parseFunction(node, 0)

    case types$1._class:
      return this.parseClass(this.startNode(), false)

    case types$1._new:
      return this.parseNew()

    case types$1.backQuote:
      return this.parseTemplate()

    case types$1._import:
      if (this.options.ecmaVersion >= 11) {
        return this.parseExprImport(forNew)
      } else {
        return this.unexpected()
      }

    default:
      return this.parseExprAtomDefault()
    }
  };

  pp$5.parseExprAtomDefault = function() {
    this.unexpected();
  };

  pp$5.parseExprImport = function(forNew) {
    var node = this.startNode();

    // Consume `import` as an identifier for `import.meta`.
    // Because `this.parseIdent(true)` doesn't check escape sequences, it needs the check of `this.containsEsc`.
    if (this.containsEsc) { this.raiseRecoverable(this.start, "Escape sequence in keyword import"); }
    this.next();

    if (this.type === types$1.parenL && !forNew) {
      return this.parseDynamicImport(node)
    } else if (this.type === types$1.dot) {
      var meta = this.startNodeAt(node.start, node.loc && node.loc.start);
      meta.name = "import";
      node.meta = this.finishNode(meta, "Identifier");
      return this.parseImportMeta(node)
    } else {
      this.unexpected();
    }
  };

  pp$5.parseDynamicImport = function(node) {
    this.next(); // skip `(`

    // Parse node.source.
    node.source = this.parseMaybeAssign();

    if (this.options.ecmaVersion >= 16) {
      if (!this.eat(types$1.parenR)) {
        this.expect(types$1.comma);
        if (!this.afterTrailingComma(types$1.parenR)) {
          node.options = this.parseMaybeAssign();
          if (!this.eat(types$1.parenR)) {
            this.expect(types$1.comma);
            if (!this.afterTrailingComma(types$1.parenR)) {
              this.unexpected();
            }
          }
        } else {
          node.options = null;
        }
      } else {
        node.options = null;
      }
    } else {
      // Verify ending.
      if (!this.eat(types$1.parenR)) {
        var errorPos = this.start;
        if (this.eat(types$1.comma) && this.eat(types$1.parenR)) {
          this.raiseRecoverable(errorPos, "Trailing comma is not allowed in import()");
        } else {
          this.unexpected(errorPos);
        }
      }
    }

    return this.finishNode(node, "ImportExpression")
  };

  pp$5.parseImportMeta = function(node) {
    this.next(); // skip `.`

    var containsEsc = this.containsEsc;
    node.property = this.parseIdent(true);

    if (node.property.name !== "meta")
      { this.raiseRecoverable(node.property.start, "The only valid meta property for import is 'import.meta'"); }
    if (containsEsc)
      { this.raiseRecoverable(node.start, "'import.meta' must not contain escaped characters"); }
    if (this.options.sourceType !== "module" && !this.options.allowImportExportEverywhere)
      { this.raiseRecoverable(node.start, "Cannot use 'import.meta' outside a module"); }

    return this.finishNode(node, "MetaProperty")
  };

  pp$5.parseLiteral = function(value) {
    var node = this.startNode();
    node.value = value;
    node.raw = this.input.slice(this.start, this.end);
    if (node.raw.charCodeAt(node.raw.length - 1) === 110)
      { node.bigint = node.value != null ? node.value.toString() : node.raw.slice(0, -1).replace(/_/g, ""); }
    this.next();
    return this.finishNode(node, "Literal")
  };

  pp$5.parseParenExpression = function() {
    this.expect(types$1.parenL);
    var val = this.parseExpression();
    this.expect(types$1.parenR);
    return val
  };

  pp$5.shouldParseArrow = function(exprList) {
    return !this.canInsertSemicolon()
  };

  pp$5.parseParenAndDistinguishExpression = function(canBeArrow, forInit) {
    var startPos = this.start, startLoc = this.startLoc, val, allowTrailingComma = this.options.ecmaVersion >= 8;
    if (this.options.ecmaVersion >= 6) {
      this.next();

      var innerStartPos = this.start, innerStartLoc = this.startLoc;
      var exprList = [], first = true, lastIsComma = false;
      var refDestructuringErrors = new DestructuringErrors, oldYieldPos = this.yieldPos, oldAwaitPos = this.awaitPos, spreadStart;
      this.yieldPos = 0;
      this.awaitPos = 0;
      // Do not save awaitIdentPos to allow checking awaits nested in parameters
      while (this.type !== types$1.parenR) {
        first ? first = false : this.expect(types$1.comma);
        if (allowTrailingComma && this.afterTrailingComma(types$1.parenR, true)) {
          lastIsComma = true;
          break
        } else if (this.type === types$1.ellipsis) {
          spreadStart = this.start;
          exprList.push(this.parseParenItem(this.parseRestBinding()));
          if (this.type === types$1.comma) {
            this.raiseRecoverable(
              this.start,
              "Comma is not permitted after the rest element"
            );
          }
          break
        } else {
          exprList.push(this.parseMaybeAssign(false, refDestructuringErrors, this.parseParenItem));
        }
      }
      var innerEndPos = this.lastTokEnd, innerEndLoc = this.lastTokEndLoc;
      this.expect(types$1.parenR);

      if (canBeArrow && this.shouldParseArrow(exprList) && this.eat(types$1.arrow)) {
        this.checkPatternErrors(refDestructuringErrors, false);
        this.checkYieldAwaitInDefaultParams();
        this.yieldPos = oldYieldPos;
        this.awaitPos = oldAwaitPos;
        return this.parseParenArrowList(startPos, startLoc, exprList, forInit)
      }

      if (!exprList.length || lastIsComma) { this.unexpected(this.lastTokStart); }
      if (spreadStart) { this.unexpected(spreadStart); }
      this.checkExpressionErrors(refDestructuringErrors, true);
      this.yieldPos = oldYieldPos || this.yieldPos;
      this.awaitPos = oldAwaitPos || this.awaitPos;

      if (exprList.length > 1) {
        val = this.startNodeAt(innerStartPos, innerStartLoc);
        val.expressions = exprList;
        this.finishNodeAt(val, "SequenceExpression", innerEndPos, innerEndLoc);
      } else {
        val = exprList[0];
      }
    } else {
      val = this.parseParenExpression();
    }

    if (this.options.preserveParens) {
      var par = this.startNodeAt(startPos, startLoc);
      par.expression = val;
      return this.finishNode(par, "ParenthesizedExpression")
    } else {
      return val
    }
  };

  pp$5.parseParenItem = function(item) {
    return item
  };

  pp$5.parseParenArrowList = function(startPos, startLoc, exprList, forInit) {
    return this.parseArrowExpression(this.startNodeAt(startPos, startLoc), exprList, false, forInit)
  };

  // New's precedence is slightly tricky. It must allow its argument to
  // be a `[]` or dot subscript expression, but not a call — at least,
  // not without wrapping it in parentheses. Thus, it uses the noCalls
  // argument to parseSubscripts to prevent it from consuming the
  // argument list.

  var empty = [];

  pp$5.parseNew = function() {
    if (this.containsEsc) { this.raiseRecoverable(this.start, "Escape sequence in keyword new"); }
    var node = this.startNode();
    this.next();
    if (this.options.ecmaVersion >= 6 && this.type === types$1.dot) {
      var meta = this.startNodeAt(node.start, node.loc && node.loc.start);
      meta.name = "new";
      node.meta = this.finishNode(meta, "Identifier");
      this.next();
      var containsEsc = this.containsEsc;
      node.property = this.parseIdent(true);
      if (node.property.name !== "target")
        { this.raiseRecoverable(node.property.start, "The only valid meta property for new is 'new.target'"); }
      if (containsEsc)
        { this.raiseRecoverable(node.start, "'new.target' must not contain escaped characters"); }
      if (!this.allowNewDotTarget)
        { this.raiseRecoverable(node.start, "'new.target' can only be used in functions and class static block"); }
      return this.finishNode(node, "MetaProperty")
    }
    var startPos = this.start, startLoc = this.startLoc;
    node.callee = this.parseSubscripts(this.parseExprAtom(null, false, true), startPos, startLoc, true, false);
    if (this.eat(types$1.parenL)) { node.arguments = this.parseExprList(types$1.parenR, this.options.ecmaVersion >= 8, false); }
    else { node.arguments = empty; }
    return this.finishNode(node, "NewExpression")
  };

  // Parse template expression.

  pp$5.parseTemplateElement = function(ref) {
    var isTagged = ref.isTagged;

    var elem = this.startNode();
    if (this.type === types$1.invalidTemplate) {
      if (!isTagged) {
        this.raiseRecoverable(this.start, "Bad escape sequence in untagged template literal");
      }
      elem.value = {
        raw: this.value.replace(/\r\n?/g, "\n"),
        cooked: null
      };
    } else {
      elem.value = {
        raw: this.input.slice(this.start, this.end).replace(/\r\n?/g, "\n"),
        cooked: this.value
      };
    }
    this.next();
    elem.tail = this.type === types$1.backQuote;
    return this.finishNode(elem, "TemplateElement")
  };

  pp$5.parseTemplate = function(ref) {
    if ( ref === void 0 ) ref = {};
    var isTagged = ref.isTagged; if ( isTagged === void 0 ) isTagged = false;

    var node = this.startNode();
    this.next();
    node.expressions = [];
    var curElt = this.parseTemplateElement({isTagged: isTagged});
    node.quasis = [curElt];
    while (!curElt.tail) {
      if (this.type === types$1.eof) { this.raise(this.pos, "Unterminated template literal"); }
      this.expect(types$1.dollarBraceL);
      node.expressions.push(this.parseExpression());
      this.expect(types$1.braceR);
      node.quasis.push(curElt = this.parseTemplateElement({isTagged: isTagged}));
    }
    this.next();
    return this.finishNode(node, "TemplateLiteral")
  };

  pp$5.isAsyncProp = function(prop) {
    return !prop.computed && prop.key.type === "Identifier" && prop.key.name === "async" &&
      (this.type === types$1.name || this.type === types$1.num || this.type === types$1.string || this.type === types$1.bracketL || this.type.keyword || (this.options.ecmaVersion >= 9 && this.type === types$1.star)) &&
      !lineBreak.test(this.input.slice(this.lastTokEnd, this.start))
  };

  // Parse an object literal or binding pattern.

  pp$5.parseObj = function(isPattern, refDestructuringErrors) {
    var node = this.startNode(), first = true, propHash = {};
    node.properties = [];
    this.next();
    while (!this.eat(types$1.braceR)) {
      if (!first) {
        this.expect(types$1.comma);
        if (this.options.ecmaVersion >= 5 && this.afterTrailingComma(types$1.braceR)) { break }
      } else { first = false; }

      var prop = this.parseProperty(isPattern, refDestructuringErrors);
      if (!isPattern) { this.checkPropClash(prop, propHash, refDestructuringErrors); }
      node.properties.push(prop);
    }
    return this.finishNode(node, isPattern ? "ObjectPattern" : "ObjectExpression")
  };

  pp$5.parseProperty = function(isPattern, refDestructuringErrors) {
    var prop = this.startNode(), isGenerator, isAsync, startPos, startLoc;
    if (this.options.ecmaVersion >= 9 && this.eat(types$1.ellipsis)) {
      if (isPattern) {
        prop.argument = this.parseIdent(false);
        if (this.type === types$1.comma) {
          this.raiseRecoverable(this.start, "Comma is not permitted after the rest element");
        }
        return this.finishNode(prop, "RestElement")
      }
      // Parse argument.
      prop.argument = this.parseMaybeAssign(false, refDestructuringErrors);
      // To disallow trailing comma via `this.toAssignable()`.
      if (this.type === types$1.comma && refDestructuringErrors && refDestructuringErrors.trailingComma < 0) {
        refDestructuringErrors.trailingComma = this.start;
      }
      // Finish
      return this.finishNode(prop, "SpreadElement")
    }
    if (this.options.ecmaVersion >= 6) {
      prop.method = false;
      prop.shorthand = false;
      if (isPattern || refDestructuringErrors) {
        startPos = this.start;
        startLoc = this.startLoc;
      }
      if (!isPattern)
        { isGenerator = this.eat(types$1.star); }
    }
    var containsEsc = this.containsEsc;
    this.parsePropertyName(prop);
    if (!isPattern && !containsEsc && this.options.ecmaVersion >= 8 && !isGenerator && this.isAsyncProp(prop)) {
      isAsync = true;
      isGenerator = this.options.ecmaVersion >= 9 && this.eat(types$1.star);
      this.parsePropertyName(prop);
    } else {
      isAsync = false;
    }
    this.parsePropertyValue(prop, isPattern, isGenerator, isAsync, startPos, startLoc, refDestructuringErrors, containsEsc);
    return this.finishNode(prop, "Property")
  };

  pp$5.parseGetterSetter = function(prop) {
    var kind = prop.key.name;
    this.parsePropertyName(prop);
    prop.value = this.parseMethod(false);
    prop.kind = kind;
    var paramCount = prop.kind === "get" ? 0 : 1;
    if (prop.value.params.length !== paramCount) {
      var start = prop.value.start;
      if (prop.kind === "get")
        { this.raiseRecoverable(start, "getter should have no params"); }
      else
        { this.raiseRecoverable(start, "setter should have exactly one param"); }
    } else {
      if (prop.kind === "set" && prop.value.params[0].type === "RestElement")
        { this.raiseRecoverable(prop.value.params[0].start, "Setter cannot use rest params"); }
    }
  };

  pp$5.parsePropertyValue = function(prop, isPattern, isGenerator, isAsync, startPos, startLoc, refDestructuringErrors, containsEsc) {
    if ((isGenerator || isAsync) && this.type === types$1.colon)
      { this.unexpected(); }

    if (this.eat(types$1.colon)) {
      prop.value = isPattern ? this.parseMaybeDefault(this.start, this.startLoc) : this.parseMaybeAssign(false, refDestructuringErrors);
      prop.kind = "init";
    } else if (this.options.ecmaVersion >= 6 && this.type === types$1.parenL) {
      if (isPattern) { this.unexpected(); }
      prop.method = true;
      prop.value = this.parseMethod(isGenerator, isAsync);
      prop.kind = "init";
    } else if (!isPattern && !containsEsc &&
               this.options.ecmaVersion >= 5 && !prop.computed && prop.key.type === "Identifier" &&
               (prop.key.name === "get" || prop.key.name === "set") &&
               (this.type !== types$1.comma && this.type !== types$1.braceR && this.type !== types$1.eq)) {
      if (isGenerator || isAsync) { this.unexpected(); }
      this.parseGetterSetter(prop);
    } else if (this.options.ecmaVersion >= 6 && !prop.computed && prop.key.type === "Identifier") {
      if (isGenerator || isAsync) { this.unexpected(); }
      this.checkUnreserved(prop.key);
      if (prop.key.name === "await" && !this.awaitIdentPos)
        { this.awaitIdentPos = startPos; }
      if (isPattern) {
        prop.value = this.parseMaybeDefault(startPos, startLoc, this.copyNode(prop.key));
      } else if (this.type === types$1.eq && refDestructuringErrors) {
        if (refDestructuringErrors.shorthandAssign < 0)
          { refDestructuringErrors.shorthandAssign = this.start; }
        prop.value = this.parseMaybeDefault(startPos, startLoc, this.copyNode(prop.key));
      } else {
        prop.value = this.copyNode(prop.key);
      }
      prop.kind = "init";
      prop.shorthand = true;
    } else { this.unexpected(); }
  };

  pp$5.parsePropertyName = function(prop) {
    if (this.options.ecmaVersion >= 6) {
      if (this.eat(types$1.bracketL)) {
        prop.computed = true;
        prop.key = this.parseMaybeAssign();
        this.expect(types$1.bracketR);
        return prop.key
      } else {
        prop.computed = false;
      }
    }
    return prop.key = this.type === types$1.num || this.type === types$1.string ? this.parseExprAtom() : this.parseIdent(this.options.allowReserved !== "never")
  };

  // Initialize empty function node.

  pp$5.initFunction = function(node) {
    node.id = null;
    if (this.options.ecmaVersion >= 6) { node.generator = node.expression = false; }
    if (this.options.ecmaVersion >= 8) { node.async = false; }
  };

  // Parse object or class method.

  pp$5.parseMethod = function(isGenerator, isAsync, allowDirectSuper) {
    var node = this.startNode(), oldYieldPos = this.yieldPos, oldAwaitPos = this.awaitPos, oldAwaitIdentPos = this.awaitIdentPos;

    this.initFunction(node);
    if (this.options.ecmaVersion >= 6)
      { node.generator = isGenerator; }
    if (this.options.ecmaVersion >= 8)
      { node.async = !!isAsync; }

    this.yieldPos = 0;
    this.awaitPos = 0;
    this.awaitIdentPos = 0;
    this.enterScope(functionFlags(isAsync, node.generator) | SCOPE_SUPER | (allowDirectSuper ? SCOPE_DIRECT_SUPER : 0));

    this.expect(types$1.parenL);
    node.params = this.parseBindingList(types$1.parenR, false, this.options.ecmaVersion >= 8);
    this.checkYieldAwaitInDefaultParams();
    this.parseFunctionBody(node, false, true, false);

    this.yieldPos = oldYieldPos;
    this.awaitPos = oldAwaitPos;
    this.awaitIdentPos = oldAwaitIdentPos;
    return this.finishNode(node, "FunctionExpression")
  };

  // Parse arrow function expression with given parameters.

  pp$5.parseArrowExpression = function(node, params, isAsync, forInit) {
    var oldYieldPos = this.yieldPos, oldAwaitPos = this.awaitPos, oldAwaitIdentPos = this.awaitIdentPos;

    this.enterScope(functionFlags(isAsync, false) | SCOPE_ARROW);
    this.initFunction(node);
    if (this.options.ecmaVersion >= 8) { node.async = !!isAsync; }

    this.yieldPos = 0;
    this.awaitPos = 0;
    this.awaitIdentPos = 0;

    node.params = this.toAssignableList(params, true);
    this.parseFunctionBody(node, true, false, forInit);

    this.yieldPos = oldYieldPos;
    this.awaitPos = oldAwaitPos;
    this.awaitIdentPos = oldAwaitIdentPos;
    return this.finishNode(node, "ArrowFunctionExpression")
  };

  // Parse function body and check parameters.

  pp$5.parseFunctionBody = function(node, isArrowFunction, isMethod, forInit) {
    var isExpression = isArrowFunction && this.type !== types$1.braceL;
    var oldStrict = this.strict, useStrict = false;

    if (isExpression) {
      node.body = this.parseMaybeAssign(forInit);
      node.expression = true;
      this.checkParams(node, false);
    } else {
      var nonSimple = this.options.ecmaVersion >= 7 && !this.isSimpleParamList(node.params);
      if (!oldStrict || nonSimple) {
        useStrict = this.strictDirective(this.end);
        // If this is a strict mode function, verify that argument names
        // are not repeated, and it does not try to bind the words `eval`
        // or `arguments`.
        if (useStrict && nonSimple)
          { this.raiseRecoverable(node.start, "Illegal 'use strict' directive in function with non-simple parameter list"); }
      }
      // Start a new scope with regard to labels and the `inFunction`
      // flag (restore them to their old value afterwards).
      var oldLabels = this.labels;
      this.labels = [];
      if (useStrict) { this.strict = true; }

      // Add the params to varDeclaredNames to ensure that an error is thrown
      // if a let/const declaration in the function clashes with one of the params.
      this.checkParams(node, !oldStrict && !useStrict && !isArrowFunction && !isMethod && this.isSimpleParamList(node.params));
      // Ensure the function name isn't a forbidden identifier in strict mode, e.g. 'eval'
      if (this.strict && node.id) { this.checkLValSimple(node.id, BIND_OUTSIDE); }
      node.body = this.parseBlock(false, undefined, useStrict && !oldStrict);
      node.expression = false;
      this.adaptDirectivePrologue(node.body.body);
      this.labels = oldLabels;
    }
    this.exitScope();
  };

  pp$5.isSimpleParamList = function(params) {
    for (var i = 0, list = params; i < list.length; i += 1)
      {
      var param = list[i];

      if (param.type !== "Identifier") { return false
    } }
    return true
  };

  // Checks function params for various disallowed patterns such as using "eval"
  // or "arguments" and duplicate parameters.

  pp$5.checkParams = function(node, allowDuplicates) {
    var nameHash = Object.create(null);
    for (var i = 0, list = node.params; i < list.length; i += 1)
      {
      var param = list[i];

      this.checkLValInnerPattern(param, BIND_VAR, allowDuplicates ? null : nameHash);
    }
  };

  // Parses a comma-separated list of expressions, and returns them as
  // an array. `close` is the token type that ends the list, and
  // `allowEmpty` can be turned on to allow subsequent commas with
  // nothing in between them to be parsed as `null` (which is needed
  // for array literals).

  pp$5.parseExprList = function(close, allowTrailingComma, allowEmpty, refDestructuringErrors) {
    var elts = [], first = true;
    while (!this.eat(close)) {
      if (!first) {
        this.expect(types$1.comma);
        if (allowTrailingComma && this.afterTrailingComma(close)) { break }
      } else { first = false; }

      var elt = (void 0);
      if (allowEmpty && this.type === types$1.comma)
        { elt = null; }
      else if (this.type === types$1.ellipsis) {
        elt = this.parseSpread(refDestructuringErrors);
        if (refDestructuringErrors && this.type === types$1.comma && refDestructuringErrors.trailingComma < 0)
          { refDestructuringErrors.trailingComma = this.start; }
      } else {
        elt = this.parseMaybeAssign(false, refDestructuringErrors);
      }
      elts.push(elt);
    }
    return elts
  };

  pp$5.checkUnreserved = function(ref) {
    var start = ref.start;
    var end = ref.end;
    var name = ref.name;

    if (this.inGenerator && name === "yield")
      { this.raiseRecoverable(start, "Cannot use 'yield' as identifier inside a generator"); }
    if (this.inAsync && name === "await")
      { this.raiseRecoverable(start, "Cannot use 'await' as identifier inside an async function"); }
    if (!(this.currentThisScope().flags & SCOPE_VAR) && name === "arguments")
      { this.raiseRecoverable(start, "Cannot use 'arguments' in class field initializer"); }
    if (this.inClassStaticBlock && (name === "arguments" || name === "await"))
      { this.raise(start, ("Cannot use " + name + " in class static initialization block")); }
    if (this.keywords.test(name))
      { this.raise(start, ("Unexpected keyword '" + name + "'")); }
    if (this.options.ecmaVersion < 6 &&
      this.input.slice(start, end).indexOf("\\") !== -1) { return }
    var re = this.strict ? this.reservedWordsStrict : this.reservedWords;
    if (re.test(name)) {
      if (!this.inAsync && name === "await")
        { this.raiseRecoverable(start, "Cannot use keyword 'await' outside an async function"); }
      this.raiseRecoverable(start, ("The keyword '" + name + "' is reserved"));
    }
  };

  // Parse the next token as an identifier. If `liberal` is true (used
  // when parsing properties), it will also convert keywords into
  // identifiers.

  pp$5.parseIdent = function(liberal) {
    var node = this.parseIdentNode();
    this.next(!!liberal);
    this.finishNode(node, "Identifier");
    if (!liberal) {
      this.checkUnreserved(node);
      if (node.name === "await" && !this.awaitIdentPos)
        { this.awaitIdentPos = node.start; }
    }
    return node
  };

  pp$5.parseIdentNode = function() {
    var node = this.startNode();
    if (this.type === types$1.name) {
      node.name = this.value;
    } else if (this.type.keyword) {
      node.name = this.type.keyword;

      // To fix https://github.com/acornjs/acorn/issues/575
      // `class` and `function` keywords push new context into this.context.
      // But there is no chance to pop the context if the keyword is consumed as an identifier such as a property name.
      // If the previous token is a dot, this does not apply because the context-managing code already ignored the keyword
      if ((node.name === "class" || node.name === "function") &&
        (this.lastTokEnd !== this.lastTokStart + 1 || this.input.charCodeAt(this.lastTokStart) !== 46)) {
        this.context.pop();
      }
      this.type = types$1.name;
    } else {
      this.unexpected();
    }
    return node
  };

  pp$5.parsePrivateIdent = function() {
    var node = this.startNode();
    if (this.type === types$1.privateId) {
      node.name = this.value;
    } else {
      this.unexpected();
    }
    this.next();
    this.finishNode(node, "PrivateIdentifier");

    // For validating existence
    if (this.options.checkPrivateFields) {
      if (this.privateNameStack.length === 0) {
        this.raise(node.start, ("Private field '#" + (node.name) + "' must be declared in an enclosing class"));
      } else {
        this.privateNameStack[this.privateNameStack.length - 1].used.push(node);
      }
    }

    return node
  };

  // Parses yield expression inside generator.

  pp$5.parseYield = function(forInit) {
    if (!this.yieldPos) { this.yieldPos = this.start; }

    var node = this.startNode();
    this.next();
    if (this.type === types$1.semi || this.canInsertSemicolon() || (this.type !== types$1.star && !this.type.startsExpr)) {
      node.delegate = false;
      node.argument = null;
    } else {
      node.delegate = this.eat(types$1.star);
      node.argument = this.parseMaybeAssign(forInit);
    }
    return this.finishNode(node, "YieldExpression")
  };

  pp$5.parseAwait = function(forInit) {
    if (!this.awaitPos) { this.awaitPos = this.start; }

    var node = this.startNode();
    this.next();
    node.argument = this.parseMaybeUnary(null, true, false, forInit);
    return this.finishNode(node, "AwaitExpression")
  };

  var pp$4 = Parser.prototype;

  // This function is used to raise exceptions on parse errors. It
  // takes an offset integer (into the current `input`) to indicate
  // the location of the error, attaches the position to the end
  // of the error message, and then raises a `SyntaxError` with that
  // message.

  pp$4.raise = function(pos, message) {
    var loc = getLineInfo(this.input, pos);
    message += " (" + loc.line + ":" + loc.column + ")";
    if (this.sourceFile) {
      message += " in " + this.sourceFile;
    }
    var err = new SyntaxError(message);
    err.pos = pos; err.loc = loc; err.raisedAt = this.pos;
    throw err
  };

  pp$4.raiseRecoverable = pp$4.raise;

  pp$4.curPosition = function() {
    if (this.options.locations) {
      return new Position(this.curLine, this.pos - this.lineStart)
    }
  };

  var pp$3 = Parser.prototype;

  var Scope = function Scope(flags) {
    this.flags = flags;
    // A list of var-declared names in the current lexical scope
    this.var = [];
    // A list of lexically-declared names in the current lexical scope
    this.lexical = [];
    // A list of lexically-declared FunctionDeclaration names in the current lexical scope
    this.functions = [];
  };

  // The functions in this module keep track of declared variables in the current scope in order to detect duplicate variable names.

  pp$3.enterScope = function(flags) {
    this.scopeStack.push(new Scope(flags));
  };

  pp$3.exitScope = function() {
    this.scopeStack.pop();
  };

  // The spec says:
  // > At the top level of a function, or script, function declarations are
  // > treated like var declarations rather than like lexical declarations.
  pp$3.treatFunctionsAsVarInScope = function(scope) {
    return (scope.flags & SCOPE_FUNCTION) || !this.inModule && (scope.flags & SCOPE_TOP)
  };

  pp$3.declareName = function(name, bindingType, pos) {
    var redeclared = false;
    if (bindingType === BIND_LEXICAL) {
      var scope = this.currentScope();
      redeclared = scope.lexical.indexOf(name) > -1 || scope.functions.indexOf(name) > -1 || scope.var.indexOf(name) > -1;
      scope.lexical.push(name);
      if (this.inModule && (scope.flags & SCOPE_TOP))
        { delete this.undefinedExports[name]; }
    } else if (bindingType === BIND_SIMPLE_CATCH) {
      var scope$1 = this.currentScope();
      scope$1.lexical.push(name);
    } else if (bindingType === BIND_FUNCTION) {
      var scope$2 = this.currentScope();
      if (this.treatFunctionsAsVar)
        { redeclared = scope$2.lexical.indexOf(name) > -1; }
      else
        { redeclared = scope$2.lexical.indexOf(name) > -1 || scope$2.var.indexOf(name) > -1; }
      scope$2.functions.push(name);
    } else {
      for (var i = this.scopeStack.length - 1; i >= 0; --i) {
        var scope$3 = this.scopeStack[i];
        if (scope$3.lexical.indexOf(name) > -1 && !((scope$3.flags & SCOPE_SIMPLE_CATCH) && scope$3.lexical[0] === name) ||
            !this.treatFunctionsAsVarInScope(scope$3) && scope$3.functions.indexOf(name) > -1) {
          redeclared = true;
          break
        }
        scope$3.var.push(name);
        if (this.inModule && (scope$3.flags & SCOPE_TOP))
          { delete this.undefinedExports[name]; }
        if (scope$3.flags & SCOPE_VAR) { break }
      }
    }
    if (redeclared) { this.raiseRecoverable(pos, ("Identifier '" + name + "' has already been declared")); }
  };

  pp$3.checkLocalExport = function(id) {
    // scope.functions must be empty as Module code is always strict.
    if (this.scopeStack[0].lexical.indexOf(id.name) === -1 &&
        this.scopeStack[0].var.indexOf(id.name) === -1) {
      this.undefinedExports[id.name] = id;
    }
  };

  pp$3.currentScope = function() {
    return this.scopeStack[this.scopeStack.length - 1]
  };

  pp$3.currentVarScope = function() {
    for (var i = this.scopeStack.length - 1;; i--) {
      var scope = this.scopeStack[i];
      if (scope.flags & (SCOPE_VAR | SCOPE_CLASS_FIELD_INIT | SCOPE_CLASS_STATIC_BLOCK)) { return scope }
    }
  };

  // Could be useful for `this`, `new.target`, `super()`, `super.property`, and `super[property]`.
  pp$3.currentThisScope = function() {
    for (var i = this.scopeStack.length - 1;; i--) {
      var scope = this.scopeStack[i];
      if (scope.flags & (SCOPE_VAR | SCOPE_CLASS_FIELD_INIT | SCOPE_CLASS_STATIC_BLOCK) &&
          !(scope.flags & SCOPE_ARROW)) { return scope }
    }
  };

  var Node = function Node(parser, pos, loc) {
    this.type = "";
    this.start = pos;
    this.end = 0;
    if (parser.options.locations)
      { this.loc = new SourceLocation(parser, loc); }
    if (parser.options.directSourceFile)
      { this.sourceFile = parser.options.directSourceFile; }
    if (parser.options.ranges)
      { this.range = [pos, 0]; }
  };

  // Start an AST node, attaching a start offset.

  var pp$2 = Parser.prototype;

  pp$2.startNode = function() {
    return new Node(this, this.start, this.startLoc)
  };

  pp$2.startNodeAt = function(pos, loc) {
    return new Node(this, pos, loc)
  };

  // Finish an AST node, adding `type` and `end` properties.

  function finishNodeAt(node, type, pos, loc) {
    node.type = type;
    node.end = pos;
    if (this.options.locations)
      { node.loc.end = loc; }
    if (this.options.ranges)
      { node.range[1] = pos; }
    return node
  }

  pp$2.finishNode = function(node, type) {
    return finishNodeAt.call(this, node, type, this.lastTokEnd, this.lastTokEndLoc)
  };

  // Finish node at given position

  pp$2.finishNodeAt = function(node, type, pos, loc) {
    return finishNodeAt.call(this, node, type, pos, loc)
  };

  pp$2.copyNode = function(node) {
    var newNode = new Node(this, node.start, this.startLoc);
    for (var prop in node) { newNode[prop] = node[prop]; }
    return newNode
  };

  // This file was generated by "bin/generate-unicode-script-values.js". Do not modify manually!
  var scriptValuesAddedInUnicode = "Gara Garay Gukh Gurung_Khema Hrkt Katakana_Or_Hiragana Kawi Kirat_Rai Krai Nag_Mundari Nagm Ol_Onal Onao Sunu Sunuwar Todhri Todr Tulu_Tigalari Tutg Unknown Zzzz";

  // This file contains Unicode properties extracted from the ECMAScript specification.
  // The lists are extracted like so:
  // $$('#table-binary-unicode-properties > figure > table > tbody > tr > td:nth-child(1) code').map(el => el.innerText)

  // #table-binary-unicode-properties
  var ecma9BinaryProperties = "ASCII ASCII_Hex_Digit AHex Alphabetic Alpha Any Assigned Bidi_Control Bidi_C Bidi_Mirrored Bidi_M Case_Ignorable CI Cased Changes_When_Casefolded CWCF Changes_When_Casemapped CWCM Changes_When_Lowercased CWL Changes_When_NFKC_Casefolded CWKCF Changes_When_Titlecased CWT Changes_When_Uppercased CWU Dash Default_Ignorable_Code_Point DI Deprecated Dep Diacritic Dia Emoji Emoji_Component Emoji_Modifier Emoji_Modifier_Base Emoji_Presentation Extender Ext Grapheme_Base Gr_Base Grapheme_Extend Gr_Ext Hex_Digit Hex IDS_Binary_Operator IDSB IDS_Trinary_Operator IDST ID_Continue IDC ID_Start IDS Ideographic Ideo Join_Control Join_C Logical_Order_Exception LOE Lowercase Lower Math Noncharacter_Code_Point NChar Pattern_Syntax Pat_Syn Pattern_White_Space Pat_WS Quotation_Mark QMark Radical Regional_Indicator RI Sentence_Terminal STerm Soft_Dotted SD Terminal_Punctuation Term Unified_Ideograph UIdeo Uppercase Upper Variation_Selector VS White_Space space XID_Continue XIDC XID_Start XIDS";
  var ecma10BinaryProperties = ecma9BinaryProperties + " Extended_Pictographic";
  var ecma11BinaryProperties = ecma10BinaryProperties;
  var ecma12BinaryProperties = ecma11BinaryProperties + " EBase EComp EMod EPres ExtPict";
  var ecma13BinaryProperties = ecma12BinaryProperties;
  var ecma14BinaryProperties = ecma13BinaryProperties;

  var unicodeBinaryProperties = {
    9: ecma9BinaryProperties,
    10: ecma10BinaryProperties,
    11: ecma11BinaryProperties,
    12: ecma12BinaryProperties,
    13: ecma13BinaryProperties,
    14: ecma14BinaryProperties
  };

  // #table-binary-unicode-properties-of-strings
  var ecma14BinaryPropertiesOfStrings = "Basic_Emoji Emoji_Keycap_Sequence RGI_Emoji_Modifier_Sequence RGI_Emoji_Flag_Sequence RGI_Emoji_Tag_Sequence RGI_Emoji_ZWJ_Sequence RGI_Emoji";

  var unicodeBinaryPropertiesOfStrings = {
    9: "",
    10: "",
    11: "",
    12: "",
    13: "",
    14: ecma14BinaryPropertiesOfStrings
  };

  // #table-unicode-general-category-values
  var unicodeGeneralCategoryValues = "Cased_Letter LC Close_Punctuation Pe Connector_Punctuation Pc Control Cc cntrl Currency_Symbol Sc Dash_Punctuation Pd Decimal_Number Nd digit Enclosing_Mark Me Final_Punctuation Pf Format Cf Initial_Punctuation Pi Letter L Letter_Number Nl Line_Separator Zl Lowercase_Letter Ll Mark M Combining_Mark Math_Symbol Sm Modifier_Letter Lm Modifier_Symbol Sk Nonspacing_Mark Mn Number N Open_Punctuation Ps Other C Other_Letter Lo Other_Number No Other_Punctuation Po Other_Symbol So Paragraph_Separator Zp Private_Use Co Punctuation P punct Separator Z Space_Separator Zs Spacing_Mark Mc Surrogate Cs Symbol S Titlecase_Letter Lt Unassigned Cn Uppercase_Letter Lu";

  // #table-unicode-script-values
  var ecma9ScriptValues = "Adlam Adlm Ahom Anatolian_Hieroglyphs Hluw Arabic Arab Armenian Armn Avestan Avst Balinese Bali Bamum Bamu Bassa_Vah Bass Batak Batk Bengali Beng Bhaiksuki Bhks Bopomofo Bopo Brahmi Brah Braille Brai Buginese Bugi Buhid Buhd Canadian_Aboriginal Cans Carian Cari Caucasian_Albanian Aghb Chakma Cakm Cham Cham Cherokee Cher Common Zyyy Coptic Copt Qaac Cuneiform Xsux Cypriot Cprt Cyrillic Cyrl Deseret Dsrt Devanagari Deva Duployan Dupl Egyptian_Hieroglyphs Egyp Elbasan Elba Ethiopic Ethi Georgian Geor Glagolitic Glag Gothic Goth Grantha Gran Greek Grek Gujarati Gujr Gurmukhi Guru Han Hani Hangul Hang Hanunoo Hano Hatran Hatr Hebrew Hebr Hiragana Hira Imperial_Aramaic Armi Inherited Zinh Qaai Inscriptional_Pahlavi Phli Inscriptional_Parthian Prti Javanese Java Kaithi Kthi Kannada Knda Katakana Kana Kayah_Li Kali Kharoshthi Khar Khmer Khmr Khojki Khoj Khudawadi Sind Lao Laoo Latin Latn Lepcha Lepc Limbu Limb Linear_A Lina Linear_B Linb Lisu Lisu Lycian Lyci Lydian Lydi Mahajani Mahj Malayalam Mlym Mandaic Mand Manichaean Mani Marchen Marc Masaram_Gondi Gonm Meetei_Mayek Mtei Mende_Kikakui Mend Meroitic_Cursive Merc Meroitic_Hieroglyphs Mero Miao Plrd Modi Mongolian Mong Mro Mroo Multani Mult Myanmar Mymr Nabataean Nbat New_Tai_Lue Talu Newa Newa Nko Nkoo Nushu Nshu Ogham Ogam Ol_Chiki Olck Old_Hungarian Hung Old_Italic Ital Old_North_Arabian Narb Old_Permic Perm Old_Persian Xpeo Old_South_Arabian Sarb Old_Turkic Orkh Oriya Orya Osage Osge Osmanya Osma Pahawh_Hmong Hmng Palmyrene Palm Pau_Cin_Hau Pauc Phags_Pa Phag Phoenician Phnx Psalter_Pahlavi Phlp Rejang Rjng Runic Runr Samaritan Samr Saurashtra Saur Sharada Shrd Shavian Shaw Siddham Sidd SignWriting Sgnw Sinhala Sinh Sora_Sompeng Sora Soyombo Soyo Sundanese Sund Syloti_Nagri Sylo Syriac Syrc Tagalog Tglg Tagbanwa Tagb Tai_Le Tale Tai_Tham Lana Tai_Viet Tavt Takri Takr Tamil Taml Tangut Tang Telugu Telu Thaana Thaa Thai Thai Tibetan Tibt Tifinagh Tfng Tirhuta Tirh Ugaritic Ugar Vai Vaii Warang_Citi Wara Yi Yiii Zanabazar_Square Zanb";
  var ecma10ScriptValues = ecma9ScriptValues + " Dogra Dogr Gunjala_Gondi Gong Hanifi_Rohingya Rohg Makasar Maka Medefaidrin Medf Old_Sogdian Sogo Sogdian Sogd";
  var ecma11ScriptValues = ecma10ScriptValues + " Elymaic Elym Nandinagari Nand Nyiakeng_Puachue_Hmong Hmnp Wancho Wcho";
  var ecma12ScriptValues = ecma11ScriptValues + " Chorasmian Chrs Diak Dives_Akuru Khitan_Small_Script Kits Yezi Yezidi";
  var ecma13ScriptValues = ecma12ScriptValues + " Cypro_Minoan Cpmn Old_Uyghur Ougr Tangsa Tnsa Toto Vithkuqi Vith";
  var ecma14ScriptValues = ecma13ScriptValues + " " + scriptValuesAddedInUnicode;

  var unicodeScriptValues = {
    9: ecma9ScriptValues,
    10: ecma10ScriptValues,
    11: ecma11ScriptValues,
    12: ecma12ScriptValues,
    13: ecma13ScriptValues,
    14: ecma14ScriptValues
  };

  var data = {};
  function buildUnicodeData(ecmaVersion) {
    var d = data[ecmaVersion] = {
      binary: wordsRegexp(unicodeBinaryProperties[ecmaVersion] + " " + unicodeGeneralCategoryValues),
      binaryOfStrings: wordsRegexp(unicodeBinaryPropertiesOfStrings[ecmaVersion]),
      nonBinary: {
        General_Category: wordsRegexp(unicodeGeneralCategoryValues),
        Script: wordsRegexp(unicodeScriptValues[ecmaVersion])
      }
    };
    d.nonBinary.Script_Extensions = d.nonBinary.Script;

    d.nonBinary.gc = d.nonBinary.General_Category;
    d.nonBinary.sc = d.nonBinary.Script;
    d.nonBinary.scx = d.nonBinary.Script_Extensions;
  }

  for (var i = 0, list = [9, 10, 11, 12, 13, 14]; i < list.length; i += 1) {
    var ecmaVersion = list[i];

    buildUnicodeData(ecmaVersion);
  }

  var pp$1 = Parser.prototype;

  // Track disjunction structure to determine whether a duplicate
  // capture group name is allowed because it is in a separate branch.
  var BranchID = function BranchID(parent, base) {
    // Parent disjunction branch
    this.parent = parent;
    // Identifies this set of sibling branches
    this.base = base || this;
  };

  BranchID.prototype.separatedFrom = function separatedFrom (alt) {
    // A branch is separate from another branch if they or any of
    // their parents are siblings in a given disjunction
    for (var self = this; self; self = self.parent) {
      for (var other = alt; other; other = other.parent) {
        if (self.base === other.base && self !== other) { return true }
      }
    }
    return false
  };

  BranchID.prototype.sibling = function sibling () {
    return new BranchID(this.parent, this.base)
  };

  var RegExpValidationState = function RegExpValidationState(parser) {
    this.parser = parser;
    this.validFlags = "gim" + (parser.options.ecmaVersion >= 6 ? "uy" : "") + (parser.options.ecmaVersion >= 9 ? "s" : "") + (parser.options.ecmaVersion >= 13 ? "d" : "") + (parser.options.ecmaVersion >= 15 ? "v" : "");
    this.unicodeProperties = data[parser.options.ecmaVersion >= 14 ? 14 : parser.options.ecmaVersion];
    this.source = "";
    this.flags = "";
    this.start = 0;
    this.switchU = false;
    this.switchV = false;
    this.switchN = false;
    this.pos = 0;
    this.lastIntValue = 0;
    this.lastStringValue = "";
    this.lastAssertionIsQuantifiable = false;
    this.numCapturingParens = 0;
    this.maxBackReference = 0;
    this.groupNames = Object.create(null);
    this.backReferenceNames = [];
    this.branchID = null;
  };

  RegExpValidationState.prototype.reset = function reset (start, pattern, flags) {
    var unicodeSets = flags.indexOf("v") !== -1;
    var unicode = flags.indexOf("u") !== -1;
    this.start = start | 0;
    this.source = pattern + "";
    this.flags = flags;
    if (unicodeSets && this.parser.options.ecmaVersion >= 15) {
      this.switchU = true;
      this.switchV = true;
      this.switchN = true;
    } else {
      this.switchU = unicode && this.parser.options.ecmaVersion >= 6;
      this.switchV = false;
      this.switchN = unicode && this.parser.options.ecmaVersion >= 9;
    }
  };

  RegExpValidationState.prototype.raise = function raise (message) {
    this.parser.raiseRecoverable(this.start, ("Invalid regular expression: /" + (this.source) + "/: " + message));
  };

  // If u flag is given, this returns the code point at the index (it combines a surrogate pair).
  // Otherwise, this returns the code unit of the index (can be a part of a surrogate pair).
  RegExpValidationState.prototype.at = function at (i, forceU) {
      if ( forceU === void 0 ) forceU = false;

    var s = this.source;
    var l = s.length;
    if (i >= l) {
      return -1
    }
    var c = s.charCodeAt(i);
    if (!(forceU || this.switchU) || c <= 0xD7FF || c >= 0xE000 || i + 1 >= l) {
      return c
    }
    var next = s.charCodeAt(i + 1);
    return next >= 0xDC00 && next <= 0xDFFF ? (c << 10) + next - 0x35FDC00 : c
  };

  RegExpValidationState.prototype.nextIndex = function nextIndex (i, forceU) {
      if ( forceU === void 0 ) forceU = false;

    var s = this.source;
    var l = s.length;
    if (i >= l) {
      return l
    }
    var c = s.charCodeAt(i), next;
    if (!(forceU || this.switchU) || c <= 0xD7FF || c >= 0xE000 || i + 1 >= l ||
        (next = s.charCodeAt(i + 1)) < 0xDC00 || next > 0xDFFF) {
      return i + 1
    }
    return i + 2
  };

  RegExpValidationState.prototype.current = function current (forceU) {
      if ( forceU === void 0 ) forceU = false;

    return this.at(this.pos, forceU)
  };

  RegExpValidationState.prototype.lookahead = function lookahead (forceU) {
      if ( forceU === void 0 ) forceU = false;

    return this.at(this.nextIndex(this.pos, forceU), forceU)
  };

  RegExpValidationState.prototype.advance = function advance (forceU) {
      if ( forceU === void 0 ) forceU = false;

    this.pos = this.nextIndex(this.pos, forceU);
  };

  RegExpValidationState.prototype.eat = function eat (ch, forceU) {
      if ( forceU === void 0 ) forceU = false;

    if (this.current(forceU) === ch) {
      this.advance(forceU);
      return true
    }
    return false
  };

  RegExpValidationState.prototype.eatChars = function eatChars (chs, forceU) {
      if ( forceU === void 0 ) forceU = false;

    var pos = this.pos;
    for (var i = 0, list = chs; i < list.length; i += 1) {
      var ch = list[i];

        var current = this.at(pos, forceU);
      if (current === -1 || current !== ch) {
        return false
      }
      pos = this.nextIndex(pos, forceU);
    }
    this.pos = pos;
    return true
  };

  /**
   * Validate the flags part of a given RegExpLiteral.
   *
   * @param {RegExpValidationState} state The state to validate RegExp.
   * @returns {void}
   */
  pp$1.validateRegExpFlags = function(state) {
    var validFlags = state.validFlags;
    var flags = state.flags;

    var u = false;
    var v = false;

    for (var i = 0; i < flags.length; i++) {
      var flag = flags.charAt(i);
      if (validFlags.indexOf(flag) === -1) {
        this.raise(state.start, "Invalid regular expression flag");
      }
      if (flags.indexOf(flag, i + 1) > -1) {
        this.raise(state.start, "Duplicate regular expression flag");
      }
      if (flag === "u") { u = true; }
      if (flag === "v") { v = true; }
    }
    if (this.options.ecmaVersion >= 15 && u && v) {
      this.raise(state.start, "Invalid regular expression flag");
    }
  };

  function hasProp(obj) {
    for (var _ in obj) { return true }
    return false
  }

  /**
   * Validate the pattern part of a given RegExpLiteral.
   *
   * @param {RegExpValidationState} state The state to validate RegExp.
   * @returns {void}
   */
  pp$1.validateRegExpPattern = function(state) {
    this.regexp_pattern(state);

    // The goal symbol for the parse is |Pattern[~U, ~N]|. If the result of
    // parsing contains a |GroupName|, reparse with the goal symbol
    // |Pattern[~U, +N]| and use this result instead. Throw a *SyntaxError*
    // exception if _P_ did not conform to the grammar, if any elements of _P_
    // were not matched by the parse, or if any Early Error conditions exist.
    if (!state.switchN && this.options.ecmaVersion >= 9 && hasProp(state.groupNames)) {
      state.switchN = true;
      this.regexp_pattern(state);
    }
  };

  // https://www.ecma-international.org/ecma-262/8.0/#prod-Pattern
  pp$1.regexp_pattern = function(state) {
    state.pos = 0;
    state.lastIntValue = 0;
    state.lastStringValue = "";
    state.lastAssertionIsQuantifiable = false;
    state.numCapturingParens = 0;
    state.maxBackReference = 0;
    state.groupNames = Object.create(null);
    state.backReferenceNames.length = 0;
    state.branchID = null;

    this.regexp_disjunction(state);

    if (state.pos !== state.source.length) {
      // Make the same messages as V8.
      if (state.eat(0x29 /* ) */)) {
        state.raise("Unmatched ')'");
      }
      if (state.eat(0x5D /* ] */) || state.eat(0x7D /* } */)) {
        state.raise("Lone quantifier brackets");
      }
    }
    if (state.maxBackReference > state.numCapturingParens) {
      state.raise("Invalid escape");
    }
    for (var i = 0, list = state.backReferenceNames; i < list.length; i += 1) {
      var name = list[i];

      if (!state.groupNames[name]) {
        state.raise("Invalid named capture referenced");
      }
    }
  };

  // https://www.ecma-international.org/ecma-262/8.0/#prod-Disjunction
  pp$1.regexp_disjunction = function(state) {
    var trackDisjunction = this.options.ecmaVersion >= 16;
    if (trackDisjunction) { state.branchID = new BranchID(state.branchID, null); }
    this.regexp_alternative(state);
    while (state.eat(0x7C /* | */)) {
      if (trackDisjunction) { state.branchID = state.branchID.sibling(); }
      this.regexp_alternative(state);
    }
    if (trackDisjunction) { state.branchID = state.branchID.parent; }

    // Make the same message as V8.
    if (this.regexp_eatQuantifier(state, true)) {
      state.raise("Nothing to repeat");
    }
    if (state.eat(0x7B /* { */)) {
      state.raise("Lone quantifier brackets");
    }
  };

  // https://www.ecma-international.org/ecma-262/8.0/#prod-Alternative
  pp$1.regexp_alternative = function(state) {
    while (state.pos < state.source.length && this.regexp_eatTerm(state)) {}
  };

  // https://www.ecma-international.org/ecma-262/8.0/#prod-annexB-Term
  pp$1.regexp_eatTerm = function(state) {
    if (this.regexp_eatAssertion(state)) {
      // Handle `QuantifiableAssertion Quantifier` alternative.
      // `state.lastAssertionIsQuantifiable` is true if the last eaten Assertion
      // is a QuantifiableAssertion.
      if (state.lastAssertionIsQuantifiable && this.regexp_eatQuantifier(state)) {
        // Make the same message as V8.
        if (state.switchU) {
          state.raise("Invalid quantifier");
        }
      }
      return true
    }

    if (state.switchU ? this.regexp_eatAtom(state) : this.regexp_eatExtendedAtom(state)) {
      this.regexp_eatQuantifier(state);
      return true
    }

    return false
  };

  // https://www.ecma-international.org/ecma-262/8.0/#prod-annexB-Assertion
  pp$1.regexp_eatAssertion = function(state) {
    var start = state.pos;
    state.lastAssertionIsQuantifiable = false;

    // ^, $
    if (state.eat(0x5E /* ^ */) || state.eat(0x24 /* $ */)) {
      return true
    }

    // \b \B
    if (state.eat(0x5C /* \ */)) {
      if (state.eat(0x42 /* B */) || state.eat(0x62 /* b */)) {
        return true
      }
      state.pos = start;
    }

    // Lookahead / Lookbehind
    if (state.eat(0x28 /* ( */) && state.eat(0x3F /* ? */)) {
      var lookbehind = false;
      if (this.options.ecmaVersion >= 9) {
        lookbehind = state.eat(0x3C /* < */);
      }
      if (state.eat(0x3D /* = */) || state.eat(0x21 /* ! */)) {
        this.regexp_disjunction(state);
        if (!state.eat(0x29 /* ) */)) {
          state.raise("Unterminated group");
        }
        state.lastAssertionIsQuantifiable = !lookbehind;
        return true
      }
    }

    state.pos = start;
    return false
  };

  // https://www.ecma-international.org/ecma-262/8.0/#prod-Quantifier
  pp$1.regexp_eatQuantifier = function(state, noError) {
    if ( noError === void 0 ) noError = false;

    if (this.regexp_eatQuantifierPrefix(state, noError)) {
      state.eat(0x3F /* ? */);
      return true
    }
    return false
  };

  // https://www.ecma-international.org/ecma-262/8.0/#prod-QuantifierPrefix
  pp$1.regexp_eatQuantifierPrefix = function(state, noError) {
    return (
      state.eat(0x2A /* * */) ||
      state.eat(0x2B /* + */) ||
      state.eat(0x3F /* ? */) ||
      this.regexp_eatBracedQuantifier(state, noError)
    )
  };
  pp$1.regexp_eatBracedQuantifier = function(state, noError) {
    var start = state.pos;
    if (state.eat(0x7B /* { */)) {
      var min = 0, max = -1;
      if (this.regexp_eatDecimalDigits(state)) {
        min = state.lastIntValue;
        if (state.eat(0x2C /* , */) && this.regexp_eatDecimalDigits(state)) {
          max = state.lastIntValue;
        }
        if (state.eat(0x7D /* } */)) {
          // SyntaxError in https://www.ecma-international.org/ecma-262/8.0/#sec-term
          if (max !== -1 && max < min && !noError) {
            state.raise("numbers out of order in {} quantifier");
          }
          return true
        }
      }
      if (state.switchU && !noError) {
        state.raise("Incomplete quantifier");
      }
      state.pos = start;
    }
    return false
  };

  // https://www.ecma-international.org/ecma-262/8.0/#prod-Atom
  pp$1.regexp_eatAtom = function(state) {
    return (
      this.regexp_eatPatternCharacters(state) ||
      state.eat(0x2E /* . */) ||
      this.regexp_eatReverseSolidusAtomEscape(state) ||
      this.regexp_eatCharacterClass(state) ||
      this.regexp_eatUncapturingGroup(state) ||
      this.regexp_eatCapturingGroup(state)
    )
  };
  pp$1.regexp_eatReverseSolidusAtomEscape = function(state) {
    var start = state.pos;
    if (state.eat(0x5C /* \ */)) {
      if (this.regexp_eatAtomEscape(state)) {
        return true
      }
      state.pos = start;
    }
    return false
  };
  pp$1.regexp_eatUncapturingGroup = function(state) {
    var start = state.pos;
    if (state.eat(0x28 /* ( */)) {
      if (state.eat(0x3F /* ? */)) {
        if (this.options.ecmaVersion >= 16) {
          var addModifiers = this.regexp_eatModifiers(state);
          var hasHyphen = state.eat(0x2D /* - */);
          if (addModifiers || hasHyphen) {
            for (var i = 0; i < addModifiers.length; i++) {
              var modifier = addModifiers.charAt(i);
              if (addModifiers.indexOf(modifier, i + 1) > -1) {
                state.raise("Duplicate regular expression modifiers");
              }
            }
            if (hasHyphen) {
              var removeModifiers = this.regexp_eatModifiers(state);
              if (!addModifiers && !removeModifiers && state.current() === 0x3A /* : */) {
                state.raise("Invalid regular expression modifiers");
              }
              for (var i$1 = 0; i$1 < removeModifiers.length; i$1++) {
                var modifier$1 = removeModifiers.charAt(i$1);
                if (
                  removeModifiers.indexOf(modifier$1, i$1 + 1) > -1 ||
                  addModifiers.indexOf(modifier$1) > -1
                ) {
                  state.raise("Duplicate regular expression modifiers");
                }
              }
            }
          }
        }
        if (state.eat(0x3A /* : */)) {
          this.regexp_disjunction(state);
          if (state.eat(0x29 /* ) */)) {
            return true
          }
          state.raise("Unterminated group");
        }
      }
      state.pos = start;
    }
    return false
  };
  pp$1.regexp_eatCapturingGroup = function(state) {
    if (state.eat(0x28 /* ( */)) {
      if (this.options.ecmaVersion >= 9) {
        this.regexp_groupSpecifier(state);
      } else if (state.current() === 0x3F /* ? */) {
        state.raise("Invalid group");
      }
      this.regexp_disjunction(state);
      if (state.eat(0x29 /* ) */)) {
        state.numCapturingParens += 1;
        return true
      }
      state.raise("Unterminated group");
    }
    return false
  };
  // RegularExpressionModifiers ::
  //   [empty]
  //   RegularExpressionModifiers RegularExpressionModifier
  pp$1.regexp_eatModifiers = function(state) {
    var modifiers = "";
    var ch = 0;
    while ((ch = state.current()) !== -1 && isRegularExpressionModifier(ch)) {
      modifiers += codePointToString(ch);
      state.advance();
    }
    return modifiers
  };
  // RegularExpressionModifier :: one of
  //   `i` `m` `s`
  function isRegularExpressionModifier(ch) {
    return ch === 0x69 /* i */ || ch === 0x6d /* m */ || ch === 0x73 /* s */
  }

  // https://www.ecma-international.org/ecma-262/8.0/#prod-annexB-ExtendedAtom
  pp$1.regexp_eatExtendedAtom = function(state) {
    return (
      state.eat(0x2E /* . */) ||
      this.regexp_eatReverseSolidusAtomEscape(state) ||
      this.regexp_eatCharacterClass(state) ||
      this.regexp_eatUncapturingGroup(state) ||
      this.regexp_eatCapturingGroup(state) ||
      this.regexp_eatInvalidBracedQuantifier(state) ||
      this.regexp_eatExtendedPatternCharacter(state)
    )
  };

  // https://www.ecma-international.org/ecma-262/8.0/#prod-annexB-InvalidBracedQuantifier
  pp$1.regexp_eatInvalidBracedQuantifier = function(state) {
    if (this.regexp_eatBracedQuantifier(state, true)) {
      state.raise("Nothing to repeat");
    }
    return false
  };

  // https://www.ecma-international.org/ecma-262/8.0/#prod-SyntaxCharacter
  pp$1.regexp_eatSyntaxCharacter = function(state) {
    var ch = state.current();
    if (isSyntaxCharacter(ch)) {
      state.lastIntValue = ch;
      state.advance();
      return true
    }
    return false
  };
  function isSyntaxCharacter(ch) {
    return (
      ch === 0x24 /* $ */ ||
      ch >= 0x28 /* ( */ && ch <= 0x2B /* + */ ||
      ch === 0x2E /* . */ ||
      ch === 0x3F /* ? */ ||
      ch >= 0x5B /* [ */ && ch <= 0x5E /* ^ */ ||
      ch >= 0x7B /* { */ && ch <= 0x7D /* } */
    )
  }

  // https://www.ecma-international.org/ecma-262/8.0/#prod-PatternCharacter
  // But eat eager.
  pp$1.regexp_eatPatternCharacters = function(state) {
    var start = state.pos;
    var ch = 0;
    while ((ch = state.current()) !== -1 && !isSyntaxCharacter(ch)) {
      state.advance();
    }
    return state.pos !== start
  };

  // https://www.ecma-international.org/ecma-262/8.0/#prod-annexB-ExtendedPatternCharacter
  pp$1.regexp_eatExtendedPatternCharacter = function(state) {
    var ch = state.current();
    if (
      ch !== -1 &&
      ch !== 0x24 /* $ */ &&
      !(ch >= 0x28 /* ( */ && ch <= 0x2B /* + */) &&
      ch !== 0x2E /* . */ &&
      ch !== 0x3F /* ? */ &&
      ch !== 0x5B /* [ */ &&
      ch !== 0x5E /* ^ */ &&
      ch !== 0x7C /* | */
    ) {
      state.advance();
      return true
    }
    return false
  };

  // GroupSpecifier ::
  //   [empty]
  //   `?` GroupName
  pp$1.regexp_groupSpecifier = function(state) {
    if (state.eat(0x3F /* ? */)) {
      if (!this.regexp_eatGroupName(state)) { state.raise("Invalid group"); }
      var trackDisjunction = this.options.ecmaVersion >= 16;
      var known = state.groupNames[state.lastStringValue];
      if (known) {
        if (trackDisjunction) {
          for (var i = 0, list = known; i < list.length; i += 1) {
            var altID = list[i];

            if (!altID.separatedFrom(state.branchID))
              { state.raise("Duplicate capture group name"); }
          }
        } else {
          state.raise("Duplicate capture group name");
        }
      }
      if (trackDisjunction) {
        (known || (state.groupNames[state.lastStringValue] = [])).push(state.branchID);
      } else {
        state.groupNames[state.lastStringValue] = true;
      }
    }
  };

  // GroupName ::
  //   `<` RegExpIdentifierName `>`
  // Note: this updates `state.lastStringValue` property with the eaten name.
  pp$1.regexp_eatGroupName = function(state) {
    state.lastStringValue = "";
    if (state.eat(0x3C /* < */)) {
      if (this.regexp_eatRegExpIdentifierName(state) && state.eat(0x3E /* > */)) {
        return true
      }
      state.raise("Invalid capture group name");
    }
    return false
  };

  // RegExpIdentifierName ::
  //   RegExpIdentifierStart
  //   RegExpIdentifierName RegExpIdentifierPart
  // Note: this updates `state.lastStringValue` property with the eaten name.
  pp$1.regexp_eatRegExpIdentifierName = function(state) {
    state.lastStringValue = "";
    if (this.regexp_eatRegExpIdentifierStart(state)) {
      state.lastStringValue += codePointToString(state.lastIntValue);
      while (this.regexp_eatRegExpIdentifierPart(state)) {
        state.lastStringValue += codePointToString(state.lastIntValue);
      }
      return true
    }
    return false
  };

  // RegExpIdentifierStart ::
  //   UnicodeIDStart
  //   `$`
  //   `_`
  //   `\` RegExpUnicodeEscapeSequence[+U]
  pp$1.regexp_eatRegExpIdentifierStart = function(state) {
    var start = state.pos;
    var forceU = this.options.ecmaVersion >= 11;
    var ch = state.current(forceU);
    state.advance(forceU);

    if (ch === 0x5C /* \ */ && this.regexp_eatRegExpUnicodeEscapeSequence(state, forceU)) {
      ch = state.lastIntValue;
    }
    if (isRegExpIdentifierStart(ch)) {
      state.lastIntValue = ch;
      return true
    }

    state.pos = start;
    return false
  };
  function isRegExpIdentifierStart(ch) {
    return isIdentifierStart(ch, true) || ch === 0x24 /* $ */ || ch === 0x5F /* _ */
  }

  // RegExpIdentifierPart ::
  //   UnicodeIDContinue
  //   `$`
  //   `_`
  //   `\` RegExpUnicodeEscapeSequence[+U]
  //   <ZWNJ>
  //   <ZWJ>
  pp$1.regexp_eatRegExpIdentifierPart = function(state) {
    var start = state.pos;
    var forceU = this.options.ecmaVersion >= 11;
    var ch = state.current(forceU);
    state.advance(forceU);

    if (ch === 0x5C /* \ */ && this.regexp_eatRegExpUnicodeEscapeSequence(state, forceU)) {
      ch = state.lastIntValue;
    }
    if (isRegExpIdentifierPart(ch)) {
      state.lastIntValue = ch;
      return true
    }

    state.pos = start;
    return false
  };
  function isRegExpIdentifierPart(ch) {
    return isIdentifierChar(ch, true) || ch === 0x24 /* $ */ || ch === 0x5F /* _ */ || ch === 0x200C /* <ZWNJ> */ || ch === 0x200D /* <ZWJ> */
  }

  // https://www.ecma-international.org/ecma-262/8.0/#prod-annexB-AtomEscape
  pp$1.regexp_eatAtomEscape = function(state) {
    if (
      this.regexp_eatBackReference(state) ||
      this.regexp_eatCharacterClassEscape(state) ||
      this.regexp_eatCharacterEscape(state) ||
      (state.switchN && this.regexp_eatKGroupName(state))
    ) {
      return true
    }
    if (state.switchU) {
      // Make the same message as V8.
      if (state.current() === 0x63 /* c */) {
        state.raise("Invalid unicode escape");
      }
      state.raise("Invalid escape");
    }
    return false
  };
  pp$1.regexp_eatBackReference = function(state) {
    var start = state.pos;
    if (this.regexp_eatDecimalEscape(state)) {
      var n = state.lastIntValue;
      if (state.switchU) {
        // For SyntaxError in https://www.ecma-international.org/ecma-262/8.0/#sec-atomescape
        if (n > state.maxBackReference) {
          state.maxBackReference = n;
        }
        return true
      }
      if (n <= state.numCapturingParens) {
        return true
      }
      state.pos = start;
    }
    return false
  };
  pp$1.regexp_eatKGroupName = function(state) {
    if (state.eat(0x6B /* k */)) {
      if (this.regexp_eatGroupName(state)) {
        state.backReferenceNames.push(state.lastStringValue);
        return true
      }
      state.raise("Invalid named reference");
    }
    return false
  };

  // https://www.ecma-international.org/ecma-262/8.0/#prod-annexB-CharacterEscape
  pp$1.regexp_eatCharacterEscape = function(state) {
    return (
      this.regexp_eatControlEscape(state) ||
      this.regexp_eatCControlLetter(state) ||
      this.regexp_eatZero(state) ||
      this.regexp_eatHexEscapeSequence(state) ||
      this.regexp_eatRegExpUnicodeEscapeSequence(state, false) ||
      (!state.switchU && this.regexp_eatLegacyOctalEscapeSequence(state)) ||
      this.regexp_eatIdentityEscape(state)
    )
  };
  pp$1.regexp_eatCControlLetter = function(state) {
    var start = state.pos;
    if (state.eat(0x63 /* c */)) {
      if (this.regexp_eatControlLetter(state)) {
        return true
      }
      state.pos = start;
    }
    return false
  };
  pp$1.regexp_eatZero = function(state) {
    if (state.current() === 0x30 /* 0 */ && !isDecimalDigit(state.lookahead())) {
      state.lastIntValue = 0;
      state.advance();
      return true
    }
    return false
  };

  // https://www.ecma-international.org/ecma-262/8.0/#prod-ControlEscape
  pp$1.regexp_eatControlEscape = function(state) {
    var ch = state.current();
    if (ch === 0x74 /* t */) {
      state.lastIntValue = 0x09; /* \t */
      state.advance();
      return true
    }
    if (ch === 0x6E /* n */) {
      state.lastIntValue = 0x0A; /* \n */
      state.advance();
      return true
    }
    if (ch === 0x76 /* v */) {
      state.lastIntValue = 0x0B; /* \v */
      state.advance();
      return true
    }
    if (ch === 0x66 /* f */) {
      state.lastIntValue = 0x0C; /* \f */
      state.advance();
      return true
    }
    if (ch === 0x72 /* r */) {
      state.lastIntValue = 0x0D; /* \r */
      state.advance();
      return true
    }
    return false
  };

  // https://www.ecma-international.org/ecma-262/8.0/#prod-ControlLetter
  pp$1.regexp_eatControlLetter = function(state) {
    var ch = state.current();
    if (isControlLetter(ch)) {
      state.lastIntValue = ch % 0x20;
      state.advance();
      return true
    }
    return false
  };
  function isControlLetter(ch) {
    return (
      (ch >= 0x41 /* A */ && ch <= 0x5A /* Z */) ||
      (ch >= 0x61 /* a */ && ch <= 0x7A /* z */)
    )
  }

  // https://www.ecma-international.org/ecma-262/8.0/#prod-RegExpUnicodeEscapeSequence
  pp$1.regexp_eatRegExpUnicodeEscapeSequence = function(state, forceU) {
    if ( forceU === void 0 ) forceU = false;

    var start = state.pos;
    var switchU = forceU || state.switchU;

    if (state.eat(0x75 /* u */)) {
      if (this.regexp_eatFixedHexDigits(state, 4)) {
        var lead = state.lastIntValue;
        if (switchU && lead >= 0xD800 && lead <= 0xDBFF) {
          var leadSurrogateEnd = state.pos;
          if (state.eat(0x5C /* \ */) && state.eat(0x75 /* u */) && this.regexp_eatFixedHexDigits(state, 4)) {
            var trail = state.lastIntValue;
            if (trail >= 0xDC00 && trail <= 0xDFFF) {
              state.lastIntValue = (lead - 0xD800) * 0x400 + (trail - 0xDC00) + 0x10000;
              return true
            }
          }
          state.pos = leadSurrogateEnd;
          state.lastIntValue = lead;
        }
        return true
      }
      if (
        switchU &&
        state.eat(0x7B /* { */) &&
        this.regexp_eatHexDigits(state) &&
        state.eat(0x7D /* } */) &&
        isValidUnicode(state.lastIntValue)
      ) {
        return true
      }
      if (switchU) {
        state.raise("Invalid unicode escape");
      }
      state.pos = start;
    }

    return false
  };
  function isValidUnicode(ch) {
    return ch >= 0 && ch <= 0x10FFFF
  }

  // https://www.ecma-international.org/ecma-262/8.0/#prod-annexB-IdentityEscape
  pp$1.regexp_eatIdentityEscape = function(state) {
    if (state.switchU) {
      if (this.regexp_eatSyntaxCharacter(state)) {
        return true
      }
      if (state.eat(0x2F /* / */)) {
        state.lastIntValue = 0x2F; /* / */
        return true
      }
      return false
    }

    var ch = state.current();
    if (ch !== 0x63 /* c */ && (!state.switchN || ch !== 0x6B /* k */)) {
      state.lastIntValue = ch;
      state.advance();
      return true
    }

    return false
  };

  // https://www.ecma-international.org/ecma-262/8.0/#prod-DecimalEscape
  pp$1.regexp_eatDecimalEscape = function(state) {
    state.lastIntValue = 0;
    var ch = state.current();
    if (ch >= 0x31 /* 1 */ && ch <= 0x39 /* 9 */) {
      do {
        state.lastIntValue = 10 * state.lastIntValue + (ch - 0x30 /* 0 */);
        state.advance();
      } while ((ch = state.current()) >= 0x30 /* 0 */ && ch <= 0x39 /* 9 */)
      return true
    }
    return false
  };

  // Return values used by character set parsing methods, needed to
  // forbid negation of sets that can match strings.
  var CharSetNone = 0; // Nothing parsed
  var CharSetOk = 1; // Construct parsed, cannot contain strings
  var CharSetString = 2; // Construct parsed, can contain strings

  // https://www.ecma-international.org/ecma-262/8.0/#prod-CharacterClassEscape
  pp$1.regexp_eatCharacterClassEscape = function(state) {
    var ch = state.current();

    if (isCharacterClassEscape(ch)) {
      state.lastIntValue = -1;
      state.advance();
      return CharSetOk
    }

    var negate = false;
    if (
      state.switchU &&
      this.options.ecmaVersion >= 9 &&
      ((negate = ch === 0x50 /* P */) || ch === 0x70 /* p */)
    ) {
      state.lastIntValue = -1;
      state.advance();
      var result;
      if (
        state.eat(0x7B /* { */) &&
        (result = this.regexp_eatUnicodePropertyValueExpression(state)) &&
        state.eat(0x7D /* } */)
      ) {
        if (negate && result === CharSetString) { state.raise("Invalid property name"); }
        return result
      }
      state.raise("Invalid property name");
    }

    return CharSetNone
  };

  function isCharacterClassEscape(ch) {
    return (
      ch === 0x64 /* d */ ||
      ch === 0x44 /* D */ ||
      ch === 0x73 /* s */ ||
      ch === 0x53 /* S */ ||
      ch === 0x77 /* w */ ||
      ch === 0x57 /* W */
    )
  }

  // UnicodePropertyValueExpression ::
  //   UnicodePropertyName `=` UnicodePropertyValue
  //   LoneUnicodePropertyNameOrValue
  pp$1.regexp_eatUnicodePropertyValueExpression = function(state) {
    var start = state.pos;

    // UnicodePropertyName `=` UnicodePropertyValue
    if (this.regexp_eatUnicodePropertyName(state) && state.eat(0x3D /* = */)) {
      var name = state.lastStringValue;
      if (this.regexp_eatUnicodePropertyValue(state)) {
        var value = state.lastStringValue;
        this.regexp_validateUnicodePropertyNameAndValue(state, name, value);
        return CharSetOk
      }
    }
    state.pos = start;

    // LoneUnicodePropertyNameOrValue
    if (this.regexp_eatLoneUnicodePropertyNameOrValue(state)) {
      var nameOrValue = state.lastStringValue;
      return this.regexp_validateUnicodePropertyNameOrValue(state, nameOrValue)
    }
    return CharSetNone
  };

  pp$1.regexp_validateUnicodePropertyNameAndValue = function(state, name, value) {
    if (!hasOwn(state.unicodeProperties.nonBinary, name))
      { state.raise("Invalid property name"); }
    if (!state.unicodeProperties.nonBinary[name].test(value))
      { state.raise("Invalid property value"); }
  };

  pp$1.regexp_validateUnicodePropertyNameOrValue = function(state, nameOrValue) {
    if (state.unicodeProperties.binary.test(nameOrValue)) { return CharSetOk }
    if (state.switchV && state.unicodeProperties.binaryOfStrings.test(nameOrValue)) { return CharSetString }
    state.raise("Invalid property name");
  };

  // UnicodePropertyName ::
  //   UnicodePropertyNameCharacters
  pp$1.regexp_eatUnicodePropertyName = function(state) {
    var ch = 0;
    state.lastStringValue = "";
    while (isUnicodePropertyNameCharacter(ch = state.current())) {
      state.lastStringValue += codePointToString(ch);
      state.advance();
    }
    return state.lastStringValue !== ""
  };

  function isUnicodePropertyNameCharacter(ch) {
    return isControlLetter(ch) || ch === 0x5F /* _ */
  }

  // UnicodePropertyValue ::
  //   UnicodePropertyValueCharacters
  pp$1.regexp_eatUnicodePropertyValue = function(state) {
    var ch = 0;
    state.lastStringValue = "";
    while (isUnicodePropertyValueCharacter(ch = state.current())) {
      state.lastStringValue += codePointToString(ch);
      state.advance();
    }
    return state.lastStringValue !== ""
  };
  function isUnicodePropertyValueCharacter(ch) {
    return isUnicodePropertyNameCharacter(ch) || isDecimalDigit(ch)
  }

  // LoneUnicodePropertyNameOrValue ::
  //   UnicodePropertyValueCharacters
  pp$1.regexp_eatLoneUnicodePropertyNameOrValue = function(state) {
    return this.regexp_eatUnicodePropertyValue(state)
  };

  // https://www.ecma-international.org/ecma-262/8.0/#prod-CharacterClass
  pp$1.regexp_eatCharacterClass = function(state) {
    if (state.eat(0x5B /* [ */)) {
      var negate = state.eat(0x5E /* ^ */);
      var result = this.regexp_classContents(state);
      if (!state.eat(0x5D /* ] */))
        { state.raise("Unterminated character class"); }
      if (negate && result === CharSetString)
        { state.raise("Negated character class may contain strings"); }
      return true
    }
    return false
  };

  // https://tc39.es/ecma262/#prod-ClassContents
  // https://www.ecma-international.org/ecma-262/8.0/#prod-ClassRanges
  pp$1.regexp_classContents = function(state) {
    if (state.current() === 0x5D /* ] */) { return CharSetOk }
    if (state.switchV) { return this.regexp_classSetExpression(state) }
    this.regexp_nonEmptyClassRanges(state);
    return CharSetOk
  };

  // https://www.ecma-international.org/ecma-262/8.0/#prod-NonemptyClassRanges
  // https://www.ecma-international.org/ecma-262/8.0/#prod-NonemptyClassRangesNoDash
  pp$1.regexp_nonEmptyClassRanges = function(state) {
    while (this.regexp_eatClassAtom(state)) {
      var left = state.lastIntValue;
      if (state.eat(0x2D /* - */) && this.regexp_eatClassAtom(state)) {
        var right = state.lastIntValue;
        if (state.switchU && (left === -1 || right === -1)) {
          state.raise("Invalid character class");
        }
        if (left !== -1 && right !== -1 && left > right) {
          state.raise("Range out of order in character class");
        }
      }
    }
  };

  // https://www.ecma-international.org/ecma-262/8.0/#prod-ClassAtom
  // https://www.ecma-international.org/ecma-262/8.0/#prod-ClassAtomNoDash
  pp$1.regexp_eatClassAtom = function(state) {
    var start = state.pos;

    if (state.eat(0x5C /* \ */)) {
      if (this.regexp_eatClassEscape(state)) {
        return true
      }
      if (state.switchU) {
        // Make the same message as V8.
        var ch$1 = state.current();
        if (ch$1 === 0x63 /* c */ || isOctalDigit(ch$1)) {
          state.raise("Invalid class escape");
        }
        state.raise("Invalid escape");
      }
      state.pos = start;
    }

    var ch = state.current();
    if (ch !== 0x5D /* ] */) {
      state.lastIntValue = ch;
      state.advance();
      return true
    }

    return false
  };

  // https://www.ecma-international.org/ecma-262/8.0/#prod-annexB-ClassEscape
  pp$1.regexp_eatClassEscape = function(state) {
    var start = state.pos;

    if (state.eat(0x62 /* b */)) {
      state.lastIntValue = 0x08; /* <BS> */
      return true
    }

    if (state.switchU && state.eat(0x2D /* - */)) {
      state.lastIntValue = 0x2D; /* - */
      return true
    }

    if (!state.switchU && state.eat(0x63 /* c */)) {
      if (this.regexp_eatClassControlLetter(state)) {
        return true
      }
      state.pos = start;
    }

    return (
      this.regexp_eatCharacterClassEscape(state) ||
      this.regexp_eatCharacterEscape(state)
    )
  };

  // https://tc39.es/ecma262/#prod-ClassSetExpression
  // https://tc39.es/ecma262/#prod-ClassUnion
  // https://tc39.es/ecma262/#prod-ClassIntersection
  // https://tc39.es/ecma262/#prod-ClassSubtraction
  pp$1.regexp_classSetExpression = function(state) {
    var result = CharSetOk, subResult;
    if (this.regexp_eatClassSetRange(state)) ; else if (subResult = this.regexp_eatClassSetOperand(state)) {
      if (subResult === CharSetString) { result = CharSetString; }
      // https://tc39.es/ecma262/#prod-ClassIntersection
      var start = state.pos;
      while (state.eatChars([0x26, 0x26] /* && */)) {
        if (
          state.current() !== 0x26 /* & */ &&
          (subResult = this.regexp_eatClassSetOperand(state))
        ) {
          if (subResult !== CharSetString) { result = CharSetOk; }
          continue
        }
        state.raise("Invalid character in character class");
      }
      if (start !== state.pos) { return result }
      // https://tc39.es/ecma262/#prod-ClassSubtraction
      while (state.eatChars([0x2D, 0x2D] /* -- */)) {
        if (this.regexp_eatClassSetOperand(state)) { continue }
        state.raise("Invalid character in character class");
      }
      if (start !== state.pos) { return result }
    } else {
      state.raise("Invalid character in character class");
    }
    // https://tc39.es/ecma262/#prod-ClassUnion
    for (;;) {
      if (this.regexp_eatClassSetRange(state)) { continue }
      subResult = this.regexp_eatClassSetOperand(state);
      if (!subResult) { return result }
      if (subResult === CharSetString) { result = CharSetString; }
    }
  };

  // https://tc39.es/ecma262/#prod-ClassSetRange
  pp$1.regexp_eatClassSetRange = function(state) {
    var start = state.pos;
    if (this.regexp_eatClassSetCharacter(state)) {
      var left = state.lastIntValue;
      if (state.eat(0x2D /* - */) && this.regexp_eatClassSetCharacter(state)) {
        var right = state.lastIntValue;
        if (left !== -1 && right !== -1 && left > right) {
          state.raise("Range out of order in character class");
        }
        return true
      }
      state.pos = start;
    }
    return false
  };

  // https://tc39.es/ecma262/#prod-ClassSetOperand
  pp$1.regexp_eatClassSetOperand = function(state) {
    if (this.regexp_eatClassSetCharacter(state)) { return CharSetOk }
    return this.regexp_eatClassStringDisjunction(state) || this.regexp_eatNestedClass(state)
  };

  // https://tc39.es/ecma262/#prod-NestedClass
  pp$1.regexp_eatNestedClass = function(state) {
    var start = state.pos;
    if (state.eat(0x5B /* [ */)) {
      var negate = state.eat(0x5E /* ^ */);
      var result = this.regexp_classContents(state);
      if (state.eat(0x5D /* ] */)) {
        if (negate && result === CharSetString) {
          state.raise("Negated character class may contain strings");
        }
        return result
      }
      state.pos = start;
    }
    if (state.eat(0x5C /* \ */)) {
      var result$1 = this.regexp_eatCharacterClassEscape(state);
      if (result$1) {
        return result$1
      }
      state.pos = start;
    }
    return null
  };

  // https://tc39.es/ecma262/#prod-ClassStringDisjunction
  pp$1.regexp_eatClassStringDisjunction = function(state) {
    var start = state.pos;
    if (state.eatChars([0x5C, 0x71] /* \q */)) {
      if (state.eat(0x7B /* { */)) {
        var result = this.regexp_classStringDisjunctionContents(state);
        if (state.eat(0x7D /* } */)) {
          return result
        }
      } else {
        // Make the same message as V8.
        state.raise("Invalid escape");
      }
      state.pos = start;
    }
    return null
  };

  // https://tc39.es/ecma262/#prod-ClassStringDisjunctionContents
  pp$1.regexp_classStringDisjunctionContents = function(state) {
    var result = this.regexp_classString(state);
    while (state.eat(0x7C /* | */)) {
      if (this.regexp_classString(state) === CharSetString) { result = CharSetString; }
    }
    return result
  };

  // https://tc39.es/ecma262/#prod-ClassString
  // https://tc39.es/ecma262/#prod-NonEmptyClassString
  pp$1.regexp_classString = function(state) {
    var count = 0;
    while (this.regexp_eatClassSetCharacter(state)) { count++; }
    return count === 1 ? CharSetOk : CharSetString
  };

  // https://tc39.es/ecma262/#prod-ClassSetCharacter
  pp$1.regexp_eatClassSetCharacter = function(state) {
    var start = state.pos;
    if (state.eat(0x5C /* \ */)) {
      if (
        this.regexp_eatCharacterEscape(state) ||
        this.regexp_eatClassSetReservedPunctuator(state)
      ) {
        return true
      }
      if (state.eat(0x62 /* b */)) {
        state.lastIntValue = 0x08; /* <BS> */
        return true
      }
      state.pos = start;
      return false
    }
    var ch = state.current();
    if (ch < 0 || ch === state.lookahead() && isClassSetReservedDoublePunctuatorCharacter(ch)) { return false }
    if (isClassSetSyntaxCharacter(ch)) { return false }
    state.advance();
    state.lastIntValue = ch;
    return true
  };

  // https://tc39.es/ecma262/#prod-ClassSetReservedDoublePunctuator
  function isClassSetReservedDoublePunctuatorCharacter(ch) {
    return (
      ch === 0x21 /* ! */ ||
      ch >= 0x23 /* # */ && ch <= 0x26 /* & */ ||
      ch >= 0x2A /* * */ && ch <= 0x2C /* , */ ||
      ch === 0x2E /* . */ ||
      ch >= 0x3A /* : */ && ch <= 0x40 /* @ */ ||
      ch === 0x5E /* ^ */ ||
      ch === 0x60 /* ` */ ||
      ch === 0x7E /* ~ */
    )
  }

  // https://tc39.es/ecma262/#prod-ClassSetSyntaxCharacter
  function isClassSetSyntaxCharacter(ch) {
    return (
      ch === 0x28 /* ( */ ||
      ch === 0x29 /* ) */ ||
      ch === 0x2D /* - */ ||
      ch === 0x2F /* / */ ||
      ch >= 0x5B /* [ */ && ch <= 0x5D /* ] */ ||
      ch >= 0x7B /* { */ && ch <= 0x7D /* } */
    )
  }

  // https://tc39.es/ecma262/#prod-ClassSetReservedPunctuator
  pp$1.regexp_eatClassSetReservedPunctuator = function(state) {
    var ch = state.current();
    if (isClassSetReservedPunctuator(ch)) {
      state.lastIntValue = ch;
      state.advance();
      return true
    }
    return false
  };

  // https://tc39.es/ecma262/#prod-ClassSetReservedPunctuator
  function isClassSetReservedPunctuator(ch) {
    return (
      ch === 0x21 /* ! */ ||
      ch === 0x23 /* # */ ||
      ch === 0x25 /* % */ ||
      ch === 0x26 /* & */ ||
      ch === 0x2C /* , */ ||
      ch === 0x2D /* - */ ||
      ch >= 0x3A /* : */ && ch <= 0x3E /* > */ ||
      ch === 0x40 /* @ */ ||
      ch === 0x60 /* ` */ ||
      ch === 0x7E /* ~ */
    )
  }

  // https://www.ecma-international.org/ecma-262/8.0/#prod-annexB-ClassControlLetter
  pp$1.regexp_eatClassControlLetter = function(state) {
    var ch = state.current();
    if (isDecimalDigit(ch) || ch === 0x5F /* _ */) {
      state.lastIntValue = ch % 0x20;
      state.advance();
      return true
    }
    return false
  };

  // https://www.ecma-international.org/ecma-262/8.0/#prod-HexEscapeSequence
  pp$1.regexp_eatHexEscapeSequence = function(state) {
    var start = state.pos;
    if (state.eat(0x78 /* x */)) {
      if (this.regexp_eatFixedHexDigits(state, 2)) {
        return true
      }
      if (state.switchU) {
        state.raise("Invalid escape");
      }
      state.pos = start;
    }
    return false
  };

  // https://www.ecma-international.org/ecma-262/8.0/#prod-DecimalDigits
  pp$1.regexp_eatDecimalDigits = function(state) {
    var start = state.pos;
    var ch = 0;
    state.lastIntValue = 0;
    while (isDecimalDigit(ch = state.current())) {
      state.lastIntValue = 10 * state.lastIntValue + (ch - 0x30 /* 0 */);
      state.advance();
    }
    return state.pos !== start
  };
  function isDecimalDigit(ch) {
    return ch >= 0x30 /* 0 */ && ch <= 0x39 /* 9 */
  }

  // https://www.ecma-international.org/ecma-262/8.0/#prod-HexDigits
  pp$1.regexp_eatHexDigits = function(state) {
    var start = state.pos;
    var ch = 0;
    state.lastIntValue = 0;
    while (isHexDigit(ch = state.current())) {
      state.lastIntValue = 16 * state.lastIntValue + hexToInt(ch);
      state.advance();
    }
    return state.pos !== start
  };
  function isHexDigit(ch) {
    return (
      (ch >= 0x30 /* 0 */ && ch <= 0x39 /* 9 */) ||
      (ch >= 0x41 /* A */ && ch <= 0x46 /* F */) ||
      (ch >= 0x61 /* a */ && ch <= 0x66 /* f */)
    )
  }
  function hexToInt(ch) {
    if (ch >= 0x41 /* A */ && ch <= 0x46 /* F */) {
      return 10 + (ch - 0x41 /* A */)
    }
    if (ch >= 0x61 /* a */ && ch <= 0x66 /* f */) {
      return 10 + (ch - 0x61 /* a */)
    }
    return ch - 0x30 /* 0 */
  }

  // https://www.ecma-international.org/ecma-262/8.0/#prod-annexB-LegacyOctalEscapeSequence
  // Allows only 0-377(octal) i.e. 0-255(decimal).
  pp$1.regexp_eatLegacyOctalEscapeSequence = function(state) {
    if (this.regexp_eatOctalDigit(state)) {
      var n1 = state.lastIntValue;
      if (this.regexp_eatOctalDigit(state)) {
        var n2 = state.lastIntValue;
        if (n1 <= 3 && this.regexp_eatOctalDigit(state)) {
          state.lastIntValue = n1 * 64 + n2 * 8 + state.lastIntValue;
        } else {
          state.lastIntValue = n1 * 8 + n2;
        }
      } else {
        state.lastIntValue = n1;
      }
      return true
    }
    return false
  };

  // https://www.ecma-international.org/ecma-262/8.0/#prod-OctalDigit
  pp$1.regexp_eatOctalDigit = function(state) {
    var ch = state.current();
    if (isOctalDigit(ch)) {
      state.lastIntValue = ch - 0x30; /* 0 */
      state.advance();
      return true
    }
    state.lastIntValue = 0;
    return false
  };
  function isOctalDigit(ch) {
    return ch >= 0x30 /* 0 */ && ch <= 0x37 /* 7 */
  }

  // https://www.ecma-international.org/ecma-262/8.0/#prod-Hex4Digits
  // https://www.ecma-international.org/ecma-262/8.0/#prod-HexDigit
  // And HexDigit HexDigit in https://www.ecma-international.org/ecma-262/8.0/#prod-HexEscapeSequence
  pp$1.regexp_eatFixedHexDigits = function(state, length) {
    var start = state.pos;
    state.lastIntValue = 0;
    for (var i = 0; i < length; ++i) {
      var ch = state.current();
      if (!isHexDigit(ch)) {
        state.pos = start;
        return false
      }
      state.lastIntValue = 16 * state.lastIntValue + hexToInt(ch);
      state.advance();
    }
    return true
  };

  // Object type used to represent tokens. Note that normally, tokens
  // simply exist as properties on the parser object. This is only
  // used for the onToken callback and the external tokenizer.

  var Token = function Token(p) {
    this.type = p.type;
    this.value = p.value;
    this.start = p.start;
    this.end = p.end;
    if (p.options.locations)
      { this.loc = new SourceLocation(p, p.startLoc, p.endLoc); }
    if (p.options.ranges)
      { this.range = [p.start, p.end]; }
  };

  // ## Tokenizer

  var pp = Parser.prototype;

  // Move to the next token

  pp.next = function(ignoreEscapeSequenceInKeyword) {
    if (!ignoreEscapeSequenceInKeyword && this.type.keyword && this.containsEsc)
      { this.raiseRecoverable(this.start, "Escape sequence in keyword " + this.type.keyword); }
    if (this.options.onToken)
      { this.options.onToken(new Token(this)); }

    this.lastTokEnd = this.end;
    this.lastTokStart = this.start;
    this.lastTokEndLoc = this.endLoc;
    this.lastTokStartLoc = this.startLoc;
    this.nextToken();
  };

  pp.getToken = function() {
    this.next();
    return new Token(this)
  };

  // If we're in an ES6 environment, make parsers iterable
  if (typeof Symbol !== "undefined")
    { pp[Symbol.iterator] = function() {
      var this$1$1 = this;

      return {
        next: function () {
          var token = this$1$1.getToken();
          return {
            done: token.type === types$1.eof,
            value: token
          }
        }
      }
    }; }

  // Toggle strict mode. Re-reads the next number or string to please
  // pedantic tests (`"use strict"; 010;` should fail).

  // Read a single token, updating the parser object's token-related
  // properties.

  pp.nextToken = function() {
    var curContext = this.curContext();
    if (!curContext || !curContext.preserveSpace) { this.skipSpace(); }

    this.start = this.pos;
    if (this.options.locations) { this.startLoc = this.curPosition(); }
    if (this.pos >= this.input.length) { return this.finishToken(types$1.eof) }

    if (curContext.override) { return curContext.override(this) }
    else { this.readToken(this.fullCharCodeAtPos()); }
  };

  pp.readToken = function(code) {
    // Identifier or keyword. '\uXXXX' sequences are allowed in
    // identifiers, so '\' also dispatches to that.
    if (isIdentifierStart(code, this.options.ecmaVersion >= 6) || code === 92 /* '\' */)
      { return this.readWord() }

    return this.getTokenFromCode(code)
  };

  pp.fullCharCodeAtPos = function() {
    var code = this.input.charCodeAt(this.pos);
    if (code <= 0xd7ff || code >= 0xdc00) { return code }
    var next = this.input.charCodeAt(this.pos + 1);
    return next <= 0xdbff || next >= 0xe000 ? code : (code << 10) + next - 0x35fdc00
  };

  pp.skipBlockComment = function() {
    var startLoc = this.options.onComment && this.curPosition();
    var start = this.pos, end = this.input.indexOf("*/", this.pos += 2);
    if (end === -1) { this.raise(this.pos - 2, "Unterminated comment"); }
    this.pos = end + 2;
    if (this.options.locations) {
      for (var nextBreak = (void 0), pos = start; (nextBreak = nextLineBreak(this.input, pos, this.pos)) > -1;) {
        ++this.curLine;
        pos = this.lineStart = nextBreak;
      }
    }
    if (this.options.onComment)
      { this.options.onComment(true, this.input.slice(start + 2, end), start, this.pos,
                             startLoc, this.curPosition()); }
  };

  pp.skipLineComment = function(startSkip) {
    var start = this.pos;
    var startLoc = this.options.onComment && this.curPosition();
    var ch = this.input.charCodeAt(this.pos += startSkip);
    while (this.pos < this.input.length && !isNewLine(ch)) {
      ch = this.input.charCodeAt(++this.pos);
    }
    if (this.options.onComment)
      { this.options.onComment(false, this.input.slice(start + startSkip, this.pos), start, this.pos,
                             startLoc, this.curPosition()); }
  };

  // Called at the start of the parse and after every token. Skips
  // whitespace and comments, and.

  pp.skipSpace = function() {
    loop: while (this.pos < this.input.length) {
      var ch = this.input.charCodeAt(this.pos);
      switch (ch) {
      case 32: case 160: // ' '
        ++this.pos;
        break
      case 13:
        if (this.input.charCodeAt(this.pos + 1) === 10) {
          ++this.pos;
        }
      case 10: case 8232: case 8233:
        ++this.pos;
        if (this.options.locations) {
          ++this.curLine;
          this.lineStart = this.pos;
        }
        break
      case 47: // '/'
        switch (this.input.charCodeAt(this.pos + 1)) {
        case 42: // '*'
          this.skipBlockComment();
          break
        case 47:
          this.skipLineComment(2);
          break
        default:
          break loop
        }
        break
      default:
        if (ch > 8 && ch < 14 || ch >= 5760 && nonASCIIwhitespace.test(String.fromCharCode(ch))) {
          ++this.pos;
        } else {
          break loop
        }
      }
    }
  };

  // Called at the end of every token. Sets `end`, `val`, and
  // maintains `context` and `exprAllowed`, and skips the space after
  // the token, so that the next one's `start` will point at the
  // right position.

  pp.finishToken = function(type, val) {
    this.end = this.pos;
    if (this.options.locations) { this.endLoc = this.curPosition(); }
    var prevType = this.type;
    this.type = type;
    this.value = val;

    this.updateContext(prevType);
  };

  // ### Token reading

  // This is the function that is called to fetch the next token. It
  // is somewhat obscure, because it works in character codes rather
  // than characters, and because operator parsing has been inlined
  // into it.
  //
  // All in the name of speed.
  //
  pp.readToken_dot = function() {
    var next = this.input.charCodeAt(this.pos + 1);
    if (next >= 48 && next <= 57) { return this.readNumber(true) }
    var next2 = this.input.charCodeAt(this.pos + 2);
    if (this.options.ecmaVersion >= 6 && next === 46 && next2 === 46) { // 46 = dot '.'
      this.pos += 3;
      return this.finishToken(types$1.ellipsis)
    } else {
      ++this.pos;
      return this.finishToken(types$1.dot)
    }
  };

  pp.readToken_slash = function() { // '/'
    var next = this.input.charCodeAt(this.pos + 1);
    if (this.exprAllowed) { ++this.pos; return this.readRegexp() }
    if (next === 61) { return this.finishOp(types$1.assign, 2) }
    return this.finishOp(types$1.slash, 1)
  };

  pp.readToken_mult_modulo_exp = function(code) { // '%*'
    var next = this.input.charCodeAt(this.pos + 1);
    var size = 1;
    var tokentype = code === 42 ? types$1.star : types$1.modulo;

    // exponentiation operator ** and **=
    if (this.options.ecmaVersion >= 7 && code === 42 && next === 42) {
      ++size;
      tokentype = types$1.starstar;
      next = this.input.charCodeAt(this.pos + 2);
    }

    if (next === 61) { return this.finishOp(types$1.assign, size + 1) }
    return this.finishOp(tokentype, size)
  };

  pp.readToken_pipe_amp = function(code) { // '|&'
    var next = this.input.charCodeAt(this.pos + 1);
    if (next === code) {
      if (this.options.ecmaVersion >= 12) {
        var next2 = this.input.charCodeAt(this.pos + 2);
        if (next2 === 61) { return this.finishOp(types$1.assign, 3) }
      }
      return this.finishOp(code === 124 ? types$1.logicalOR : types$1.logicalAND, 2)
    }
    if (next === 61) { return this.finishOp(types$1.assign, 2) }
    return this.finishOp(code === 124 ? types$1.bitwiseOR : types$1.bitwiseAND, 1)
  };

  pp.readToken_caret = function() { // '^'
    var next = this.input.charCodeAt(this.pos + 1);
    if (next === 61) { return this.finishOp(types$1.assign, 2) }
    return this.finishOp(types$1.bitwiseXOR, 1)
  };

  pp.readToken_plus_min = function(code) { // '+-'
    var next = this.input.charCodeAt(this.pos + 1);
    if (next === code) {
      if (next === 45 && !this.inModule && this.input.charCodeAt(this.pos + 2) === 62 &&
          (this.lastTokEnd === 0 || lineBreak.test(this.input.slice(this.lastTokEnd, this.pos)))) {
        // A `-->` line comment
        this.skipLineComment(3);
        this.skipSpace();
        return this.nextToken()
      }
      return this.finishOp(types$1.incDec, 2)
    }
    if (next === 61) { return this.finishOp(types$1.assign, 2) }
    return this.finishOp(types$1.plusMin, 1)
  };

  pp.readToken_lt_gt = function(code) { // '<>'
    var next = this.input.charCodeAt(this.pos + 1);
    var size = 1;
    if (next === code) {
      size = code === 62 && this.input.charCodeAt(this.pos + 2) === 62 ? 3 : 2;
      if (this.input.charCodeAt(this.pos + size) === 61) { return this.finishOp(types$1.assign, size + 1) }
      return this.finishOp(types$1.bitShift, size)
    }
    if (next === 33 && code === 60 && !this.inModule && this.input.charCodeAt(this.pos + 2) === 45 &&
        this.input.charCodeAt(this.pos + 3) === 45) {
      // `<!--`, an XML-style comment that should be interpreted as a line comment
      this.skipLineComment(4);
      this.skipSpace();
      return this.nextToken()
    }
    if (next === 61) { size = 2; }
    return this.finishOp(types$1.relational, size)
  };

  pp.readToken_eq_excl = function(code) { // '=!'
    var next = this.input.charCodeAt(this.pos + 1);
    if (next === 61) { return this.finishOp(types$1.equality, this.input.charCodeAt(this.pos + 2) === 61 ? 3 : 2) }
    if (code === 61 && next === 62 && this.options.ecmaVersion >= 6) { // '=>'
      this.pos += 2;
      return this.finishToken(types$1.arrow)
    }
    return this.finishOp(code === 61 ? types$1.eq : types$1.prefix, 1)
  };

  pp.readToken_question = function() { // '?'
    var ecmaVersion = this.options.ecmaVersion;
    if (ecmaVersion >= 11) {
      var next = this.input.charCodeAt(this.pos + 1);
      if (next === 46) {
        var next2 = this.input.charCodeAt(this.pos + 2);
        if (next2 < 48 || next2 > 57) { return this.finishOp(types$1.questionDot, 2) }
      }
      if (next === 63) {
        if (ecmaVersion >= 12) {
          var next2$1 = this.input.charCodeAt(this.pos + 2);
          if (next2$1 === 61) { return this.finishOp(types$1.assign, 3) }
        }
        return this.finishOp(types$1.coalesce, 2)
      }
    }
    return this.finishOp(types$1.question, 1)
  };

  pp.readToken_numberSign = function() { // '#'
    var ecmaVersion = this.options.ecmaVersion;
    var code = 35; // '#'
    if (ecmaVersion >= 13) {
      ++this.pos;
      code = this.fullCharCodeAtPos();
      if (isIdentifierStart(code, true) || code === 92 /* '\' */) {
        return this.finishToken(types$1.privateId, this.readWord1())
      }
    }

    this.raise(this.pos, "Unexpected character '" + codePointToString(code) + "'");
  };

  pp.getTokenFromCode = function(code) {
    switch (code) {
    // The interpretation of a dot depends on whether it is followed
    // by a digit or another two dots.
    case 46: // '.'
      return this.readToken_dot()

    // Punctuation tokens.
    case 40: ++this.pos; return this.finishToken(types$1.parenL)
    case 41: ++this.pos; return this.finishToken(types$1.parenR)
    case 59: ++this.pos; return this.finishToken(types$1.semi)
    case 44: ++this.pos; return this.finishToken(types$1.comma)
    case 91: ++this.pos; return this.finishToken(types$1.bracketL)
    case 93: ++this.pos; return this.finishToken(types$1.bracketR)
    case 123: ++this.pos; return this.finishToken(types$1.braceL)
    case 125: ++this.pos; return this.finishToken(types$1.braceR)
    case 58: ++this.pos; return this.finishToken(types$1.colon)

    case 96: // '`'
      if (this.options.ecmaVersion < 6) { break }
      ++this.pos;
      return this.finishToken(types$1.backQuote)

    case 48: // '0'
      var next = this.input.charCodeAt(this.pos + 1);
      if (next === 120 || next === 88) { return this.readRadixNumber(16) } // '0x', '0X' - hex number
      if (this.options.ecmaVersion >= 6) {
        if (next === 111 || next === 79) { return this.readRadixNumber(8) } // '0o', '0O' - octal number
        if (next === 98 || next === 66) { return this.readRadixNumber(2) } // '0b', '0B' - binary number
      }

    // Anything else beginning with a digit is an integer, octal
    // number, or float.
    case 49: case 50: case 51: case 52: case 53: case 54: case 55: case 56: case 57: // 1-9
      return this.readNumber(false)

    // Quotes produce strings.
    case 34: case 39: // '"', "'"
      return this.readString(code)

    // Operators are parsed inline in tiny state machines. '=' (61) is
    // often referred to. `finishOp` simply skips the amount of
    // characters it is given as second argument, and returns a token
    // of the type given by its first argument.
    case 47: // '/'
      return this.readToken_slash()

    case 37: case 42: // '%*'
      return this.readToken_mult_modulo_exp(code)

    case 124: case 38: // '|&'
      return this.readToken_pipe_amp(code)

    case 94: // '^'
      return this.readToken_caret()

    case 43: case 45: // '+-'
      return this.readToken_plus_min(code)

    case 60: case 62: // '<>'
      return this.readToken_lt_gt(code)

    case 61: case 33: // '=!'
      return this.readToken_eq_excl(code)

    case 63: // '?'
      return this.readToken_question()

    case 126: // '~'
      return this.finishOp(types$1.prefix, 1)

    case 35: // '#'
      return this.readToken_numberSign()
    }

    this.raise(this.pos, "Unexpected character '" + codePointToString(code) + "'");
  };

  pp.finishOp = function(type, size) {
    var str = this.input.slice(this.pos, this.pos + size);
    this.pos += size;
    return this.finishToken(type, str)
  };

  pp.readRegexp = function() {
    var escaped, inClass, start = this.pos;
    for (;;) {
      if (this.pos >= this.input.length) { this.raise(start, "Unterminated regular expression"); }
      var ch = this.input.charAt(this.pos);
      if (lineBreak.test(ch)) { this.raise(start, "Unterminated regular expression"); }
      if (!escaped) {
        if (ch === "[") { inClass = true; }
        else if (ch === "]" && inClass) { inClass = false; }
        else if (ch === "/" && !inClass) { break }
        escaped = ch === "\\";
      } else { escaped = false; }
      ++this.pos;
    }
    var pattern = this.input.slice(start, this.pos);
    ++this.pos;
    var flagsStart = this.pos;
    var flags = this.readWord1();
    if (this.containsEsc) { this.unexpected(flagsStart); }

    // Validate pattern
    var state = this.regexpState || (this.regexpState = new RegExpValidationState(this));
    state.reset(start, pattern, flags);
    this.validateRegExpFlags(state);
    this.validateRegExpPattern(state);

    // Create Literal#value property value.
    var value = null;
    try {
      value = new RegExp(pattern, flags);
    } catch (e) {
      // ESTree requires null if it failed to instantiate RegExp object.
      // https://github.com/estree/estree/blob/a27003adf4fd7bfad44de9cef372a2eacd527b1c/es5.md#regexpliteral
    }

    return this.finishToken(types$1.regexp, {pattern: pattern, flags: flags, value: value})
  };

  // Read an integer in the given radix. Return null if zero digits
  // were read, the integer value otherwise. When `len` is given, this
  // will return `null` unless the integer has exactly `len` digits.

  pp.readInt = function(radix, len, maybeLegacyOctalNumericLiteral) {
    // `len` is used for character escape sequences. In that case, disallow separators.
    var allowSeparators = this.options.ecmaVersion >= 12 && len === undefined;

    // `maybeLegacyOctalNumericLiteral` is true if it doesn't have prefix (0x,0o,0b)
    // and isn't fraction part nor exponent part. In that case, if the first digit
    // is zero then disallow separators.
    var isLegacyOctalNumericLiteral = maybeLegacyOctalNumericLiteral && this.input.charCodeAt(this.pos) === 48;

    var start = this.pos, total = 0, lastCode = 0;
    for (var i = 0, e = len == null ? Infinity : len; i < e; ++i, ++this.pos) {
      var code = this.input.charCodeAt(this.pos), val = (void 0);

      if (allowSeparators && code === 95) {
        if (isLegacyOctalNumericLiteral) { this.raiseRecoverable(this.pos, "Numeric separator is not allowed in legacy octal numeric literals"); }
        if (lastCode === 95) { this.raiseRecoverable(this.pos, "Numeric separator must be exactly one underscore"); }
        if (i === 0) { this.raiseRecoverable(this.pos, "Numeric separator is not allowed at the first of digits"); }
        lastCode = code;
        continue
      }

      if (code >= 97) { val = code - 97 + 10; } // a
      else if (code >= 65) { val = code - 65 + 10; } // A
      else if (code >= 48 && code <= 57) { val = code - 48; } // 0-9
      else { val = Infinity; }
      if (val >= radix) { break }
      lastCode = code;
      total = total * radix + val;
    }

    if (allowSeparators && lastCode === 95) { this.raiseRecoverable(this.pos - 1, "Numeric separator is not allowed at the last of digits"); }
    if (this.pos === start || len != null && this.pos - start !== len) { return null }

    return total
  };

  function stringToNumber(str, isLegacyOctalNumericLiteral) {
    if (isLegacyOctalNumericLiteral) {
      return parseInt(str, 8)
    }

    // `parseFloat(value)` stops parsing at the first numeric separator then returns a wrong value.
    return parseFloat(str.replace(/_/g, ""))
  }

  function stringToBigInt(str) {
    if (typeof BigInt !== "function") {
      return null
    }

    // `BigInt(value)` throws syntax error if the string contains numeric separators.
    return BigInt(str.replace(/_/g, ""))
  }

  pp.readRadixNumber = function(radix) {
    var start = this.pos;
    this.pos += 2; // 0x
    var val = this.readInt(radix);
    if (val == null) { this.raise(this.start + 2, "Expected number in radix " + radix); }
    if (this.options.ecmaVersion >= 11 && this.input.charCodeAt(this.pos) === 110) {
      val = stringToBigInt(this.input.slice(start, this.pos));
      ++this.pos;
    } else if (isIdentifierStart(this.fullCharCodeAtPos())) { this.raise(this.pos, "Identifier directly after number"); }
    return this.finishToken(types$1.num, val)
  };

  // Read an integer, octal integer, or floating-point number.

  pp.readNumber = function(startsWithDot) {
    var start = this.pos;
    if (!startsWithDot && this.readInt(10, undefined, true) === null) { this.raise(start, "Invalid number"); }
    var octal = this.pos - start >= 2 && this.input.charCodeAt(start) === 48;
    if (octal && this.strict) { this.raise(start, "Invalid number"); }
    var next = this.input.charCodeAt(this.pos);
    if (!octal && !startsWithDot && this.options.ecmaVersion >= 11 && next === 110) {
      var val$1 = stringToBigInt(this.input.slice(start, this.pos));
      ++this.pos;
      if (isIdentifierStart(this.fullCharCodeAtPos())) { this.raise(this.pos, "Identifier directly after number"); }
      return this.finishToken(types$1.num, val$1)
    }
    if (octal && /[89]/.test(this.input.slice(start, this.pos))) { octal = false; }
    if (next === 46 && !octal) { // '.'
      ++this.pos;
      this.readInt(10);
      next = this.input.charCodeAt(this.pos);
    }
    if ((next === 69 || next === 101) && !octal) { // 'eE'
      next = this.input.charCodeAt(++this.pos);
      if (next === 43 || next === 45) { ++this.pos; } // '+-'
      if (this.readInt(10) === null) { this.raise(start, "Invalid number"); }
    }
    if (isIdentifierStart(this.fullCharCodeAtPos())) { this.raise(this.pos, "Identifier directly after number"); }

    var val = stringToNumber(this.input.slice(start, this.pos), octal);
    return this.finishToken(types$1.num, val)
  };

  // Read a string value, interpreting backslash-escapes.

  pp.readCodePoint = function() {
    var ch = this.input.charCodeAt(this.pos), code;

    if (ch === 123) { // '{'
      if (this.options.ecmaVersion < 6) { this.unexpected(); }
      var codePos = ++this.pos;
      code = this.readHexChar(this.input.indexOf("}", this.pos) - this.pos);
      ++this.pos;
      if (code > 0x10FFFF) { this.invalidStringToken(codePos, "Code point out of bounds"); }
    } else {
      code = this.readHexChar(4);
    }
    return code
  };

  pp.readString = function(quote) {
    var out = "", chunkStart = ++this.pos;
    for (;;) {
      if (this.pos >= this.input.length) { this.raise(this.start, "Unterminated string constant"); }
      var ch = this.input.charCodeAt(this.pos);
      if (ch === quote) { break }
      if (ch === 92) { // '\'
        out += this.input.slice(chunkStart, this.pos);
        out += this.readEscapedChar(false);
        chunkStart = this.pos;
      } else if (ch === 0x2028 || ch === 0x2029) {
        if (this.options.ecmaVersion < 10) { this.raise(this.start, "Unterminated string constant"); }
        ++this.pos;
        if (this.options.locations) {
          this.curLine++;
          this.lineStart = this.pos;
        }
      } else {
        if (isNewLine(ch)) { this.raise(this.start, "Unterminated string constant"); }
        ++this.pos;
      }
    }
    out += this.input.slice(chunkStart, this.pos++);
    return this.finishToken(types$1.string, out)
  };

  // Reads template string tokens.

  var INVALID_TEMPLATE_ESCAPE_ERROR = {};

  pp.tryReadTemplateToken = function() {
    this.inTemplateElement = true;
    try {
      this.readTmplToken();
    } catch (err) {
      if (err === INVALID_TEMPLATE_ESCAPE_ERROR) {
        this.readInvalidTemplateToken();
      } else {
        throw err
      }
    }

    this.inTemplateElement = false;
  };

  pp.invalidStringToken = function(position, message) {
    if (this.inTemplateElement && this.options.ecmaVersion >= 9) {
      throw INVALID_TEMPLATE_ESCAPE_ERROR
    } else {
      this.raise(position, message);
    }
  };

  pp.readTmplToken = function() {
    var out = "", chunkStart = this.pos;
    for (;;) {
      if (this.pos >= this.input.length) { this.raise(this.start, "Unterminated template"); }
      var ch = this.input.charCodeAt(this.pos);
      if (ch === 96 || ch === 36 && this.input.charCodeAt(this.pos + 1) === 123) { // '`', '${'
        if (this.pos === this.start && (this.type === types$1.template || this.type === types$1.invalidTemplate)) {
          if (ch === 36) {
            this.pos += 2;
            return this.finishToken(types$1.dollarBraceL)
          } else {
            ++this.pos;
            return this.finishToken(types$1.backQuote)
          }
        }
        out += this.input.slice(chunkStart, this.pos);
        return this.finishToken(types$1.template, out)
      }
      if (ch === 92) { // '\'
        out += this.input.slice(chunkStart, this.pos);
        out += this.readEscapedChar(true);
        chunkStart = this.pos;
      } else if (isNewLine(ch)) {
        out += this.input.slice(chunkStart, this.pos);
        ++this.pos;
        switch (ch) {
        case 13:
          if (this.input.charCodeAt(this.pos) === 10) { ++this.pos; }
        case 10:
          out += "\n";
          break
        default:
          out += String.fromCharCode(ch);
          break
        }
        if (this.options.locations) {
          ++this.curLine;
          this.lineStart = this.pos;
        }
        chunkStart = this.pos;
      } else {
        ++this.pos;
      }
    }
  };

  // Reads a template token to search for the end, without validating any escape sequences
  pp.readInvalidTemplateToken = function() {
    for (; this.pos < this.input.length; this.pos++) {
      switch (this.input[this.pos]) {
      case "\\":
        ++this.pos;
        break

      case "$":
        if (this.input[this.pos + 1] !== "{") { break }
        // fall through
      case "`":
        return this.finishToken(types$1.invalidTemplate, this.input.slice(this.start, this.pos))

      case "\r":
        if (this.input[this.pos + 1] === "\n") { ++this.pos; }
        // fall through
      case "\n": case "\u2028": case "\u2029":
        ++this.curLine;
        this.lineStart = this.pos + 1;
        break
      }
    }
    this.raise(this.start, "Unterminated template");
  };

  // Used to read escaped characters

  pp.readEscapedChar = function(inTemplate) {
    var ch = this.input.charCodeAt(++this.pos);
    ++this.pos;
    switch (ch) {
    case 110: return "\n" // 'n' -> '\n'
    case 114: return "\r" // 'r' -> '\r'
    case 120: return String.fromCharCode(this.readHexChar(2)) // 'x'
    case 117: return codePointToString(this.readCodePoint()) // 'u'
    case 116: return "\t" // 't' -> '\t'
    case 98: return "\b" // 'b' -> '\b'
    case 118: return "\u000b" // 'v' -> '\u000b'
    case 102: return "\f" // 'f' -> '\f'
    case 13: if (this.input.charCodeAt(this.pos) === 10) { ++this.pos; } // '\r\n'
    case 10: // ' \n'
      if (this.options.locations) { this.lineStart = this.pos; ++this.curLine; }
      return ""
    case 56:
    case 57:
      if (this.strict) {
        this.invalidStringToken(
          this.pos - 1,
          "Invalid escape sequence"
        );
      }
      if (inTemplate) {
        var codePos = this.pos - 1;

        this.invalidStringToken(
          codePos,
          "Invalid escape sequence in template string"
        );
      }
    default:
      if (ch >= 48 && ch <= 55) {
        var octalStr = this.input.substr(this.pos - 1, 3).match(/^[0-7]+/)[0];
        var octal = parseInt(octalStr, 8);
        if (octal > 255) {
          octalStr = octalStr.slice(0, -1);
          octal = parseInt(octalStr, 8);
        }
        this.pos += octalStr.length - 1;
        ch = this.input.charCodeAt(this.pos);
        if ((octalStr !== "0" || ch === 56 || ch === 57) && (this.strict || inTemplate)) {
          this.invalidStringToken(
            this.pos - 1 - octalStr.length,
            inTemplate
              ? "Octal literal in template string"
              : "Octal literal in strict mode"
          );
        }
        return String.fromCharCode(octal)
      }
      if (isNewLine(ch)) {
        // Unicode new line characters after \ get removed from output in both
        // template literals and strings
        if (this.options.locations) { this.lineStart = this.pos; ++this.curLine; }
        return ""
      }
      return String.fromCharCode(ch)
    }
  };

  // Used to read character escape sequences ('\x', '\u', '\U').

  pp.readHexChar = function(len) {
    var codePos = this.pos;
    var n = this.readInt(16, len);
    if (n === null) { this.invalidStringToken(codePos, "Bad character escape sequence"); }
    return n
  };

  // Read an identifier, and return it as a string. Sets `this.containsEsc`
  // to whether the word contained a '\u' escape.
  //
  // Incrementally adds only escaped chars, adding other chunks as-is
  // as a micro-optimization.

  pp.readWord1 = function() {
    this.containsEsc = false;
    var word = "", first = true, chunkStart = this.pos;
    var astral = this.options.ecmaVersion >= 6;
    while (this.pos < this.input.length) {
      var ch = this.fullCharCodeAtPos();
      if (isIdentifierChar(ch, astral)) {
        this.pos += ch <= 0xffff ? 1 : 2;
      } else if (ch === 92) { // "\"
        this.containsEsc = true;
        word += this.input.slice(chunkStart, this.pos);
        var escStart = this.pos;
        if (this.input.charCodeAt(++this.pos) !== 117) // "u"
          { this.invalidStringToken(this.pos, "Expecting Unicode escape sequence \\uXXXX"); }
        ++this.pos;
        var esc = this.readCodePoint();
        if (!(first ? isIdentifierStart : isIdentifierChar)(esc, astral))
          { this.invalidStringToken(escStart, "Invalid Unicode escape"); }
        word += codePointToString(esc);
        chunkStart = this.pos;
      } else {
        break
      }
      first = false;
    }
    return word + this.input.slice(chunkStart, this.pos)
  };

  // Read an identifier or keyword token. Will check for reserved
  // words when necessary.

  pp.readWord = function() {
    var word = this.readWord1();
    var type = types$1.name;
    if (this.keywords.test(word)) {
      type = keywords[word];
    }
    return this.finishToken(type, word)
  };

  // Acorn is a tiny, fast JavaScript parser written in JavaScript.
  //
  // Acorn was written by Marijn Haverbeke, Ingvar Stepanyan, and
  // various contributors and released under an MIT license.
  //
  // Git repositories for Acorn are available at
  //
  //     http://marijnhaverbeke.nl/git/acorn
  //     https://github.com/acornjs/acorn.git
  //
  // Please use the [github bug tracker][ghbt] to report issues.
  //
  // [ghbt]: https://github.com/acornjs/acorn/issues


  var version = "8.15.0";

  Parser.acorn = {
    Parser: Parser,
    version: version,
    defaultOptions: defaultOptions,
    Position: Position,
    SourceLocation: SourceLocation,
    getLineInfo: getLineInfo,
    Node: Node,
    TokenType: TokenType,
    tokTypes: types$1,
    keywordTypes: keywords,
    TokContext: TokContext,
    tokContexts: types,
    isIdentifierChar: isIdentifierChar,
    isIdentifierStart: isIdentifierStart,
    Token: Token,
    isNewLine: isNewLine,
    lineBreak: lineBreak,
    lineBreakG: lineBreakG,
    nonASCIIwhitespace: nonASCIIwhitespace
  };

  // The main exported interface (under `self.acorn` when in the
  // browser) is a `parse` function that takes a code string and returns
  // an abstract syntax tree as specified by the [ESTree spec][estree].
  //
  // [estree]: https://github.com/estree/estree

  function parse(input, options) {
    return Parser.parse(input, options)
  }

  // This function tries to parse a single expression at a given
  // offset in a string. Useful for parsing mixed-language formats
  // that embed JavaScript expressions.

  function parseExpressionAt(input, pos, options) {
    return Parser.parseExpressionAt(input, pos, options)
  }

  // Acorn is organized as a tokenizer and a recursive-descent parser.
  // The `tokenizer` export provides an interface to the tokenizer.

  function tokenizer(input, options) {
    return Parser.tokenizer(input, options)
  }

  exports.Node = Node;
  exports.Parser = Parser;
  exports.Position = Position;
  exports.SourceLocation = SourceLocation;
  exports.TokContext = TokContext;
  exports.Token = Token;
  exports.TokenType = TokenType;
  exports.defaultOptions = defaultOptions;
  exports.getLineInfo = getLineInfo;
  exports.isIdentifierChar = isIdentifierChar;
  exports.isIdentifierStart = isIdentifierStart;
  exports.isNewLine = isNewLine;
  exports.keywordTypes = keywords;
  exports.lineBreak = lineBreak;
  exports.lineBreakG = lineBreakG;
  exports.nonASCIIwhitespace = nonASCIIwhitespace;
  exports.parse = parse;
  exports.parseExpressionAt = parseExpressionAt;
  exports.tokContexts = types;
  exports.tokTypes = types$1;
  exports.tokenizer = tokenizer;
  exports.version = version;

}));

admMediaAcorn.instance=exports;}return admMediaAcorn.instance;}
// The tokenizer is lazy and bundled locally; no site code is executed here.
function admMediaStructural(body,config,audit){
  var result={body:body,helpers:[]},started=Date.now(),budget=700;
  function done(status,pairs){if(audit){audit.structuralStatus=status;audit.structuralPairs=pairs||0;}return result;}
  if(body.length>2097152)return done('size-limit');
  if(body.indexOf('webpackChunkmovie')<0||!config.probes.some(function(p){return body.indexOf(p)>=0;}))return done('not-applicable');
  try{
    var lexer=admMediaAcorn().tokenizer(body,{ecmaVersion:'latest'}),tokens=[],index=Object.create(null),texts=[],token;
    function append(label,value,start,end){
      var key=label+':'+JSON.stringify(value),at=tokens.length;
      if(!index[key])index[key]=[];index[key].push(at);
      tokens.push({k:key,n:label==='name'?value:null,s:start,e:end});
      if((label==='name'||label==='string')&&typeof value==='string')texts.push(value);
    }
    var dot=null;
    while((token=lexer.getToken()).type.label!=='eof'){
      if(tokens.length>=250000||tokens.length%1024===0&&Date.now()-started>budget)return done('budget-limit');
      // A non-optional .IdentifierName and ["IdentifierName"] use the same
      // lookup. Normalize matching tokens only; retain original byte ranges.
      // Private fields, dynamic keys and optional chains are not generalized.
      if(dot){
        if(token.type.label==='name'||token.type.keyword){
          append('[',undefined,dot.start,dot.end);
          append('string',token.value,token.start,token.end);
          append(']',undefined,token.end,token.end);dot=null;continue;
        }
        append('.',undefined,dot.start,dot.end);dot=null;
      }
      if(token.type.label==='.'){dot=token;continue;}
      var value=token.type.label==='regexp'?[token.value.pattern,token.value.flags]:token.value;
      append(token.type.label,value,token.start,token.end);
    }
    if(dot)append('.',undefined,dot.start,dot.end);
    // Genuine webpack membership is required, not a marker in comments or strings.
    var movie=index['string:"webpackChunkmovie"']||[],module=false;
    movie.forEach(function(i){if(i>=2&&tokens[i-2].n==='self'&&tokens[i-1].k==='[:undefined'&&tokens[i+1]&&tokens[i+1].k===']:undefined')module=true;});
    if(!module)return done('not-applicable');
    function occurrences(pattern){
      var anchor=-1;
      for(var i=0;i<pattern.length;i++)if(typeof pattern[i]==='string'&&(anchor<0||(index[pattern[i]]||[]).length<(index[pattern[anchor]]||[]).length))anchor=i;
      var hits=[],positions=index[pattern[anchor]]||[];
      for(var a=0;a<positions.length;a++){
        if(a%128===0&&Date.now()-started>budget)throw Error('budget');
        var begin=positions[a]-anchor;if(begin<0||begin+pattern.length>tokens.length)continue;
        var names=Object.create(null),inverse=Object.create(null),ok=true;
        for(var offset=0;offset<pattern.length;offset++){
          var want=pattern[offset],actual=tokens[begin+offset];
          if(typeof want==='string'){if(want!==actual.k){ok=false;break;}}
          else{var id='$'+want,n=actual.n;if(!n||(names[id]&&names[id].n!==n)||(inverse['$'+n]&&inverse['$'+n]!==id)){ok=false;break;}names[id]={n:n,raw:body.slice(actual.s,actual.e)};inverse['$'+n]=id;}
        }
        if(ok)hits.push({s:tokens[begin].s,e:tokens[begin+pattern.length-1].e,n:names});
      }
      return hits;
    }
    var guards=Object.create(null),edits=Object.create(null),all=[];
    function guarded(marker){var k=JSON.stringify(marker);if(guards[k]!==undefined)return guards[k];return guards[k]=marker.t?occurrences(marker.t).length>0:texts.some(function(t){return t.indexOf(marker.v)>=0;});}
    config.rules.forEach(function(rule){
      if(!rule.g.some(function(group){return group.every(guarded);}))return;
      occurrences(rule.p).forEach(function(hit){
        var replacement=rule.r.map(function(part){if(typeof part==='string')return part;var bound=hit.n['$'+part];if(!bound)throw Error('binding');return bound.raw;}).join('');
        var k=hit.s+':'+hit.e;
        if(edits[k]&&edits[k].r!==replacement)throw Error('conflict');
        if(!edits[k]){var edit={s:hit.s,e:hit.e,r:replacement};edits[k]=edit;all.push(edit);}
        if(rule.h&&result.helpers.indexOf(rule.h)<0)result.helpers.push(rule.h);
      });
    });
    if(Date.now()-started>budget)throw Error('budget');
    all.sort(function(a,b){return a.s-b.s;});
    for(var j=1;j<all.length;j++)if(all[j].s<all[j-1].e)throw Error('overlap');
    // A completed token scan can prove there are no remaining static ad
    // collection reads. Assignments and object definitions are not reads.
    // Covered ranges count only when the replacement drops the field too.
    var adReads=index['string:"appAdvertisements"']||[];
    var adReadsRemaining=adReads.some(function(at,i){
      if(i%64===0&&Date.now()-started>budget)throw Error('budget');
      if(!tokens[at-1]||tokens[at-1].k!=='[:undefined'||!tokens[at+1]||tokens[at+1].k!==']:undefined')return false;
      if(tokens[at+2]&&tokens[at+2].k==='=:'+JSON.stringify('='))return false;
      return !all.some(function(edit){return edit.s<=tokens[at].s&&edit.e>=tokens[at].e&&edit.r.indexOf('appAdvertisements')<0;});
    });
    var out=body;for(var n=all.length-1;n>=0;n--)out=out.slice(0,all[n].s)+all[n].r+out.slice(all[n].e);
    if(Date.now()-started>budget)throw Error('budget');
    result.adReadsRemaining=adReadsRemaining;result.body=out;
    return done(all.length?'modified':'no-match',all.length);
  }catch(error){result.helpers=[];return done(error.message==='budget'?'budget-limit':'rejected');}
}

// Static syntax inspection only. No page function or API response is executed.
function admMediaSemantic(body,audit,siteId,adReadsRemaining){
  var result={body:body,helpers:[]},started=Date.now(),visited=0,units=0,downloads=0,adFunctions=0,edits=[];
  function done(status){if(audit){audit.semanticStatus=status;audit.semanticUnits=units;audit.semanticDownloadGroups=downloads;audit.semanticAdFunctions=adFunctions;audit.semanticEdits=edits.length;}return result;}
  if(body.length>2097152)return done('size-limit');
  var brand={kkapp:'可可影视',ncat:'网飞猫',happ:'好好看'}[siteId],adProbe=brand&&adReadsRemaining!==false&&body.indexOf('appAdvertisements')>=0&&body.indexOf('getAdvertiseById')>=0;
  if(body.indexOf('webpackChunkmovie')<0||(!adProbe&&body.indexOf('/v2/config/units.capi')<0&&body.indexOf('ad_last_shown_time')<0))return done('not-applicable');
  function fn(n){return n&&(n.type==='FunctionExpression'||n.type==='ArrowFunctionExpression'||n.type==='FunctionDeclaration');}
  function walk(root,visit,own){
    var stack=[root];while(stack.length){var node=stack.pop();if(!node||typeof node!=='object')continue;
      if(++visited%512===0&&(visited>500000||Date.now()-started>600))throw Error('budget');
      if(own&&fn(node))continue;
      if(node.type)visit(node);
      Object.keys(node).forEach(function(k){var v=node[k];if(!v||typeof v!=='object')return;if(Array.isArray(v))for(var i=v.length-1;i>=0;i--)stack.push(v[i]);else stack.push(v);});
    }
  }
  function nodes(root,predicate,own){var out=[];walk(root,function(n){if(predicate(n))out.push(n);},own);return out;}
  function prop(n){return n&&((n.type==='Property'||n.type==='MemberExpression')?(n.computed||n.key&&n.key.type==='Literal'||n.property&&n.property.type==='Literal'?(n.key||n.property).value:(n.key||n.property).name):undefined);}
  function chain(n){var keys=[];while(n&&n.type==='MemberExpression'){var k=prop(n);if(typeof k!=='string')return null;keys.unshift(k);n=n.object;}return n&&n.type==='Identifier'?{name:n.name,keys:keys}:null;}
  function isPath(n,name,keys){var p=chain(n);return p&&p.name===name&&p.keys.join('.')===keys.join('.');}
  function literal(n,value){return n&&n.type==='Literal'&&n.value===value;}
  function value(n){if(n&&n.type==='Literal')return n.value;if(n&&n.type==='UnaryExpression'&&n.operator==='!')return !value(n.argument);}
  function calls(root,predicate,own){return nodes(root,function(n){return n.type==='CallExpression'&&predicate(n);},own);}
  function directDeclarations(f){var map=Object.create(null);if(!f.body||f.body.type!=='BlockStatement')return map;
    f.body.body.forEach(function(s){if(s.type==='VariableDeclaration')s.declarations.forEach(function(d){if(d.id.type==='Identifier'){map[d.id.name]=map[d.id.name]?{ambiguous:true}:d;}});});return map;}
  function factoryKey(n){
    if(!n||n.type!=='CallExpression'||n.optional)return null;
    var callee=n.callee,unbound=false;
    if(callee.type==='SequenceExpression'){
      if(callee.expressions.length!==2||!literal(callee.expressions[0],0))return null;
      callee=callee.expressions[1];unbound=true;
    }
    var p=chain(callee);return p?JSON.stringify([unbound,p.name,p.keys]):null;
  }
  function sameFactory(a,b){var key=factoryKey(a);return key!==null&&key===factoryKey(b);}

  function ident(n,name){return n&&n.type==='Identifier'&&n.name===name;}
  function zero(n){return literal(n,0);}
  function lengthPositive(n,name){return n&&n.type==='BinaryExpression'&&n.operator==='>'&&isPath(n.left,name,['length'])&&zero(n.right);}
  function sameId(callback,id){
    if(!fn(callback)||callback.async||callback.generator||callback.params.length!==1||callback.params[0].type!=='Identifier')return false;
    var item=callback.params[0].name;if(item===id||callback.id&&[id,item].indexOf(callback.id.name)>=0)return false;
    var expression=callback.body;
    if(expression.type==='BlockStatement'){
      if(expression.body.length!==1||expression.body[0].type!=='ReturnStatement')return false;
      expression=expression.body[0].argument;
    }
    return expression&&expression.type==='BinaryExpression'&&['==','==='].indexOf(expression.operator)>=0&&
      ((isPath(expression.left,item,['id'])&&ident(expression.right,id))||(isPath(expression.right,item,['id'])&&ident(expression.left,id)));
  }
  function adLookup(n,list,method,id){return n&&n.type==='CallExpression'&&!n.optional&&isPath(n.callee,list,[method])&&n.arguments.length===1&&sameId(n.arguments[0],id);}
  function conjunction(n){return n&&n.type==='LogicalExpression'&&n.operator==='&&'?conjunction(n.left).concat(conjunction(n.right)):[n];}
  function adPredicate(f){
    var statements=f.body.body;if(statements.length<2||statements.length>3||statements[statements.length-1].type!=='ReturnStatement')return null;
    var declarations=[];
    for(var i=0;i<statements.length-1;i++){
      if(statements[i].type!=='VariableDeclaration')return null;
      declarations=declarations.concat(statements[i].declarations);
    }
    if(declarations.length!==2||declarations.some(function(d){return d.id.type!=='Identifier'||!d.init;}))return null;
    var id=f.params[0].name,store=declarations[0],ads=declarations[1],key=factoryKey(store.init);
    if(!key||store.init.arguments.length!==0||!isPath(ads.init,store.id.name,['appAdvertisements'])||
      (id===store.id.name||id===ads.id.name||store.id.name===ads.id.name)||[store.id.name,ads.id.name].indexOf(JSON.parse(key)[1])>=0)return null;
    var returned=statements[statements.length-1].argument;
    if(!returned||returned.type!=='LogicalExpression'||returned.operator!=='&&'||!adLookup(returned.right,ads.id.name,'some',id))return null;
    var test=returned.left;
    if(test.type!=='UnaryExpression'||test.operator!=='!'||test.argument.type!=='UnaryExpression'||test.argument.operator!=='!')return null;
    var terms=conjunction(test.argument.argument);
    if(terms.length!==4||!ident(terms[0],ads.id.name)||!lengthPositive(terms[1],ads.id.name)||!ident(terms[2],id)||!lengthPositive(terms[3],id))return null;
    // Keep the original store call: its shared initialization is not proven
    // ad-exclusive. Remove only the confirmed advertisement read/lookup.
    return '{'+body.slice(store.init.start,store.init.end)+';return false;}';
  }
  function lengthCompare(n,id,operators){return n&&n.type==='BinaryExpression'&&operators.indexOf(n.operator)>=0&&
    ((zero(n.left)&&isPath(n.right,id,['length']))||(isPath(n.left,id,['length'])&&zero(n.right)));}
  function adGetter(f){
    var statements=f.body.body,id=f.params[0].name,guard=statements[0];if(!guard||guard.type!=='IfStatement'||guard.alternate)return null;
    if(statements.length===1){
      if(guard.test.type!=='LogicalExpression'||guard.test.operator!=='&&'||!ident(guard.test.left,id)||!lengthCompare(guard.test.right,id,['!=','!=='])||guard.consequent.type!=='BlockStatement')return null;
      statements=guard.consequent.body;
    }else{
      if(statements.length!==3||guard.test.type!=='LogicalExpression'||guard.test.operator!=='||'||guard.test.left.type!=='UnaryExpression'||guard.test.left.operator!=='!'||!ident(guard.test.left.argument,id)||!lengthCompare(guard.test.right,id,['==','==='])||guard.consequent.type!=='ReturnStatement'||guard.consequent.argument)return null;
      statements=statements.slice(1);
    }
    if(statements.length!==2||statements[0].type!=='VariableDeclaration'||statements[0].declarations.length!==1||statements[1].type!=='ReturnStatement')return null;
    var declaration=statements[0].declarations[0],read=declaration.init,returned=statements[1].argument;
    if(declaration.id.type!=='Identifier'||declaration.id.name===id||!read||read.type!=='MemberExpression'||read.object.type!=='ThisExpression'||prop(read)!=='appAdvertisements'||!returned||returned.type!=='ConditionalExpression')return null;
    var list=declaration.id.name,terms=conjunction(returned.test),fallback=returned.alternate;
    if(terms.length!==2||!ident(terms[0],list)||!lengthPositive(terms[1],list)||!adLookup(returned.consequent,list,'find',id)||!fallback||fallback.type!=='UnaryExpression'||fallback.operator!=='void'||!zero(fallback.argument))return null;
    return '{return void 0;}';
  }
  function shadows(f,names){return f.id&&names.indexOf(f.id.name)>=0||(f.params||[]).some(function(p){return p.type!=='Identifier'||names.indexOf(p.name)>=0;})||nodes(f.body,function(n){return (n.type==='VariableDeclarator'||n.type==='FunctionDeclaration')&&n.id&&n.id.type==='Identifier'&&names.indexOf(n.id.name)>=0;},false).length>0;}
  function patch(node,text){edits.push({s:node.start,e:node.end,r:text});}
  try{
    var ast=admMediaAcorn().parse(body,{ecmaVersion:'latest'}),functions=[],webpack=false,adGetters=[],brandFound=false,adWords=Object.create(null);
    walk(ast,function(n){if(fn(n))functions.push(n);
      if(adProbe){
        if(n.type==='Property'&&!n.computed&&prop(n)==='appName'&&literal(n.value,brand))brandFound=true;
        if(n.type==='Literal'&&typeof n.value==='string')adWords[n.value]=true;
        if((n.type==='Property'||n.type==='MemberExpression')&&typeof prop(n)==='string')adWords[prop(n)]=true;
        if(n.type==='Property'&&!n.computed&&n.kind==='init'&&prop(n)==='getAdvertiseById'&&fn(n.value))adGetters.push(n.value);
      }if(n.type==='MemberExpression'&&n.object.type==='Identifier'&&n.object.name==='self'&&prop(n)==='webpackChunkmovie')webpack=true;});
    if(!webpack)return done('not-applicable');
    var adGuard=adProbe&&brandFound&&adGetters.length>0&&adWords.FLOATING_WINDOW&&adWords.VOD_START;
    functions.forEach(function(f){
      if(adGuard&&!f.async&&!f.generator&&f.body.type==='BlockStatement'&&f.params.length===1&&f.params[0].type==='Identifier'){
        var replacement=adGetters.indexOf(f)>=0?adGetter(f):adPredicate(f);
        if(replacement){patch(f.body,replacement);adFunctions++;return;}
      }
      if(f.async||f.generator||f.type==='FunctionDeclaration'||f.body.type!=='BlockStatement')return;
      var text=body.slice(f.body.start,f.body.end);
      if(text.indexOf('/v2/config/units.capi')<0&&text.indexOf('ad_last_shown_time')<0)return;
      var own=nodes(f.body,function(){return true;},true),bindings=directDeclarations(f);
      // Locate the actual HTTP function through its own URL/method bindings,
      // never through a webpack export alias such as "so".
      var urls=Object.keys(bindings).filter(function(k){return literal(bindings[k].init,'/v2/config/units.capi');});
      var methods=Object.keys(bindings).filter(function(k){return literal(bindings[k].init,'get');});
      if(urls.length===1&&methods.length===1){
        var requests=own.filter(function(n){if(n.type!=='CallExpression'||n.arguments.length!==1||n.arguments[0].type!=='ObjectExpression')return false;
          var p=Object.create(null),valid=true;n.arguments[0].properties.forEach(function(q){var key=prop(q);if(q.type!=='Property'||q.computed||q.method||q.kind!=='init'||p[key]||['baseURL','url','method','headers','data','params'].indexOf(key)<0)valid=false;else p[key]=q.value;});if(!valid)return false;
          return p.url&&p.url.type==='Identifier'&&p.url.name===urls[0]&&p.method&&p.method.type==='Identifier'&&p.method.name===methods[0]&&p.headers&&p.baseURL&&nodes(p.baseURL,function(x){return x.type==='MemberExpression'&&prop(x)==='getCacheUrl';},true).length===1;
        });
        var mutated=own.some(function(n){return (n.type==='AssignmentExpression'&&n.left.type==='Identifier'&&[urls[0],methods[0]].indexOf(n.left.name)>=0)||(n.type==='UpdateExpression'&&n.argument.type==='Identifier'&&[urls[0],methods[0]].indexOf(n.argument.name)>=0);});
        var endpoints=own.filter(function(n){return n.type==='Literal'&&typeof n.value==='string'&&/^\/.*\.capi$/.test(n.value);});
        if(requests.length===1&&!mutated&&endpoints.length===1){patch(f.body,'{return Promise.resolve({data:[]});}');units++;}
      }
      var cache=Object.keys(bindings).filter(function(k){return literal(bindings[k].init,'ad_last_shown_time');});
      if(cache.length!==1)return;
      var returns=f.body.body.filter(function(n){return n.type==='ReturnStatement';});if(returns.length!==1)return;
      var returned=returns[0].argument;if(returned&&returned.type==='SequenceExpression')returned=returned.expressions[returned.expressions.length-1];
      if(!returned||returned.type!=='ObjectExpression')return;
      var fields=Object.create(null),returnKeys=Object.create(null),validReturn=true;returned.properties.forEach(function(p){var key=prop(p);if(p.type!=='Property'||p.computed||p.method||p.kind!=='init'||returnKeys[key])validReturn=false;else{returnKeys[key]=true;if(p.value.type==='Identifier')fields[key]=p.value.name;}});if(!validReturn)return;
      if(!['data','isAdVisible','countdown','onClickRight','onClickAtMagnet','rightText'].every(function(k){return fields[k]&&bindings[fields[k]];}))return;
      var data=fields.data,visible=fields.isAdVisible,count=fields.countdown;
      var dataInit=bindings[data].init,visibleInit=bindings[visible].init,countInit=bindings[count].init;
      if(!sameFactory(dataInit,visibleInit)||!sameFactory(dataInit,countInit)||dataInit.arguments.length!==0||visibleInit.arguments.length!==1||value(visibleInit.arguments[0])!==false||countInit.arguments.length!==1||typeof value(countInit.arguments[0])!=='number'||value(countInit.arguments[0])<0||value(countInit.arguments[0])>60)return;
      var locals=Object.keys(bindings).filter(function(k){var v=bindings[k].init;return fn(v)&&v.body.type==='BlockStatement'&&!v.async&&!v.generator;});
      var stops=locals.filter(function(k){var v=bindings[k].init,all=calls(v.body,function(){return true;},true);if(all.length!==1)return false;
        var c=all[0];if(c.callee.type!=='Identifier'||c.callee.name!=='clearInterval'||c.arguments.length!==1)return false;
        var timer=chain(c.arguments[0]),assignments=nodes(v.body,function(n){return n.type==='AssignmentExpression';},true);
        return timer&&timer.keys.join('.')==='value'&&bindings[timer.name]&&sameFactory(dataInit,bindings[timer.name].init)&&bindings[timer.name].init.arguments.length===0&&assignments.length===1&&isPath(assignments[0].left,timer.name,['value'])&&(literal(assignments[0].right,null)||assignments[0].right.type==='UnaryExpression'&&assignments[0].right.operator==='void')&&nodes(v.body,function(n){return n.type==='UpdateExpression';},true).length===0;
      });if(stops.length!==1)return;
      var stop=stops[0],protectedNames=[data,visible,count,stop];
      if(nodes(f.body,function(n){return n.type==='AssignmentExpression'&&n.left.type==='Identifier'&&protectedNames.indexOf(n.left.name)>=0;},false).length)return;
      var initializers=locals.filter(function(k){var v=bindings[k].init;if(v.params.length!==1||v.params[0].type!=='Identifier'||shadows(v,protectedNames))return false;var name=v.params[0].name;
        return ['splash','video','dhz','interval'].every(function(key){return nodes(v.body,function(n){return isPath(n,name,['units',key]);},true).length>0;})&&calls(v.body,function(c){return c.callee.type==='Identifier'&&c.callee.name===stop;},true).length>0&&calls(v.body,function(c){return isPath(c.callee,'localStorage',['getItem'])&&c.arguments.length===1&&c.arguments[0].type==='Identifier'&&c.arguments[0].name===cache[0];},true).length===1;
      });
      var dispatchers=locals.filter(function(k){var v=bindings[k].init;if(v.params.length!==2||v.params[1].type!=='Identifier'||shadows(v,protectedNames))return false;var name=v.params[1].name;
        return ['type','splash','video','dhz'].every(function(key){return nodes(v.body,function(n){return isPath(n,name,[key]);},true).length>0;})&&nodes(v.body,function(n){return n.type==='SwitchStatement'&&['splash','video','dhz'].every(function(key){return n.cases.some(function(c){return literal(c.test,key);});});},true).length===1&&nodes(v.body,function(n){return n.type==='AssignmentExpression'&&isPath(n.left,visible,['value'])&&value(n.right)===false;},true).length>0;
      });if(initializers.length!==1||dispatchers.length!==1||initializers[0]===dispatchers[0])return;
      // The fetched resource envelope must feed both the exposed data ref and
      // setNetdisks inside the same .then callback. No account/API guessing.
      var responses=[];
      Object.keys(bindings).forEach(function(k){var v=bindings[k].init;if(!fn(v))return;
        calls(v.body,function(c){if(c.callee.type!=='MemberExpression'||prop(c.callee)!=='then'||c.arguments.length!==1||!fn(c.arguments[0]))return false;
          var cb=c.arguments[0];if(cb.async||cb.generator||cb.params.length!==1||cb.params[0].type!=='Identifier'||shadows(cb,[data]))return false;var name=cb.params[0].name;
          var assigns=nodes(cb.body,function(n){return n.type==='AssignmentExpression'&&isPath(n.left,data,['value'])&&isPath(n.right,name,['data']);},true);
          var netdisks=calls(cb.body,function(call){return call.callee.type==='MemberExpression'&&prop(call.callee)==='setNetdisks'&&call.arguments.length===1&&isPath(call.arguments[0],name,['data','netdisk']);},true);
          if(assigns.length===1&&netdisks.length===1)responses.push(assigns[0].right);return false;
        },false);
      });if(responses.length!==1)return;
      var reset='{'+visible+'.value=false;'+count+'.value=0;'+stop+'();}';
      patch(bindings[initializers[0]].init.body,reset);patch(bindings[dispatchers[0]].init.body,reset);
      patch(countInit.arguments[0],'0');patch(responses[0],'__forAdmDownloadData('+body.slice(responses[0].start,responses[0].end)+')');
      if(result.helpers.indexOf('download')<0)result.helpers.push('download');downloads++;
    });
    if(Date.now()-started>600)throw Error('budget');
    edits.sort(function(a,b){return a.s-b.s;});for(var i=1;i<edits.length;i++)if(edits[i].s<edits[i-1].e)throw Error('overlap');
    var out=body;for(var j=edits.length-1;j>=0;j--)out=out.slice(0,edits[j].s)+edits[j].r+out.slice(edits[j].e);
    result.body=out;return done(edits.length?'modified':'no-match');
  }catch(error){result.helpers=[];units=0;downloads=0;adFunctions=0;edits=[];return done(error.message==='budget'?'budget-limit':'rejected');}
}

admRun([{"id":"yqk-qntv","adapter":"yqk","output":{"script":"yqk-qntv/ad-clean.js","conf":"yqk-qntv/quantumult-x-snippet.conf"},"jsonPolicies":[{"endpoint":"/adInfo/getPageAd$","when":{"path":"data","type":"object"},"ops":[{"op":"set","path":"data.floatAd","value":null,"create":true},{"op":"set","path":"data.popupAd","value":null,"create":true}]},{"endpoint":"/adInfo/getChatAd$","when":{"path":"data","type":"array"},"ops":[{"op":"clearArray","path":"data"}]},{"endpoint":"/adInfo/getTopicAd$","when":{"path":"data.topicAdList","type":"array"},"ops":[{"op":"clearArray","path":"data.topicAdList"}]},{"endpoint":"/(?:vodInfo/getVodPauseAd|adInfo/getTextAd)$","when":null,"ops":[{"op":"set","path":"data","value":null,"create":true}]},{"endpoint":"/(?:vodInfo/getVodBodyAd|adInfo/(?:getSearchAd|getUserCenterAd))$","when":{"path":"data","type":"array"},"ops":[{"op":"clearArray","path":"data"}]},{"endpoint":"/vodInfo/index$","when":{"path":"data.playerList","type":"array"},"ops":[{"op":"set","path":"data.startAd","value":null,"create":true}]},{"endpoint":"/basic/init$","when":{"path":"data.startAdList","type":"array"},"ops":[{"op":"clearArray","path":"data.startAdList"},{"op":"set","path":"data.startAdShowTime","value":0,"create":true}]},{"endpoint":"/home/body$","when":{"path":"data.adList","type":"array"},"ops":[{"op":"clearArray","path":"data.adList"}]},{"endpoint":"/home/firstScreen$","when":{"any":[{"path":"data.focusAdList","type":"array"},{"path":"data.hotMudleList","type":"array"}]},"ops":[{"op":"set","path":"data.focusAdList","value":[],"create":true},{"op":"filterArray","path":"data.hotMudleList","field":"adAction","numeric":true,"exclude":[1,2,8,10,11]}]}],"jsRules":[{"asset":"entry","requires":["class:\"startup-ad\"","/adInfo/getPageAd","useHttp={get:"],"groups":[[["m.value=X.value.data.startAdList||[]","m.value=[]"],["z.floatAd&&R.name!=\"play-play\"","false&&R.name!=\"play-play\""]]],"inject":[["transform:r=>typeof r==\"string\"?JSON.parse(r):r","transform:r=>__forAdmYqkClean(r,e)",3]]},{"asset":"_play_","requires":["name:\"VideoStartAd\"","getVodPauseAd({vodId:T","getVideoDetail({vodId:T"],"groups":[[["N.value=t.value.data,m.value","N.value=t.value.data,N.value.startAd=null,m.value",2],["Ga.value=t.value.data,ta.value=!!t.value.data","Ga.value=null,ta.value=!1"],["e.result&&(Nt.value=t.value.data)},jt=i()","e.result&&(Nt.value=[])},jt=i()"],["e.result&&(jt.value=t.value.data)};let ga=","e.result&&(jt.value=null)};let ga="]]]}],"diagnostics":true,"bindings":[{"host":"yz(?:y)?\\d{4,6}\\.(?:bzy42ezt\\.com|zazy3mc5\\.com|7k5jb8t9\\.com|3nyk7h9o\\.com|jba2yo1c\\.com|hzkeka49\\.com|q8nsderug\\.com|o5r52at9v\\.com|tgs2hl4ut\\.com|goi6lhmry\\.com|6vh3qyu9x\\.com)","routes":[{"kind":"json","path":"/v[12]/api/(?:basic/init|home/(?:body|firstScreen)|adInfo/(?:getPageAd|getTextAd|getSearchAd|getUserCenterAd|getChatAd|getTopicAd)|vodInfo/(?:index|getVodBodyAd|getVodPauseAd))(?:\\?.*)?$"}]},{"host":"(?:|www\\.)(?:yqk|qntv)\\d+\\.app","routes":[{"kind":"js","path":"/_nuxt/(?:entry|_play_)\\.[a-zA-Z0-9]+\\.js(?:\\?.*)?$"}]}]},{"id":"ycblcw","adapter":"declarative","output":{"script":"ycblcw/ycblcw-ad-clean.js","conf":"ycblcw/quantumult-x-snippet.conf"},"actions":[{"kind":"js","op":"setBody","value":"/* Dedicated click-overlay and redirect advertising disabled. */"},{"kind":"html","op":"removeElements","requires":["/template/buka/"],"bodyPattern":"<html[\\s>]","selector":{"tag":"script","attr":"src","pattern":"^(?:https?:)?(?://(?:www\\.|m\\.)?ycblcw\\.com)?/dedg/cs13341\\.js(?:[?#].*)?$"}},{"kind":"html","op":"removeElements","requires":["/template/buka/"],"bodyPattern":"<html[\\s>]","selector":{"tag":"a","attr":"href","pattern":"^(?:https?:)?//app2\\.zstv47\\.com(?:[/?#].*)?$"}}],"diagnostics":true,"bindings":[{"host":"(?:|www\\.|m\\.)(?:ycblcw\\.com)","routes":[{"kind":"js","path":"/dedg/cs13341\\.js(?:\\?.*)?$"},{"kind":"html","path":"/(?:[^?#]*\\.html)?(?:\\?.*)?$"}]}]},{"id":"souju-ai","adapter":"souju","output":{"script":"souju-ai/souju-ad-clean.js","conf":"souju-ai/quantumult-x-snippet.conf"},"snapshotWhen":{"all":[{"path":"object","equals":"app.experience_snapshot"},{"path":"placements","type":"object"}]},"snapshotOps":[{"op":"clearArray","path":"placements.splash_screen.items"},{"op":"clearArray","path":"placements.showcase_grid.items"},{"op":"set","path":"placements.player_info.enabled","value":false,"create":true,"when":{"path":"placements.player_info","type":"object"}},{"op":"set","path":"placements.player_info.default_ad_targeting.enabled","value":false,"create":true,"when":{"path":"placements.player_info","type":"object"}},{"op":"clearArray","path":"placements.player_info.items"},{"op":"clearArray","path":"placements.player_info.banner_items"},{"op":"clearArray","path":"placements.player_info.grid_items"}],"components":[{"prefix":"global-player-host-","name":"Cp","requires":["qr(\"player_info\")","creative_daily_rotation_limit"]},{"prefix":"global-player-host-","name":"ti","requires":["movie-player-info-ad-grid"]},{"prefix":"global-player-host-","name":"qu","requires":["movie-player-info-ad-banner-shell"]},{"prefix":"main-","name":"T0","requires":["app-startup-ad","跳过"]},{"prefix":"global-player-host-","name":"Sp","requires":["qr(\"player_info\")","movie-player-info-flip","i.jsx(\"div\",{className:s,\"data-backdrop-effect\":r,children:e})"],"replacement":"function Sp({children:e,frontBackdropEffect:r,frontClassName:s}){return i.jsx(\"div\",{className:s,\"data-backdrop-effect\":r,children:e})}"},{"prefix":"global-player-host-","name":"em","requires":["movie-player-top-grid-ad","播放器顶部广告"]}],"runtime":{"prefix":"movie-card-runtime-","name":"As","requires":["splash_screen","player_info","showcase_grid"],"pairs":[["n=en(t.splash_screen,\"banner\")","n=en({...t.splash_screen,items:[]},\"banner\")",1],["o=en(t.showcase_grid,\"grid\")","o=en({...t.showcase_grid,items:[]},\"grid\")",1],["u=en({...a,layout:c===\"grid\"?\"grid\":\"banner\"})","u=en({...a,items:[],layout:c===\"grid\"?\"grid\":\"banner\"})",1],["enabled:a.enabled!==!1","enabled:!1",1],["banner_items:un(a.banner_items)??u.items","banner_items:[]",1],["grid_items:un(a.grid_items)??u.items","grid_items:[]",1]]},"diagnostics":true,"bindings":[{"host":"(?:ai\\.baipiaozhe\\.com|souju\\.ai|kanju3\\.com|www\\.kanju3\\.com)","routes":[{"kind":"json","path":"/v1/[^?#]*(?:[?#].*)?$"},{"kind":"js","path":"/assets/(?:global-player-host-[^/?]+|movie-card-runtime-[^/?]+|main-[^/?]+)\\.js(?:[?#].*)?$"}]}]},{"id":"4kvm","adapter":"declarative","output":{"script":"4kvm/4kvm-ad-clean.js","conf":"4kvm/quantumult-x-snippet.conf"},"actions":[{"kind":"js","op":"replaceRegex","requires":["artplayerPluginAds({"],"pattern":"this\\.prerollAdEnabled=!0","value":"this.prerollAdEnabled=!1"},{"kind":"js","op":"replaceRegex","requires":["artplayerPluginAds({"],"pattern":"this\\.prerollAdEnabled&&","value":"false&&"},{"kind":"html","op":"removeElements","bodyPattern":"<html[\\s>]","selector":{"tag":"div","attr":"class","token":"ad-item"}},{"kind":"html","op":"removeAttributes","bodyPattern":"<html[\\s>]","attributePattern":"^data-preroll-ad-[\\w-]+$"}],"diagnostics":true,"bindings":[{"host":"(?:|www\\.)(?:4kvms\\.org|4kvms\\.com|4kvm\\.top|4kvm\\.cc|4kvm\\.me|4kvm\\.org|4kvm\\.tv|4kvm\\.net|4kvm\\.pro|4kvm\\.com)","routes":[{"kind":"js","path":"/static/js/dist/app\\.ultra\\.min\\.[^/?]+\\.js(?:\\?.*)?$"},{"kind":"html","path":"/(?:play/[^/?]+)?(?:\\?.*)?$"}]}]},{"id":"auete","adapter":"declarative","output":{"script":"auete/ad-clean.js","conf":"auete/quantumult-x-snippet.conf"},"actions":[{"kind":"js","op":"setBody","bodyPattern":"^(?!\\s*(?:<!doctype|<html|<body)\\b)","value":"/* For-ADM: dedicated Auete page advertising module disabled. */"},{"kind":"html","requires":["Auete","/js/common.js"],"bodyPattern":"<html[\\s>]","op":"removeElements","selector":{"tag":"script","attr":"src","pattern":"^(?:https?:)?(?://(?:www\\.)?(?:aeete\\.com|au1080\\.top))?/js/mcenter/(?:tbxf|tbtl|tlbf|dibu|dbtl)\\.js(?:[?#].*)?$"}}],"diagnostics":true,"bindings":[{"host":"(?:|www\\.)(?:aeete\\.com|au1080\\.top)","routes":[{"kind":"js","path":"/js/mcenter/(?:tbxf|tbtl|tlbf|dibu|dbtl)\\.js(?:\\?.*)?$"},{"kind":"html","path":"/(?:[^?#]*/|[^?#]*\\.html)?(?:\\?.*)?$"}]}]},{"id":"eboyang","adapter":"declarative","output":{"script":"eboyang/ad-clean.js","conf":"eboyang/quantumult-x-snippet.conf"},"actions":[{"kind":"js","op":"setBody","requires":["var c=","new Function(t)()","//le1008"],"value":"/* For-ADM: dedicated eboyang bottom-overlay advertising loader disabled. */"},{"kind":"html","op":"removeElements","requires":["一起看影院","/templets/qiqino5/"],"selector":{"tag":"script","attr":"src","pattern":"^(?:https?:)?(?://(?:www\\.)?eboyang\\.com)?/dedg/le1008\\.js(?:[?#].*)?$"}},{"kind":"html","op":"removeElements","requires":["一起看影院","/templets/qiqino5/"],"selector":{"tag":"a","attr":"href","pattern":"^(?:https?:)?//app3\\.qingning9\\.com(?:[/?#].*)?$"}}],"diagnostics":true,"bindings":[{"host":"(?:|www\\.)(?:eboyang\\.com)","routes":[{"kind":"js","path":"/dedg/le1008\\.js(?:\\?.*)?$"},{"kind":"html","path":"/(?:index\\.html|(?:bovod|bovideo|vodlist)/[0-9-]+\\.html|(?:search|gbook)\\.php)?(?:\\?.*)?$"}]}]},{"id":"juyeye","adapter":"declarative","output":{"script":"juyeye/ad-clean.js","conf":"juyeye/quantumult-x-snippet.conf"},"actions":[{"kind":"html","op":"removeInlineScripts","requires":["/mxtheme/js/home.js","var maccms=","www.juyeye.cc"],"scriptRequires":["!function(){function a(a){var b={","new Function(b)()","`.substr(10))","YTTJ4TLR","1n0n"]},{"kind":"html","op":"replaceInlineScripts","requires":["/mxtheme/js/home.js","var maccms=","www.juyeye.cc"],"scriptRequires":["var system = {};","navigator.platform","system.ispc =","navigator.userAgent.match(/spider|iPad|iPhone|iPod|Android/i) == null;","if (system.win || system.mac || system.ispc) {"],"pairs":[["window.location.href = \"../404.html\";","/* For-ADM: desktop 404 redirect disabled. */",1]]}],"diagnostics":true,"bindings":[{"host":"(?:www\\.juyeye\\.cc)","routes":[{"kind":"html","path":"/(?:index\\.html|(?:voddetail|vodplay|vodtype|vodshow|vodsearch)/[^/?#]+\\.html)?(?:\\?.*)?$"}]}]},{"id":"zhuiyingmiao","adapter":"declarative","output":{"script":"zhuiyingmiao/ad-clean.js","conf":"zhuiyingmiao/quantumult-x-snippet.conf"},"actions":[{"kind":"html","op":"removeElements","requires":["var maccms=","/mxtheme/js/home.js","zhuiyingmiao5.com"],"selector":{"tag":"div","attr":"class","token":"module-adslist"}}],"diagnostics":true,"bindings":[{"host":"(?:zhuiyingmiao5\\.com|www\\.zhuiyingmiao5\\.com)","routes":[{"kind":"html","path":"/(?:index\\.html|(?:voddetail|vodtype|vodshow|vodsearch)/[^/?#]+\\.html)?(?:\\?.*)?$"}]}]},{"id":"yxxq","adapter":"declarative","output":{"script":"yxxq/ad-clean.js","conf":"yxxq/quantumult-x-snippet.conf"},"actions":[{"kind":"html","op":"removeElements","requires":["var maccms=","/mxtheme/js/home.js","/static/js/site-ads.js"],"selector":{"tag":"li","attr":"data-ad-slot","pattern":"^[a-z][a-z0-9_]*$"}},{"kind":"html","op":"removeElements","requires":["var maccms=","/mxtheme/js/home.js","/static/js/site-ads.js"],"selector":{"tag":"a","attr":"data-ad-slot","pattern":"^[a-z][a-z0-9_]*$"}},{"kind":"html","op":"removeElements","requires":["var maccms=","/mxtheme/js/home.js","/static/js/site-ads.js"],"selector":{"tag":"div","attr":"data-ad-slot","pattern":"^[a-z][a-z0-9_]*$"}},{"kind":"html","op":"removeInlineScripts","requires":["var maccms=","/mxtheme/js/home.js","/static/js/site-ads.js"],"scriptRequires":["window.MAC_LMGG_SOURCE_MONITOR =","raw_mobile_non_home","mxpro_lmgg_raw"]},{"kind":"html","op":"removeInlineScripts","requires":["var maccms=","/mxtheme/js/home.js","/static/js/site-ads.js"],"scriptRequires":["window.MAC_LMGG_COOLDOWN =","rawSourceB64:","raw_mobile_non_home","mxpro_lmgg_raw"]},{"kind":"html","op":"removeElements","requires":["var maccms=","/mxtheme/js/home.js","/static/js/site-ads.js"],"selector":{"tag":"script","attr":"src","pattern":"^(?:(?:https?:)?//(?:www\\.yxxq(?:65|35|51|52|53|54|55|56|57|59|61|62|63|64|41|25)\\.cc))?/static/js/(?:lmgg-source-monitor|lmgg2-after-click)\\.js(?:\\?.*)?$"}},{"kind":"html","op":"removeElements","requires":["var maccms=","/mxtheme/js/home.js","/static/js/site-ads.js"],"selector":{"tag":"script","attr":"src","pattern":"^(?:(?:https?:)?//(?:www\\.yxxq(?:65|35|51|52|53|54|55|56|57|59|61|62|63|64|41|25)\\.cc))?/static/js/site-ads\\.js(?:\\?.*)?$"}},{"kind":"js","op":"setBody","requires":["__MAC_SITE_ADS_READY__","function initFloat()","function initNavAds()","function initAdModal()"],"value":"/* For-ADM: verified YXXQ advertising module disabled. */"},{"kind":"js","op":"setBody","requires":["window.MAC_LMGG_COOLDOWN","function injectLmggRawIfAllowed()","rawSourceB64","function injectHtmlFallback(html)"],"value":"/* For-ADM: verified YXXQ mobile ad injector disabled. */"},{"kind":"js","op":"setBody","requires":["window.MAC_LMGG_SOURCE_MONITOR","function trackTouch(event)","function largestClickableArea()","function sendAnalytics(action, props)"],"value":"/* For-ADM: verified YXXQ mobile ad monitor disabled. */"}],"diagnostics":true,"bindings":[{"host":"(?:www\\.yxxq(?:65|35|51|52|53|54|55|56|57|59|61|62|63|64|41|25)\\.cc)","routes":[{"kind":"html","path":"/(?:[^?#]*\\.html)?(?:\\?.*)?$"},{"kind":"js","path":"/static/js/(?:site-ads|lmgg-source-monitor|lmgg2-after-click)\\.js(?:\\?.*)?$"}]}]},{"id":"qlplayer","adapter":"declarative","output":{"script":"qlplayer/ad-clean.js","conf":"qlplayer/quantumult-x-snippet.conf"},"diagnostics":true,"actions":[{"kind":"js","op":"replaceGroup","requires":["async function init()","function showPreRoll()","function showPauseAd()","const { url, type } = await resolveVideo();","initPlayer(url, type);"],"pairs":[["if (playerConfig.ads.pre_roll.enabled) {","if (false /* For-ADM: pre-roll disabled */) {",1],["if (playerConfig.ads.pause.enabled) {","if (false /* For-ADM: pause ad disabled */) {",1]]}],"bindings":[{"host":"(?:svip\\.qlplayer\\.cyou)","routes":[{"kind":"js","path":"/assets/player\\.js(?:\\?.*)?$"}]}]},{"id":"qingning-player","adapter":"declarative","output":{"script":"qingning-player/ad-clean.js","conf":"qingning-player/quantumult-x-snippet.conf"},"diagnostics":true,"actions":[{"kind":"html","op":"replaceInlineScripts","requires":["/api/videojs/lang/zh-CN.js","video-js","app3.qingning9.com"],"scriptRequires":["function createSuperLabel(url, id)","videojs('video', options, function onPlayerReady()","this.on('error', function()","createSuperLabel('https://app3.qingning9.com?sc=wap_jztv2&src=-2&ref='+ encodeURIComponent(srcRef) + '&p=' + encodeURIComponent(url), 'vjs_modal_dialog_content_t_id')"],"pairs":[["createSuperLabel('https://app3.qingning9.com?sc=wap_jztv2&src=-2&ref='+ encodeURIComponent(srcRef) + '&p=' + encodeURIComponent(url), 'vjs_modal_dialog_content_t_id')","void 0 /* For-ADM: error promotion disabled */",1]]},{"kind":"html","op":"replaceInlineScripts","requires":["/api/videojs/lang/zh-CN.js","video-js","app2.zstv47.com"],"scriptRequires":["function createSuperLabel(url, id)","videojs('video', options, function onPlayerReady()","this.on('error', function()","createSuperLabel('https://app2.zstv47.com?sc=wap_jztv3&src=-2&ref='+ encodeURIComponent(srcRef) + '&p=' + encodeURIComponent(url), 'vjs_modal_dialog_content_t_id')"],"pairs":[["createSuperLabel('https://app2.zstv47.com?sc=wap_jztv3&src=-2&ref='+ encodeURIComponent(srcRef) + '&p=' + encodeURIComponent(url), 'vjs_modal_dialog_content_t_id')","void 0 /* For-ADM: error promotion disabled */",1]]},{"kind":"html","op":"removeElements","requires":["//djs.imgdianyingoss.com/js/ds/ds.css","main-v-player-main","ds-video-player-main-sub"],"selector":{"tag":"a","attr":"href","pattern":"^(?:https?:)?//(?:app3\\.qingning9\\.com|app2\\.zstv47\\.com)(?:[/?#].*)?$"}}],"bindings":[{"host":"(?:tv\\.qingning(?:88|77)\\.com)","routes":[{"kind":"html","path":"/api/publicApi\\.php(?:\\?.*)?$"}]}]},{"id":"555-movie","adapter":"declarative","output":{"script":"555-movie/ad-clean.js","conf":"555-movie/quantumult-x-snippet.conf"},"actions":[{"kind":"html","op":"removeInlineScripts","requires":["var maccms","www.555dy.net","data-cdn-origin-assets"],"scriptRequires":["document.getElementById('d693d6351')","document.getElementById('c2f670cd2')","document.getElementById('c2f670cd')","Object.values(JSON.parse(atob(encodedContent)))","setTimeout(renderContent, 2000)"]},{"kind":"html","op":"removeElements","requires":["var maccms","www.555dy.net","data-cdn-origin-assets"],"selector":{"tag":"script","attr":"id","exact":"d693d6351"}},{"kind":"html","op":"removeElements","requires":["var maccms","www.555dy.net","data-cdn-origin-assets"],"selector":{"tag":"div","attr":"id","exact":"c2f670cd2"}},{"kind":"html","op":"removeElements","requires":["var maccms","www.555dy.net","data-cdn-origin-assets"],"selector":{"tag":"div","attr":"id","exact":"c2f670cd"}},{"kind":"html","op":"removeElements","requires":["var maccms","www.555dy.net","data-cdn-origin-assets"],"selector":{"tag":"script","attr":"id","exact":"iYmIuMjZyeS5"}},{"kind":"html","op":"removeElements","requires":["var maccms","www.555dy.net","data-cdn-origin-assets"],"selector":{"tag":"div","attr":"class","token":"small-icon-container"}},{"kind":"html","op":"removeElements","requires":["var maccms","www.555dy.net","data-cdn-origin-assets"],"selector":{"tag":"a","attr":"href","pattern":"^https://(?:55kp2\\.com|55dy23\\.com)/d1/(?:[?#].*)?$"}},{"kind":"js","op":"replaceGroup","requires":["#iYmIuMjZyeS5","JSON.parse(atob(Y))","small-icon-intro-placeholder","Object.keys(H).forEach(B=>"],"pairs":[["var Y=$(\"#iYmIuMjZyeS5\").data(\"encoded\");","var Y=null; /* For-ADM: 555 promotion grid disabled. */",1]]}],"diagnostics":true,"bindings":[{"host":"(?:wu5mv\\.com|www\\.wu5mv\\.com)","routes":[{"kind":"html","path":"/(?:[^?#]*\\.html)?(?:\\?.*)?$"}]},{"host":"(?:|www\\.)(?:5dy)\\d+\\.vip","routes":[{"kind":"html","path":"/(?:[^?#]*\\.html)?(?:\\?.*)?$"}]},{"host":"(?:|www\\.)(?:55dy)\\d+\\.top","routes":[{"kind":"html","path":"/(?:[^?#]*\\.html)?(?:\\?.*)?$"}]},{"host":"(?:|www\\.)(?:555k|55kp)\\d+\\.com","routes":[{"kind":"html","path":"/(?:[^?#]*\\.html)?(?:\\?.*)?$"}]},{"host":"(?:eliteres\\.fanruan\\.com)","routes":[{"kind":"js","path":"/office/2026/09/24/5217868f-8244-4d9f-8eae-1028bcc2c2a7\\.js(?:\\?.*)?$"}]}]},{"id":"dyls","adapter":"declarative","output":{"script":"dyls/ad-clean.js","conf":"dyls/quantumult-x-snippet.conf"},"jsonRootGuard":{"all":[{"path":"msg","equals":"获取成功"},{"path":"data","type":"array"}]},"jsonPolicies":[{"endpoint":"^/api/v[0-9]+/[^?#]+$","when":{"path":"data","type":"array"},"ops":[{"op":"filterArray","path":"data","field":"layout","exclude":["advert_self"]},{"op":"mapArray","path":"data","itemWhen":{"all":[{"path":"layout","equals":"index_recommend_carousel"},{"path":"list","type":"array"}]},"ops":[{"op":"filterArray","path":"list","field":"type","exclude":[3]}]}]}],"actions":[{"kind":"js","op":"replaceGroup","requires":["landing-ad-image","function Rt({dispatch:e,panding:t,cachedLandingAds:n","app-shell-root relative","x.hasSeenLanding"],"pairs":[["function vt(e){return e?.data?.start?.find(e=>e?.data?.image)||null}","function vt(e){return null}",1],["vt(n)&&e(re(!0))","e(re(!1))",1],["panding:o,isShowingDetails:s}=n(e=>e.model),[c]","panding:__forAdmLandingState,isShowingDetails:s}=n(e=>e.model),o=!1,[c]",1],["navigator.serviceWorker.register(t,{scope:`/`,updateViaCache:`none`}).catch(()=>{})","navigator.serviceWorker.register(t+(t.includes(`?`)?`&`:`?`)+`for_adm=dyls-v2-caf93702bc87`,{scope:`/`,updateViaCache:`none`}).then(e=>e.update()).catch(()=>{})",1]],"helper":"cache"},{"kind":"js","op":"replaceGroup","requires":["`/advert/config`","cacheKey:o.adsQuery","fetcher:dt","refetchAds:e.refetch"],"pairs":[["export{_t as a,X as i,yt as n,ht as o,gt as r,bt as s,vt as t};","function __forAdmLoadAds(){return Promise.resolve({msg:`获取成功`,data:{}})}function __forAdmAdsHook(){return{data:{msg:`获取成功`,data:{}},isLoading:!1,isFetching:!1,error:null,refetchAds:__forAdmLoadAds}}export{__forAdmAdsHook as a,X as i,yt as n,ht as o,gt as r,bt as s,__forAdmLoadAds as t};",1]]},{"kind":"js","op":"replaceGroup","requires":["AdGridCard","AdGridSkeleton","cacheKey:`section:${e}`","pauseGifInPseudoLandscape"],"pairs":[["export{T as n,E as t};","function __forAdmNoAds(){return null}export{__forAdmNoAds as n,__forAdmNoAds as t};",1]]},{"kind":"js","op":"replaceGroup","requires":["workbox:core:7.4.0","DylsWarmAdImages","cacheName:Q(`pages`)","runtime-assets"],"pairs":[["try{self[`workbox:core:7.4.0`]&&_()}catch{}","/* For-ADM: dyls targeted JS cache v2. */\n(function(){\nvar target=/^\\/assets\\/(?:index|helperService|NewAds|home|explorer|Main|search|playerService|player|social)-[A-Za-z0-9_-]+\\.js$/;\nfunction known(url){try{var u=new URL(url,self.location.origin);return u.origin===self.location.origin&&target.test(u.pathname)}catch(e){return false}}\nself.addEventListener('activate',function(event){event.waitUntil(caches.keys().then(function(names){return Promise.all(names.map(function(name){return caches.open(name).then(function(cache){return cache.keys().then(function(keys){return Promise.all(keys.filter(function(key){return known(key.url)}).map(function(key){return cache.delete(key)}))})})}))}).catch(function(){}))});\nself.addEventListener('fetch',function(event){if(event.request.method!=='GET'||!known(event.request.url))return;event.stopImmediatePropagation();event.respondWith((async function(){try{var response=await fetch(event.request,{cache:'no-store'});if(!response.ok)throw Error('Dyls module response '+response.status);if(!/javascript|ecmascript/i.test(response.headers.get('content-type')||''))throw Error('Dyls module is not JavaScript');{try{var cache=await caches.open('for-adm-dyls-js-v2-caf93702bc87');await cache.put(event.request,response.clone())}catch(e){}}return response}catch(error){var fallback=await caches.open('for-adm-dyls-js-v2-caf93702bc87');var cached=await fallback.match(event.request);if(cached)return cached;throw error}})())});\n})();\ntry {self[`workbox:core:7.4.0`]&&_()}catch{}",1]]},{"kind":"js","op":"replaceGroup","requires":["home:advert_self","index_recommend_carousel","topic_movies_top","NewAds-CtNp18Uc.js"],"pairs":[["C=(0,K.useMemo)(()=>Array.isArray(e)?e:[],[e])","C=(0,K.useMemo)(()=>Array.isArray(e)?e.filter(e=>e?.type!==3):[],[e])",1],["if(e?.layout===`advert_self`)return(0,J.jsx)(Hn,{data:e?.data,isLoading:t||r},a);","if(e?.layout===`advert_self`)return null;",1],["(0,J.jsx)(`div`,{className:`mt-4`,children:(0,J.jsx)(W,{section:`topic_movies_top`})})","null",1]]},{"kind":"js","op":"replaceGroup","requires":["NewAds-CtNp18Uc.js","zhuiju_weektable_under","section:`ranking`","topic_movies_top"],"pairs":[["M=B.useMemo(()=>(0,V.jsx)(P,{section:`topic_movies_top`}),[])","M=B.useMemo(()=>null,[])",1],["(0,V.jsx)(`div`,{className:`relative z-0 mb-5 mt-3`,children:M})","null",1],["(0,V.jsx)(`div`,{className:`relative z-0 mt-3`,children:(0,V.jsx)(Z,{section:`zhuiju_weektable_under`})})","null",1],["(0,V.jsx)(`div`,{className:`relative z-0 mt-3`,children:(0,V.jsx)(P,{section:`ranking`})})","null",1]]},{"kind":"js","op":"replaceGroup","requires":["NewAds-CtNp18Uc.js","search-result-ad-slot","search_result_up","itemHeight:176"],"pairs":[["(0,x.jsx)(`div`,{className:`search-result-ad-slot`,children:(0,x.jsx)(m,{section:`search_result_up`})})","null",1]]},{"kind":"js","op":"replaceGroup","requires":["NewAds-CtNp18Uc.js","search_input_under","app-content-below-top-nav","searchDiscovery"],"pairs":[["(0,_.jsx)(`div`,{className:`app-content-below-top-nav`,children:(0,_.jsx)(`div`,{className:`pt-3`,children:(0,_.jsx)(p,{section:`search_input_under`})})})","null",1]]},{"kind":"js","op":"replaceGroup","requires":["NewAds-CtNp18Uc.js","section:`player_episode_up`","player-detail-page","warning-content"],"pairs":[["(0,$.jsx)(`div`,{className:`mt-4`,children:(0,$.jsx)(We,{section:`player_episode_up`,fromMovie:!0})})","null",1]]},{"kind":"js","op":"replaceGroup","requires":["globalSourceStats","contextSourceStats","function ae(e,t,n,r)","dyls:local-playback-history:v1"],"pairs":[["return r+i+l+u-a-o-s-c-d+f","let __forAdmLast=Math.max(Number(e.lastUsedAt)||0,Number(e.lastSuccessAt)||0,Number(e.lastFailureAt)||0),__forAdmAge=__forAdmLast?Math.max(0,Date.now()-__forAdmLast)/864e5:0;return (r+i+l+u-a-o-s-c-d+f)*Math.pow(.5,__forAdmAge/14)",1],["return v(i)+v(a)*(a.successCount","let __forAdmFailed=Math.max(Number(i.lastFailureAt)||0,Number(a.lastFailureAt)||0),__forAdmSucceeded=Math.max(Number(i.lastSuccessAt)||0,Number(a.lastSuccessAt)||0);if(__forAdmFailed>__forAdmSucceeded&&Date.now()-__forAdmFailed<600000)return -1e6-t*.01;return v(i)+v(a)*(a.successCount",1]]},{"kind":"js","op":"replaceGroup","requires":["function Uc(e)","function Fc({movieId:e","Error probing playback source:","source-manual","resumeAppliedRef","currentEpisodeNumber"],"pairs":[["c=(0,Q.useRef)(0),u=(0,Q.useRef)({generation:0,status:`idle`,candidate:null})","c=(0,Q.useRef)(0),__forAdmAutoAttempts=(0,Q.useRef)(0),__forAdmManualPending=(0,Q.useRef)(!1),u=(0,Q.useRef)({generation:0,status:`idle`,candidate:null})",1],["he=(0,Q.useMemo)(()=>me.some","he=(0,Q.useMemo)(()=>__forAdmAutoAttempts.current<3&&!__forAdmManualPending.current&&me.some",1],["De=()=>{c.current+=1,","De=()=>{__forAdmAutoAttempts.current=0,__forAdmManualPending.current=!1,c.current+=1,",1],["Ce(),qe(``,`movie-load`)","__forAdmAutoAttempts.current=0,__forAdmManualPending.current=!1,a.current=0,Ce(),qe(``,`movie-load`)",1],["for(let r of me){if(e!==c.current||t?.aborted)return null;","let __forAdmProbes=0;for(let r of me){if(__forAdmProbes>=3||e!==c.current||t?.aborted)return null;",1],["if(!n.has(r.code)){try{let n=await We(r,_,t);","if(!n.has(r.code)){__forAdmProbes++;try{let n=await __forAdmDylsProbe(We,[r,_,t,__forAdmDylsResume(a.current>0?a.current:N)],t,8000);",1],["if(n)return n}catch(e){if(Ae(e)||t?.aborted)return null;console.error(`Error probing playback source:`,e)}","if(n&&n.preferredEpisodeIndex===_)return n}catch(e){if(Ae(e)||t?.aborted)return null;console.error(`Error probing playback source:`,e)}",1],["$e=e=>He(e,je(`source-auto`,e.sourceCode))?(Ce(),I(!1),","$e=e=>!__forAdmManualPending.current&&He(e,je(`source-auto`,e.sourceCode))?(__forAdmAutoAttempts.current+=1,Ce(),I(!1),",1],["handlePlaybackTimeChange:e=>{a.current=e}","handlePlaybackTimeChange:(e,t)=>{(t===void 0||le(t)&&Y.phase===`playing`)&&Number.isFinite(e)&&e>=0&&(a.current=e)}",1],["E.currentTime=zt(r,e),a.current=!0","E.currentTime=zt(r,e>0?Math.max(.01,e-2):e),a.current=!0",1]],"helper":"playback"},{"kind":"html","op":"setQueryParameter","requires":["/assets/index-BSCFNKjP.js","id=\"root\"","/manifest.json"],"selector":{"tag":"script","attr":"src","pattern":"^/assets/index-[A-Za-z0-9_-]+\\.js(?:\\?.*)?$"},"key":"for_adm","value":"dyls-v2-caf93702bc87"},{"kind":"js","op":"replaceGroup","helper":"playback","bodyPattern":"__forAdmManualPending=","requires":["function Uc(e)","function Fc({movieId:e","source-manual","preferredEpisodeIndex","resumeAppliedRef"],"pairs":[["if(n.manual&&De(),!t?.code||!e)return`cancelled`;let r=Ge(t)","if(n.manual&&De(),!t?.code||!e)return`cancelled`;n.manual&&(__forAdmManualPending.current=!0);let r=Ge(t)",1],["let e=await We(t,o,l,u);return le(c)?e&&He(e,c)?","let e=await __forAdmDylsProbe(We,[t,o,l,__forAdmDylsResume(u)],l,12000);return le(c)?e&&e.preferredEpisodeIndex===o&&He(e,c)?",1],["finally{Z(l)}return`failed`","finally{n.manual&&le(c)&&(__forAdmManualPending.current=!1,ge()),Z(l)}return`failed`",1],["O(e),Ce();try{let i=await Ue","a.current=0,P(0),O(e),Ce();try{let i=await Ue",1],["preferredEpisodeIndex:f>=0?f:r,resumeTime:a","preferredEpisodeIndex:f>=0?f:r,resumeTime:__forAdmDylsResume(a)",1],["resumeTime:s>=0&&(t?.current_time||e.last_playback?.current_time)||0","resumeTime:__forAdmDylsResume(s>=0&&(t?.current_time||e.last_playback?.current_time)||0)",1],["p=i?.current_time||r?.current_time||0","p=__forAdmDylsResume(i?.current_time||r?.current_time||0)",1],["M&&K.currentTime>0&&M(K.currentTime)},[K.currentTime,M]","M&&G.status===`playing`&&K.currentTime>0&&M(K.currentTime,t)},[K.currentTime,M,t,G.status]",1],["z=()=>{y(),b(),C({currentTime:Rt(E.currentTime)","z=()=>{if(!__forAdmDylsNaturalEnd(E,c.current,m.current))return;y(),b(),C({currentTime:Rt(E.currentTime)",1],["Ze=async(e,t)=>{let n=new Set","Ze=async(e,t)=>{if(__forAdmManualPending.current)return null;let n=new Set",1],["if(!f||!me.length||o.current)return;let e=u.current","if(!f||!me.length||o.current||__forAdmManualPending.current)return;let e=u.current",1],["if(Y.phase!==`failed`||!he||!f||o.current)return;","if(Y.phase!==`failed`||!he||!f||o.current||__forAdmManualPending.current)return;",1]]},{"kind":"js","op":"replaceGroup","requires":["./helperService-BjnnVgxU.js","ensureAdsQueryLoaded","ensureHeaderTopicsLoaded"],"pairs":[["export{t as ensureAdsQueryLoaded,e as ensureHeaderTopicsLoaded};","function __forAdmDylsNoPreloadAds(){return Promise.resolve({msg:`获取成功`,data:{}})}export{__forAdmDylsNoPreloadAds as ensureAdsQueryLoaded,e as ensureHeaderTopicsLoaded};",1]]},{"kind":"js","op":"replaceGroup","requires":["DylsWarmAdImages","async function Pe(e)","workbox:core:7.4.0"],"pairs":[["self.addEventListener(`message`,e=>{let t=e.data;t?.type===$&&e.waitUntil(Pe(t.urls))})","void 0",1]]},{"kind":"js","op":"replaceGroup","bodyPattern":"e\\.filter\\(e=>e\\?\\.type!==3\\)","requires":["home-banner-shell--skeleton","home:advert_self","index_recommend_carousel"],"pairs":[["return C.length===0?(0,J.jsx)(Fn,{})","return Array.isArray(e)&&e.length>0&&C.length===0?null:C.length===0?(0,J.jsx)(Fn,{})",1]]},{"kind":"js","op":"replaceGroup","pathPattern":"^/assets/social-[A-Za-z0-9_-]+\\.js(?:\\?.*)?$","requires":["social-immersive-ad-panel","social-immersive-ad-cta","function z(e){return e?.type===`ads`||!!e?.ads_info}","function B(e){return e?.file_type===`video`||e?.file_type===`audio`||z(e)}"],"pairs":[["function B(e){return e?.file_type===`video`||e?.file_type===`audio`||z(e)}","function B(e){return !z(e)&&(e?.file_type===`video`||e?.file_type===`audio`)}",1]]}],"diagnostics":true,"cacheBustRevision":true,"jsHelpers":{"cache":{"marker":"function __forAdmDylsClearAds(","source":"function __forAdmDylsClearAds(){try{localStorage.removeItem('AdsQuery');localStorage.removeItem('AdsQuery_timestamp');}catch(ignore){}}\n__forAdmDylsClearAds();"},"playback":{"marker":"function __forAdmDylsResume(","source":"function __forAdmDylsResume(time){var n=Number(time);return Number.isFinite(n)&&n>0?n:0;}\nfunction __forAdmDylsNaturalEnd(video,started,disposed){return !!(video&&started&&!disposed&&video.ended===true&&!video.error&&!video.seeking&&Number.isFinite(video.duration)&&video.duration>0&&Number.isFinite(video.currentTime)&&video.currentTime>=Math.max(0,video.duration-2));}\nfunction __forAdmDylsProbe(prepare,args,parent,timeout){return new Promise(function(resolve,reject){var controller=typeof AbortController==='function'?new AbortController():null,finished=false,timer=null;function cleanup(){if(timer!==null)clearTimeout(timer);if(parent&&parent.removeEventListener)parent.removeEventListener('abort',abort);}function finish(error,value){if(finished)return;finished=true;cleanup();error?reject(error):resolve(value);}function abort(){if(controller)controller.abort();var error=new Error('Playback request cancelled');error.name='AbortError';finish(error);}if(parent&&parent.aborted){abort();return;}if(parent&&parent.addEventListener)parent.addEventListener('abort',abort,{once:true});timer=setTimeout(function(){if(controller)controller.abort();var error=new Error('Playback source timed out');error.name='TimeoutError';finish(error);},timeout||8000);var values=args.slice();if(controller)values[2]=controller.signal;Promise.resolve().then(function(){if(finished)return;return prepare.apply(null,values);}).then(function(value){finish(null,value);},finish);});}"}},"bindings":[{"host":"(?:dyls1\\.mbxqnb\\.cn)","routes":[{"kind":"json","path":"/api/v[0-9]+/[^?#]+(?:\\?.*)?$"},{"kind":"js","path":"/assets/(?:index|helperService|NewAds|home|explorer|Main|search|playerService|player|social)-[A-Za-z0-9_-]+\\.js(?:\\?.*)?$"},{"kind":"js","path":"/sw\\.js(?:\\?.*)?$"},{"kind":"html","path":"/(?:index\\.html)?(?:\\?.*)?$"}]}]},{"diagnostics":true,"cacheBustRevision":true,"id":"kkapp","adapter":"declarative","output":{"script":"kkapp/ad-clean.js","conf":"kkapp/quantumult-x-snippet.conf"},"actions":[{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x451760=_0x118a69['appAdvertisements']","_0x451760=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x58a9e7=_0x56f08a['appAdvertisements']","_0x58a9e7=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x35bf1e=_0x16e2cd['appAdvertisements']","_0x35bf1e=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x4c4f1b=_0x5d3eea['appAdvertisements']","_0x4c4f1b=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x1e61f7=_0x459a71['appAdvertisements']","_0x1e61f7=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x35492e;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]]},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x48ddda;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]]},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x2fdb3b=_0x2d2587['appAdvertisements']","_0x2fdb3b=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x26c3eb=_0x1a46ce['appAdvertisements']","_0x26c3eb=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x3309f9=_0x77f034['appAdvertisements']","_0x3309f9=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x2314e7=_0x2c9a5b['appAdvertisements']","_0x2314e7=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x57ec68=_0x48f4d2['appAdvertisements']","_0x57ec68=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x5a3190=_0xf06c32['appAdvertisements']","_0x5a3190=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x3cd747=_0x30ec25['appAdvertisements']","_0x3cd747=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x3af76=_0x29cb38['appAdvertisements']","_0x3af76=[]",1],["_0x2bf48a=_0x487989['appAdvertisements']","_0x2bf48a=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x4d8136=_0x4de61a['appAdvertisements']","_0x4d8136=[]",1],["_0x12b684=_0x1bb94a['appAdvertisements']","_0x12b684=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x3497a2=_0x2a8b7a['appAdvertisements']","_0x3497a2=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x476fdb=_0x247a8a['appAdvertisements']","_0x476fdb=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x3c7f89;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]]},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x383845;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]]},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x5076a6;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]]},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x5e09ab;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]]},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0xb6b0b=_0x50a477['appAdvertisements']","_0xb6b0b=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x20e0ec=_0x4cd9f7['appAdvertisements']","_0x20e0ec=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x53fb8a;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]]},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x4e26cc;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]]},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x44db79;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]]},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x173f26;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]]},{"kind":"js","op":"replaceGroup","requires":["getAdvertiseById","['ads']['find']","player"],"pairs":[["_0x970721=function(_0x11d4ca,_0x174d79){if(_0x174d79){var _0x417259=_0x174d79['ads']['find'](function(_0x460e5e){return _0x460e5e['id']==_0x11d4ca;});if(_0x417259){var _0xb594d6=_0x5bc0ac['getAdvertiseById'](_0x417259['id']);_0xb594d6&&(_0x417259['items']=_0xb594d6['items']);}return _0x417259&&_0x417259['items']&&_0x417259['items']['length']>0x0?_0x417259:void 0x0;}}","_0x970721=function(_0x11d4ca,_0x174d79){return void 0x0;}",1],["_0x18a3dd=function(_0x398509,_0x180b38){if(_0x180b38){var _0x527a52=_0x180b38['ads']['find'](function(_0x5e93f2){return _0x5e93f2['id']==_0x398509;});if(_0x527a52){var _0x5b9235=_0x56caf9['getAdvertiseById'](_0x527a52['id']);_0x5b9235&&(_0x527a52['items']=_0x5b9235['items']);}return _0x527a52&&_0x527a52['items']&&_0x527a52['items']['length']>0x0?_0x527a52:void 0x0;}}","_0x18a3dd=function(_0x398509,_0x180b38){return void 0x0;}",1]]},{"kind":"js","op":"replaceGroup","requires":["getAdvertiseById","['ads']['find']","player"],"pairs":[["_0x3abebe=(_0x3d2f22,_0x180b79)=>{if(!_0x180b79)return;const _0x29e479=_0x180b79['ads']['find'](_0x1edd9f=>_0x1edd9f['id']==_0x3d2f22);if(_0x29e479){const _0x530e8b=_0x1b452a['getAdvertiseById'](_0x29e479['id']);_0x530e8b&&(_0x29e479['items']=_0x530e8b['items']);}return _0x29e479&&_0x29e479['items']&&_0x29e479['items']['length']>0x0?_0x29e479:void 0x0;}","_0x3abebe=(_0x3d2f22,_0x180b79)=>{return void 0x0;}",1],["_0x2aa3b2=(_0x2315cf,_0x429a64)=>{if(!_0x429a64)return;const _0x1b4cb0=_0x429a64['ads']['find'](_0x5c1e78=>_0x5c1e78['id']==_0x2315cf);if(_0x1b4cb0){const _0x126712=_0x599630['getAdvertiseById'](_0x1b4cb0['id']);_0x126712&&(_0x1b4cb0['items']=_0x126712['items']);}return _0x1b4cb0&&_0x1b4cb0['items']&&_0x1b4cb0['items']['length']>0x0?_0x1b4cb0:void 0x0;}","_0x2aa3b2=(_0x2315cf,_0x429a64)=>{return void 0x0;}",1]]},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0xa29854;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]]},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0xbc162a=_0x4a9119['appAdvertisements']","_0xbc162a=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x175f8d=_0x476a14['appAdvertisements']","_0x175f8d=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x22e09d=_0x26cb7b['appAdvertisements']","_0x22e09d=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x30fb23=_0x5485d2['appAdvertisements']","_0x30fb23=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x183b17=_0x328001['appAdvertisements']","_0x183b17=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x19f111=_0xdf5735['appAdvertisements']","_0x19f111=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x3070dc=_0x148f25['appAdvertisements']","_0x3070dc=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["getAdvertiseById","['ads']['find']","player"],"pairs":[["_0x1a02e5=function(){if(_0x349d67['detail']&&_0x349d67['detail']['ads']){var _0x54dd81=_0x349d67['detail']['ads']['find'](function(_0x3c7460){return _0x3c7460['id']==_0x34c74a['BA']['VOD_START'];});if(_0x54dd81){var _0x277860=_0x16a0cc['getAdvertiseById'](_0x54dd81['id']);_0x277860&&(_0x54dd81['items']=_0x277860['items']);}return _0x54dd81&&_0x54dd81['items']&&_0x54dd81['items']['length']>0x0?_0x54dd81:void 0x0;}}","_0x1a02e5=function(){return void 0x0;}",1],["_0x5ab38e=function(){if(_0x349d67['detail']&&_0x349d67['detail']['ads']){var _0x16f24e=_0x349d67['detail']['ads']['find'](function(_0x5ed1c4){return _0x5ed1c4['id']==_0x34c74a['BA']['VOD_PAUSE'];});if(_0x16f24e){var _0x120bfd=_0x16a0cc['getAdvertiseById'](_0x16f24e['id']);_0x120bfd&&(_0x16f24e['items']=_0x120bfd['items']);}return _0x16f24e&&_0x16f24e['items']&&_0x16f24e['items']['length']>0x0?_0x16f24e:void 0x0;}}","_0x5ab38e=function(){return void 0x0;}",1]]},{"kind":"js","op":"replaceGroup","requires":["getAdvertiseById","['ads']['find']","player"],"pairs":[["_0x3990b0=()=>{if(!_0x53e7f8['detail']||!_0x53e7f8['detail']['ads'])return;const _0x8b268d=_0x53e7f8['detail']['ads']['find'](_0x4d4164=>_0x4d4164['id']==_0x21751f['BA']['VOD_START']);if(_0x8b268d){const _0xea6ec4=_0xbef34['getAdvertiseById'](_0x8b268d['id']);_0xea6ec4&&(_0x8b268d['items']=_0xea6ec4['items']);}return _0x8b268d&&_0x8b268d['items']&&_0x8b268d['items']['length']>0x0?_0x8b268d:void 0x0;}","_0x3990b0=()=>{return void 0x0;}",1],["_0x30ebec=()=>{if(!_0x53e7f8['detail']||!_0x53e7f8['detail']['ads'])return;const _0x224e3b=_0x53e7f8['detail']['ads']['find'](_0x135b86=>_0x135b86['id']==_0x21751f['BA']['VOD_PAUSE']);if(_0x224e3b){const _0x30d91f=_0xbef34['getAdvertiseById'](_0x224e3b['id']);_0x30d91f&&(_0x224e3b['items']=_0x30d91f['items']);}return _0x224e3b&&_0x224e3b['items']&&_0x224e3b['items']['length']>0x0?_0x224e3b:void 0x0;}","_0x30ebec=()=>{return void 0x0;}",1]]},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x5377c3;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]]},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x1b5a9d;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]]},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x43c8de;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]]},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x39a1ae=_0x2ef15b['appAdvertisements']","_0x39a1ae=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["'appName':'可可影视'","'appVersion':'2.5.14'","'getAdvertiseById'","'FLOATING_WINDOW'","'VOD_START'"],"pairs":[["'getAdvertiseById':function(_0x1959cc){if(_0x1959cc&&0x0!=_0x1959cc['length']){var _0x469999=this['appAdvertisements'];return _0x469999&&_0x469999['length']>0x0?_0x469999['find'](function(_0x594149){return _0x594149['id']==_0x1959cc;}):void 0x0;}}","'getAdvertiseById':function(_0x1959cc){return void 0x0;}",1],["_0x2d2bb0=function(_0x37c8fb){var _0x22f04c=(0x0,_0x304591['P'])(),_0x2c7174=_0x22f04c['appAdvertisements'];return!!(_0x2c7174&&_0x2c7174['length']>0x0&&_0x37c8fb&&_0x37c8fb['length']>0x0)&&_0x2c7174['some'](function(_0x59c056){return _0x59c056['id']==_0x37c8fb;});}","_0x2d2bb0=function(_0x37c8fb){return false;}",1]]},{"kind":"js","op":"replaceGroup","requires":["'appName':'可可影视'","'appVersion':'2.5.14'","'getAdvertiseById'","'FLOATING_WINDOW'","'VOD_START'"],"pairs":[["'getAdvertiseById'(_0x581bae){if(!_0x581bae||0x0==_0x581bae['length'])return;const _0x124433=this['appAdvertisements'];return _0x124433&&_0x124433['length']>0x0?_0x124433['find'](_0x2d775a=>_0x2d775a['id']==_0x581bae):void 0x0;}","'getAdvertiseById'(_0x581bae){return void 0x0;}",1],["_0x427b67=_0x3cdfa8=>{const _0x13af61=(0x0,_0x4ec8d6['P'])(),_0x6b8ea4=_0x13af61['appAdvertisements'];return!!(_0x6b8ea4&&_0x6b8ea4['length']>0x0&&_0x3cdfa8&&_0x3cdfa8['length']>0x0)&&_0x6b8ea4['some'](_0x2c03f5=>_0x2c03f5['id']==_0x3cdfa8);}","_0x427b67=_0x3cdfa8=>{return false;}",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0x3615f1['searchList'],","['pI'])(__forAdmKKCleanV2(_0x3615f1['searchList']),",1],["['pI'])(_0x5e7221['items'],","['pI'])(__forAdmKKCleanV2(_0x5e7221['items']),",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0x4e84e6['searchList'],","['pI'])(__forAdmKKCleanV2(_0x4e84e6['searchList']),",1],["['pI'])(_0x460566['items'],","['pI'])(__forAdmKKCleanV2(_0x460566['items']),",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0x12a0c8['list'],","['pI'])(__forAdmKKCleanV2(_0x12a0c8['list']),",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0x7b9f83['list'],","['pI'])(__forAdmKKCleanV2(_0x7b9f83['list']),",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0x3a6386['list'],","['pI'])(__forAdmKKCleanV2(_0x3a6386['list']),",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0x1c6ba5['list'],","['pI'])(__forAdmKKCleanV2(_0x1c6ba5['list']),",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0x19cfac['list'],","['pI'])(__forAdmKKCleanV2(_0x19cfac['list']),",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0x45de03['list'],","['pI'])(__forAdmKKCleanV2(_0x45de03['list']),",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0x256d18['data'],","['pI'])(__forAdmKKCleanV2(_0x256d18['data']),",1],["['pI'])(_0xb6f742['list'],","['pI'])(__forAdmKKCleanV2(_0xb6f742['list']),",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0x5ec4ef['data'],","['pI'])(__forAdmKKCleanV2(_0x5ec4ef['data']),",1],["['pI'])(_0x27f1c7['list'],","['pI'])(__forAdmKKCleanV2(_0x27f1c7['list']),",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodEntra'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0x31af67['blocks'],","['pI'])(__forAdmKKCleanV2(_0x31af67['blocks']),",1],["['pI'])(_0x26d0ca['banner']['items'],","['pI'])(__forAdmKKCleanV2(_0x26d0ca['banner']['items']),",1],["['pI'])(_0x399ad1['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x399ad1['dataSource']['data']),",1],["['pI'])(_0x50ff5f['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x50ff5f['dataSource']['data']),",1],["['pI'])(_0x43459a['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x43459a['dataSource']['data']),",1],["['pI'])(_0xedd77c['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0xedd77c['dataSource']['data']),",1],["['pI'])(_0x3bd7c8['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x3bd7c8['dataSource']['data']),",1],["['pI'])(_0x20cbac['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x20cbac['dataSource']['data']),",1],["['pI'])(_0x5459d6['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x5459d6['dataSource']['data']),",1],["['pI'])(_0x5459d6['selectedItem']['items'],","['pI'])(__forAdmKKCleanV2(_0x5459d6['selectedItem']['items']),",1],["['pI'])(_0x12a32b['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x12a32b['dataSource']['data']),",1],["['pI'])(_0x1995ec['dataSource'],","['pI'])(__forAdmKKCleanV2(_0x1995ec['dataSource']),",1],["'data-source':_0x374a6f['data']}","'data-source':__forAdmKKCleanV2(_0x374a6f['data'])}",1],["'data-source':_0x374a6f}","'data-source':__forAdmKKCleanV2(_0x374a6f)}",9]]},{"kind":"js","op":"replaceGroup","requires":["'VodEntra'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0x54f29b['blocks'],","['pI'])(__forAdmKKCleanV2(_0x54f29b['blocks']),",1],["['pI'])(_0x5ed0c7['banner']['items'],","['pI'])(__forAdmKKCleanV2(_0x5ed0c7['banner']['items']),",1],["['pI'])(_0x424279['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x424279['dataSource']['data']),",1],["['pI'])(_0x56f040['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x56f040['dataSource']['data']),",1],["['pI'])(_0x501506['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x501506['dataSource']['data']),",1],["['pI'])(_0x5a7309['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x5a7309['dataSource']['data']),",1],["['pI'])(_0x513a46['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x513a46['dataSource']['data']),",1],["['pI'])(_0x45c9d8['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x45c9d8['dataSource']['data']),",1],["['pI'])(_0x2195e1['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x2195e1['dataSource']['data']),",1],["['pI'])(_0x2195e1['selectedItem']['items'],","['pI'])(__forAdmKKCleanV2(_0x2195e1['selectedItem']['items']),",1],["['pI'])(_0x12e5f1['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x12e5f1['dataSource']['data']),",1],["['pI'])(_0x290151['dataSource'],","['pI'])(__forAdmKKCleanV2(_0x290151['dataSource']),",1],["'data-source':_0x215ae9['data']}","'data-source':__forAdmKKCleanV2(_0x215ae9['data'])}",1],["'data-source':_0x215ae9}","'data-source':__forAdmKKCleanV2(_0x215ae9)}",9]]},{"kind":"js","op":"replaceGroup","requires":["'ShortsSwiperSlideADItem'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0xe7b1a2['list'],","['pI'])(__forAdmKKCleanV2(_0xe7b1a2['list']),",1],["'data-source':_0xe7b1a2['collections'],","'data-source':__forAdmKKCleanV2(_0xe7b1a2['collections']),",1]]},{"kind":"js","op":"replaceGroup","requires":["'ShortsSwiperSlideADItem'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0x191e64['list'],","['pI'])(__forAdmKKCleanV2(_0x191e64['list']),",1],["'data-source':_0x191e64['collections'],","'data-source':__forAdmKKCleanV2(_0x191e64['collections']),",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0x31fa8f['list'],","['pI'])(__forAdmKKCleanV2(_0x31fa8f['list']),",1],["['pI'])(_0x2d5153['list'],","['pI'])(__forAdmKKCleanV2(_0x2d5153['list']),",1],["['pI'])(_0x5650da['list'],","['pI'])(__forAdmKKCleanV2(_0x5650da['list']),",1],["['pI'])(_0x123550['list'],","['pI'])(__forAdmKKCleanV2(_0x123550['list']),",1],["'data-source':_0x57d39d,","'data-source':__forAdmKKCleanV2(_0x57d39d),",1],["'dataSource':_0x272761}","'dataSource':__forAdmKKCleanV2(_0x272761)}",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0x36ee57['list'],","['pI'])(__forAdmKKCleanV2(_0x36ee57['list']),",1],["['pI'])(_0x16b3f4['list'],","['pI'])(__forAdmKKCleanV2(_0x16b3f4['list']),",1],["['pI'])(_0x102073['list'],","['pI'])(__forAdmKKCleanV2(_0x102073['list']),",1],["['pI'])(_0x443e90['list'],","['pI'])(__forAdmKKCleanV2(_0x443e90['list']),",1],["'data-source':_0x3df11c,","'data-source':__forAdmKKCleanV2(_0x3df11c),",1],["'dataSource':_0x402b6e}","'dataSource':__forAdmKKCleanV2(_0x402b6e)}",1]]},{"kind":"js","op":"replaceGroup","requires":["arrangedItems","webpackChunkmovie","POSTING_TYPE","getItemStyle"],"helper":"cards","pairs":[["for(const _0x498556 of _0x5f546c['items'])","for(const _0x498556 of __forAdmKKCleanV2(_0x5f546c['items']))",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0x320a18['dataSource']['hd']['data'],","['pI'])(__forAdmKKCleanV2(_0x320a18['dataSource']['hd']['data']),",1],["['pI'])(_0x320a18['dataSource']['trailer']['data'],","['pI'])(__forAdmKKCleanV2(_0x320a18['dataSource']['trailer']['data']),",1],["'dataSource':_0x557539,","'dataSource':__forAdmKKCleanV2(_0x557539),",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0x3ffd0d['dataSource']['hd']['data'],","['pI'])(__forAdmKKCleanV2(_0x3ffd0d['dataSource']['hd']['data']),",1],["['pI'])(_0x3ffd0d['dataSource']['trailer']['data'],","['pI'])(__forAdmKKCleanV2(_0x3ffd0d['dataSource']['trailer']['data']),",1],["'dataSource':_0x9dda3b,","'dataSource':__forAdmKKCleanV2(_0x9dda3b),",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0x2d09d5['list'],","['pI'])(__forAdmKKCleanV2(_0x2d09d5['list']),",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0x1bfc51['list'],","['pI'])(__forAdmKKCleanV2(_0x1bfc51['list']),",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0x5c1b93['list'],","['pI'])(__forAdmKKCleanV2(_0x5c1b93['list']),",1],["['pI'])(_0x4c185f['list'],","['pI'])(__forAdmKKCleanV2(_0x4c185f['list']),",1],["['pI'])(_0x436bea['list'],","['pI'])(__forAdmKKCleanV2(_0x436bea['list']),",1],["'data-source':_0x2a212f,","'data-source':__forAdmKKCleanV2(_0x2a212f),",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0x692e8b['list'],","['pI'])(__forAdmKKCleanV2(_0x692e8b['list']),",1],["['pI'])(_0x308bca['list'],","['pI'])(__forAdmKKCleanV2(_0x308bca['list']),",1],["['pI'])(_0x43e10a['list'],","['pI'])(__forAdmKKCleanV2(_0x43e10a['list']),",1],["'data-source':_0x959e01,","'data-source':__forAdmKKCleanV2(_0x959e01),",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0x593e31['data'],","['pI'])(__forAdmKKCleanV2(_0x593e31['data']),",1],["['pI'])(_0x5b7e14['list'],","['pI'])(__forAdmKKCleanV2(_0x5b7e14['list']),",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0x4acfa8['data'],","['pI'])(__forAdmKKCleanV2(_0x4acfa8['data']),",1],["['pI'])(_0x39197d['list'],","['pI'])(__forAdmKKCleanV2(_0x39197d['list']),",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0x3a35ff['data'],","['pI'])(__forAdmKKCleanV2(_0x3a35ff['data']),",1],["['pI'])(_0x1fe215['list'],","['pI'])(__forAdmKKCleanV2(_0x1fe215['list']),",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0x31a088['data'],","['pI'])(__forAdmKKCleanV2(_0x31a088['data']),",1],["['pI'])(_0x5af1d7['list'],","['pI'])(__forAdmKKCleanV2(_0x5af1d7['list']),",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0x413775['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x413775['dataSource']['data']),",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0x2f3926['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x2f3926['dataSource']['data']),",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0x29de31['recoArticles'],","['pI'])(__forAdmKKCleanV2(_0x29de31['recoArticles']),",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0x49fa9b['recoArticles'],","['pI'])(__forAdmKKCleanV2(_0x49fa9b['recoArticles']),",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0x54f3c4['recoArticles'],","['pI'])(__forAdmKKCleanV2(_0x54f3c4['recoArticles']),",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0x59fdfb['recoArticles'],","['pI'])(__forAdmKKCleanV2(_0x59fdfb['recoArticles']),",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0x59d1d6['list'],","['pI'])(__forAdmKKCleanV2(_0x59d1d6['list']),",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0x52dd7e['list'],","['pI'])(__forAdmKKCleanV2(_0x52dd7e['list']),",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodEntra'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0x7983fe['dataSource']['blocks'],","['pI'])(__forAdmKKCleanV2(_0x7983fe['dataSource']['blocks']),",1],["['pI'])(_0x422b0f['dataSource'],","['pI'])(__forAdmKKCleanV2(_0x422b0f['dataSource']),",1],["['pI'])(_0x2c0064['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x2c0064['dataSource']['data']),",1],["'dataSource':_0x1d0801['reco']['banners']}","'dataSource':__forAdmKKCleanV2(_0x1d0801['reco']['banners'])}",1],["'dataSource':_0x7983fe['dataSource']['banners']}","'dataSource':__forAdmKKCleanV2(_0x7983fe['dataSource']['banners'])}",1],["'dataSource':_0x3ad82c}","'dataSource':__forAdmKKCleanV2(_0x3ad82c)}",1],["'data-source':_0x3ad82c['data']}","'data-source':__forAdmKKCleanV2(_0x3ad82c['data'])}",1],["'dataSource':_0x162e47,","'dataSource':__forAdmKKCleanV2(_0x162e47),",1],["'dataSource':_0x49b16a['reco']['banners']}","'dataSource':__forAdmKKCleanV2(_0x49b16a['reco']['banners'])}",1],["'data-source':_0x49b16a['vodHistories']}","'data-source':__forAdmKKCleanV2(_0x49b16a['vodHistories'])}",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodEntra'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0x152ba9['dataSource']['blocks'],","['pI'])(__forAdmKKCleanV2(_0x152ba9['dataSource']['blocks']),",1],["['pI'])(_0x2697d5['dataSource'],","['pI'])(__forAdmKKCleanV2(_0x2697d5['dataSource']),",1],["['pI'])(_0x381090['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x381090['dataSource']['data']),",1],["'dataSource':_0x4962bc['reco']['banners']}","'dataSource':__forAdmKKCleanV2(_0x4962bc['reco']['banners'])}",1],["'dataSource':_0x152ba9['dataSource']['banners']}","'dataSource':__forAdmKKCleanV2(_0x152ba9['dataSource']['banners'])}",1],["'dataSource':_0x176695}","'dataSource':__forAdmKKCleanV2(_0x176695)}",1],["'data-source':_0x176695['data']}","'data-source':__forAdmKKCleanV2(_0x176695['data'])}",1],["'dataSource':_0x51804a,","'dataSource':__forAdmKKCleanV2(_0x51804a),",1],["'dataSource':_0x1d4380['reco']['banners']}","'dataSource':__forAdmKKCleanV2(_0x1d4380['reco']['banners'])}",1],["'data-source':_0x1d4380['vodHistories']}","'data-source':__forAdmKKCleanV2(_0x1d4380['vodHistories'])}",1]]},{"kind":"js","op":"replaceGroup","requires":["arrangedItems","webpackChunkmovie","POSTING_TYPE","getItemStyle"],"helper":"cards","pairs":[[")(_0x2a138c['items'])",")(__forAdmKKCleanV2(_0x2a138c['items']))",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0x4d09be['list'],","['pI'])(__forAdmKKCleanV2(_0x4d09be['list']),",2]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"helper":"cards","pairs":[["['pI'])(_0x1f2c63['list'],","['pI'])(__forAdmKKCleanV2(_0x1f2c63['list']),",2]]},{"kind":"js","op":"replaceGroup","requires":["网盘下载","ad_last_shown_time","['units']['dhz']","['magnets']","setNetdisks","content-wrap","_0x57cdc2="],"pairs":[["_0x57cdc2=_0x5de0fb=>{if(!_0x5de0fb||!_0x5de0fb['units']||(!_0x5de0fb['units']['splash']||0x0==_0x5de0fb['units']['splash']['length'])&&(!_0x5de0fb['units']['video']||0x0==_0x5de0fb['units']['video']['length'])&&(!_0x5de0fb['units']['dhz']||0x0==_0x5de0fb['units']['dhz']['length']))return;_0xce63af(),_0x1b483f=0x3e8*_0x5de0fb['units']['interval']||_0x1b483f;const _0x39ebbc=Date['now'](),_0x332144=localStorage['getItem'](_0x16f2e0);if(!_0x332144)return void _0x405da8(_0x39ebbc);const _0x54e56d=JSON['parse'](_0x332144),_0x390126=_0x39ebbc-_0x54e56d['timestamp'];'pending'===_0x54e56d['status']||_0x390126>=_0x1b483f?_0x405da8(_0x39ebbc):(console['log']('广告冷却中，还剩\\x20'+Math['ceil']((_0x1b483f-_0x390126)/0x3e8)+'\\x20秒'),_0x1e063e['value']=!0x1,_0xce63af());}","_0x57cdc2=_0x5de0fb=>{_0x1e063e['value']=!0x1,_0x411d73['value']=0x0,_0xce63af();}",1],["_0x505c61=(_0x3c4fc6,_0x353925)=>{if(!_0x353925||!_0x353925['type'])return void(_0x1e063e['value']=!0x1);const _0x50b694=_0x353925['type']['split'](','),_0x2f9522=(0x0,_0x33bc52['xD'])(_0x50b694);switch(_0x2f9522){case'splash':_0x550857(_0x3c4fc6,_0x353925['splash']);break;case'video':_0x502b56(_0x3c4fc6,_0x353925['video']);break;case'dhz':_0x3ba7c0(_0x3c4fc6,_0x353925['dhz']);break;default:_0x1e063e['value']=!0x1;break;}}","_0x505c61=(_0x3c4fc6,_0x353925)=>{_0x1e063e['value']=!0x1,_0x411d73['value']=0x0,_0xce63af();}",1]]},{"kind":"js","op":"replaceGroup","requires":["网盘下载","ad_last_shown_time","['units']['dhz']","['magnets']","setNetdisks","content-wrap","_0x38b5e9="],"pairs":[["_0x38b5e9=function(_0x42fbd7){if(_0x42fbd7&&_0x42fbd7['units']&&(_0x42fbd7['units']['splash']&&0x0!=_0x42fbd7['units']['splash']['length']||_0x42fbd7['units']['video']&&0x0!=_0x42fbd7['units']['video']['length']||_0x42fbd7['units']['dhz']&&0x0!=_0x42fbd7['units']['dhz']['length'])){_0x58ac60(),_0x609da9=0x3e8*_0x42fbd7['units']['interval']||_0x609da9;var _0x2783de=Date['now'](),_0x492cd0=localStorage['getItem'](_0x380ee2);if(_0x492cd0){var _0x29f74a=JSON['parse'](_0x492cd0),_0x4b364f=_0x2783de-_0x29f74a['timestamp'];'pending'===_0x29f74a['status']||_0x4b364f>=_0x609da9?_0x2b1f97(_0x2783de):(console['log']('广告冷却中，还剩\\x20'['concat'](Math['ceil']((_0x609da9-_0x4b364f)/0x3e8),'\\x20秒')),_0x3c8c5d['value']=!0x1,_0x58ac60());}else _0x2b1f97(_0x2783de);}}","_0x38b5e9=function(_0x42fbd7){_0x3c8c5d['value']=!0x1,_0x7d9f57['value']=0x0,_0x58ac60();}",1],["_0x11ac16=function(_0x388778,_0x41d98a){if(_0x41d98a&&_0x41d98a['type']){var _0xb29895=_0x41d98a['type']['split'](','),_0x1b43df=(0x0,_0x59c586['xD'])(_0xb29895);switch(_0x1b43df){case'splash':_0x1077ce(_0x388778,_0x41d98a['splash']);break;case'video':_0x1d72c6(_0x388778,_0x41d98a['video']);break;case'dhz':_0x1bc493(_0x388778,_0x41d98a['dhz']);break;default:_0x3c8c5d['value']=!0x1;break;}}else _0x3c8c5d['value']=!0x1;}","_0x11ac16=function(_0x388778,_0x41d98a){_0x3c8c5d['value']=!0x1,_0x7d9f57['value']=0x0,_0x58ac60();}",1]]},{"kind":"html","op":"setQueryParameter","requires":["可可影视","static/v20514/js/app.ef89c5cb.js","id=\"app\""],"selector":{"tag":"script","attr":"src","pattern":"^static/v[0-9]+/js/app(?:-legacy)?\\.[a-f0-9]{8}\\.js(?:\\?.*)?$"},"key":"for_adm","value":"kkapp-v3-969bdf84e8e6"},{"kind":"js","op":"replaceGroup","requires":["'appName':'可可影视'","['u']=function","ChunkLoadError","webpackChunkmovie"],"pairs":[["}[_0x1d4440]+'.js';","}[_0x1d4440]+'.js?for_adm=kkapp-v3-969bdf84e8e6';",1]]},{"kind":"js","op":"replaceGroup","requires":["'appName':'可可影视'","['u']=function","ChunkLoadError","webpackChunkmovie"],"pairs":[["}[_0x29b9c5]+'.js';","}[_0x29b9c5]+'.js?for_adm=kkapp-v3-969bdf84e8e6';",1]]},{"kind":"js","op":"replaceGroup","helper":"download","requires":["网盘下载","ad_last_shown_time","['magnets']","setNetdisks","content-wrap","_0x361f68['value']"],"pairs":[["_0x361f68['value']=_0x216ec7['data']","_0x361f68['value']=__forAdmDownloadData(_0x216ec7['data'])",1],["(0x0,_0x27024d['R1'])(_0x51280b)?","!0x1?",1],["_0x411d73=(0x0,_0x27024d['KR'])(0xa)","_0x411d73=(0x0,_0x27024d['KR'])(0x0)",1]]},{"kind":"js","op":"replaceGroup","helper":"download","requires":["网盘下载","ad_last_shown_time","['magnets']","setNetdisks","content-wrap","_0x5dd931['value']"],"pairs":[["_0x5dd931['value']=_0x17ab32['data']","_0x5dd931['value']=__forAdmDownloadData(_0x17ab32['data'])",1],["(0x0,_0x59d97e['R1'])(_0x934e43)?","!0x1?",1],["_0x7d9f57=(0x0,_0x59d97e['KR'])(0xa)","_0x7d9f57=(0x0,_0x59d97e['KR'])(0x0)",1]]},{"kind":"js","op":"replaceGroup","helper":"cards","requires":["webpackChunkmovie","'VodEntra'","['banners']","['blocks']"],"pairs":[["_0x1d0801['reco']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0x1d0801['reco']['banners'])['data']['length']>0x0",1],["_0x1d0801['reco']['blocks']['length']>0x0","__forAdmKKCleanV2(_0x1d0801['reco']['blocks'])['length']>0x0",1],["_0x7983fe['dataSource']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0x7983fe['dataSource']['banners'])['data']['length']>0x0",1],["_0x49b16a['reco']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0x49b16a['reco']['banners'])['data']['length']>0x0",1],["_0x49b16a['reco']['blocks']['length']>0x0","__forAdmKKCleanV2(_0x49b16a['reco']['blocks'])['length']>0x0",1]]},{"kind":"js","op":"replaceGroup","helper":"cards","requires":["webpackChunkmovie","'VodEntra'","['banners']","['blocks']"],"pairs":[["_0x4962bc['reco']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0x4962bc['reco']['banners'])['data']['length']>0x0",1],["_0x4962bc['reco']['blocks']['length']>0x0","__forAdmKKCleanV2(_0x4962bc['reco']['blocks'])['length']>0x0",1],["_0x152ba9['dataSource']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0x152ba9['dataSource']['banners'])['data']['length']>0x0",1],["_0x1d4380['reco']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0x1d4380['reco']['banners'])['data']['length']>0x0",1],["_0x1d4380['reco']['blocks']['length']>0x0","__forAdmKKCleanV2(_0x1d4380['reco']['blocks'])['length']>0x0",1]]},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x108924=_0x5fd66d['appAdvertisements']","_0x108924=[]",1]],"pathPattern":"^/static/v20515/js/1075\\-legacy\\.eaa0c2c4\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x19fe7e['searchList'],","['pI'])(__forAdmKKCleanV2(_0x19fe7e['searchList']),",1],["['pI'])(_0x59c429['items'],","['pI'])(__forAdmKKCleanV2(_0x59c429['items']),",1]],"pathPattern":"^/static/v20515/js/1075\\-legacy\\.eaa0c2c4\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x4d076b=_0x278bff['appAdvertisements']","_0x4d076b=[]",1]],"pathPattern":"^/static/v20515/js/1075\\.43aee5b1\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x5ba15a['searchList'],","['pI'])(__forAdmKKCleanV2(_0x5ba15a['searchList']),",1],["['pI'])(_0x2ec10c['items'],","['pI'])(__forAdmKKCleanV2(_0x2ec10c['items']),",1]],"pathPattern":"^/static/v20515/js/1075\\.43aee5b1\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x5ca877=_0xecbb9b['appAdvertisements']","_0x5ca877=[]",1]],"pathPattern":"^/static/v20515/js/1910\\-legacy\\.78698080\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x21e9b1=_0x269b66['appAdvertisements']","_0x21e9b1=[]",1]],"pathPattern":"^/static/v20515/js/1910\\.8ff78120\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x26e5f8['list'],","['pI'])(__forAdmKKCleanV2(_0x26e5f8['list']),",1]],"pathPattern":"^/static/v20515/js/1996\\-legacy\\.60c59a60\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x30b2bf['list'],","['pI'])(__forAdmKKCleanV2(_0x30b2bf['list']),",1]],"pathPattern":"^/static/v20515/js/1996\\.93acd7bd\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["['magnets']","['units']['dhz']","_0x1b8018=","ad_last_shown_time","content-wrap","setNetdisks","网盘下载"],"pairs":[["_0x1b8018=function(_0x274299){if(_0x274299&&_0x274299['units']&&(_0x274299['units']['splash']&&0x0!=_0x274299['units']['splash']['length']||_0x274299['units']['video']&&0x0!=_0x274299['units']['video']['length']||_0x274299['units']['dhz']&&0x0!=_0x274299['units']['dhz']['length'])){_0x194eab(),_0x12ac0f=0x3e8*_0x274299['units']['interval']||_0x12ac0f;var _0x2ec86f=Date['now'](),_0x220132=localStorage['getItem'](_0x3008b7);if(_0x220132){var _0x312fbf=JSON['parse'](_0x220132),_0x2b014c=_0x2ec86f-_0x312fbf['timestamp'];'pending'===_0x312fbf['status']||_0x2b014c>=_0x12ac0f?_0x5d9e8f(_0x2ec86f):(console['log']('广告冷却中，还剩\\x20'['concat'](Math['ceil']((_0x12ac0f-_0x2b014c)/0x3e8),'\\x20秒')),_0x239069['value']=!0x1,_0x194eab());}else _0x5d9e8f(_0x2ec86f);}}","_0x1b8018=function(_0x274299){_0x239069['value']=!0x1,_0x7d9f57['value']=0x0,_0x194eab();}",1],["_0x5699c6=function(_0x9493ec,_0x293c21){if(_0x293c21&&_0x293c21['type']){var _0x5cab55=_0x293c21['type']['split'](','),_0x579efe=(0x0,_0x239c4f['xD'])(_0x5cab55);switch(_0x579efe){case'splash':_0x26f1f9(_0x9493ec,_0x293c21['splash']);break;case'video':_0x18ebd1(_0x9493ec,_0x293c21['video']);break;case'dhz':_0x29bb21(_0x9493ec,_0x293c21['dhz']);break;default:_0x239069['value']=!0x1;break;}}else _0x239069['value']=!0x1;}","_0x5699c6=function(_0x9493ec,_0x293c21){_0x239069['value']=!0x1,_0x7d9f57['value']=0x0,_0x194eab();}",1]],"pathPattern":"^/static/v20515/js/2131\\-legacy\\.236f7619\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["['magnets']","_0x1bb338['value']","ad_last_shown_time","content-wrap","setNetdisks","网盘下载"],"pairs":[["_0x1bb338['value']=_0x5d684a['data']","_0x1bb338['value']=__forAdmDownloadData(_0x5d684a['data'])",1],["_0x5a624f=(0x0,_0x13471e['KR'])(0xa)","_0x5a624f=(0x0,_0x13471e['KR'])(0x0)",1],["(0x0,_0x13471e['R1'])(_0x523c37)?","!0x1?",1]],"pathPattern":"^/static/v20515/js/2131\\-legacy\\.236f7619\\.js(?:\\?.*)?$","helper":"download"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x5c70bf;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20515/js/2280\\-legacy\\.a8973c1f\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x34759a;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20515/js/2280\\.88f9ab4a\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x38d337=_0x4f8f17['appAdvertisements']","_0x38d337=[]",1]],"pathPattern":"^/static/v20515/js/2370\\-legacy\\.7e8993d9\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x1c0b8b=_0x3e407f['appAdvertisements']","_0x1c0b8b=[]",1]],"pathPattern":"^/static/v20515/js/2434\\-legacy\\.fa2d67bf\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x1200cd['list'],","['pI'])(__forAdmKKCleanV2(_0x1200cd['list']),",1]],"pathPattern":"^/static/v20515/js/2434\\-legacy\\.fa2d67bf\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x497238=_0x68fb48['appAdvertisements']","_0x497238=[]",1]],"pathPattern":"^/static/v20515/js/2434\\.0aea6c6d\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x28d6ff['list'],","['pI'])(__forAdmKKCleanV2(_0x28d6ff['list']),",1]],"pathPattern":"^/static/v20515/js/2434\\.0aea6c6d\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x128f26=_0x568e98['appAdvertisements']","_0x128f26=[]",1]],"pathPattern":"^/static/v20515/js/2574\\-legacy\\.a9b06c6e\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x60f4b7=_0xed2183['appAdvertisements']","_0x60f4b7=[]",1]],"pathPattern":"^/static/v20515/js/2574\\.8c483793\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x279294=_0x3bac84['appAdvertisements']","_0x279294=[]",1]],"pathPattern":"^/static/v20515/js/3114\\-legacy\\.2d5d20b8\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x2c0a77['list'],","['pI'])(__forAdmKKCleanV2(_0x2c0a77['list']),",1],["['pI'])(_0x12fb2a['data'],","['pI'])(__forAdmKKCleanV2(_0x12fb2a['data']),",1]],"pathPattern":"^/static/v20515/js/3114\\-legacy\\.2d5d20b8\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x3e5a3b=_0xa67dd['appAdvertisements']","_0x3e5a3b=[]",1]],"pathPattern":"^/static/v20515/js/3114\\.4c61fdee\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x4747dc['list'],","['pI'])(__forAdmKKCleanV2(_0x4747dc['list']),",1],["['pI'])(_0x505865['data'],","['pI'])(__forAdmKKCleanV2(_0x505865['data']),",1]],"pathPattern":"^/static/v20515/js/3114\\.4c61fdee\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x123b32=_0x35baa7['appAdvertisements']","_0x123b32=[]",1],["_0xb188da=_0x52e88e['appAdvertisements']","_0xb188da=[]",1]],"pathPattern":"^/static/v20515/js/3170\\-legacy\\.00fb9752\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodEntra'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x4ccce3['selectedItem']['items'],","['pI'])(__forAdmKKCleanV2(_0x4ccce3['selectedItem']['items']),",1],["['pI'])(_0x3681ff['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x3681ff['dataSource']['data']),",1],["['pI'])(_0xb0039a['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0xb0039a['dataSource']['data']),",1],["['pI'])(_0x2b03a7['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x2b03a7['dataSource']['data']),",1],["['pI'])(_0x7bf4ca['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x7bf4ca['dataSource']['data']),",1],["['pI'])(_0x16bc54['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x16bc54['dataSource']['data']),",1],["['pI'])(_0x4c90cd['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x4c90cd['dataSource']['data']),",1],["['pI'])(_0x4ccce3['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x4ccce3['dataSource']['data']),",1],["['pI'])(_0x350af3['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x350af3['dataSource']['data']),",1],["['pI'])(_0x1e552a['banner']['items'],","['pI'])(__forAdmKKCleanV2(_0x1e552a['banner']['items']),",1],["['pI'])(_0x588526['dataSource'],","['pI'])(__forAdmKKCleanV2(_0x588526['dataSource']),",1],["'data-source':_0x3a0d16['data']}","'data-source':__forAdmKKCleanV2(_0x3a0d16['data'])}",1],["['pI'])(_0x62ee45['blocks'],","['pI'])(__forAdmKKCleanV2(_0x62ee45['blocks']),",1],["'data-source':_0x3a0d16}","'data-source':__forAdmKKCleanV2(_0x3a0d16)}",9]],"pathPattern":"^/static/v20515/js/3170\\-legacy\\.00fb9752\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x26574c=_0xed84d9['appAdvertisements']","_0x26574c=[]",1],["_0xf9434e=_0x36f037['appAdvertisements']","_0xf9434e=[]",1]],"pathPattern":"^/static/v20515/js/3170\\.9ff21f68\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodEntra'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x13472e['selectedItem']['items'],","['pI'])(__forAdmKKCleanV2(_0x13472e['selectedItem']['items']),",1],["['pI'])(_0x5efa31['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x5efa31['dataSource']['data']),",1],["['pI'])(_0x25970e['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x25970e['dataSource']['data']),",1],["['pI'])(_0x1b7e34['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x1b7e34['dataSource']['data']),",1],["['pI'])(_0x4f0e56['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x4f0e56['dataSource']['data']),",1],["['pI'])(_0x4cf1cf['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x4cf1cf['dataSource']['data']),",1],["['pI'])(_0x18c3d4['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x18c3d4['dataSource']['data']),",1],["['pI'])(_0x13472e['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x13472e['dataSource']['data']),",1],["['pI'])(_0x56380b['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x56380b['dataSource']['data']),",1],["['pI'])(_0x368325['banner']['items'],","['pI'])(__forAdmKKCleanV2(_0x368325['banner']['items']),",1],["['pI'])(_0x422f8a['dataSource'],","['pI'])(__forAdmKKCleanV2(_0x422f8a['dataSource']),",1],["'data-source':_0x1bca52['data']}","'data-source':__forAdmKKCleanV2(_0x1bca52['data'])}",1],["['pI'])(_0x1407a7['blocks'],","['pI'])(__forAdmKKCleanV2(_0x1407a7['blocks']),",1],["'data-source':_0x1bca52}","'data-source':__forAdmKKCleanV2(_0x1bca52)}",9]],"pathPattern":"^/static/v20515/js/3170\\.9ff21f68\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x53e8c8=_0xd7368c['appAdvertisements']","_0x53e8c8=[]",1]],"pathPattern":"^/static/v20515/js/3382\\-legacy\\.e7782ade\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["['ads']['find']","getAdvertiseById","player"],"pairs":[["_0x40cb4d=(_0x646ad6,_0xfc2d29)=>{if(!_0xfc2d29)return;const _0x3b33fb=_0xfc2d29['ads']['find'](_0x4eeec7=>_0x4eeec7['id']==_0x646ad6);if(_0x3b33fb){const _0x36b1f8=_0x3b5cf4['getAdvertiseById'](_0x3b33fb['id']);_0x36b1f8&&(_0x3b33fb['items']=_0x36b1f8['items']);}return _0x3b33fb&&_0x3b33fb['items']&&_0x3b33fb['items']['length']>0x0?_0x3b33fb:void 0x0;}","_0x40cb4d=(_0x646ad6,_0xfc2d29)=>{return void 0x0;}",1],["_0x43d3f5=(_0x4265ca,_0x53f475)=>{if(!_0x53f475)return;const _0x4c5b39=_0x53f475['ads']['find'](_0x240788=>_0x240788['id']==_0x4265ca);if(_0x4c5b39){const _0x274f95=_0x3d29a0['getAdvertiseById'](_0x4c5b39['id']);_0x274f95&&(_0x4c5b39['items']=_0x274f95['items']);}return _0x4c5b39&&_0x4c5b39['items']&&_0x4c5b39['items']['length']>0x0?_0x4c5b39:void 0x0;}","_0x43d3f5=(_0x4265ca,_0x53f475)=>{return void 0x0;}",1]],"pathPattern":"^/static/v20515/js/3409\\.3df8eaa8\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["['ads']['find']","getAdvertiseById","player"],"pairs":[["_0x24fa84=function(_0x22f36f,_0x30bafb){if(_0x30bafb){var _0x4ced8d=_0x30bafb['ads']['find'](function(_0x557edd){return _0x557edd['id']==_0x22f36f;});if(_0x4ced8d){var _0x2b6995=_0x23f03e['getAdvertiseById'](_0x4ced8d['id']);_0x2b6995&&(_0x4ced8d['items']=_0x2b6995['items']);}return _0x4ced8d&&_0x4ced8d['items']&&_0x4ced8d['items']['length']>0x0?_0x4ced8d:void 0x0;}}","_0x24fa84=function(_0x22f36f,_0x30bafb){return void 0x0;}",1],["_0x493477=function(_0x8db0a,_0x361c2b){if(_0x361c2b){var _0x3c1e2f=_0x361c2b['ads']['find'](function(_0x3381af){return _0x3381af['id']==_0x8db0a;});if(_0x3c1e2f){var _0x59e2ce=_0x590649['getAdvertiseById'](_0x3c1e2f['id']);_0x59e2ce&&(_0x3c1e2f['items']=_0x59e2ce['items']);}return _0x3c1e2f&&_0x3c1e2f['items']&&_0x3c1e2f['items']['length']>0x0?_0x3c1e2f:void 0x0;}}","_0x493477=function(_0x8db0a,_0x361c2b){return void 0x0;}",1]],"pathPattern":"^/static/v20515/js/3468\\-legacy\\.ec3b54c9\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x4e0f78=_0x530abb['appAdvertisements']","_0x4e0f78=[]",1]],"pathPattern":"^/static/v20515/js/3510\\.14160a1d\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x9a45b9;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20515/js/3602\\-legacy\\.3402d929\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'ShortsSwiperSlideADItem'","['pI']","webpackChunkmovie"],"pairs":[["'data-source':_0x3de01e['collections'],","'data-source':__forAdmKKCleanV2(_0x3de01e['collections']),",1],["['pI'])(_0x3de01e['list'],","['pI'])(__forAdmKKCleanV2(_0x3de01e['list']),",1]],"pathPattern":"^/static/v20515/js/3602\\-legacy\\.3402d929\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x536531;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20515/js/3602\\.cdfffbcb\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'ShortsSwiperSlideADItem'","['pI']","webpackChunkmovie"],"pairs":[["'data-source':_0x8027b6['collections'],","'data-source':__forAdmKKCleanV2(_0x8027b6['collections']),",1],["['pI'])(_0x8027b6['list'],","['pI'])(__forAdmKKCleanV2(_0x8027b6['list']),",1]],"pathPattern":"^/static/v20515/js/3602\\.cdfffbcb\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x53de3f;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20515/js/3819\\-legacy\\.5f70a0d7\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x4096fd;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20515/js/3819\\.cae9cda5\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x4ceda2=_0x4c45e2['appAdvertisements']","_0x4ceda2=[]",1]],"pathPattern":"^/static/v20515/js/4125\\-legacy\\.99808fc8\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x2edf9f=_0x541a58['appAdvertisements']","_0x2edf9f=[]",1]],"pathPattern":"^/static/v20515/js/4125\\.51b470dc\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x634f34['list'],","['pI'])(__forAdmKKCleanV2(_0x634f34['list']),",1],["['pI'])(_0x3c2d0b['list'],","['pI'])(__forAdmKKCleanV2(_0x3c2d0b['list']),",1],["['pI'])(_0x349b30['list'],","['pI'])(__forAdmKKCleanV2(_0x349b30['list']),",1],["['pI'])(_0x4806d7['list'],","['pI'])(__forAdmKKCleanV2(_0x4806d7['list']),",1],["'data-source':_0x2ed4f3,","'data-source':__forAdmKKCleanV2(_0x2ed4f3),",1],["'dataSource':_0x44074a}","'dataSource':__forAdmKKCleanV2(_0x44074a)}",1]],"pathPattern":"^/static/v20515/js/4229\\-legacy\\.76d400bc\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x2d78df['list'],","['pI'])(__forAdmKKCleanV2(_0x2d78df['list']),",1],["['pI'])(_0x2aba66['list'],","['pI'])(__forAdmKKCleanV2(_0x2aba66['list']),",1],["['pI'])(_0x2132c2['list'],","['pI'])(__forAdmKKCleanV2(_0x2132c2['list']),",1],["['pI'])(_0x23edd9['list'],","['pI'])(__forAdmKKCleanV2(_0x23edd9['list']),",1],["'data-source':_0x3f3c6f,","'data-source':__forAdmKKCleanV2(_0x3f3c6f),",1],["'dataSource':_0x48a959}","'dataSource':__forAdmKKCleanV2(_0x48a959)}",1]],"pathPattern":"^/static/v20515/js/4229\\.f2ddedb7\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x852bdb['list'],","['pI'])(__forAdmKKCleanV2(_0x852bdb['list']),",1],["['pI'])(_0x5553b1['list'],","['pI'])(__forAdmKKCleanV2(_0x5553b1['list']),",1],["['pI'])(_0x274f31['list'],","['pI'])(__forAdmKKCleanV2(_0x274f31['list']),",1],["'data-source':_0x1bfdb9,","'data-source':__forAdmKKCleanV2(_0x1bfdb9),",1]],"pathPattern":"^/static/v20515/js/4493\\-legacy\\.4683d4bc\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x1aee8e['list'],","['pI'])(__forAdmKKCleanV2(_0x1aee8e['list']),",1],["['pI'])(_0x34b6df['list'],","['pI'])(__forAdmKKCleanV2(_0x34b6df['list']),",1],["['pI'])(_0x3bd323['list'],","['pI'])(__forAdmKKCleanV2(_0x3bd323['list']),",1],["'data-source':_0x57482f,","'data-source':__forAdmKKCleanV2(_0x57482f),",1]],"pathPattern":"^/static/v20515/js/4493\\.e38d042a\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["['ads']['find']","getAdvertiseById","player"],"pairs":[["_0x550ead=function(){if(_0x265d4f['detail']&&_0x265d4f['detail']['ads']){var _0xb68646=_0x265d4f['detail']['ads']['find'](function(_0x783646){return _0x783646['id']==_0x505bf1['BA']['VOD_START'];});if(_0xb68646){var _0xa35215=_0x13bb34['getAdvertiseById'](_0xb68646['id']);_0xa35215&&(_0xb68646['items']=_0xa35215['items']);}return _0xb68646&&_0xb68646['items']&&_0xb68646['items']['length']>0x0?_0xb68646:void 0x0;}}","_0x550ead=function(){return void 0x0;}",1],["_0x3afa42=function(){if(_0x265d4f['detail']&&_0x265d4f['detail']['ads']){var _0x79cc1a=_0x265d4f['detail']['ads']['find'](function(_0x181b5d){return _0x181b5d['id']==_0x505bf1['BA']['VOD_PAUSE'];});if(_0x79cc1a){var _0x42331f=_0x13bb34['getAdvertiseById'](_0x79cc1a['id']);_0x42331f&&(_0x79cc1a['items']=_0x42331f['items']);}return _0x79cc1a&&_0x79cc1a['items']&&_0x79cc1a['items']['length']>0x0?_0x79cc1a:void 0x0;}}","_0x3afa42=function(){return void 0x0;}",1]],"pathPattern":"^/static/v20515/js/493\\-legacy\\.a8c00cce\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["['ads']['find']","getAdvertiseById","player"],"pairs":[["_0x39664d=()=>{if(!_0x23d2cc['detail']||!_0x23d2cc['detail']['ads'])return;const _0x2c0705=_0x23d2cc['detail']['ads']['find'](_0x3bcf80=>_0x3bcf80['id']==_0x4be2fb['BA']['VOD_START']);if(_0x2c0705){const _0x245068=_0x7f2e7f['getAdvertiseById'](_0x2c0705['id']);_0x245068&&(_0x2c0705['items']=_0x245068['items']);}return _0x2c0705&&_0x2c0705['items']&&_0x2c0705['items']['length']>0x0?_0x2c0705:void 0x0;}","_0x39664d=()=>{return void 0x0;}",1],["_0x4c1f29=()=>{if(!_0x23d2cc['detail']||!_0x23d2cc['detail']['ads'])return;const _0x119f10=_0x23d2cc['detail']['ads']['find'](_0xd6f666=>_0xd6f666['id']==_0x4be2fb['BA']['VOD_PAUSE']);if(_0x119f10){const _0x58daf2=_0x7f2e7f['getAdvertiseById'](_0x119f10['id']);_0x58daf2&&(_0x119f10['items']=_0x58daf2['items']);}return _0x119f10&&_0x119f10['items']&&_0x119f10['items']['length']>0x0?_0x119f10:void 0x0;}","_0x4c1f29=()=>{return void 0x0;}",1]],"pathPattern":"^/static/v20515/js/493\\.9ddbdcd9\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x166668;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20515/js/5230\\-legacy\\.4d4d8809\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x43badf;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20515/js/5230\\.21a144fe\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x388277;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20515/js/5688\\.ce127de9\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x2e4d90;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20515/js/5805\\-legacy\\.f342edef\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x2a336a['list'],","['pI'])(__forAdmKKCleanV2(_0x2a336a['list']),",1]],"pathPattern":"^/static/v20515/js/5810\\-legacy\\.7a1d78da\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x1fcbce['list'],","['pI'])(__forAdmKKCleanV2(_0x1fcbce['list']),",1]],"pathPattern":"^/static/v20515/js/5810\\.05cdef49\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x4488e2;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20515/js/6583\\.c8034cef\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["POSTING_TYPE","arrangedItems","getItemStyle","webpackChunkmovie"],"pairs":[["for(const _0x2cef16 of _0x9b9293['items'])","for(const _0x2cef16 of __forAdmKKCleanV2(_0x9b9293['items']))",1]],"pathPattern":"^/static/v20515/js/6602\\.bc7160b9\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x38e86d=_0x41a106['appAdvertisements']","_0x38e86d=[]",1]],"pathPattern":"^/static/v20515/js/6735\\-legacy\\.7f259027\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x42d990['dataSource']['trailer']['data'],","['pI'])(__forAdmKKCleanV2(_0x42d990['dataSource']['trailer']['data']),",1],["['pI'])(_0x42d990['dataSource']['hd']['data'],","['pI'])(__forAdmKKCleanV2(_0x42d990['dataSource']['hd']['data']),",1],["'dataSource':_0x2348a1,","'dataSource':__forAdmKKCleanV2(_0x2348a1),",1]],"pathPattern":"^/static/v20515/js/6735\\-legacy\\.7f259027\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x33dc93=_0x4c50b7['appAdvertisements']","_0x33dc93=[]",1]],"pathPattern":"^/static/v20515/js/6735\\.66e7cff6\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x1d3c3f['dataSource']['trailer']['data'],","['pI'])(__forAdmKKCleanV2(_0x1d3c3f['dataSource']['trailer']['data']),",1],["['pI'])(_0x1d3c3f['dataSource']['hd']['data'],","['pI'])(__forAdmKKCleanV2(_0x1d3c3f['dataSource']['hd']['data']),",1],["'dataSource':_0x49c4fa,","'dataSource':__forAdmKKCleanV2(_0x49c4fa),",1]],"pathPattern":"^/static/v20515/js/6735\\.66e7cff6\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x2bcea0;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20515/js/6958\\-legacy\\.2f466411\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x12316f['list'],","['pI'])(__forAdmKKCleanV2(_0x12316f['list']),",1]],"pathPattern":"^/static/v20515/js/7135\\-legacy\\.0f408e2c\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0xc03ced['list'],","['pI'])(__forAdmKKCleanV2(_0xc03ced['list']),",1]],"pathPattern":"^/static/v20515/js/7135\\.0eec1373\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x36d01f=_0x1d4ce4['appAdvertisements']","_0x36d01f=[]",1]],"pathPattern":"^/static/v20515/js/7472\\-legacy\\.60bea7c0\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x10572e['list'],","['pI'])(__forAdmKKCleanV2(_0x10572e['list']),",1],["['pI'])(_0x5bd303['data'],","['pI'])(__forAdmKKCleanV2(_0x5bd303['data']),",1]],"pathPattern":"^/static/v20515/js/7472\\-legacy\\.60bea7c0\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x32a744=_0x316b95['appAdvertisements']","_0x32a744=[]",1]],"pathPattern":"^/static/v20515/js/7472\\.cc805f5f\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x5d0fdb['list'],","['pI'])(__forAdmKKCleanV2(_0x5d0fdb['list']),",1],["['pI'])(_0x2c731c['data'],","['pI'])(__forAdmKKCleanV2(_0x2c731c['data']),",1]],"pathPattern":"^/static/v20515/js/7472\\.cc805f5f\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x49a13c['list'],","['pI'])(__forAdmKKCleanV2(_0x49a13c['list']),",1],["['pI'])(_0x5cca18['data'],","['pI'])(__forAdmKKCleanV2(_0x5cca18['data']),",1]],"pathPattern":"^/static/v20515/js/7481\\-legacy\\.a8adb6c0\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x40a404['list'],","['pI'])(__forAdmKKCleanV2(_0x40a404['list']),",1],["['pI'])(_0x42e7b1['data'],","['pI'])(__forAdmKKCleanV2(_0x42e7b1['data']),",1]],"pathPattern":"^/static/v20515/js/7481\\.367ee072\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x144300=_0x4a671c['appAdvertisements']","_0x144300=[]",1]],"pathPattern":"^/static/v20515/js/766\\-legacy\\.eeb0cd7a\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x4250f9=_0x436965['appAdvertisements']","_0x4250f9=[]",1]],"pathPattern":"^/static/v20515/js/766\\.042e31e8\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x183117['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x183117['dataSource']['data']),",1]],"pathPattern":"^/static/v20515/js/816\\-legacy\\.da4c1679\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x49e546['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x49e546['dataSource']['data']),",1]],"pathPattern":"^/static/v20515/js/816\\.f693229f\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0xfe132c['recoArticles'],","['pI'])(__forAdmKKCleanV2(_0xfe132c['recoArticles']),",1]],"pathPattern":"^/static/v20515/js/8198\\-legacy\\.90e94107\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x3ed406['recoArticles'],","['pI'])(__forAdmKKCleanV2(_0x3ed406['recoArticles']),",1]],"pathPattern":"^/static/v20515/js/8198\\.f2fba415\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x1b6993=_0x221985['appAdvertisements']","_0x1b6993=[]",1]],"pathPattern":"^/static/v20515/js/8448\\-legacy\\.c6510d87\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["['magnets']","['units']['dhz']","_0x5e0f62=","ad_last_shown_time","content-wrap","setNetdisks","网盘下载"],"pairs":[["_0x5e0f62=_0x31921c=>{if(!_0x31921c||!_0x31921c['units']||(!_0x31921c['units']['splash']||0x0==_0x31921c['units']['splash']['length'])&&(!_0x31921c['units']['video']||0x0==_0x31921c['units']['video']['length'])&&(!_0x31921c['units']['dhz']||0x0==_0x31921c['units']['dhz']['length']))return;_0x10a0a6(),_0x2b4a69=0x3e8*_0x31921c['units']['interval']||_0x2b4a69;const _0x206927=Date['now'](),_0x9a7af5=localStorage['getItem'](_0x4aa67f);if(!_0x9a7af5)return void _0x4a7aa4(_0x206927);const _0x22be76=JSON['parse'](_0x9a7af5),_0x21adec=_0x206927-_0x22be76['timestamp'];'pending'===_0x22be76['status']||_0x21adec>=_0x2b4a69?_0x4a7aa4(_0x206927):(console['log']('广告冷却中，还剩\\x20'+Math['ceil']((_0x2b4a69-_0x21adec)/0x3e8)+'\\x20秒'),_0x820eb7['value']=!0x1,_0x10a0a6());}","_0x5e0f62=_0x31921c=>{_0x820eb7['value']=!0x1,_0x411d73['value']=0x0,_0x10a0a6();}",1],["_0xefe4be=(_0x2dfecc,_0x3855f1)=>{if(!_0x3855f1||!_0x3855f1['type'])return void(_0x820eb7['value']=!0x1);const _0x2fd89b=_0x3855f1['type']['split'](','),_0x303120=(0x0,_0x4f9259['xD'])(_0x2fd89b);switch(_0x303120){case'splash':_0x43743c(_0x2dfecc,_0x3855f1['splash']);break;case'video':_0x2a3356(_0x2dfecc,_0x3855f1['video']);break;case'dhz':_0x55e174(_0x2dfecc,_0x3855f1['dhz']);break;default:_0x820eb7['value']=!0x1;break;}}","_0xefe4be=(_0x2dfecc,_0x3855f1)=>{_0x820eb7['value']=!0x1,_0x411d73['value']=0x0,_0x10a0a6();}",1]],"pathPattern":"^/static/v20515/js/8489\\.2a039cc2\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["['magnets']","_0x1f1655['value']","ad_last_shown_time","content-wrap","setNetdisks","网盘下载"],"pairs":[["_0x1f1655['value']=_0x5331d3['data']","_0x1f1655['value']=__forAdmDownloadData(_0x5331d3['data'])",1],["_0x1ffc96=(0x0,_0x1044c0['KR'])(0xa)","_0x1ffc96=(0x0,_0x1044c0['KR'])(0x0)",1],["(0x0,_0x1044c0['R1'])(_0x3d7c70)?","!0x1?",1]],"pathPattern":"^/static/v20515/js/8489\\.2a039cc2\\.js(?:\\?.*)?$","helper":"download"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x3e72ac['recoArticles'],","['pI'])(__forAdmKKCleanV2(_0x3e72ac['recoArticles']),",1]],"pathPattern":"^/static/v20515/js/8710\\-legacy\\.e002592c\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x36c323['recoArticles'],","['pI'])(__forAdmKKCleanV2(_0x36c323['recoArticles']),",1]],"pathPattern":"^/static/v20515/js/8710\\.325fb8bb\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x13fa0c;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20515/js/8806\\-legacy\\.29b368e3\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x4fb801;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20515/js/8806\\.2aa88614\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0xda68a4['list'],","['pI'])(__forAdmKKCleanV2(_0xda68a4['list']),",1]],"pathPattern":"^/static/v20515/js/8864\\-legacy\\.d1b3ae75\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x22f534['list'],","['pI'])(__forAdmKKCleanV2(_0x22f534['list']),",1]],"pathPattern":"^/static/v20515/js/8864\\.20e8554a\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x5bf3cf=_0x5a6248['appAdvertisements']","_0x5bf3cf=[]",1]],"pathPattern":"^/static/v20515/js/8992\\.27c6114b\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodEntra'","['banners']","['blocks']","['pI']","webpackChunkmovie"],"pairs":[["_0x1fac47['dataSource']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0x1fac47['dataSource']['banners'])['data']['length']>0x0",1],["_0x4891d9['reco']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0x4891d9['reco']['banners'])['data']['length']>0x0",1],["_0xb2cac1['reco']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0xb2cac1['reco']['banners'])['data']['length']>0x0",1],["'dataSource':_0x1fac47['dataSource']['banners']}","'dataSource':__forAdmKKCleanV2(_0x1fac47['dataSource']['banners'])}",1],["['pI'])(_0x1fac47['dataSource']['blocks'],","['pI'])(__forAdmKKCleanV2(_0x1fac47['dataSource']['blocks']),",1],["'dataSource':_0x4891d9['reco']['banners']}","'dataSource':__forAdmKKCleanV2(_0x4891d9['reco']['banners'])}",1],["'dataSource':_0xb2cac1['reco']['banners']}","'dataSource':__forAdmKKCleanV2(_0xb2cac1['reco']['banners'])}",1],["_0x4891d9['reco']['blocks']['length']>0x0","__forAdmKKCleanV2(_0x4891d9['reco']['blocks'])['length']>0x0",1],["_0xb2cac1['reco']['blocks']['length']>0x0","__forAdmKKCleanV2(_0xb2cac1['reco']['blocks'])['length']>0x0",1],["['pI'])(_0x120912['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x120912['dataSource']['data']),",1],["'data-source':_0xb2cac1['vodHistories']}","'data-source':__forAdmKKCleanV2(_0xb2cac1['vodHistories'])}",1],["['pI'])(_0x1b3336['dataSource'],","['pI'])(__forAdmKKCleanV2(_0x1b3336['dataSource']),",1],["'data-source':_0x55a327['data']}","'data-source':__forAdmKKCleanV2(_0x55a327['data'])}",1],["'dataSource':_0x55a327}","'dataSource':__forAdmKKCleanV2(_0x55a327)}",1],["'dataSource':_0x4f2968,","'dataSource':__forAdmKKCleanV2(_0x4f2968),",1]],"pathPattern":"^/static/v20515/js/9165\\-legacy\\.eda9f208\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodEntra'","['banners']","['blocks']","['pI']","webpackChunkmovie"],"pairs":[["_0x56095e['dataSource']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0x56095e['dataSource']['banners'])['data']['length']>0x0",1],["_0xc3c1fa['reco']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0xc3c1fa['reco']['banners'])['data']['length']>0x0",1],["_0x1a4bcb['reco']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0x1a4bcb['reco']['banners'])['data']['length']>0x0",1],["'dataSource':_0x56095e['dataSource']['banners']}","'dataSource':__forAdmKKCleanV2(_0x56095e['dataSource']['banners'])}",1],["['pI'])(_0x56095e['dataSource']['blocks'],","['pI'])(__forAdmKKCleanV2(_0x56095e['dataSource']['blocks']),",1],["'dataSource':_0xc3c1fa['reco']['banners']}","'dataSource':__forAdmKKCleanV2(_0xc3c1fa['reco']['banners'])}",1],["'dataSource':_0x1a4bcb['reco']['banners']}","'dataSource':__forAdmKKCleanV2(_0x1a4bcb['reco']['banners'])}",1],["_0xc3c1fa['reco']['blocks']['length']>0x0","__forAdmKKCleanV2(_0xc3c1fa['reco']['blocks'])['length']>0x0",1],["_0x1a4bcb['reco']['blocks']['length']>0x0","__forAdmKKCleanV2(_0x1a4bcb['reco']['blocks'])['length']>0x0",1],["['pI'])(_0x3344b8['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x3344b8['dataSource']['data']),",1],["'data-source':_0x1a4bcb['vodHistories']}","'data-source':__forAdmKKCleanV2(_0x1a4bcb['vodHistories'])}",1],["['pI'])(_0x2437a4['dataSource'],","['pI'])(__forAdmKKCleanV2(_0x2437a4['dataSource']),",1],["'data-source':_0x1cc9cf['data']}","'data-source':__forAdmKKCleanV2(_0x1cc9cf['data'])}",1],["'dataSource':_0x1cc9cf}","'dataSource':__forAdmKKCleanV2(_0x1cc9cf)}",1],["'dataSource':_0x5a6c00,","'dataSource':__forAdmKKCleanV2(_0x5a6c00),",1]],"pathPattern":"^/static/v20515/js/9165\\.62613367\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["POSTING_TYPE","arrangedItems","getItemStyle","webpackChunkmovie"],"pairs":[[")(_0x114a9c['items'])",")(__forAdmKKCleanV2(_0x114a9c['items']))",1]],"pathPattern":"^/static/v20515/js/9516\\-legacy\\.d992a3ca\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x543862=_0x5a646b['appAdvertisements']","_0x543862=[]",1]],"pathPattern":"^/static/v20515/js/9700\\.3d31a809\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x3d7f2d['list'],","['pI'])(__forAdmKKCleanV2(_0x3d7f2d['list']),",2]],"pathPattern":"^/static/v20515/js/9955\\-legacy\\.8c786811\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x39ce7d['list'],","['pI'])(__forAdmKKCleanV2(_0x39ce7d['list']),",2]],"pathPattern":"^/static/v20515/js/9955\\.4dbafd1e\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'FLOATING_WINDOW'","'VOD_START'","'appName':'可可影视'","'appVersion':'2.5.15'","'getAdvertiseById'","ChunkLoadError","['u']=function","webpackChunkmovie"],"pairs":[["_0x1baa51=function(_0x37ab4f){var _0x382230=(0x0,_0x4bdc8f['P'])(),_0x50f99f=_0x382230['appAdvertisements'];return!!(_0x50f99f&&_0x50f99f['length']>0x0&&_0x37ab4f&&_0x37ab4f['length']>0x0)&&_0x50f99f['some'](function(_0x5c56a8){return _0x5c56a8['id']==_0x37ab4f;});}","_0x1baa51=function(_0x37ab4f){return false;}",1],["'getAdvertiseById':function(_0x54acaa){if(_0x54acaa&&0x0!=_0x54acaa['length']){var _0xb7ab2=this['appAdvertisements'];return _0xb7ab2&&_0xb7ab2['length']>0x0?_0xb7ab2['find'](function(_0xc7171a){return _0xc7171a['id']==_0x54acaa;}):void 0x0;}}","'getAdvertiseById':function(_0x54acaa){return void 0x0;}",1],["}[_0x5a2cba]+'.js';","}[_0x5a2cba]+'.js?for_adm=kkapp-v3-969bdf84e8e6';",1]],"pathPattern":"^/static/v20515/js/app\\-legacy\\.de7d0bc4\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'FLOATING_WINDOW'","'VOD_START'","'appName':'可可影视'","'appVersion':'2.5.15'","'getAdvertiseById'","ChunkLoadError","['u']=function","webpackChunkmovie"],"pairs":[["_0xdae0ee=_0x263e08=>{const _0x20af58=(0x0,_0x22faf2['P'])(),_0x15e549=_0x20af58['appAdvertisements'];return!!(_0x15e549&&_0x15e549['length']>0x0&&_0x263e08&&_0x263e08['length']>0x0)&&_0x15e549['some'](_0x1f690c=>_0x1f690c['id']==_0x263e08);}","_0xdae0ee=_0x263e08=>{return false;}",1],["'getAdvertiseById'(_0x36e8f5){if(!_0x36e8f5||0x0==_0x36e8f5['length'])return;const _0x38d515=this['appAdvertisements'];return _0x38d515&&_0x38d515['length']>0x0?_0x38d515['find'](_0xc2e5c3=>_0xc2e5c3['id']==_0x36e8f5):void 0x0;}","'getAdvertiseById'(_0x36e8f5){return void 0x0;}",1],["}[_0x4b4b15]+'.js';","}[_0x4b4b15]+'.js?for_adm=kkapp-v3-969bdf84e8e6';",1]],"pathPattern":"^/static/v20515/js/app\\.ce42cba6\\.js(?:\\?.*)?$"},{"kind":"html","op":"setQueryParameter","requires":["可可影视","static/v20515/js/app.ce42cba6.js","id=\"app\""],"selector":{"tag":"script","attr":"src","pattern":"^static/v[0-9]+/js/app(?:-legacy)?\\.[a-f0-9]{8}\\.js(?:\\?.*)?$"},"key":"for_adm","value":"kkapp-v3-969bdf84e8e6"},{"kind":"html","op":"setQueryParameter","requires":["可可影视","id=\"app\"","static/v"],"selector":{"tag":"script","attr":"src","pattern":"^static/v[0-9]+/js/app(?:-legacy)?\\.[a-f0-9]{8}\\.js(?:\\?.*)?$"},"key":"for_adm","value":"kkapp-v3-969bdf84e8e6"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x17d9c5=_0x5e2891['appAdvertisements']","_0x17d9c5=[]",1]],"pathPattern":"^/static/v[0-9]+/js/901\\.cf78f43c\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x57c9ab=_0x1ce04f['appAdvertisements']","_0x57c9ab=[]",1]],"pathPattern":"^/static/v[0-9]+/js/2299\\.768ee5f3\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x487e4e=_0x8b3a97['appAdvertisements']","_0x487e4e=[]",1]],"pathPattern":"^/static/v[0-9]+/js/1575\\.0158c87d\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x3da30e=_0x154ae8['appAdvertisements']","_0x3da30e=[]",1]],"pathPattern":"^/static/v[0-9]+/js/766\\.9976add7\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x3cf1ea=_0x260bc2['appAdvertisements']","_0x3cf1ea=[]",1]],"pathPattern":"^/static/v[0-9]+/js/8527\\.e5c6341e\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x226d9d=_0x51a7c7['appAdvertisements']","_0x226d9d=[]",1]],"pathPattern":"^/static/v[0-9]+/js/3830\\.0c97596f\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x5d9f40=_0x4b65ba['appAdvertisements']","_0x5d9f40=[]",1]],"pathPattern":"^/static/v[0-9]+/js/4125\\.0d6b8c20\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x32b6c2=_0x424a75['appAdvertisements']","_0x32b6c2=[]",1]],"pathPattern":"^/static/v[0-9]+/js/1358\\.33b77eb5\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x18935d=_0x25a9bc['appAdvertisements']","_0x18935d=[]",1]],"pathPattern":"^/static/v[0-9]+/js/2141\\.56dd7643\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x47204d=_0x493812['appAdvertisements']","_0x47204d=[]",1]],"pathPattern":"^/static/v[0-9]+/js/4555\\.7d79eed5\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x4bf9d9=_0x988433['appAdvertisements']","_0x4bf9d9=[]",1]],"pathPattern":"^/static/v[0-9]+/js/3701\\.e2161103\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x5176a3=_0x2ff121['appAdvertisements']","_0x5176a3=[]",1]],"pathPattern":"^/static/v[0-9]+/js/2963\\.384b0331\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0xf064be=_0x1034dc['appAdvertisements']","_0xf064be=[]",1]],"pathPattern":"^/static/v[0-9]+/js/3839\\.8a774e91\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0xa649a['searchList'],","['pI'])(__forAdmKKCleanV2(_0xa649a['searchList']),",1]],"pathPattern":"^/static/v[0-9]+/js/3830\\.0c97596f\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x3be32d['list'],","['pI'])(__forAdmKKCleanV2(_0x3be32d['list']),",1]],"pathPattern":"^/static/v[0-9]+/js/5920\\.fb8ccc64\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x40b645['list'],","['pI'])(__forAdmKKCleanV2(_0x40b645['list']),",1]],"pathPattern":"^/static/v[0-9]+/js/2299\\.768ee5f3\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0xe9c746['list'],","['pI'])(__forAdmKKCleanV2(_0xe9c746['list']),",1]],"pathPattern":"^/static/v[0-9]+/js/5810\\.05cdef49\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x5722c8['list'],","['pI'])(__forAdmKKCleanV2(_0x5722c8['list']),",1]],"pathPattern":"^/static/v[0-9]+/js/7200\\.ec8d1683\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x59bb53['list'],","['pI'])(__forAdmKKCleanV2(_0x59bb53['list']),",1]],"pathPattern":"^/static/v[0-9]+/js/7725\\.f20c80b9\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0xf90866['list'],","['pI'])(__forAdmKKCleanV2(_0xf90866['list']),",1]],"pathPattern":"^/static/v[0-9]+/js/6374\\.5ab56dad\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x31cdcd['list'],","['pI'])(__forAdmKKCleanV2(_0x31cdcd['list']),",1]],"pathPattern":"^/static/v[0-9]+/js/2141\\.56dd7643\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x95f75c['list'],","['pI'])(__forAdmKKCleanV2(_0x95f75c['list']),",1]],"pathPattern":"^/static/v[0-9]+/js/8762\\.90854c16\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x62ea5d['list'],","['pI'])(__forAdmKKCleanV2(_0x62ea5d['list']),",1]],"pathPattern":"^/static/v[0-9]+/js/2963\\.384b0331\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x58806a['list'],","['pI'])(__forAdmKKCleanV2(_0x58806a['list']),",1]],"pathPattern":"^/static/v[0-9]+/js/4493\\.8e9a083c\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x474918['list'],","['pI'])(__forAdmKKCleanV2(_0x474918['list']),",1]],"pathPattern":"^/static/v[0-9]+/js/8513\\.a9dab546\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x700533;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v[0-9]+/js/3602\\.0d968e38\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x11dfa9;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v[0-9]+/js/8806\\.391ace46\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x3e1b80;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v[0-9]+/js/1946\\.17b4563e\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x3002c5;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v[0-9]+/js/9197\\.c83bb9ce\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x1b039c;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v[0-9]+/js/5230\\.885b575e\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x31e7e5;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v[0-9]+/js/9693\\.9f88ee7c\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x1cc766;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v[0-9]+/js/3819\\.ac7d6bc8\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodEntra'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x128fed['selectedItem']['items'],","['pI'])(__forAdmKKCleanV2(_0x128fed['selectedItem']['items']),",1]],"pathPattern":"^/static/v[0-9]+/js/1575\\.0158c87d\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodEntra'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x2251a3['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x2251a3['dataSource']['data']),",1]],"pathPattern":"^/static/v[0-9]+/js/9165\\.a9b61592\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["['ads']['find']","getAdvertiseById","player"],"pairs":[["_0x1b4ef7=(_0x306f2b,_0x218805)=>{if(!_0x218805)return;const _0x2f2873=_0x218805['ads']['find'](_0x4ac793=>_0x4ac793['id']==_0x306f2b);if(_0x2f2873){const _0x20a88f=_0x1c9d37['getAdvertiseById'](_0x2f2873['id']);_0x20a88f&&(_0x2f2873['items']=_0x20a88f['items']);}return _0x2f2873&&_0x2f2873['items']&&_0x2f2873['items']['length']>0x0?_0x2f2873:void 0x0;}","_0x1b4ef7=(_0x306f2b,_0x218805)=>{return void 0x0;}",1]],"pathPattern":"^/static/v[0-9]+/js/4755\\.dd4c38f9\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'ShortsSwiperSlideADItem'","['pI']","webpackChunkmovie"],"pairs":[["'data-source':_0x187d58['collections'],","'data-source':__forAdmKKCleanV2(_0x187d58['collections']),",1]],"pathPattern":"^/static/v[0-9]+/js/3602\\.0d968e38\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["['ads']['find']","getAdvertiseById","player"],"pairs":[["_0x380151=()=>{if(!_0x225488['detail']||!_0x225488['detail']['ads'])return;const _0x682906=_0x225488['detail']['ads']['find'](_0x3610aa=>_0x3610aa['id']==_0x2d5885['BA']['VOD_START']);if(_0x682906){const _0xeaae29=_0x5384fe['getAdvertiseById'](_0x682906['id']);_0xeaae29&&(_0x682906['items']=_0xeaae29['items']);}return _0x682906&&_0x682906['items']&&_0x682906['items']['length']>0x0?_0x682906:void 0x0;}","_0x380151=()=>{return void 0x0;}",1]],"pathPattern":"^/static/v[0-9]+/js/493\\.4d5d142d\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["POSTING_TYPE","arrangedItems","getItemStyle","webpackChunkmovie"],"pairs":[["for(const _0x5b79c2 of _0x59d605['items'])","for(const _0x5b79c2 of __forAdmKKCleanV2(_0x59d605['items']))",1]],"pathPattern":"^/static/v[0-9]+/js/6523\\.1a400ee3\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x5b9fbc['dataSource']['trailer']['data'],","['pI'])(__forAdmKKCleanV2(_0x5b9fbc['dataSource']['trailer']['data']),",1]],"pathPattern":"^/static/v[0-9]+/js/1358\\.33b77eb5\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x192bf0['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x192bf0['dataSource']['data']),",1]],"pathPattern":"^/static/v[0-9]+/js/1575\\.0158c87d\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x5cf4b7['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x5cf4b7['dataSource']['data']),",1]],"pathPattern":"^/static/v[0-9]+/js/816\\.f693229f\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x208edd['recoArticles'],","['pI'])(__forAdmKKCleanV2(_0x208edd['recoArticles']),",1]],"pathPattern":"^/static/v[0-9]+/js/1239\\.79927d61\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x5402be['recoArticles'],","['pI'])(__forAdmKKCleanV2(_0x5402be['recoArticles']),",1]],"pathPattern":"^/static/v[0-9]+/js/7735\\.e2c9afe2\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodEntra'","['banners']","['blocks']","['pI']","webpackChunkmovie"],"pairs":[["_0x2315e5['dataSource']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0x2315e5['dataSource']['banners'])['data']['length']>0x0",1]],"pathPattern":"^/static/v[0-9]+/js/9165\\.a9b61592\\.js(?:\\?.*)?$","helper":"cards"}],"jsHelpers":{"cards":{"marker":"function __forAdmKKCleanV2(","source":"var __forAdmMediaAllowedHosts=[\"a\\\\.kkapp06\\\\.com\",\"(?:www\\\\.)?(?:kekys\\\\.com|kkys[0-9]+\\\\.com)\"];\nfunction __forAdmKKCleanV2(value,depth){\n depth=depth||0;if(depth>8||!value||typeof value!=='object')return value;\n function ad(item){\n  if(!item||typeof item!=='object')return false;\n  if(item.post&&typeof item.post==='object')item=item.post;\n  if(item.text==='精彩应用'&&typeof item.url==='string'&&item.url)return true;\n  if(['ad','ad_mp4','ad_h264'].indexOf(item.type)>=0||['ad_home','ad_home2','ad_topic','ad_netflix','ad_netflix_topic'].indexOf(item._vod)>=0)return true;\n\n  if(!('title'in item||'name'in item||'coverPath'in item||'imagePath'in item||'image'in item||'text'in item||'summary'in item))return false;\n  var link=item.url;if(typeof link!=='string')return false;\n  if(/^(?:web|browser)\\?/.test(link)){try{var params=new URLSearchParams(link.slice(link.indexOf('?')+1));link=params.get('url')||params.get('urls')||'';for(var round=0;round<2&&/%[0-9a-f]{2}/i.test(link);round++){try{var decoded=decodeURIComponent(link);if(decoded===link)break;link=decoded}catch(ignore){break}}}catch(e){return false}}\n  if(!/^https?:\\/\\//i.test(link))return false;\n  if(['video','mp4','h264'].indexOf(item.type)>=0&&/\\.(?:mp4|m3u8|mpd|m4v|webm)(?:[?#]|$)/i.test(link))return false;\n  try{var urls=link.split('|');return urls.every(function(entry){var parsed=new URL(entry);return parsed.origin!==location.origin&&!__forAdmMediaAllowedHosts.some(function(pattern){return new RegExp('^'+pattern+'$','i').test(parsed.hostname)});});}catch(e){return false}\n }\n if(Array.isArray(value)){var changed=false,out=[];value.forEach(function(item){if(ad(item)){changed=true;return}var next=__forAdmKKCleanV2(item,depth+1);if(next!==item)changed=true;if(next!==item&&next&&/^section[0-9]+$/.test(next._vod||'')&&Array.isArray(item.data)&&item.data.length>0&&Array.isArray(next.data)&&next.data.length===0){changed=true;return}out.push(next)});return changed?out:value;}\n var copy=value;['data','blocks','items','list','reco','banners','hd','trailer','vods'].forEach(function(key){var child=value[key];if(!child||typeof child!=='object')return;var next=__forAdmKKCleanV2(child,depth+1);if(next!==child){if(copy===value){copy={};Object.keys(value).forEach(function(k){if(k!=='__proto__'&&k!=='constructor'&&k!=='prototype')copy[k]=value[k]});}copy[key]=next;}});return copy;\n}"},"download":{"marker":"function __forAdmDownloadData(","source":"function __forAdmDownloadData(raw){if(!raw||typeof raw!=='object'||Array.isArray(raw))return raw;var out={},units={},k;for(k in raw)if(Object.prototype.hasOwnProperty.call(raw,k))out[k]=raw[k];if(raw.units&&typeof raw.units==='object'&&!Array.isArray(raw.units))for(k in raw.units)if(Object.prototype.hasOwnProperty.call(raw.units,k))units[k]=raw.units[k];units.splash=[];units.video=[];units.dhz=[];units.countdown=0;units.type='';out.units=units;return out;}"}},"structuralRules":{"profile":"shared-media-v1","probes":["appAdvertisements","getAdvertiseById","VodVerticalItem","ShortsSwiperSlideADItem","VodEntra","arrangedItems","ChunkLoadError"],"rules":[{"p":[-1,"=:\"=\"",-2,"[:undefined","string:\"appAdvertisements\"","]:undefined"],"r":["",-1,"=[]"],"g":[[{"v":"appAdvertisements"},{"v":"click_advert_"},{"v":"FSImage"},{"t":["string:\"banner\""]}]]},{"p":[-1,"=:\"=\"","function:\"function\"","(:undefined",-2,",:undefined",-3,"):undefined","{:undefined","if:\"if\"","(:undefined",-3,"):undefined","{:undefined","var:\"var\"",-4,"=:\"=\"",-3,"[:undefined","string:\"ads\"","]:undefined","[:undefined","string:\"find\"","]:undefined","(:undefined","function:\"function\"","(:undefined",-5,"):undefined","{:undefined","return:\"return\"",-5,"[:undefined","string:\"id\"","]:undefined","==/!=/===/!==:\"==\"",-2,";:undefined","}:undefined","):undefined",";:undefined","if:\"if\"","(:undefined",-4,"):undefined","{:undefined","var:\"var\"",-6,"=:\"=\"",-7,"[:undefined","string:\"getAdvertiseById\"","]:undefined","(:undefined",-4,"[:undefined","string:\"id\"","]:undefined","):undefined",";:undefined",-6,"&&:\"&&\"","(:undefined",-4,"[:undefined","string:\"items\"","]:undefined","=:\"=\"",-6,"[:undefined","string:\"items\"","]:undefined","):undefined",";:undefined","}:undefined","return:\"return\"",-4,"&&:\"&&\"",-4,"[:undefined","string:\"items\"","]:undefined","&&:\"&&\"",-4,"[:undefined","string:\"items\"","]:undefined","[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0","?:\"?\"",-4,"::undefined","void:\"void\"","num:0",";:undefined","}:undefined","}:undefined"],"r":["",-1,"=function(",-2,",",-3,"){return void 0x0;}"],"g":[[{"v":"getAdvertiseById"},{"t":["[:undefined","string:\"ads\"","]:undefined","[:undefined","string:\"find\"","]:undefined"]},{"v":"player"}]]},{"p":[-1,"=:\"=\"","(:undefined",-2,",:undefined",-3,"):undefined","=>:undefined","{:undefined","if:\"if\"","(:undefined","!/~:\"!\"",-3,"):undefined","return:\"return\"",";:undefined","const:\"const\"",-4,"=:\"=\"",-3,"[:undefined","string:\"ads\"","]:undefined","[:undefined","string:\"find\"","]:undefined","(:undefined",-5,"=>:undefined",-5,"[:undefined","string:\"id\"","]:undefined","==/!=/===/!==:\"==\"",-2,"):undefined",";:undefined","if:\"if\"","(:undefined",-4,"):undefined","{:undefined","const:\"const\"",-6,"=:\"=\"",-7,"[:undefined","string:\"getAdvertiseById\"","]:undefined","(:undefined",-4,"[:undefined","string:\"id\"","]:undefined","):undefined",";:undefined",-6,"&&:\"&&\"","(:undefined",-4,"[:undefined","string:\"items\"","]:undefined","=:\"=\"",-6,"[:undefined","string:\"items\"","]:undefined","):undefined",";:undefined","}:undefined","return:\"return\"",-4,"&&:\"&&\"",-4,"[:undefined","string:\"items\"","]:undefined","&&:\"&&\"",-4,"[:undefined","string:\"items\"","]:undefined","[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0","?:\"?\"",-4,"::undefined","void:\"void\"","num:0",";:undefined","}:undefined"],"r":["",-1,"=(",-2,",",-3,")=>{return void 0x0;}"],"g":[[{"v":"getAdvertiseById"},{"t":["[:undefined","string:\"ads\"","]:undefined","[:undefined","string:\"find\"","]:undefined"]},{"v":"player"}]]},{"p":[-1,"=:\"=\"","function:\"function\"","(:undefined","):undefined","{:undefined","if:\"if\"","(:undefined",-2,"[:undefined","string:\"detail\"","]:undefined","&&:\"&&\"",-2,"[:undefined","string:\"detail\"","]:undefined","[:undefined","string:\"ads\"","]:undefined","):undefined","{:undefined","var:\"var\"",-3,"=:\"=\"",-2,"[:undefined","string:\"detail\"","]:undefined","[:undefined","string:\"ads\"","]:undefined","[:undefined","string:\"find\"","]:undefined","(:undefined","function:\"function\"","(:undefined",-4,"):undefined","{:undefined","return:\"return\"",-4,"[:undefined","string:\"id\"","]:undefined","==/!=/===/!==:\"==\"",-5,"[:undefined","string:\"BA\"","]:undefined","[:undefined","string:\"VOD_START\"","]:undefined",";:undefined","}:undefined","):undefined",";:undefined","if:\"if\"","(:undefined",-3,"):undefined","{:undefined","var:\"var\"",-6,"=:\"=\"",-7,"[:undefined","string:\"getAdvertiseById\"","]:undefined","(:undefined",-3,"[:undefined","string:\"id\"","]:undefined","):undefined",";:undefined",-6,"&&:\"&&\"","(:undefined",-3,"[:undefined","string:\"items\"","]:undefined","=:\"=\"",-6,"[:undefined","string:\"items\"","]:undefined","):undefined",";:undefined","}:undefined","return:\"return\"",-3,"&&:\"&&\"",-3,"[:undefined","string:\"items\"","]:undefined","&&:\"&&\"",-3,"[:undefined","string:\"items\"","]:undefined","[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0","?:\"?\"",-3,"::undefined","void:\"void\"","num:0",";:undefined","}:undefined","}:undefined"],"r":["",-1,"=function(){return void 0x0;}"],"g":[[{"v":"getAdvertiseById"},{"t":["[:undefined","string:\"ads\"","]:undefined","[:undefined","string:\"find\"","]:undefined"]},{"v":"player"}]]},{"p":[-1,"=:\"=\"","function:\"function\"","(:undefined","):undefined","{:undefined","if:\"if\"","(:undefined",-2,"[:undefined","string:\"detail\"","]:undefined","&&:\"&&\"",-2,"[:undefined","string:\"detail\"","]:undefined","[:undefined","string:\"ads\"","]:undefined","):undefined","{:undefined","var:\"var\"",-3,"=:\"=\"",-2,"[:undefined","string:\"detail\"","]:undefined","[:undefined","string:\"ads\"","]:undefined","[:undefined","string:\"find\"","]:undefined","(:undefined","function:\"function\"","(:undefined",-4,"):undefined","{:undefined","return:\"return\"",-4,"[:undefined","string:\"id\"","]:undefined","==/!=/===/!==:\"==\"",-5,"[:undefined","string:\"BA\"","]:undefined","[:undefined","string:\"VOD_PAUSE\"","]:undefined",";:undefined","}:undefined","):undefined",";:undefined","if:\"if\"","(:undefined",-3,"):undefined","{:undefined","var:\"var\"",-6,"=:\"=\"",-7,"[:undefined","string:\"getAdvertiseById\"","]:undefined","(:undefined",-3,"[:undefined","string:\"id\"","]:undefined","):undefined",";:undefined",-6,"&&:\"&&\"","(:undefined",-3,"[:undefined","string:\"items\"","]:undefined","=:\"=\"",-6,"[:undefined","string:\"items\"","]:undefined","):undefined",";:undefined","}:undefined","return:\"return\"",-3,"&&:\"&&\"",-3,"[:undefined","string:\"items\"","]:undefined","&&:\"&&\"",-3,"[:undefined","string:\"items\"","]:undefined","[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0","?:\"?\"",-3,"::undefined","void:\"void\"","num:0",";:undefined","}:undefined","}:undefined"],"r":["",-1,"=function(){return void 0x0;}"],"g":[[{"v":"getAdvertiseById"},{"t":["[:undefined","string:\"ads\"","]:undefined","[:undefined","string:\"find\"","]:undefined"]},{"v":"player"}]]},{"p":[-1,"=:\"=\"","(:undefined","):undefined","=>:undefined","{:undefined","if:\"if\"","(:undefined","!/~:\"!\"",-2,"[:undefined","string:\"detail\"","]:undefined","||:\"||\"","!/~:\"!\"",-2,"[:undefined","string:\"detail\"","]:undefined","[:undefined","string:\"ads\"","]:undefined","):undefined","return:\"return\"",";:undefined","const:\"const\"",-3,"=:\"=\"",-2,"[:undefined","string:\"detail\"","]:undefined","[:undefined","string:\"ads\"","]:undefined","[:undefined","string:\"find\"","]:undefined","(:undefined",-4,"=>:undefined",-4,"[:undefined","string:\"id\"","]:undefined","==/!=/===/!==:\"==\"",-5,"[:undefined","string:\"BA\"","]:undefined","[:undefined","string:\"VOD_START\"","]:undefined","):undefined",";:undefined","if:\"if\"","(:undefined",-3,"):undefined","{:undefined","const:\"const\"",-6,"=:\"=\"",-7,"[:undefined","string:\"getAdvertiseById\"","]:undefined","(:undefined",-3,"[:undefined","string:\"id\"","]:undefined","):undefined",";:undefined",-6,"&&:\"&&\"","(:undefined",-3,"[:undefined","string:\"items\"","]:undefined","=:\"=\"",-6,"[:undefined","string:\"items\"","]:undefined","):undefined",";:undefined","}:undefined","return:\"return\"",-3,"&&:\"&&\"",-3,"[:undefined","string:\"items\"","]:undefined","&&:\"&&\"",-3,"[:undefined","string:\"items\"","]:undefined","[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0","?:\"?\"",-3,"::undefined","void:\"void\"","num:0",";:undefined","}:undefined"],"r":["",-1,"=()=>{return void 0x0;}"],"g":[[{"v":"getAdvertiseById"},{"t":["[:undefined","string:\"ads\"","]:undefined","[:undefined","string:\"find\"","]:undefined"]},{"v":"player"}]]},{"p":[-1,"=:\"=\"","(:undefined","):undefined","=>:undefined","{:undefined","if:\"if\"","(:undefined","!/~:\"!\"",-2,"[:undefined","string:\"detail\"","]:undefined","||:\"||\"","!/~:\"!\"",-2,"[:undefined","string:\"detail\"","]:undefined","[:undefined","string:\"ads\"","]:undefined","):undefined","return:\"return\"",";:undefined","const:\"const\"",-3,"=:\"=\"",-2,"[:undefined","string:\"detail\"","]:undefined","[:undefined","string:\"ads\"","]:undefined","[:undefined","string:\"find\"","]:undefined","(:undefined",-4,"=>:undefined",-4,"[:undefined","string:\"id\"","]:undefined","==/!=/===/!==:\"==\"",-5,"[:undefined","string:\"BA\"","]:undefined","[:undefined","string:\"VOD_PAUSE\"","]:undefined","):undefined",";:undefined","if:\"if\"","(:undefined",-3,"):undefined","{:undefined","const:\"const\"",-6,"=:\"=\"",-7,"[:undefined","string:\"getAdvertiseById\"","]:undefined","(:undefined",-3,"[:undefined","string:\"id\"","]:undefined","):undefined",";:undefined",-6,"&&:\"&&\"","(:undefined",-3,"[:undefined","string:\"items\"","]:undefined","=:\"=\"",-6,"[:undefined","string:\"items\"","]:undefined","):undefined",";:undefined","}:undefined","return:\"return\"",-3,"&&:\"&&\"",-3,"[:undefined","string:\"items\"","]:undefined","&&:\"&&\"",-3,"[:undefined","string:\"items\"","]:undefined","[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0","?:\"?\"",-3,"::undefined","void:\"void\"","num:0",";:undefined","}:undefined"],"r":["",-1,"=()=>{return void 0x0;}"],"g":[[{"v":"getAdvertiseById"},{"t":["[:undefined","string:\"ads\"","]:undefined","[:undefined","string:\"find\"","]:undefined"]},{"v":"player"}]]},{"p":["string:\"getAdvertiseById\"","::undefined","function:\"function\"","(:undefined",-1,"):undefined","{:undefined","if:\"if\"","(:undefined",-1,"&&:\"&&\"","num:0","==/!=/===/!==:\"!=\"",-1,"[:undefined","string:\"length\"","]:undefined","):undefined","{:undefined","var:\"var\"",-2,"=:\"=\"","this:\"this\"","[:undefined","string:\"appAdvertisements\"","]:undefined",";:undefined","return:\"return\"",-2,"&&:\"&&\"",-2,"[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0","?:\"?\"",-2,"[:undefined","string:\"find\"","]:undefined","(:undefined","function:\"function\"","(:undefined",-3,"):undefined","{:undefined","return:\"return\"",-3,"[:undefined","string:\"id\"","]:undefined","==/!=/===/!==:\"==\"",-1,";:undefined","}:undefined","):undefined","::undefined","void:\"void\"","num:0",";:undefined","}:undefined","}:undefined"],"r":["'getAdvertiseById':function(",-1,"){return void 0x0;}"],"g":[[{"t":["string:\"appName\"","::undefined","string:\"可可影视\""]},{"t":["string:\"getAdvertiseById\""]},{"t":["string:\"FLOATING_WINDOW\""]},{"t":["string:\"VOD_START\""]}]]},{"p":[-1,"=:\"=\"","function:\"function\"","(:undefined",-2,"):undefined","{:undefined","var:\"var\"",-3,"=:\"=\"","(:undefined","num:0",",:undefined",-4,"[:undefined","string:\"P\"","]:undefined","):undefined","(:undefined","):undefined",",:undefined",-5,"=:\"=\"",-3,"[:undefined","string:\"appAdvertisements\"","]:undefined",";:undefined","return:\"return\"","!/~:\"!\"","!/~:\"!\"","(:undefined",-5,"&&:\"&&\"",-5,"[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0","&&:\"&&\"",-2,"&&:\"&&\"",-2,"[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0","):undefined","&&:\"&&\"",-5,"[:undefined","string:\"some\"","]:undefined","(:undefined","function:\"function\"","(:undefined",-6,"):undefined","{:undefined","return:\"return\"",-6,"[:undefined","string:\"id\"","]:undefined","==/!=/===/!==:\"==\"",-2,";:undefined","}:undefined","):undefined",";:undefined","}:undefined"],"r":["",-1,"=function(",-2,"){return false;}"],"g":[[{"t":["string:\"appName\"","::undefined","string:\"可可影视\""]},{"t":["string:\"getAdvertiseById\""]},{"t":["string:\"FLOATING_WINDOW\""]},{"t":["string:\"VOD_START\""]}]]},{"p":["string:\"getAdvertiseById\"","(:undefined",-1,"):undefined","{:undefined","if:\"if\"","(:undefined","!/~:\"!\"",-1,"||:\"||\"","num:0","==/!=/===/!==:\"==\"",-1,"[:undefined","string:\"length\"","]:undefined","):undefined","return:\"return\"",";:undefined","const:\"const\"",-2,"=:\"=\"","this:\"this\"","[:undefined","string:\"appAdvertisements\"","]:undefined",";:undefined","return:\"return\"",-2,"&&:\"&&\"",-2,"[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0","?:\"?\"",-2,"[:undefined","string:\"find\"","]:undefined","(:undefined",-3,"=>:undefined",-3,"[:undefined","string:\"id\"","]:undefined","==/!=/===/!==:\"==\"",-1,"):undefined","::undefined","void:\"void\"","num:0",";:undefined","}:undefined"],"r":["'getAdvertiseById'(",-1,"){return void 0x0;}"],"g":[[{"t":["string:\"appName\"","::undefined","string:\"可可影视\""]},{"t":["string:\"getAdvertiseById\""]},{"t":["string:\"FLOATING_WINDOW\""]},{"t":["string:\"VOD_START\""]}]]},{"p":[-1,"=:\"=\"",-2,"=>:undefined","{:undefined","const:\"const\"",-3,"=:\"=\"","(:undefined","num:0",",:undefined",-4,"[:undefined","string:\"P\"","]:undefined","):undefined","(:undefined","):undefined",",:undefined",-5,"=:\"=\"",-3,"[:undefined","string:\"appAdvertisements\"","]:undefined",";:undefined","return:\"return\"","!/~:\"!\"","!/~:\"!\"","(:undefined",-5,"&&:\"&&\"",-5,"[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0","&&:\"&&\"",-2,"&&:\"&&\"",-2,"[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0","):undefined","&&:\"&&\"",-5,"[:undefined","string:\"some\"","]:undefined","(:undefined",-6,"=>:undefined",-6,"[:undefined","string:\"id\"","]:undefined","==/!=/===/!==:\"==\"",-2,"):undefined",";:undefined","}:undefined"],"r":["",-1,"=",-2,"=>{return false;}"],"g":[[{"t":["string:\"appName\"","::undefined","string:\"可可影视\""]},{"t":["string:\"getAdvertiseById\""]},{"t":["string:\"FLOATING_WINDOW\""]},{"t":["string:\"VOD_START\""]}]]},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"searchList\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['searchList']),"],"g":[[{"t":["string:\"VodVerticalItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"items\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['items']),"],"g":[[{"t":["string:\"VodVerticalItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"list\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['list']),"],"g":[[{"t":["string:\"VodVerticalItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}],[{"t":["string:\"ShortsSwiperSlideADItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"data\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['data']),"],"g":[[{"t":["string:\"VodVerticalItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"blocks\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['blocks']),"],"g":[[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"banner\"","]:undefined","[:undefined","string:\"items\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['banner']['items']),"],"g":[[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"dataSource\"","]:undefined","[:undefined","string:\"data\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['dataSource']['data']),"],"g":[[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}],[{"t":["string:\"VodVerticalItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"selectedItem\"","]:undefined","[:undefined","string:\"items\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['selectedItem']['items']),"],"g":[[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"dataSource\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['dataSource']),"],"g":[[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["string:\"data-source\"","::undefined",-1,"[:undefined","string:\"data\"","]:undefined","}:undefined"],"r":["'data-source':__forAdmKKCleanV2(",-1,"['data'])}"],"g":[[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["string:\"data-source\"","::undefined",-1,"}:undefined"],"r":["'data-source':__forAdmKKCleanV2(",-1,")}"],"g":[[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["string:\"data-source\"","::undefined",-1,"[:undefined","string:\"collections\"","]:undefined",",:undefined"],"r":["'data-source':__forAdmKKCleanV2(",-1,"['collections']),"],"g":[[{"t":["string:\"ShortsSwiperSlideADItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["string:\"data-source\"","::undefined",-1,",:undefined"],"r":["'data-source':__forAdmKKCleanV2(",-1,"),"],"g":[[{"t":["string:\"VodVerticalItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["string:\"dataSource\"","::undefined",-1,"}:undefined"],"r":["'dataSource':__forAdmKKCleanV2(",-1,")}"],"g":[[{"t":["string:\"VodVerticalItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}],[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["for:\"for\"","(:undefined","const:\"const\"",-1,"name:\"of\"",-2,"[:undefined","string:\"items\"","]:undefined","):undefined"],"r":["for(const ",-1," of __forAdmKKCleanV2(",-2,"['items']))"],"g":[[{"v":"arrangedItems"},{"v":"webpackChunkmovie"},{"v":"POSTING_TYPE"},{"v":"getItemStyle"}]],"h":"cards"},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"dataSource\"","]:undefined","[:undefined","string:\"hd\"","]:undefined","[:undefined","string:\"data\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['dataSource']['hd']['data']),"],"g":[[{"t":["string:\"VodVerticalItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"dataSource\"","]:undefined","[:undefined","string:\"trailer\"","]:undefined","[:undefined","string:\"data\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['dataSource']['trailer']['data']),"],"g":[[{"t":["string:\"VodVerticalItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["string:\"dataSource\"","::undefined",-1,",:undefined"],"r":["'dataSource':__forAdmKKCleanV2(",-1,"),"],"g":[[{"t":["string:\"VodVerticalItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}],[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"recoArticles\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['recoArticles']),"],"g":[[{"t":["string:\"VodVerticalItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"dataSource\"","]:undefined","[:undefined","string:\"blocks\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['dataSource']['blocks']),"],"g":[[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["string:\"dataSource\"","::undefined",-1,"[:undefined","string:\"reco\"","]:undefined","[:undefined","string:\"banners\"","]:undefined","}:undefined"],"r":["'dataSource':__forAdmKKCleanV2(",-1,"['reco']['banners'])}"],"g":[[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["string:\"dataSource\"","::undefined",-1,"[:undefined","string:\"dataSource\"","]:undefined","[:undefined","string:\"banners\"","]:undefined","}:undefined"],"r":["'dataSource':__forAdmKKCleanV2(",-1,"['dataSource']['banners'])}"],"g":[[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["string:\"data-source\"","::undefined",-1,"[:undefined","string:\"vodHistories\"","]:undefined","}:undefined"],"r":["'data-source':__forAdmKKCleanV2(",-1,"['vodHistories'])}"],"g":[[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["):undefined","(:undefined",-1,"[:undefined","string:\"items\"","]:undefined","):undefined"],"r":[")(__forAdmKKCleanV2(",-1,"['items']))"],"g":[[{"v":"arrangedItems"},{"v":"webpackChunkmovie"},{"v":"POSTING_TYPE"},{"v":"getItemStyle"}]],"h":"cards"},{"p":["}:undefined","[:undefined",-1,"]:undefined","+/-:\"+\"","string:\".js\"",";:undefined"],"r":["}[",-1,"]+'.js?for_adm=kkapp-v3-969bdf84e8e6';"],"g":[[{"t":["string:\"appName\"","::undefined","string:\"可可影视\""]},{"t":["[:undefined","string:\"u\"","]:undefined","=:\"=\"","function:\"function\""]},{"v":"ChunkLoadError"},{"v":"webpackChunkmovie"}]]},{"p":[-1,"[:undefined","string:\"reco\"","]:undefined","[:undefined","string:\"banners\"","]:undefined","[:undefined","string:\"data\"","]:undefined","[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0"],"r":["__forAdmKKCleanV2(",-1,"['reco']['banners'])['data']['length']>0x0"],"g":[[{"v":"webpackChunkmovie"},{"t":["string:\"VodEntra\""]},{"t":["[:undefined","string:\"banners\"","]:undefined"]},{"t":["[:undefined","string:\"blocks\"","]:undefined"]}]],"h":"cards"},{"p":[-1,"[:undefined","string:\"reco\"","]:undefined","[:undefined","string:\"blocks\"","]:undefined","[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0"],"r":["__forAdmKKCleanV2(",-1,"['reco']['blocks'])['length']>0x0"],"g":[[{"v":"webpackChunkmovie"},{"t":["string:\"VodEntra\""]},{"t":["[:undefined","string:\"banners\"","]:undefined"]},{"t":["[:undefined","string:\"blocks\"","]:undefined"]}]],"h":"cards"},{"p":[-1,"[:undefined","string:\"dataSource\"","]:undefined","[:undefined","string:\"banners\"","]:undefined","[:undefined","string:\"data\"","]:undefined","[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0"],"r":["__forAdmKKCleanV2(",-1,"['dataSource']['banners'])['data']['length']>0x0"],"g":[[{"v":"webpackChunkmovie"},{"t":["string:\"VodEntra\""]},{"t":["[:undefined","string:\"banners\"","]:undefined"]},{"t":["[:undefined","string:\"blocks\"","]:undefined"]}]],"h":"cards"}]},"bindings":[{"host":"(?:a\\.kkapp06\\.com|kekys\\.com|www\\.kekys\\.com)","routes":[{"kind":"js","path":"/static/v[0-9]+/js/(?:app(?:-legacy)?|[0-9]+(?:-legacy)?)\\.[a-f0-9]{8}\\.js(?:\\?.*)?$"},{"kind":"html","path":"/(?:index\\.html|vod/(?:magnets|magnet/detail))?(?:\\?.*)?$"}]},{"host":"(?:|www\\.)(?:kkys)\\d+\\.com","routes":[{"kind":"js","path":"/static/v[0-9]+/js/(?:app(?:-legacy)?|[0-9]+(?:-legacy)?)\\.[a-f0-9]{8}\\.js(?:\\?.*)?$"},{"kind":"html","path":"/(?:index\\.html|vod/(?:magnets|magnet/detail))?(?:\\?.*)?$"}]}]},{"diagnostics":true,"cacheBustRevision":true,"id":"ncat","adapter":"declarative","output":{"script":"ncat/ad-clean.js","conf":"ncat/quantumult-x-snippet.conf"},"actions":[{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x1bc5fd=_0x37bc34['appAdvertisements']","_0x1bc5fd=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x32e5b2['searchList'],","['pI'])(__forAdmKKCleanV2(_0x32e5b2['searchList']),",1],["['pI'])(_0x3ffeab['items'],","['pI'])(__forAdmKKCleanV2(_0x3ffeab['items']),",1]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x307100=_0xaf523['appAdvertisements']","_0x307100=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x54ad1c['searchList'],","['pI'])(__forAdmKKCleanV2(_0x54ad1c['searchList']),",1],["['pI'])(_0x1fceff['items'],","['pI'])(__forAdmKKCleanV2(_0x1fceff['items']),",1]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x3cf900=_0x1452b2['appAdvertisements']","_0x3cf900=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x420503=_0x12e08a['appAdvertisements']","_0x420503=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x2e2a76['list'],","['pI'])(__forAdmKKCleanV2(_0x2e2a76['list']),",1]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x1a295a['list'],","['pI'])(__forAdmKKCleanV2(_0x1a295a['list']),",1]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x272160=_0x31c269['appAdvertisements']","_0x272160=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x49e5c4;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]]},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x57a4fd;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]]},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x501df3=_0x3c8aef['appAdvertisements']","_0x501df3=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x3ba4d9['list'],","['pI'])(__forAdmKKCleanV2(_0x3ba4d9['list']),",1]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x3a7ff0=_0x4e1062['appAdvertisements']","_0x3a7ff0=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x3256f9['list'],","['pI'])(__forAdmKKCleanV2(_0x3256f9['list']),",1]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x1fb76c=_0x52df84['appAdvertisements']","_0x1fb76c=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x222de9=_0x45a7c4['appAdvertisements']","_0x222de9=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x2e5cb6['list'],","['pI'])(__forAdmKKCleanV2(_0x2e5cb6['list']),",1]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x21a533['list'],","['pI'])(__forAdmKKCleanV2(_0x21a533['list']),",1]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x413943=_0x520c9e['appAdvertisements']","_0x413943=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x3d356b=_0x32f77f['appAdvertisements']","_0x3d356b=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x162349['data'],","['pI'])(__forAdmKKCleanV2(_0x162349['data']),",1],["['pI'])(_0x3d6aca['list'],","['pI'])(__forAdmKKCleanV2(_0x3d6aca['list']),",1]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x4d5e2b=_0x533c20['appAdvertisements']","_0x4d5e2b=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x4a5040['data'],","['pI'])(__forAdmKKCleanV2(_0x4a5040['data']),",1],["['pI'])(_0x213a3c['list'],","['pI'])(__forAdmKKCleanV2(_0x213a3c['list']),",1]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x128643=_0x3ded7d['appAdvertisements']","_0x128643=[]",1],["_0x29f875=_0x459b75['appAdvertisements']","_0x29f875=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodEntra'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x1fb834['blocks'],","['pI'])(__forAdmKKCleanV2(_0x1fb834['blocks']),",1],["['pI'])(_0x26d0cc['banner']['items'],","['pI'])(__forAdmKKCleanV2(_0x26d0cc['banner']['items']),",1],["['pI'])(_0x2715e8['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x2715e8['dataSource']['data']),",1],["['pI'])(_0x14e5c9['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x14e5c9['dataSource']['data']),",1],["['pI'])(_0x105037['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x105037['dataSource']['data']),",1],["['pI'])(_0x1ec0c5['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x1ec0c5['dataSource']['data']),",1],["['pI'])(_0x556aca['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x556aca['dataSource']['data']),",1],["['pI'])(_0x32c81f['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x32c81f['dataSource']['data']),",1],["['pI'])(_0x30c4a0['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x30c4a0['dataSource']['data']),",1],["['pI'])(_0x30c4a0['selectedItem']['items'],","['pI'])(__forAdmKKCleanV2(_0x30c4a0['selectedItem']['items']),",1],["['pI'])(_0x1b3487['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x1b3487['dataSource']['data']),",1],["['pI'])(_0x4e4c31['dataSource'],","['pI'])(__forAdmKKCleanV2(_0x4e4c31['dataSource']),",1],["'data-source':_0x58b23b['data']}","'data-source':__forAdmKKCleanV2(_0x58b23b['data'])}",1],["'data-source':_0x58b23b}","'data-source':__forAdmKKCleanV2(_0x58b23b)}",9]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x57f46a=_0x275e46['appAdvertisements']","_0x57f46a=[]",1],["_0x4cf3e7=_0x264c20['appAdvertisements']","_0x4cf3e7=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodEntra'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x18f1bd['blocks'],","['pI'])(__forAdmKKCleanV2(_0x18f1bd['blocks']),",1],["['pI'])(_0x349322['banner']['items'],","['pI'])(__forAdmKKCleanV2(_0x349322['banner']['items']),",1],["['pI'])(_0x16e699['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x16e699['dataSource']['data']),",1],["['pI'])(_0x409d1b['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x409d1b['dataSource']['data']),",1],["['pI'])(_0x3f6473['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x3f6473['dataSource']['data']),",1],["['pI'])(_0x2a0834['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x2a0834['dataSource']['data']),",1],["['pI'])(_0x101348['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x101348['dataSource']['data']),",1],["['pI'])(_0x24cecf['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x24cecf['dataSource']['data']),",1],["['pI'])(_0x13e118['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x13e118['dataSource']['data']),",1],["['pI'])(_0x13e118['selectedItem']['items'],","['pI'])(__forAdmKKCleanV2(_0x13e118['selectedItem']['items']),",1],["['pI'])(_0x1ddfe8['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x1ddfe8['dataSource']['data']),",1],["['pI'])(_0x149a90['dataSource'],","['pI'])(__forAdmKKCleanV2(_0x149a90['dataSource']),",1],["'data-source':_0x54628f['data']}","'data-source':__forAdmKKCleanV2(_0x54628f['data'])}",1],["'data-source':_0x54628f}","'data-source':__forAdmKKCleanV2(_0x54628f)}",9]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x2f338b=_0x5cc979['appAdvertisements']","_0x2f338b=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0xf57df9=_0x267d82['appAdvertisements']","_0xf57df9=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x459d27;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]]},{"kind":"js","op":"replaceGroup","requires":["'ShortsSwiperSlideADItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x542556['list'],","['pI'])(__forAdmKKCleanV2(_0x542556['list']),",1],["'data-source':_0x542556['collections'],","'data-source':__forAdmKKCleanV2(_0x542556['collections']),",1]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x2497fb;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]]},{"kind":"js","op":"replaceGroup","requires":["'ShortsSwiperSlideADItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x4d211c['list'],","['pI'])(__forAdmKKCleanV2(_0x4d211c['list']),",1],["'data-source':_0x4d211c['collections'],","'data-source':__forAdmKKCleanV2(_0x4d211c['collections']),",1]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x14d7f9;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]]},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x1d1b1b;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]]},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x475ef7=_0x40dcbd['appAdvertisements']","_0x475ef7=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x41a941=_0x4f19d2['appAdvertisements']","_0x41a941=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x479ce2['list'],","['pI'])(__forAdmKKCleanV2(_0x479ce2['list']),",1],["['pI'])(_0x6745e5['list'],","['pI'])(__forAdmKKCleanV2(_0x6745e5['list']),",1],["['pI'])(_0x255274['list'],","['pI'])(__forAdmKKCleanV2(_0x255274['list']),",1],["['pI'])(_0x4de64e['list'],","['pI'])(__forAdmKKCleanV2(_0x4de64e['list']),",1],["'data-source':_0x3ff100,","'data-source':__forAdmKKCleanV2(_0x3ff100),",1],["'dataSource':_0x5916ea}","'dataSource':__forAdmKKCleanV2(_0x5916ea)}",1]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x1924d3['list'],","['pI'])(__forAdmKKCleanV2(_0x1924d3['list']),",1],["['pI'])(_0x17d007['list'],","['pI'])(__forAdmKKCleanV2(_0x17d007['list']),",1],["['pI'])(_0x125cd4['list'],","['pI'])(__forAdmKKCleanV2(_0x125cd4['list']),",1],["['pI'])(_0x4482b9['list'],","['pI'])(__forAdmKKCleanV2(_0x4482b9['list']),",1],["'data-source':_0x2f2362,","'data-source':__forAdmKKCleanV2(_0x2f2362),",1],["'dataSource':_0x380632}","'dataSource':__forAdmKKCleanV2(_0x380632)}",1]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x583fa8;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]]},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x15f3f6;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]]},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x27b3d4;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]]},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x4a78b2;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]]},{"kind":"js","op":"replaceGroup","requires":["getAdvertiseById","['ads']['find']","player"],"pairs":[["_0x476105=function(_0x45f290,_0x3e5d14){if(_0x3e5d14){var _0x3da899=_0x3e5d14['ads']['find'](function(_0x21a2b5){return _0x21a2b5['id']==_0x45f290;});if(_0x3da899){var _0x2715f2=_0x5dd4a1['getAdvertiseById'](_0x3da899['id']);_0x2715f2&&(_0x3da899['items']=_0x2715f2['items']);}return _0x3da899&&_0x3da899['items']&&_0x3da899['items']['length']>0x0?_0x3da899:void 0x0;}}","_0x476105=function(_0x45f290,_0x3e5d14){return void 0x0;}",1],["_0xc19c29=function(_0x4838a8,_0x11e6b6){if(_0x11e6b6){var _0x33928b=_0x11e6b6['ads']['find'](function(_0x43170a){return _0x43170a['id']==_0x4838a8;});if(_0x33928b){var _0x4b628b=_0x1d4581['getAdvertiseById'](_0x33928b['id']);_0x4b628b&&(_0x33928b['items']=_0x4b628b['items']);}return _0x33928b&&_0x33928b['items']&&_0x33928b['items']['length']>0x0?_0x33928b:void 0x0;}}","_0xc19c29=function(_0x4838a8,_0x11e6b6){return void 0x0;}",1]]},{"kind":"js","op":"replaceGroup","requires":["getAdvertiseById","['ads']['find']","player"],"pairs":[["_0xf84727=(_0x60df29,_0x2c28df)=>{if(!_0x2c28df)return;const _0x55e5a0=_0x2c28df['ads']['find'](_0x34fbd1=>_0x34fbd1['id']==_0x60df29);if(_0x55e5a0){const _0x356a7f=_0xae1a8a['getAdvertiseById'](_0x55e5a0['id']);_0x356a7f&&(_0x55e5a0['items']=_0x356a7f['items']);}return _0x55e5a0&&_0x55e5a0['items']&&_0x55e5a0['items']['length']>0x0?_0x55e5a0:void 0x0;}","_0xf84727=(_0x60df29,_0x2c28df)=>{return void 0x0;}",1],["_0x248524=(_0xca195e,_0x58976c)=>{if(!_0x58976c)return;const _0x1ec2ae=_0x58976c['ads']['find'](_0x156b7e=>_0x156b7e['id']==_0xca195e);if(_0x1ec2ae){const _0x429f2e=_0x5758af['getAdvertiseById'](_0x1ec2ae['id']);_0x429f2e&&(_0x1ec2ae['items']=_0x429f2e['items']);}return _0x1ec2ae&&_0x1ec2ae['items']&&_0x1ec2ae['items']['length']>0x0?_0x1ec2ae:void 0x0;}","_0x248524=(_0xca195e,_0x58976c)=>{return void 0x0;}",1]]},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x354c8d;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]]},{"kind":"js","op":"replaceGroup","requires":["arrangedItems","webpackChunkmovie","POSTING_TYPE","getItemStyle"],"pairs":[["for(const _0x3ddac0 of _0x50121e['items'])","for(const _0x3ddac0 of __forAdmKKCleanV2(_0x50121e['items']))",1]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x46110e=_0x566fe2['appAdvertisements']","_0x46110e=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x25a4c3['dataSource']['hd']['data'],","['pI'])(__forAdmKKCleanV2(_0x25a4c3['dataSource']['hd']['data']),",1],["['pI'])(_0x25a4c3['dataSource']['trailer']['data'],","['pI'])(__forAdmKKCleanV2(_0x25a4c3['dataSource']['trailer']['data']),",1],["'dataSource':_0x419ed0,","'dataSource':__forAdmKKCleanV2(_0x419ed0),",1]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x15f0fa=_0x13e4c2['appAdvertisements']","_0x15f0fa=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x30d62f['dataSource']['hd']['data'],","['pI'])(__forAdmKKCleanV2(_0x30d62f['dataSource']['hd']['data']),",1],["['pI'])(_0x30d62f['dataSource']['trailer']['data'],","['pI'])(__forAdmKKCleanV2(_0x30d62f['dataSource']['trailer']['data']),",1],["'dataSource':_0x55be05,","'dataSource':__forAdmKKCleanV2(_0x55be05),",1]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x35edd9['list'],","['pI'])(__forAdmKKCleanV2(_0x35edd9['list']),",1]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0xa34d16['list'],","['pI'])(__forAdmKKCleanV2(_0xa34d16['list']),",1]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x121d1d['list'],","['pI'])(__forAdmKKCleanV2(_0x121d1d['list']),",1],["['pI'])(_0xc1eb35['list'],","['pI'])(__forAdmKKCleanV2(_0xc1eb35['list']),",1],["['pI'])(_0x4f74f4['list'],","['pI'])(__forAdmKKCleanV2(_0x4f74f4['list']),",1],["'data-source':_0xa9f043,","'data-source':__forAdmKKCleanV2(_0xa9f043),",1]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x3f183b['list'],","['pI'])(__forAdmKKCleanV2(_0x3f183b['list']),",1],["['pI'])(_0x1467bb['list'],","['pI'])(__forAdmKKCleanV2(_0x1467bb['list']),",1],["['pI'])(_0x141a78['list'],","['pI'])(__forAdmKKCleanV2(_0x141a78['list']),",1],["'data-source':_0x47be1c,","'data-source':__forAdmKKCleanV2(_0x47be1c),",1]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x2b32b0=_0x3689ac['appAdvertisements']","_0x2b32b0=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x2ad652['data'],","['pI'])(__forAdmKKCleanV2(_0x2ad652['data']),",1],["['pI'])(_0x57f6f7['list'],","['pI'])(__forAdmKKCleanV2(_0x57f6f7['list']),",1]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x27a06a=_0x3dd910['appAdvertisements']","_0x27a06a=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x39c92d['data'],","['pI'])(__forAdmKKCleanV2(_0x39c92d['data']),",1],["['pI'])(_0x5f4152['list'],","['pI'])(__forAdmKKCleanV2(_0x5f4152['list']),",1]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x1cad43['data'],","['pI'])(__forAdmKKCleanV2(_0x1cad43['data']),",1],["['pI'])(_0x4923c4['list'],","['pI'])(__forAdmKKCleanV2(_0x4923c4['list']),",1]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0xe28f2a['data'],","['pI'])(__forAdmKKCleanV2(_0xe28f2a['data']),",1],["['pI'])(_0x4541b9['list'],","['pI'])(__forAdmKKCleanV2(_0x4541b9['list']),",1]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x55acd1=_0x457c89['appAdvertisements']","_0x55acd1=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x47e1a9=_0x3dd3bf['appAdvertisements']","_0x47e1a9=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x4abc89['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x4abc89['dataSource']['data']),",1]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x352669['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x352669['dataSource']['data']),",1]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x2e9174['recoArticles'],","['pI'])(__forAdmKKCleanV2(_0x2e9174['recoArticles']),",1]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x29f68b['recoArticles'],","['pI'])(__forAdmKKCleanV2(_0x29f68b['recoArticles']),",1]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x17e7fd=_0x4cb13a['appAdvertisements']","_0x17e7fd=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x3f5b65['recoArticles'],","['pI'])(__forAdmKKCleanV2(_0x3f5b65['recoArticles']),",1]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x4d0139['recoArticles'],","['pI'])(__forAdmKKCleanV2(_0x4d0139['recoArticles']),",1]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["getAdvertiseById","['ads']['find']","player"],"pairs":[["_0x25aa6a=function(){if(_0x4b01a1['detail']&&_0x4b01a1['detail']['ads']){var _0x213df5=_0x4b01a1['detail']['ads']['find'](function(_0x5918b8){return _0x5918b8['id']==_0x320285['BA']['VOD_START'];});if(_0x213df5){var _0x4cea7b=_0x3c1673['getAdvertiseById'](_0x213df5['id']);_0x4cea7b&&(_0x213df5['items']=_0x4cea7b['items']);}return _0x213df5&&_0x213df5['items']&&_0x213df5['items']['length']>0x0?_0x213df5:void 0x0;}}","_0x25aa6a=function(){return void 0x0;}",1],["_0x5c1eaa=function(){if(_0x4b01a1['detail']&&_0x4b01a1['detail']['ads']){var _0x2e51a2=_0x4b01a1['detail']['ads']['find'](function(_0x3643e2){return _0x3643e2['id']==_0x320285['BA']['VOD_PAUSE'];});if(_0x2e51a2){var _0x5971ba=_0x3c1673['getAdvertiseById'](_0x2e51a2['id']);_0x5971ba&&(_0x2e51a2['items']=_0x5971ba['items']);}return _0x2e51a2&&_0x2e51a2['items']&&_0x2e51a2['items']['length']>0x0?_0x2e51a2:void 0x0;}}","_0x5c1eaa=function(){return void 0x0;}",1]]},{"kind":"js","op":"replaceGroup","requires":["getAdvertiseById","['ads']['find']","player"],"pairs":[["_0x270019=()=>{if(!_0x5c105d['detail']||!_0x5c105d['detail']['ads'])return;const _0x11e8ad=_0x5c105d['detail']['ads']['find'](_0x3795b5=>_0x3795b5['id']==_0x47cf2a['BA']['VOD_START']);if(_0x11e8ad){const _0xe8d918=_0x27b2f0['getAdvertiseById'](_0x11e8ad['id']);_0xe8d918&&(_0x11e8ad['items']=_0xe8d918['items']);}return _0x11e8ad&&_0x11e8ad['items']&&_0x11e8ad['items']['length']>0x0?_0x11e8ad:void 0x0;}","_0x270019=()=>{return void 0x0;}",1],["_0x31fe25=()=>{if(!_0x5c105d['detail']||!_0x5c105d['detail']['ads'])return;const _0x19acc6=_0x5c105d['detail']['ads']['find'](_0x3e5329=>_0x3e5329['id']==_0x47cf2a['BA']['VOD_PAUSE']);if(_0x19acc6){const _0x33003d=_0x27b2f0['getAdvertiseById'](_0x19acc6['id']);_0x33003d&&(_0x19acc6['items']=_0x33003d['items']);}return _0x19acc6&&_0x19acc6['items']&&_0x19acc6['items']['length']>0x0?_0x19acc6:void 0x0;}","_0x31fe25=()=>{return void 0x0;}",1]]},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x1dd7b9;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]]},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x47d403;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]]},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x5525d5;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x5df7b8['list'],","['pI'])(__forAdmKKCleanV2(_0x5df7b8['list']),",1]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x573708['list'],","['pI'])(__forAdmKKCleanV2(_0x573708['list']),",1]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x10298e=_0x424abb['appAdvertisements']","_0x10298e=[]",1]]},{"kind":"js","op":"replaceGroup","requires":["'VodEntra'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x30096b['dataSource']['blocks'],","['pI'])(__forAdmKKCleanV2(_0x30096b['dataSource']['blocks']),",1],["['pI'])(_0x1ff55f['dataSource'],","['pI'])(__forAdmKKCleanV2(_0x1ff55f['dataSource']),",1],["['pI'])(_0x2e8c87['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x2e8c87['dataSource']['data']),",1],["'dataSource':_0x4d6bf4['reco']['banners']}","'dataSource':__forAdmKKCleanV2(_0x4d6bf4['reco']['banners'])}",1],["'dataSource':_0x30096b['dataSource']['banners']}","'dataSource':__forAdmKKCleanV2(_0x30096b['dataSource']['banners'])}",1],["'dataSource':_0x2c2aff}","'dataSource':__forAdmKKCleanV2(_0x2c2aff)}",1],["'data-source':_0x2c2aff['data']}","'data-source':__forAdmKKCleanV2(_0x2c2aff['data'])}",1],["'dataSource':_0x38d3d6,","'dataSource':__forAdmKKCleanV2(_0x38d3d6),",1],["'dataSource':_0x304e73['reco']['banners']}","'dataSource':__forAdmKKCleanV2(_0x304e73['reco']['banners'])}",1],["'data-source':_0x304e73['vodHistories']}","'data-source':__forAdmKKCleanV2(_0x304e73['vodHistories'])}",1]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodEntra'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0xfdf450['dataSource']['blocks'],","['pI'])(__forAdmKKCleanV2(_0xfdf450['dataSource']['blocks']),",1],["['pI'])(_0x4607d8['dataSource'],","['pI'])(__forAdmKKCleanV2(_0x4607d8['dataSource']),",1],["['pI'])(_0x1f675f['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x1f675f['dataSource']['data']),",1],["'dataSource':_0x31484c['reco']['banners']}","'dataSource':__forAdmKKCleanV2(_0x31484c['reco']['banners'])}",1],["'dataSource':_0xfdf450['dataSource']['banners']}","'dataSource':__forAdmKKCleanV2(_0xfdf450['dataSource']['banners'])}",1],["'dataSource':_0x8af479}","'dataSource':__forAdmKKCleanV2(_0x8af479)}",1],["'data-source':_0x8af479['data']}","'data-source':__forAdmKKCleanV2(_0x8af479['data'])}",1],["'dataSource':_0x286263,","'dataSource':__forAdmKKCleanV2(_0x286263),",1],["'dataSource':_0x22e2d5['reco']['banners']}","'dataSource':__forAdmKKCleanV2(_0x22e2d5['reco']['banners'])}",1],["'data-source':_0x22e2d5['vodHistories']}","'data-source':__forAdmKKCleanV2(_0x22e2d5['vodHistories'])}",1]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["arrangedItems","webpackChunkmovie","POSTING_TYPE","getItemStyle"],"pairs":[[")(_0xf0b811['items'])",")(__forAdmKKCleanV2(_0xf0b811['items']))",1]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x18d4cf['list'],","['pI'])(__forAdmKKCleanV2(_0x18d4cf['list']),",2]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x487dc2['list'],","['pI'])(__forAdmKKCleanV2(_0x487dc2['list']),",2]],"helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'appName':'网飞猫'","'appVersion':'2.5.29'","getAdvertiseById","FLOATING_WINDOW","VOD_START"],"pairs":[["'getAdvertiseById':function(_0x7d4e7a){if(_0x7d4e7a&&0x0!=_0x7d4e7a['length']){var _0x353b7f=this['appAdvertisements'];return _0x353b7f&&_0x353b7f['length']>0x0?_0x353b7f['find'](function(_0x5844d5){return _0x5844d5['id']==_0x7d4e7a;}):void 0x0;}}","'getAdvertiseById':function(_0x7d4e7a){return void 0x0;}",1],["_0x221c7d=function(_0x215081){var _0x33bac6=(0x0,_0x29a1c1['P'])(),_0xb577f8=_0x33bac6['appAdvertisements'];return!!(_0xb577f8&&_0xb577f8['length']>0x0&&_0x215081&&_0x215081['length']>0x0)&&_0xb577f8['some'](function(_0x3c2001){return _0x3c2001['id']==_0x215081;});}","_0x221c7d=function(_0x215081){return false;}",1]]},{"kind":"js","op":"replaceGroup","requires":["'appName':'网飞猫'","'appVersion':'2.5.29'","getAdvertiseById","FLOATING_WINDOW","VOD_START"],"pairs":[["'getAdvertiseById'(_0x3649d9){if(!_0x3649d9||0x0==_0x3649d9['length'])return;const _0x3efe4c=this['appAdvertisements'];return _0x3efe4c&&_0x3efe4c['length']>0x0?_0x3efe4c['find'](_0x328522=>_0x328522['id']==_0x3649d9):void 0x0;}","'getAdvertiseById'(_0x3649d9){return void 0x0;}",1],["_0x2eaacc=_0x1b92ec=>{const _0x1699fc=(0x0,_0x3a9895['P'])(),_0x3fdba8=_0x1699fc['appAdvertisements'];return!!(_0x3fdba8&&_0x3fdba8['length']>0x0&&_0x1b92ec&&_0x1b92ec['length']>0x0)&&_0x3fdba8['some'](_0x51faf4=>_0x51faf4['id']==_0x1b92ec);}","_0x2eaacc=_0x1b92ec=>{return false;}",1]]},{"kind":"html","op":"setQueryParameter","requires":["网飞猫","static/v20529/js/app.e102418a.js","id=\"app\""],"selector":{"tag":"script","attr":"src","pattern":"^static/v[0-9]+/js/app(?:-legacy)?\\.[a-f0-9]{8}\\.js(?:\\?.*)?$"},"key":"for_adm","value":"ncat-v3-b50d3c25667b"},{"kind":"js","op":"replaceGroup","requires":["'appName':'网飞猫'","['u']=function","ChunkLoadError","webpackChunkmovie"],"pairs":[["}[_0x1ae194]+'.js';","}[_0x1ae194]+'.js?for_adm=ncat-v3-b50d3c25667b';",1]]},{"kind":"js","op":"replaceGroup","requires":["'appName':'网飞猫'","['u']=function","ChunkLoadError","webpackChunkmovie"],"pairs":[["}[_0x947369]+'.js';","}[_0x947369]+'.js?for_adm=ncat-v3-b50d3c25667b';",1]]},{"kind":"js","op":"replaceGroup","requires":["网盘下载","ad_last_shown_time","['units']['dhz']","['magnets']","setNetdisks","content-wrap","_0x418a97="],"pairs":[["_0x418a97=_0x5eda48=>{if(!_0x5eda48||!_0x5eda48['units']||(!_0x5eda48['units']['splash']||0x0==_0x5eda48['units']['splash']['length'])&&(!_0x5eda48['units']['video']||0x0==_0x5eda48['units']['video']['length'])&&(!_0x5eda48['units']['dhz']||0x0==_0x5eda48['units']['dhz']['length']))return;_0x586482(),_0x1114c3=0x3e8*_0x5eda48['units']['interval']||_0x1114c3;const _0x4b723d=Date['now'](),_0x128201=localStorage['getItem'](_0x12ae00);if(!_0x128201)return void _0x1fef76(_0x4b723d);const _0x206de0=JSON['parse'](_0x128201),_0x316016=_0x4b723d-_0x206de0['timestamp'];'pending'===_0x206de0['status']||_0x316016>=_0x1114c3?_0x1fef76(_0x4b723d):(console['log']('广告冷却中，还剩\\x20'+Math['ceil']((_0x1114c3-_0x316016)/0x3e8)+'\\x20秒'),_0x518dd1['value']=!0x1,_0x586482());}","_0x418a97=_0x5eda48=>{_0x518dd1['value']=!0x1,_0x2838b9['value']=0x0,_0x586482();}",1],["_0x59d7e9=(_0x31a6ad,_0x3f456c)=>{if(!_0x3f456c||!_0x3f456c['type'])return void(_0x518dd1['value']=!0x1);const _0x489088=_0x3f456c['type']['split'](','),_0x1c34b4=(0x0,_0x35fe9f['xD'])(_0x489088);switch(_0x1c34b4){case'splash':_0x36b218(_0x31a6ad,_0x3f456c['splash']);break;case'video':_0xd511d7(_0x31a6ad,_0x3f456c['video']);break;case'dhz':_0x5c13da(_0x31a6ad,_0x3f456c['dhz']);break;default:_0x518dd1['value']=!0x1;break;}}","_0x59d7e9=(_0x31a6ad,_0x3f456c)=>{_0x518dd1['value']=!0x1,_0x2838b9['value']=0x0,_0x586482();}",1]]},{"kind":"js","op":"replaceGroup","requires":["网盘下载","ad_last_shown_time","['units']['dhz']","['magnets']","setNetdisks","content-wrap","_0x1f86da="],"pairs":[["_0x1f86da=function(_0x46ef01){if(_0x46ef01&&_0x46ef01['units']&&(_0x46ef01['units']['splash']&&0x0!=_0x46ef01['units']['splash']['length']||_0x46ef01['units']['video']&&0x0!=_0x46ef01['units']['video']['length']||_0x46ef01['units']['dhz']&&0x0!=_0x46ef01['units']['dhz']['length'])){_0x26eeb0(),_0x2c81f0=0x3e8*_0x46ef01['units']['interval']||_0x2c81f0;var _0x2bbf3d=Date['now'](),_0x805db9=localStorage['getItem'](_0x3c95f2);if(_0x805db9){var _0x1d4cf3=JSON['parse'](_0x805db9),_0x38b926=_0x2bbf3d-_0x1d4cf3['timestamp'];'pending'===_0x1d4cf3['status']||_0x38b926>=_0x2c81f0?_0x24e79f(_0x2bbf3d):(console['log']('广告冷却中，还剩\\x20'['concat'](Math['ceil']((_0x2c81f0-_0x38b926)/0x3e8),'\\x20秒')),_0x5da561['value']=!0x1,_0x26eeb0());}else _0x24e79f(_0x2bbf3d);}}","_0x1f86da=function(_0x46ef01){_0x5da561['value']=!0x1,_0x42dc34['value']=0x0,_0x26eeb0();}",1],["_0x598ebe=function(_0x52d666,_0x1ed559){if(_0x1ed559&&_0x1ed559['type']){var _0x3a69b6=_0x1ed559['type']['split'](','),_0x3f6aed=(0x0,_0x3e640f['xD'])(_0x3a69b6);switch(_0x3f6aed){case'splash':_0x307cfc(_0x52d666,_0x1ed559['splash']);break;case'video':_0x3d7827(_0x52d666,_0x1ed559['video']);break;case'dhz':_0x3159d2(_0x52d666,_0x1ed559['dhz']);break;default:_0x5da561['value']=!0x1;break;}}else _0x5da561['value']=!0x1;}","_0x598ebe=function(_0x52d666,_0x1ed559){_0x5da561['value']=!0x1,_0x42dc34['value']=0x0,_0x26eeb0();}",1]]},{"kind":"js","op":"replaceGroup","helper":"download","requires":["网盘下载","ad_last_shown_time","['magnets']","setNetdisks","content-wrap","_0x45fbd9['value']"],"pairs":[["_0x45fbd9['value']=_0x2f8940['data']","_0x45fbd9['value']=__forAdmDownloadData(_0x2f8940['data'])",1],["(0x0,_0xa99a52['R1'])(_0xa2c340)?","!0x1?",1],["_0x2838b9=(0x0,_0xa99a52['KR'])(0xa)","_0x2838b9=(0x0,_0xa99a52['KR'])(0x0)",1]]},{"kind":"js","op":"replaceGroup","helper":"download","requires":["网盘下载","ad_last_shown_time","['magnets']","setNetdisks","content-wrap","_0x27ba15['value']"],"pairs":[["_0x27ba15['value']=_0x2fed62['data']","_0x27ba15['value']=__forAdmDownloadData(_0x2fed62['data'])",1],["(0x0,_0x27197e['R1'])(_0x1bfe4c)?","!0x1?",1],["_0x42dc34=(0x0,_0x27197e['KR'])(0xa)","_0x42dc34=(0x0,_0x27197e['KR'])(0x0)",1]]},{"kind":"js","op":"replaceGroup","helper":"cards","requires":["webpackChunkmovie","'VodEntra'","['banners']","['blocks']"],"pairs":[["_0x4d6bf4['reco']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0x4d6bf4['reco']['banners'])['data']['length']>0x0",1],["_0x4d6bf4['reco']['blocks']['length']>0x0","__forAdmKKCleanV2(_0x4d6bf4['reco']['blocks'])['length']>0x0",1],["_0x30096b['dataSource']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0x30096b['dataSource']['banners'])['data']['length']>0x0",1],["_0x304e73['reco']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0x304e73['reco']['banners'])['data']['length']>0x0",1],["_0x304e73['reco']['blocks']['length']>0x0","__forAdmKKCleanV2(_0x304e73['reco']['blocks'])['length']>0x0",1]]},{"kind":"js","op":"replaceGroup","helper":"cards","requires":["webpackChunkmovie","'VodEntra'","['banners']","['blocks']"],"pairs":[["_0x31484c['reco']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0x31484c['reco']['banners'])['data']['length']>0x0",1],["_0x31484c['reco']['blocks']['length']>0x0","__forAdmKKCleanV2(_0x31484c['reco']['blocks'])['length']>0x0",1],["_0xfdf450['dataSource']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0xfdf450['dataSource']['banners'])['data']['length']>0x0",1],["_0x22e2d5['reco']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0x22e2d5['reco']['banners'])['data']['length']>0x0",1],["_0x22e2d5['reco']['blocks']['length']>0x0","__forAdmKKCleanV2(_0x22e2d5['reco']['blocks'])['length']>0x0",1]]},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x2b25b4=_0x419c38['appAdvertisements']","_0x2b25b4=[]",1]],"pathPattern":"^/static/v20530/js/1075\\-legacy\\.57ab9c14\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x1874bb['searchList'],","['pI'])(__forAdmKKCleanV2(_0x1874bb['searchList']),",1],["['pI'])(_0x1ea453['items'],","['pI'])(__forAdmKKCleanV2(_0x1ea453['items']),",1]],"pathPattern":"^/static/v20530/js/1075\\-legacy\\.57ab9c14\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x8726b0=_0x47549c['appAdvertisements']","_0x8726b0=[]",1]],"pathPattern":"^/static/v20530/js/1075\\.43aee5b1\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x3922fd['searchList'],","['pI'])(__forAdmKKCleanV2(_0x3922fd['searchList']),",1],["['pI'])(_0xbdaea['items'],","['pI'])(__forAdmKKCleanV2(_0xbdaea['items']),",1]],"pathPattern":"^/static/v20530/js/1075\\.43aee5b1\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x525ab3=_0x1d68f8['appAdvertisements']","_0x525ab3=[]",1]],"pathPattern":"^/static/v20530/js/1910\\-legacy\\.461029c9\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x91261d=_0x5c47e0['appAdvertisements']","_0x91261d=[]",1]],"pathPattern":"^/static/v20530/js/1910\\.8ff78120\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x42b8b9['list'],","['pI'])(__forAdmKKCleanV2(_0x42b8b9['list']),",1]],"pathPattern":"^/static/v20530/js/1996\\-legacy\\.4ce09122\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x1f12ae['list'],","['pI'])(__forAdmKKCleanV2(_0x1f12ae['list']),",1]],"pathPattern":"^/static/v20530/js/1996\\.93acd7bd\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["['magnets']","['units']['dhz']","_0x391cfd=","ad_last_shown_time","content-wrap","setNetdisks","网盘下载"],"pairs":[["_0x391cfd=function(_0xa5f33b){if(_0xa5f33b&&_0xa5f33b['units']&&(_0xa5f33b['units']['splash']&&0x0!=_0xa5f33b['units']['splash']['length']||_0xa5f33b['units']['video']&&0x0!=_0xa5f33b['units']['video']['length']||_0xa5f33b['units']['dhz']&&0x0!=_0xa5f33b['units']['dhz']['length'])){_0x352897(),_0x395d63=0x3e8*_0xa5f33b['units']['interval']||_0x395d63;var _0x1d3ee6=Date['now'](),_0x6fb87c=localStorage['getItem'](_0xd21274);if(_0x6fb87c){var _0x348391=JSON['parse'](_0x6fb87c),_0x2dfddd=_0x1d3ee6-_0x348391['timestamp'];'pending'===_0x348391['status']||_0x2dfddd>=_0x395d63?_0x2e87cb(_0x1d3ee6):(console['log']('广告冷却中，还剩\\x20'['concat'](Math['ceil']((_0x395d63-_0x2dfddd)/0x3e8),'\\x20秒')),_0x446c80['value']=!0x1,_0x352897());}else _0x2e87cb(_0x1d3ee6);}}","_0x391cfd=function(_0xa5f33b){_0x446c80['value']=!0x1,_0x42dc34['value']=0x0,_0x352897();}",1],["_0x20bfa7=function(_0x5738a3,_0xb92427){if(_0xb92427&&_0xb92427['type']){var _0x213b37=_0xb92427['type']['split'](','),_0x14424d=(0x0,_0x569af4['xD'])(_0x213b37);switch(_0x14424d){case'splash':_0x386fb5(_0x5738a3,_0xb92427['splash']);break;case'video':_0x54bcc6(_0x5738a3,_0xb92427['video']);break;case'dhz':_0xf702b5(_0x5738a3,_0xb92427['dhz']);break;default:_0x446c80['value']=!0x1;break;}}else _0x446c80['value']=!0x1;}","_0x20bfa7=function(_0x5738a3,_0xb92427){_0x446c80['value']=!0x1,_0x42dc34['value']=0x0,_0x352897();}",1]],"pathPattern":"^/static/v20530/js/2131\\-legacy\\.ba7ca1fa\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["['magnets']","_0x5667fd['value']","ad_last_shown_time","content-wrap","setNetdisks","网盘下载"],"pairs":[["_0x5667fd['value']=_0x5cd2eb['data']","_0x5667fd['value']=__forAdmDownloadData(_0x5cd2eb['data'])",1],["_0x3b22f1=(0x0,_0x39c57a['KR'])(0xa)","_0x3b22f1=(0x0,_0x39c57a['KR'])(0x0)",1],["(0x0,_0x39c57a['R1'])(_0x29d68b)?","!0x1?",1]],"pathPattern":"^/static/v20530/js/2131\\-legacy\\.ba7ca1fa\\.js(?:\\?.*)?$","helper":"download"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x3e23c4;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20530/js/2280\\-legacy\\.68f99410\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x5a9199;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20530/js/2280\\.90c00b80\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x51b07b=_0x2c9166['appAdvertisements']","_0x51b07b=[]",1]],"pathPattern":"^/static/v20530/js/2370\\-legacy\\.688a63e9\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x2f81b8=_0x5a2bb4['appAdvertisements']","_0x2f81b8=[]",1]],"pathPattern":"^/static/v20530/js/2434\\-legacy\\.8b9753d6\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x92b57['list'],","['pI'])(__forAdmKKCleanV2(_0x92b57['list']),",1]],"pathPattern":"^/static/v20530/js/2434\\-legacy\\.8b9753d6\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0xba217a=_0x12b5f2['appAdvertisements']","_0xba217a=[]",1]],"pathPattern":"^/static/v20530/js/2434\\.0aea6c6d\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x3d248b['list'],","['pI'])(__forAdmKKCleanV2(_0x3d248b['list']),",1]],"pathPattern":"^/static/v20530/js/2434\\.0aea6c6d\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x2ac96f=_0x45bd71['appAdvertisements']","_0x2ac96f=[]",1]],"pathPattern":"^/static/v20530/js/2574\\-legacy\\.022bac55\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x5e34f7=_0xfb155e['appAdvertisements']","_0x5e34f7=[]",1]],"pathPattern":"^/static/v20530/js/2574\\.8c483793\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x5d99e0=_0x5bb481['appAdvertisements']","_0x5d99e0=[]",1]],"pathPattern":"^/static/v20530/js/3114\\-legacy\\.d1c185e8\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x2730a6['list'],","['pI'])(__forAdmKKCleanV2(_0x2730a6['list']),",1],["['pI'])(_0x126133['data'],","['pI'])(__forAdmKKCleanV2(_0x126133['data']),",1]],"pathPattern":"^/static/v20530/js/3114\\-legacy\\.d1c185e8\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x577549=_0x4e2771['appAdvertisements']","_0x577549=[]",1]],"pathPattern":"^/static/v20530/js/3114\\.4c61fdee\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x3fb606['list'],","['pI'])(__forAdmKKCleanV2(_0x3fb606['list']),",1],["['pI'])(_0x52e424['data'],","['pI'])(__forAdmKKCleanV2(_0x52e424['data']),",1]],"pathPattern":"^/static/v20530/js/3114\\.4c61fdee\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x421d77=_0x43839e['appAdvertisements']","_0x421d77=[]",1],["_0x33cdb9=_0x5abb9c['appAdvertisements']","_0x33cdb9=[]",1]],"pathPattern":"^/static/v20530/js/3170\\-legacy\\.a3f4c7ec\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodEntra'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x53bfd9['selectedItem']['items'],","['pI'])(__forAdmKKCleanV2(_0x53bfd9['selectedItem']['items']),",1],["['pI'])(_0x4b9840['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x4b9840['dataSource']['data']),",1],["['pI'])(_0x5b128a['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x5b128a['dataSource']['data']),",1],["['pI'])(_0x127984['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x127984['dataSource']['data']),",1],["['pI'])(_0x277615['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x277615['dataSource']['data']),",1],["['pI'])(_0x312d85['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x312d85['dataSource']['data']),",1],["['pI'])(_0x1eecc6['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x1eecc6['dataSource']['data']),",1],["['pI'])(_0x53bfd9['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x53bfd9['dataSource']['data']),",1],["['pI'])(_0x241d20['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x241d20['dataSource']['data']),",1],["['pI'])(_0x3fd67a['banner']['items'],","['pI'])(__forAdmKKCleanV2(_0x3fd67a['banner']['items']),",1],["['pI'])(_0x500ef2['dataSource'],","['pI'])(__forAdmKKCleanV2(_0x500ef2['dataSource']),",1],["'data-source':_0x387221['data']}","'data-source':__forAdmKKCleanV2(_0x387221['data'])}",1],["['pI'])(_0x582134['blocks'],","['pI'])(__forAdmKKCleanV2(_0x582134['blocks']),",1],["'data-source':_0x387221}","'data-source':__forAdmKKCleanV2(_0x387221)}",9]],"pathPattern":"^/static/v20530/js/3170\\-legacy\\.a3f4c7ec\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0xf2c25a=_0x2f4a1c['appAdvertisements']","_0xf2c25a=[]",1],["_0x254da0=_0x587dfb['appAdvertisements']","_0x254da0=[]",1]],"pathPattern":"^/static/v20530/js/3170\\.9ff21f68\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodEntra'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x45936c['selectedItem']['items'],","['pI'])(__forAdmKKCleanV2(_0x45936c['selectedItem']['items']),",1],["['pI'])(_0x4deedb['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x4deedb['dataSource']['data']),",1],["['pI'])(_0x345530['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x345530['dataSource']['data']),",1],["['pI'])(_0x5dbabc['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x5dbabc['dataSource']['data']),",1],["['pI'])(_0x5b5553['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x5b5553['dataSource']['data']),",1],["['pI'])(_0x238ead['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x238ead['dataSource']['data']),",1],["['pI'])(_0x54b815['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x54b815['dataSource']['data']),",1],["['pI'])(_0x45936c['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x45936c['dataSource']['data']),",1],["['pI'])(_0x8de8d9['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x8de8d9['dataSource']['data']),",1],["['pI'])(_0x18eaf0['banner']['items'],","['pI'])(__forAdmKKCleanV2(_0x18eaf0['banner']['items']),",1],["['pI'])(_0x2f7d0d['dataSource'],","['pI'])(__forAdmKKCleanV2(_0x2f7d0d['dataSource']),",1],["'data-source':_0x42ce95['data']}","'data-source':__forAdmKKCleanV2(_0x42ce95['data'])}",1],["['pI'])(_0x63945d['blocks'],","['pI'])(__forAdmKKCleanV2(_0x63945d['blocks']),",1],["'data-source':_0x42ce95}","'data-source':__forAdmKKCleanV2(_0x42ce95)}",9]],"pathPattern":"^/static/v20530/js/3170\\.9ff21f68\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x315913=_0x314bda['appAdvertisements']","_0x315913=[]",1]],"pathPattern":"^/static/v20530/js/3382\\-legacy\\.0d92ea40\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["['ads']['find']","getAdvertiseById","player"],"pairs":[["_0x78e83d=(_0x20c59c,_0x52b35c)=>{if(!_0x52b35c)return;const _0x3bae3b=_0x52b35c['ads']['find'](_0x2f771d=>_0x2f771d['id']==_0x20c59c);if(_0x3bae3b){const _0x3cf3d5=_0x300c11['getAdvertiseById'](_0x3bae3b['id']);_0x3cf3d5&&(_0x3bae3b['items']=_0x3cf3d5['items']);}return _0x3bae3b&&_0x3bae3b['items']&&_0x3bae3b['items']['length']>0x0?_0x3bae3b:void 0x0;}","_0x78e83d=(_0x20c59c,_0x52b35c)=>{return void 0x0;}",1],["_0x4031d0=(_0x43e50c,_0x9494b0)=>{if(!_0x9494b0)return;const _0x325881=_0x9494b0['ads']['find'](_0x16e1da=>_0x16e1da['id']==_0x43e50c);if(_0x325881){const _0x17ad67=_0x61d047['getAdvertiseById'](_0x325881['id']);_0x17ad67&&(_0x325881['items']=_0x17ad67['items']);}return _0x325881&&_0x325881['items']&&_0x325881['items']['length']>0x0?_0x325881:void 0x0;}","_0x4031d0=(_0x43e50c,_0x9494b0)=>{return void 0x0;}",1]],"pathPattern":"^/static/v20530/js/3409\\.9292d682\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["['ads']['find']","getAdvertiseById","player"],"pairs":[["_0x39447b=function(_0x398d2d,_0x46112f){if(_0x46112f){var _0x197a38=_0x46112f['ads']['find'](function(_0x42155b){return _0x42155b['id']==_0x398d2d;});if(_0x197a38){var _0x2f0f2c=_0x3afc54['getAdvertiseById'](_0x197a38['id']);_0x2f0f2c&&(_0x197a38['items']=_0x2f0f2c['items']);}return _0x197a38&&_0x197a38['items']&&_0x197a38['items']['length']>0x0?_0x197a38:void 0x0;}}","_0x39447b=function(_0x398d2d,_0x46112f){return void 0x0;}",1],["_0x215799=function(_0x501248,_0x15371b){if(_0x15371b){var _0x5bd4e7=_0x15371b['ads']['find'](function(_0xaf7b2a){return _0xaf7b2a['id']==_0x501248;});if(_0x5bd4e7){var _0x5eecf3=_0x124e37['getAdvertiseById'](_0x5bd4e7['id']);_0x5eecf3&&(_0x5bd4e7['items']=_0x5eecf3['items']);}return _0x5bd4e7&&_0x5bd4e7['items']&&_0x5bd4e7['items']['length']>0x0?_0x5bd4e7:void 0x0;}}","_0x215799=function(_0x501248,_0x15371b){return void 0x0;}",1]],"pathPattern":"^/static/v20530/js/3468\\-legacy\\.5e37bc12\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x3a75ad=_0x27a793['appAdvertisements']","_0x3a75ad=[]",1]],"pathPattern":"^/static/v20530/js/3510\\.14160a1d\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x18037d;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20530/js/3602\\-legacy\\.e807df5f\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'ShortsSwiperSlideADItem'","['pI']","webpackChunkmovie"],"pairs":[["'data-source':_0xc98d9b['collections'],","'data-source':__forAdmKKCleanV2(_0xc98d9b['collections']),",1],["['pI'])(_0xc98d9b['list'],","['pI'])(__forAdmKKCleanV2(_0xc98d9b['list']),",1]],"pathPattern":"^/static/v20530/js/3602\\-legacy\\.e807df5f\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x1124bf;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20530/js/3602\\.ecbc5a9d\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'ShortsSwiperSlideADItem'","['pI']","webpackChunkmovie"],"pairs":[["'data-source':_0x9be894['collections'],","'data-source':__forAdmKKCleanV2(_0x9be894['collections']),",1],["['pI'])(_0x9be894['list'],","['pI'])(__forAdmKKCleanV2(_0x9be894['list']),",1]],"pathPattern":"^/static/v20530/js/3602\\.ecbc5a9d\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x272c9b;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20530/js/3819\\-legacy\\.3f0820e2\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x8392b3;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20530/js/3819\\.4df0deeb\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x1b0c29=_0x2ead9d['appAdvertisements']","_0x1b0c29=[]",1]],"pathPattern":"^/static/v20530/js/4125\\-legacy\\.e6b17632\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x350b24=_0x280203['appAdvertisements']","_0x350b24=[]",1]],"pathPattern":"^/static/v20530/js/4125\\.51b470dc\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x159cc8['list'],","['pI'])(__forAdmKKCleanV2(_0x159cc8['list']),",1],["['pI'])(_0x189c6c['list'],","['pI'])(__forAdmKKCleanV2(_0x189c6c['list']),",1],["['pI'])(_0x3eb58a['list'],","['pI'])(__forAdmKKCleanV2(_0x3eb58a['list']),",1],["['pI'])(_0x228012['list'],","['pI'])(__forAdmKKCleanV2(_0x228012['list']),",1],["'data-source':_0x5b090f,","'data-source':__forAdmKKCleanV2(_0x5b090f),",1],["'dataSource':_0x5c714b}","'dataSource':__forAdmKKCleanV2(_0x5c714b)}",1]],"pathPattern":"^/static/v20530/js/4229\\-legacy\\.3996280c\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x33e1c6['list'],","['pI'])(__forAdmKKCleanV2(_0x33e1c6['list']),",1],["['pI'])(_0x4ab6c5['list'],","['pI'])(__forAdmKKCleanV2(_0x4ab6c5['list']),",1],["['pI'])(_0x528fd4['list'],","['pI'])(__forAdmKKCleanV2(_0x528fd4['list']),",1],["['pI'])(_0x2db28a['list'],","['pI'])(__forAdmKKCleanV2(_0x2db28a['list']),",1],["'data-source':_0x408272,","'data-source':__forAdmKKCleanV2(_0x408272),",1],["'dataSource':_0x35836c}","'dataSource':__forAdmKKCleanV2(_0x35836c)}",1]],"pathPattern":"^/static/v20530/js/4229\\.f2ddedb7\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x3a1ea9['list'],","['pI'])(__forAdmKKCleanV2(_0x3a1ea9['list']),",1],["['pI'])(_0x456583['list'],","['pI'])(__forAdmKKCleanV2(_0x456583['list']),",1],["['pI'])(_0x1cf90f['list'],","['pI'])(__forAdmKKCleanV2(_0x1cf90f['list']),",1],["'data-source':_0x47bc23,","'data-source':__forAdmKKCleanV2(_0x47bc23),",1]],"pathPattern":"^/static/v20530/js/4493\\-legacy\\.f4644846\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x22c982['list'],","['pI'])(__forAdmKKCleanV2(_0x22c982['list']),",1],["['pI'])(_0x257a71['list'],","['pI'])(__forAdmKKCleanV2(_0x257a71['list']),",1],["['pI'])(_0x12a0bb['list'],","['pI'])(__forAdmKKCleanV2(_0x12a0bb['list']),",1],["'data-source':_0x4a5450,","'data-source':__forAdmKKCleanV2(_0x4a5450),",1]],"pathPattern":"^/static/v20530/js/4493\\.e38d042a\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["['ads']['find']","getAdvertiseById","player"],"pairs":[["_0x5846f3=function(){if(_0x495489['detail']&&_0x495489['detail']['ads']){var _0x39fd6a=_0x495489['detail']['ads']['find'](function(_0xfadfd4){return _0xfadfd4['id']==_0x4f2a88['BA']['VOD_START'];});if(_0x39fd6a){var _0x44ddf2=_0x47da46['getAdvertiseById'](_0x39fd6a['id']);_0x44ddf2&&(_0x39fd6a['items']=_0x44ddf2['items']);}return _0x39fd6a&&_0x39fd6a['items']&&_0x39fd6a['items']['length']>0x0?_0x39fd6a:void 0x0;}}","_0x5846f3=function(){return void 0x0;}",1],["_0x3ebde6=function(){if(_0x495489['detail']&&_0x495489['detail']['ads']){var _0x34ed48=_0x495489['detail']['ads']['find'](function(_0x388319){return _0x388319['id']==_0x4f2a88['BA']['VOD_PAUSE'];});if(_0x34ed48){var _0x41e3a3=_0x47da46['getAdvertiseById'](_0x34ed48['id']);_0x41e3a3&&(_0x34ed48['items']=_0x41e3a3['items']);}return _0x34ed48&&_0x34ed48['items']&&_0x34ed48['items']['length']>0x0?_0x34ed48:void 0x0;}}","_0x3ebde6=function(){return void 0x0;}",1]],"pathPattern":"^/static/v20530/js/493\\-legacy\\.c4383299\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["['ads']['find']","getAdvertiseById","player"],"pairs":[["_0x3d95b7=()=>{if(!_0x539261['detail']||!_0x539261['detail']['ads'])return;const _0x201b31=_0x539261['detail']['ads']['find'](_0x39f5b2=>_0x39f5b2['id']==_0x4f6efa['BA']['VOD_START']);if(_0x201b31){const _0x3c89e2=_0x50a95f['getAdvertiseById'](_0x201b31['id']);_0x3c89e2&&(_0x201b31['items']=_0x3c89e2['items']);}return _0x201b31&&_0x201b31['items']&&_0x201b31['items']['length']>0x0?_0x201b31:void 0x0;}","_0x3d95b7=()=>{return void 0x0;}",1],["_0x4970a9=()=>{if(!_0x539261['detail']||!_0x539261['detail']['ads'])return;const _0x4caa3e=_0x539261['detail']['ads']['find'](_0x1a07c8=>_0x1a07c8['id']==_0x4f6efa['BA']['VOD_PAUSE']);if(_0x4caa3e){const _0x48b5f3=_0x50a95f['getAdvertiseById'](_0x4caa3e['id']);_0x48b5f3&&(_0x4caa3e['items']=_0x48b5f3['items']);}return _0x4caa3e&&_0x4caa3e['items']&&_0x4caa3e['items']['length']>0x0?_0x4caa3e:void 0x0;}","_0x4970a9=()=>{return void 0x0;}",1]],"pathPattern":"^/static/v20530/js/493\\.0756eb4d\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x26c6ef;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20530/js/5230\\-legacy\\.af52663f\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x4c5998;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20530/js/5230\\.ff0acbf8\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x5bf396;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20530/js/5688\\.8212a3dc\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x3cfd0c;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20530/js/5805\\-legacy\\.3b109691\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x4ce158['list'],","['pI'])(__forAdmKKCleanV2(_0x4ce158['list']),",1]],"pathPattern":"^/static/v20530/js/5810\\-legacy\\.53b88a3e\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x133836['list'],","['pI'])(__forAdmKKCleanV2(_0x133836['list']),",1]],"pathPattern":"^/static/v20530/js/5810\\.05cdef49\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x1905df;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20530/js/6583\\.36c8958b\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["POSTING_TYPE","arrangedItems","getItemStyle","webpackChunkmovie"],"pairs":[["for(const _0x381ae8 of _0x351094['items'])","for(const _0x381ae8 of __forAdmKKCleanV2(_0x351094['items']))",1]],"pathPattern":"^/static/v20530/js/6602\\.bc7160b9\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x3f461f=_0x4d2ed6['appAdvertisements']","_0x3f461f=[]",1]],"pathPattern":"^/static/v20530/js/6735\\-legacy\\.cf99deeb\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0xa23a35['dataSource']['trailer']['data'],","['pI'])(__forAdmKKCleanV2(_0xa23a35['dataSource']['trailer']['data']),",1],["['pI'])(_0xa23a35['dataSource']['hd']['data'],","['pI'])(__forAdmKKCleanV2(_0xa23a35['dataSource']['hd']['data']),",1],["'dataSource':_0x4812e6,","'dataSource':__forAdmKKCleanV2(_0x4812e6),",1]],"pathPattern":"^/static/v20530/js/6735\\-legacy\\.cf99deeb\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x304695=_0x441c52['appAdvertisements']","_0x304695=[]",1]],"pathPattern":"^/static/v20530/js/6735\\.66e7cff6\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x4aa4ca['dataSource']['trailer']['data'],","['pI'])(__forAdmKKCleanV2(_0x4aa4ca['dataSource']['trailer']['data']),",1],["['pI'])(_0x4aa4ca['dataSource']['hd']['data'],","['pI'])(__forAdmKKCleanV2(_0x4aa4ca['dataSource']['hd']['data']),",1],["'dataSource':_0x25b40d,","'dataSource':__forAdmKKCleanV2(_0x25b40d),",1]],"pathPattern":"^/static/v20530/js/6735\\.66e7cff6\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x3d6d9e;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20530/js/6958\\-legacy\\.096b919c\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x53a1be['list'],","['pI'])(__forAdmKKCleanV2(_0x53a1be['list']),",1]],"pathPattern":"^/static/v20530/js/7135\\-legacy\\.7d85af03\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x4fc50d['list'],","['pI'])(__forAdmKKCleanV2(_0x4fc50d['list']),",1]],"pathPattern":"^/static/v20530/js/7135\\.0eec1373\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x3e3644=_0x271d2d['appAdvertisements']","_0x3e3644=[]",1]],"pathPattern":"^/static/v20530/js/7472\\-legacy\\.c15cdab3\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x1edab3['list'],","['pI'])(__forAdmKKCleanV2(_0x1edab3['list']),",1],["['pI'])(_0xdf7105['data'],","['pI'])(__forAdmKKCleanV2(_0xdf7105['data']),",1]],"pathPattern":"^/static/v20530/js/7472\\-legacy\\.c15cdab3\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x2ed517=_0x54d29c['appAdvertisements']","_0x2ed517=[]",1]],"pathPattern":"^/static/v20530/js/7472\\.cc805f5f\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x7289b5['list'],","['pI'])(__forAdmKKCleanV2(_0x7289b5['list']),",1],["['pI'])(_0x47627e['data'],","['pI'])(__forAdmKKCleanV2(_0x47627e['data']),",1]],"pathPattern":"^/static/v20530/js/7472\\.cc805f5f\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x3cdf6f['list'],","['pI'])(__forAdmKKCleanV2(_0x3cdf6f['list']),",1],["['pI'])(_0xc3ee02['data'],","['pI'])(__forAdmKKCleanV2(_0xc3ee02['data']),",1]],"pathPattern":"^/static/v20530/js/7481\\-legacy\\.e05fa8b4\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x37c7b9['list'],","['pI'])(__forAdmKKCleanV2(_0x37c7b9['list']),",1],["['pI'])(_0x1c4765['data'],","['pI'])(__forAdmKKCleanV2(_0x1c4765['data']),",1]],"pathPattern":"^/static/v20530/js/7481\\.367ee072\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0xd69a34=_0x3a72c0['appAdvertisements']","_0xd69a34=[]",1]],"pathPattern":"^/static/v20530/js/766\\-legacy\\.f5a2e3c4\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x449d97=_0xbd2109['appAdvertisements']","_0x449d97=[]",1]],"pathPattern":"^/static/v20530/js/766\\.042e31e8\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x21a49f['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x21a49f['dataSource']['data']),",1]],"pathPattern":"^/static/v20530/js/816\\-legacy\\.f4f01297\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x868b6a['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x868b6a['dataSource']['data']),",1]],"pathPattern":"^/static/v20530/js/816\\.f693229f\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x5df63b['recoArticles'],","['pI'])(__forAdmKKCleanV2(_0x5df63b['recoArticles']),",1]],"pathPattern":"^/static/v20530/js/8198\\-legacy\\.8d4a8db1\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x5ee7cf['recoArticles'],","['pI'])(__forAdmKKCleanV2(_0x5ee7cf['recoArticles']),",1]],"pathPattern":"^/static/v20530/js/8198\\.f2fba415\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x1c7b07=_0x414fa4['appAdvertisements']","_0x1c7b07=[]",1]],"pathPattern":"^/static/v20530/js/8448\\-legacy\\.1471e47e\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["['magnets']","['units']['dhz']","_0x11c9f9=","ad_last_shown_time","content-wrap","setNetdisks","网盘下载"],"pairs":[["_0x11c9f9=_0x397a98=>{if(!_0x397a98||!_0x397a98['units']||(!_0x397a98['units']['splash']||0x0==_0x397a98['units']['splash']['length'])&&(!_0x397a98['units']['video']||0x0==_0x397a98['units']['video']['length'])&&(!_0x397a98['units']['dhz']||0x0==_0x397a98['units']['dhz']['length']))return;_0x5d5cba(),_0x589cdf=0x3e8*_0x397a98['units']['interval']||_0x589cdf;const _0x361943=Date['now'](),_0x159c8e=localStorage['getItem'](_0xf5ca8a);if(!_0x159c8e)return void _0x724ad0(_0x361943);const _0x31402a=JSON['parse'](_0x159c8e),_0x1677bf=_0x361943-_0x31402a['timestamp'];'pending'===_0x31402a['status']||_0x1677bf>=_0x589cdf?_0x724ad0(_0x361943):(console['log']('广告冷却中，还剩\\x20'+Math['ceil']((_0x589cdf-_0x1677bf)/0x3e8)+'\\x20秒'),_0x3b6dce['value']=!0x1,_0x5d5cba());}","_0x11c9f9=_0x397a98=>{_0x3b6dce['value']=!0x1,_0x2838b9['value']=0x0,_0x5d5cba();}",1],["_0xeef2bb=(_0x5b992b,_0x1a66aa)=>{if(!_0x1a66aa||!_0x1a66aa['type'])return void(_0x3b6dce['value']=!0x1);const _0x368bba=_0x1a66aa['type']['split'](','),_0x55dc13=(0x0,_0x3e5353['xD'])(_0x368bba);switch(_0x55dc13){case'splash':_0x52b293(_0x5b992b,_0x1a66aa['splash']);break;case'video':_0x53f9f(_0x5b992b,_0x1a66aa['video']);break;case'dhz':_0x3b587e(_0x5b992b,_0x1a66aa['dhz']);break;default:_0x3b6dce['value']=!0x1;break;}}","_0xeef2bb=(_0x5b992b,_0x1a66aa)=>{_0x3b6dce['value']=!0x1,_0x2838b9['value']=0x0,_0x5d5cba();}",1]],"pathPattern":"^/static/v20530/js/8489\\.2a039cc2\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["['magnets']","_0x27e969['value']","ad_last_shown_time","content-wrap","setNetdisks","网盘下载"],"pairs":[["_0x27e969['value']=_0x21bd43['data']","_0x27e969['value']=__forAdmDownloadData(_0x21bd43['data'])",1],["_0x3a48a1=(0x0,_0x172c65['KR'])(0xa)","_0x3a48a1=(0x0,_0x172c65['KR'])(0x0)",1],["(0x0,_0x172c65['R1'])(_0x22da3f)?","!0x1?",1]],"pathPattern":"^/static/v20530/js/8489\\.2a039cc2\\.js(?:\\?.*)?$","helper":"download"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0xf3c524['recoArticles'],","['pI'])(__forAdmKKCleanV2(_0xf3c524['recoArticles']),",1]],"pathPattern":"^/static/v20530/js/8710\\-legacy\\.0170b9ba\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x49d455['recoArticles'],","['pI'])(__forAdmKKCleanV2(_0x49d455['recoArticles']),",1]],"pathPattern":"^/static/v20530/js/8710\\.325fb8bb\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x1ae164;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20530/js/8806\\-legacy\\.5c2a2c8d\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x4ef997;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20530/js/8806\\.aee18599\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x523abc['list'],","['pI'])(__forAdmKKCleanV2(_0x523abc['list']),",1]],"pathPattern":"^/static/v20530/js/8864\\-legacy\\.c2bd9a74\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x7ba423['list'],","['pI'])(__forAdmKKCleanV2(_0x7ba423['list']),",1]],"pathPattern":"^/static/v20530/js/8864\\.cab80092\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x57cf0a=_0x267d0e['appAdvertisements']","_0x57cf0a=[]",1]],"pathPattern":"^/static/v20530/js/8992\\.27c6114b\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodEntra'","['banners']","['blocks']","['pI']","webpackChunkmovie"],"pairs":[["_0x258b02['dataSource']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0x258b02['dataSource']['banners'])['data']['length']>0x0",1],["_0x3c320d['reco']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0x3c320d['reco']['banners'])['data']['length']>0x0",1],["_0x2fd9cd['reco']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0x2fd9cd['reco']['banners'])['data']['length']>0x0",1],["'dataSource':_0x258b02['dataSource']['banners']}","'dataSource':__forAdmKKCleanV2(_0x258b02['dataSource']['banners'])}",1],["['pI'])(_0x258b02['dataSource']['blocks'],","['pI'])(__forAdmKKCleanV2(_0x258b02['dataSource']['blocks']),",1],["'dataSource':_0x3c320d['reco']['banners']}","'dataSource':__forAdmKKCleanV2(_0x3c320d['reco']['banners'])}",1],["'dataSource':_0x2fd9cd['reco']['banners']}","'dataSource':__forAdmKKCleanV2(_0x2fd9cd['reco']['banners'])}",1],["_0x3c320d['reco']['blocks']['length']>0x0","__forAdmKKCleanV2(_0x3c320d['reco']['blocks'])['length']>0x0",1],["_0x2fd9cd['reco']['blocks']['length']>0x0","__forAdmKKCleanV2(_0x2fd9cd['reco']['blocks'])['length']>0x0",1],["['pI'])(_0x25affb['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x25affb['dataSource']['data']),",1],["'data-source':_0x2fd9cd['vodHistories']}","'data-source':__forAdmKKCleanV2(_0x2fd9cd['vodHistories'])}",1],["['pI'])(_0x36e567['dataSource'],","['pI'])(__forAdmKKCleanV2(_0x36e567['dataSource']),",1],["'data-source':_0x32c3a3['data']}","'data-source':__forAdmKKCleanV2(_0x32c3a3['data'])}",1],["'dataSource':_0x32c3a3}","'dataSource':__forAdmKKCleanV2(_0x32c3a3)}",1],["'dataSource':_0x36641f,","'dataSource':__forAdmKKCleanV2(_0x36641f),",1]],"pathPattern":"^/static/v20530/js/9165\\-legacy\\.f94c5b3c\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodEntra'","['banners']","['blocks']","['pI']","webpackChunkmovie"],"pairs":[["_0x3fbce9['dataSource']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0x3fbce9['dataSource']['banners'])['data']['length']>0x0",1],["_0x772d24['reco']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0x772d24['reco']['banners'])['data']['length']>0x0",1],["_0xeb6ade['reco']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0xeb6ade['reco']['banners'])['data']['length']>0x0",1],["'dataSource':_0x3fbce9['dataSource']['banners']}","'dataSource':__forAdmKKCleanV2(_0x3fbce9['dataSource']['banners'])}",1],["['pI'])(_0x3fbce9['dataSource']['blocks'],","['pI'])(__forAdmKKCleanV2(_0x3fbce9['dataSource']['blocks']),",1],["'dataSource':_0x772d24['reco']['banners']}","'dataSource':__forAdmKKCleanV2(_0x772d24['reco']['banners'])}",1],["'dataSource':_0xeb6ade['reco']['banners']}","'dataSource':__forAdmKKCleanV2(_0xeb6ade['reco']['banners'])}",1],["_0x772d24['reco']['blocks']['length']>0x0","__forAdmKKCleanV2(_0x772d24['reco']['blocks'])['length']>0x0",1],["_0xeb6ade['reco']['blocks']['length']>0x0","__forAdmKKCleanV2(_0xeb6ade['reco']['blocks'])['length']>0x0",1],["['pI'])(_0x16f420['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x16f420['dataSource']['data']),",1],["'data-source':_0xeb6ade['vodHistories']}","'data-source':__forAdmKKCleanV2(_0xeb6ade['vodHistories'])}",1],["['pI'])(_0x3f2073['dataSource'],","['pI'])(__forAdmKKCleanV2(_0x3f2073['dataSource']),",1],["'data-source':_0x448c31['data']}","'data-source':__forAdmKKCleanV2(_0x448c31['data'])}",1],["'dataSource':_0x448c31}","'dataSource':__forAdmKKCleanV2(_0x448c31)}",1],["'dataSource':_0x2d7a1f,","'dataSource':__forAdmKKCleanV2(_0x2d7a1f),",1]],"pathPattern":"^/static/v20530/js/9165\\.62613367\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["POSTING_TYPE","arrangedItems","getItemStyle","webpackChunkmovie"],"pairs":[[")(_0x3dc42d['items'])",")(__forAdmKKCleanV2(_0x3dc42d['items']))",1]],"pathPattern":"^/static/v20530/js/9516\\-legacy\\.21a8139c\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x4beddb=_0x514362['appAdvertisements']","_0x4beddb=[]",1]],"pathPattern":"^/static/v20530/js/9700\\.6f29bc18\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x392172['list'],","['pI'])(__forAdmKKCleanV2(_0x392172['list']),",2]],"pathPattern":"^/static/v20530/js/9955\\-legacy\\.a269e091\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x1f6c40['list'],","['pI'])(__forAdmKKCleanV2(_0x1f6c40['list']),",2]],"pathPattern":"^/static/v20530/js/9955\\.4dbafd1e\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'appName':'网飞猫'","'appVersion':'2.5.30'","ChunkLoadError","FLOATING_WINDOW","VOD_START","['u']=function","getAdvertiseById","webpackChunkmovie"],"pairs":[["_0x366570=function(_0x26f2e5){var _0x485143=(0x0,_0x25e52b['P'])(),_0x16e8d5=_0x485143['appAdvertisements'];return!!(_0x16e8d5&&_0x16e8d5['length']>0x0&&_0x26f2e5&&_0x26f2e5['length']>0x0)&&_0x16e8d5['some'](function(_0xc016d){return _0xc016d['id']==_0x26f2e5;});}","_0x366570=function(_0x26f2e5){return false;}",1],["'getAdvertiseById':function(_0x1c3e9a){if(_0x1c3e9a&&0x0!=_0x1c3e9a['length']){var _0x1df515=this['appAdvertisements'];return _0x1df515&&_0x1df515['length']>0x0?_0x1df515['find'](function(_0x3f6e83){return _0x3f6e83['id']==_0x1c3e9a;}):void 0x0;}}","'getAdvertiseById':function(_0x1c3e9a){return void 0x0;}",1],["}[_0x4e9bde]+'.js';","}[_0x4e9bde]+'.js?for_adm=ncat-v3-b50d3c25667b';",1]],"pathPattern":"^/static/v20530/js/app\\-legacy\\.aa84deae\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'appName':'网飞猫'","'appVersion':'2.5.30'","ChunkLoadError","FLOATING_WINDOW","VOD_START","['u']=function","getAdvertiseById","webpackChunkmovie"],"pairs":[["_0x1c0168=_0xa90108=>{const _0x521b52=(0x0,_0x49d73a['P'])(),_0x1c064a=_0x521b52['appAdvertisements'];return!!(_0x1c064a&&_0x1c064a['length']>0x0&&_0xa90108&&_0xa90108['length']>0x0)&&_0x1c064a['some'](_0x5abacc=>_0x5abacc['id']==_0xa90108);}","_0x1c0168=_0xa90108=>{return false;}",1],["'getAdvertiseById'(_0x591ba7){if(!_0x591ba7||0x0==_0x591ba7['length'])return;const _0xe5e013=this['appAdvertisements'];return _0xe5e013&&_0xe5e013['length']>0x0?_0xe5e013['find'](_0x3143ff=>_0x3143ff['id']==_0x591ba7):void 0x0;}","'getAdvertiseById'(_0x591ba7){return void 0x0;}",1],["}[_0x3e10ad]+'.js';","}[_0x3e10ad]+'.js?for_adm=ncat-v3-b50d3c25667b';",1]],"pathPattern":"^/static/v20530/js/app\\.d647c7be\\.js(?:\\?.*)?$"},{"kind":"html","op":"setQueryParameter","requires":["网飞猫","static/v20530/js/app.d647c7be.js","id=\"app\""],"selector":{"tag":"script","attr":"src","pattern":"^static/v[0-9]+/js/app(?:-legacy)?\\.[a-f0-9]{8}\\.js(?:\\?.*)?$"},"key":"for_adm","value":"ncat-v3-b50d3c25667b"},{"kind":"html","op":"setQueryParameter","requires":["网飞猫","id=\"app\"","static/v"],"selector":{"tag":"script","attr":"src","pattern":"^static/v[0-9]+/js/app(?:-legacy)?\\.[a-f0-9]{8}\\.js(?:\\?.*)?$"},"key":"for_adm","value":"ncat-v3-b50d3c25667b"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x3d50de=_0x53894a['appAdvertisements']","_0x3d50de=[]",1]],"pathPattern":"^/static/v[0-9]+/js/901\\.cf78f43c\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x46cb99=_0x29e984['appAdvertisements']","_0x46cb99=[]",1]],"pathPattern":"^/static/v[0-9]+/js/2299\\.768ee5f3\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x278653=_0x5753a4['appAdvertisements']","_0x278653=[]",1]],"pathPattern":"^/static/v[0-9]+/js/1575\\.0158c87d\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x3678fc=_0x2b807e['appAdvertisements']","_0x3678fc=[]",1]],"pathPattern":"^/static/v[0-9]+/js/766\\.9976add7\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x2ca41c=_0x48653f['appAdvertisements']","_0x2ca41c=[]",1]],"pathPattern":"^/static/v[0-9]+/js/8527\\.e5c6341e\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x24c2d4=_0x5174f1['appAdvertisements']","_0x24c2d4=[]",1]],"pathPattern":"^/static/v[0-9]+/js/3830\\.0c97596f\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x4d601a=_0x345cf9['appAdvertisements']","_0x4d601a=[]",1]],"pathPattern":"^/static/v[0-9]+/js/4125\\.0d6b8c20\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x2f8a34=_0x264ca6['appAdvertisements']","_0x2f8a34=[]",1]],"pathPattern":"^/static/v[0-9]+/js/1358\\.33b77eb5\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x389573=_0x436b5f['appAdvertisements']","_0x389573=[]",1]],"pathPattern":"^/static/v[0-9]+/js/2141\\.56dd7643\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x4c2e63=_0x29d95d['appAdvertisements']","_0x4c2e63=[]",1]],"pathPattern":"^/static/v[0-9]+/js/4555\\.7d79eed5\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x4332c1=_0x5a1ea2['appAdvertisements']","_0x4332c1=[]",1]],"pathPattern":"^/static/v[0-9]+/js/2963\\.384b0331\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x26ec9c=_0x3ec2c9['appAdvertisements']","_0x26ec9c=[]",1]],"pathPattern":"^/static/v[0-9]+/js/3701\\.5621f24f\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x20a9b1=_0xb47db5['appAdvertisements']","_0x20a9b1=[]",1]],"pathPattern":"^/static/v[0-9]+/js/3839\\.8a774e91\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x1f73c3['searchList'],","['pI'])(__forAdmKKCleanV2(_0x1f73c3['searchList']),",1]],"pathPattern":"^/static/v[0-9]+/js/3830\\.0c97596f\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x3899a1['list'],","['pI'])(__forAdmKKCleanV2(_0x3899a1['list']),",1]],"pathPattern":"^/static/v[0-9]+/js/5920\\.fb8ccc64\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x54410e['list'],","['pI'])(__forAdmKKCleanV2(_0x54410e['list']),",1]],"pathPattern":"^/static/v[0-9]+/js/2299\\.768ee5f3\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x4d6a89['list'],","['pI'])(__forAdmKKCleanV2(_0x4d6a89['list']),",1]],"pathPattern":"^/static/v[0-9]+/js/5810\\.05cdef49\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x292ca3['list'],","['pI'])(__forAdmKKCleanV2(_0x292ca3['list']),",1]],"pathPattern":"^/static/v[0-9]+/js/7200\\.ec8d1683\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x526864['list'],","['pI'])(__forAdmKKCleanV2(_0x526864['list']),",1]],"pathPattern":"^/static/v[0-9]+/js/7725\\.86be8b63\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x205d7c['list'],","['pI'])(__forAdmKKCleanV2(_0x205d7c['list']),",1]],"pathPattern":"^/static/v[0-9]+/js/6374\\.5ab56dad\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x2cec2d['list'],","['pI'])(__forAdmKKCleanV2(_0x2cec2d['list']),",1]],"pathPattern":"^/static/v[0-9]+/js/2141\\.56dd7643\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x307883['list'],","['pI'])(__forAdmKKCleanV2(_0x307883['list']),",1]],"pathPattern":"^/static/v[0-9]+/js/8762\\.90854c16\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x54585f['list'],","['pI'])(__forAdmKKCleanV2(_0x54585f['list']),",1]],"pathPattern":"^/static/v[0-9]+/js/2963\\.384b0331\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x166fc3['list'],","['pI'])(__forAdmKKCleanV2(_0x166fc3['list']),",1]],"pathPattern":"^/static/v[0-9]+/js/4493\\.8e9a083c\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x3d88f3['list'],","['pI'])(__forAdmKKCleanV2(_0x3d88f3['list']),",1]],"pathPattern":"^/static/v[0-9]+/js/8513\\.a9dab546\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x355fd0;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v[0-9]+/js/8806\\.efa0a244\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x22064c;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v[0-9]+/js/1946\\.a6cfd46e\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x46f5d2;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v[0-9]+/js/3819\\.da04c3c2\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x2785ad;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v[0-9]+/js/5230\\.3177f8b5\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x2c446e;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v[0-9]+/js/9693\\.fb26f4a9\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x42c423;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v[0-9]+/js/9197\\.5caaeed9\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x3d83c0;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v[0-9]+/js/3602\\.151ab027\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodEntra'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x1d6a5f['selectedItem']['items'],","['pI'])(__forAdmKKCleanV2(_0x1d6a5f['selectedItem']['items']),",1]],"pathPattern":"^/static/v[0-9]+/js/1575\\.0158c87d\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodEntra'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x5744f1['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x5744f1['dataSource']['data']),",1]],"pathPattern":"^/static/v[0-9]+/js/9165\\.a9b61592\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["['ads']['find']","getAdvertiseById","player"],"pairs":[["_0x669878=(_0x78ec02,_0x1783e1)=>{if(!_0x1783e1)return;const _0x9e9304=_0x1783e1['ads']['find'](_0x19c158=>_0x19c158['id']==_0x78ec02);if(_0x9e9304){const _0x38fdd6=_0x54ed5b['getAdvertiseById'](_0x9e9304['id']);_0x38fdd6&&(_0x9e9304['items']=_0x38fdd6['items']);}return _0x9e9304&&_0x9e9304['items']&&_0x9e9304['items']['length']>0x0?_0x9e9304:void 0x0;}","_0x669878=(_0x78ec02,_0x1783e1)=>{return void 0x0;}",1]],"pathPattern":"^/static/v[0-9]+/js/4755\\.abed7fab\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'ShortsSwiperSlideADItem'","['pI']","webpackChunkmovie"],"pairs":[["'data-source':_0x42bff2['collections'],","'data-source':__forAdmKKCleanV2(_0x42bff2['collections']),",1]],"pathPattern":"^/static/v[0-9]+/js/3602\\.151ab027\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["['ads']['find']","getAdvertiseById","player"],"pairs":[["_0x290805=()=>{if(!_0x464fcb['detail']||!_0x464fcb['detail']['ads'])return;const _0x21ba9f=_0x464fcb['detail']['ads']['find'](_0xbccd10=>_0xbccd10['id']==_0xd0cbf5['BA']['VOD_START']);if(_0x21ba9f){const _0x27c491=_0x36da79['getAdvertiseById'](_0x21ba9f['id']);_0x27c491&&(_0x21ba9f['items']=_0x27c491['items']);}return _0x21ba9f&&_0x21ba9f['items']&&_0x21ba9f['items']['length']>0x0?_0x21ba9f:void 0x0;}","_0x290805=()=>{return void 0x0;}",1]],"pathPattern":"^/static/v[0-9]+/js/493\\.d3066337\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["POSTING_TYPE","arrangedItems","getItemStyle","webpackChunkmovie"],"pairs":[["for(const _0x4b3712 of _0xfd00e7['items'])","for(const _0x4b3712 of __forAdmKKCleanV2(_0xfd00e7['items']))",1]],"pathPattern":"^/static/v[0-9]+/js/6523\\.1a400ee3\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x4f852b['dataSource']['trailer']['data'],","['pI'])(__forAdmKKCleanV2(_0x4f852b['dataSource']['trailer']['data']),",1]],"pathPattern":"^/static/v[0-9]+/js/1358\\.33b77eb5\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x5abb8e['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x5abb8e['dataSource']['data']),",1]],"pathPattern":"^/static/v[0-9]+/js/1575\\.0158c87d\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x236517['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x236517['dataSource']['data']),",1]],"pathPattern":"^/static/v[0-9]+/js/816\\.f693229f\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x573347['recoArticles'],","['pI'])(__forAdmKKCleanV2(_0x573347['recoArticles']),",1]],"pathPattern":"^/static/v[0-9]+/js/1239\\.79927d61\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x5ca441['recoArticles'],","['pI'])(__forAdmKKCleanV2(_0x5ca441['recoArticles']),",1]],"pathPattern":"^/static/v[0-9]+/js/7735\\.e2c9afe2\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodEntra'","['banners']","['blocks']","['pI']","webpackChunkmovie"],"pairs":[["_0x27f051['dataSource']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0x27f051['dataSource']['banners'])['data']['length']>0x0",1]],"pathPattern":"^/static/v[0-9]+/js/9165\\.a9b61592\\.js(?:\\?.*)?$","helper":"cards"}],"jsHelpers":{"cards":{"marker":"function __forAdmKKCleanV2(","source":"var __forAdmMediaAllowedHosts=[\"a\\\\.napp03\\\\.com\"];\nfunction __forAdmKKCleanV2(value,depth){\n depth=depth||0;if(depth>8||!value||typeof value!=='object')return value;\n function ad(item){\n  if(!item||typeof item!=='object')return false;\n  if(item.post&&typeof item.post==='object')item=item.post;\n  if(item.text==='精彩应用'&&typeof item.url==='string'&&item.url)return true;\n  if(['ad','ad_mp4','ad_h264'].indexOf(item.type)>=0||['ad_home','ad_home2','ad_topic','ad_netflix','ad_netflix_topic'].indexOf(item._vod)>=0)return true;\n\n  if(!('title'in item||'name'in item||'coverPath'in item||'imagePath'in item||'image'in item||'text'in item||'summary'in item))return false;\n  var link=item.url;if(typeof link!=='string')return false;\n  if(/^(?:web|browser)\\?/.test(link)){try{var params=new URLSearchParams(link.slice(link.indexOf('?')+1));link=params.get('url')||params.get('urls')||'';for(var round=0;round<2&&/%[0-9a-f]{2}/i.test(link);round++){try{var decoded=decodeURIComponent(link);if(decoded===link)break;link=decoded}catch(ignore){break}}}catch(e){return false}}\n  if(!/^https?:\\/\\//i.test(link))return false;\n  if(['video','mp4','h264'].indexOf(item.type)>=0&&/\\.(?:mp4|m3u8|mpd|m4v|webm)(?:[?#]|$)/i.test(link))return false;\n  try{var urls=link.split('|');return urls.every(function(entry){var parsed=new URL(entry);return parsed.origin!==location.origin&&!__forAdmMediaAllowedHosts.some(function(pattern){return new RegExp('^'+pattern+'$','i').test(parsed.hostname)});});}catch(e){return false}\n }\n if(Array.isArray(value)){var changed=false,out=[];value.forEach(function(item){if(ad(item)){changed=true;return}var next=__forAdmKKCleanV2(item,depth+1);if(next!==item)changed=true;if(next!==item&&next&&/^section[0-9]+$/.test(next._vod||'')&&Array.isArray(item.data)&&item.data.length>0&&Array.isArray(next.data)&&next.data.length===0){changed=true;return}out.push(next)});return changed?out:value;}\n var copy=value;['data','blocks','items','list','reco','banners','hd','trailer','vods'].forEach(function(key){var child=value[key];if(!child||typeof child!=='object')return;var next=__forAdmKKCleanV2(child,depth+1);if(next!==child){if(copy===value){copy={};Object.keys(value).forEach(function(k){if(k!=='__proto__'&&k!=='constructor'&&k!=='prototype')copy[k]=value[k]});}copy[key]=next;}});return copy;\n}"},"download":{"marker":"function __forAdmDownloadData(","source":"function __forAdmDownloadData(raw){if(!raw||typeof raw!=='object'||Array.isArray(raw))return raw;var out={},units={},k;for(k in raw)if(Object.prototype.hasOwnProperty.call(raw,k))out[k]=raw[k];if(raw.units&&typeof raw.units==='object'&&!Array.isArray(raw.units))for(k in raw.units)if(Object.prototype.hasOwnProperty.call(raw.units,k))units[k]=raw.units[k];units.splash=[];units.video=[];units.dhz=[];units.countdown=0;units.type='';out.units=units;return out;}"}},"structuralRules":{"profile":"shared-media-v1","probes":["appAdvertisements","getAdvertiseById","VodVerticalItem","ShortsSwiperSlideADItem","VodEntra","arrangedItems","ChunkLoadError"],"rules":[{"p":[-1,"=:\"=\"",-2,"[:undefined","string:\"appAdvertisements\"","]:undefined"],"r":["",-1,"=[]"],"g":[[{"v":"appAdvertisements"},{"v":"click_advert_"},{"v":"FSImage"},{"t":["string:\"banner\""]}]]},{"p":[-1,"=:\"=\"","function:\"function\"","(:undefined",-2,",:undefined",-3,"):undefined","{:undefined","if:\"if\"","(:undefined",-3,"):undefined","{:undefined","var:\"var\"",-4,"=:\"=\"",-3,"[:undefined","string:\"ads\"","]:undefined","[:undefined","string:\"find\"","]:undefined","(:undefined","function:\"function\"","(:undefined",-5,"):undefined","{:undefined","return:\"return\"",-5,"[:undefined","string:\"id\"","]:undefined","==/!=/===/!==:\"==\"",-2,";:undefined","}:undefined","):undefined",";:undefined","if:\"if\"","(:undefined",-4,"):undefined","{:undefined","var:\"var\"",-6,"=:\"=\"",-7,"[:undefined","string:\"getAdvertiseById\"","]:undefined","(:undefined",-4,"[:undefined","string:\"id\"","]:undefined","):undefined",";:undefined",-6,"&&:\"&&\"","(:undefined",-4,"[:undefined","string:\"items\"","]:undefined","=:\"=\"",-6,"[:undefined","string:\"items\"","]:undefined","):undefined",";:undefined","}:undefined","return:\"return\"",-4,"&&:\"&&\"",-4,"[:undefined","string:\"items\"","]:undefined","&&:\"&&\"",-4,"[:undefined","string:\"items\"","]:undefined","[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0","?:\"?\"",-4,"::undefined","void:\"void\"","num:0",";:undefined","}:undefined","}:undefined"],"r":["",-1,"=function(",-2,",",-3,"){return void 0x0;}"],"g":[[{"v":"getAdvertiseById"},{"t":["[:undefined","string:\"ads\"","]:undefined","[:undefined","string:\"find\"","]:undefined"]},{"v":"player"}]]},{"p":[-1,"=:\"=\"","(:undefined",-2,",:undefined",-3,"):undefined","=>:undefined","{:undefined","if:\"if\"","(:undefined","!/~:\"!\"",-3,"):undefined","return:\"return\"",";:undefined","const:\"const\"",-4,"=:\"=\"",-3,"[:undefined","string:\"ads\"","]:undefined","[:undefined","string:\"find\"","]:undefined","(:undefined",-5,"=>:undefined",-5,"[:undefined","string:\"id\"","]:undefined","==/!=/===/!==:\"==\"",-2,"):undefined",";:undefined","if:\"if\"","(:undefined",-4,"):undefined","{:undefined","const:\"const\"",-6,"=:\"=\"",-7,"[:undefined","string:\"getAdvertiseById\"","]:undefined","(:undefined",-4,"[:undefined","string:\"id\"","]:undefined","):undefined",";:undefined",-6,"&&:\"&&\"","(:undefined",-4,"[:undefined","string:\"items\"","]:undefined","=:\"=\"",-6,"[:undefined","string:\"items\"","]:undefined","):undefined",";:undefined","}:undefined","return:\"return\"",-4,"&&:\"&&\"",-4,"[:undefined","string:\"items\"","]:undefined","&&:\"&&\"",-4,"[:undefined","string:\"items\"","]:undefined","[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0","?:\"?\"",-4,"::undefined","void:\"void\"","num:0",";:undefined","}:undefined"],"r":["",-1,"=(",-2,",",-3,")=>{return void 0x0;}"],"g":[[{"v":"getAdvertiseById"},{"t":["[:undefined","string:\"ads\"","]:undefined","[:undefined","string:\"find\"","]:undefined"]},{"v":"player"}]]},{"p":[-1,"=:\"=\"","function:\"function\"","(:undefined","):undefined","{:undefined","if:\"if\"","(:undefined",-2,"[:undefined","string:\"detail\"","]:undefined","&&:\"&&\"",-2,"[:undefined","string:\"detail\"","]:undefined","[:undefined","string:\"ads\"","]:undefined","):undefined","{:undefined","var:\"var\"",-3,"=:\"=\"",-2,"[:undefined","string:\"detail\"","]:undefined","[:undefined","string:\"ads\"","]:undefined","[:undefined","string:\"find\"","]:undefined","(:undefined","function:\"function\"","(:undefined",-4,"):undefined","{:undefined","return:\"return\"",-4,"[:undefined","string:\"id\"","]:undefined","==/!=/===/!==:\"==\"",-5,"[:undefined","string:\"BA\"","]:undefined","[:undefined","string:\"VOD_START\"","]:undefined",";:undefined","}:undefined","):undefined",";:undefined","if:\"if\"","(:undefined",-3,"):undefined","{:undefined","var:\"var\"",-6,"=:\"=\"",-7,"[:undefined","string:\"getAdvertiseById\"","]:undefined","(:undefined",-3,"[:undefined","string:\"id\"","]:undefined","):undefined",";:undefined",-6,"&&:\"&&\"","(:undefined",-3,"[:undefined","string:\"items\"","]:undefined","=:\"=\"",-6,"[:undefined","string:\"items\"","]:undefined","):undefined",";:undefined","}:undefined","return:\"return\"",-3,"&&:\"&&\"",-3,"[:undefined","string:\"items\"","]:undefined","&&:\"&&\"",-3,"[:undefined","string:\"items\"","]:undefined","[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0","?:\"?\"",-3,"::undefined","void:\"void\"","num:0",";:undefined","}:undefined","}:undefined"],"r":["",-1,"=function(){return void 0x0;}"],"g":[[{"v":"getAdvertiseById"},{"t":["[:undefined","string:\"ads\"","]:undefined","[:undefined","string:\"find\"","]:undefined"]},{"v":"player"}]]},{"p":[-1,"=:\"=\"","function:\"function\"","(:undefined","):undefined","{:undefined","if:\"if\"","(:undefined",-2,"[:undefined","string:\"detail\"","]:undefined","&&:\"&&\"",-2,"[:undefined","string:\"detail\"","]:undefined","[:undefined","string:\"ads\"","]:undefined","):undefined","{:undefined","var:\"var\"",-3,"=:\"=\"",-2,"[:undefined","string:\"detail\"","]:undefined","[:undefined","string:\"ads\"","]:undefined","[:undefined","string:\"find\"","]:undefined","(:undefined","function:\"function\"","(:undefined",-4,"):undefined","{:undefined","return:\"return\"",-4,"[:undefined","string:\"id\"","]:undefined","==/!=/===/!==:\"==\"",-5,"[:undefined","string:\"BA\"","]:undefined","[:undefined","string:\"VOD_PAUSE\"","]:undefined",";:undefined","}:undefined","):undefined",";:undefined","if:\"if\"","(:undefined",-3,"):undefined","{:undefined","var:\"var\"",-6,"=:\"=\"",-7,"[:undefined","string:\"getAdvertiseById\"","]:undefined","(:undefined",-3,"[:undefined","string:\"id\"","]:undefined","):undefined",";:undefined",-6,"&&:\"&&\"","(:undefined",-3,"[:undefined","string:\"items\"","]:undefined","=:\"=\"",-6,"[:undefined","string:\"items\"","]:undefined","):undefined",";:undefined","}:undefined","return:\"return\"",-3,"&&:\"&&\"",-3,"[:undefined","string:\"items\"","]:undefined","&&:\"&&\"",-3,"[:undefined","string:\"items\"","]:undefined","[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0","?:\"?\"",-3,"::undefined","void:\"void\"","num:0",";:undefined","}:undefined","}:undefined"],"r":["",-1,"=function(){return void 0x0;}"],"g":[[{"v":"getAdvertiseById"},{"t":["[:undefined","string:\"ads\"","]:undefined","[:undefined","string:\"find\"","]:undefined"]},{"v":"player"}]]},{"p":[-1,"=:\"=\"","(:undefined","):undefined","=>:undefined","{:undefined","if:\"if\"","(:undefined","!/~:\"!\"",-2,"[:undefined","string:\"detail\"","]:undefined","||:\"||\"","!/~:\"!\"",-2,"[:undefined","string:\"detail\"","]:undefined","[:undefined","string:\"ads\"","]:undefined","):undefined","return:\"return\"",";:undefined","const:\"const\"",-3,"=:\"=\"",-2,"[:undefined","string:\"detail\"","]:undefined","[:undefined","string:\"ads\"","]:undefined","[:undefined","string:\"find\"","]:undefined","(:undefined",-4,"=>:undefined",-4,"[:undefined","string:\"id\"","]:undefined","==/!=/===/!==:\"==\"",-5,"[:undefined","string:\"BA\"","]:undefined","[:undefined","string:\"VOD_START\"","]:undefined","):undefined",";:undefined","if:\"if\"","(:undefined",-3,"):undefined","{:undefined","const:\"const\"",-6,"=:\"=\"",-7,"[:undefined","string:\"getAdvertiseById\"","]:undefined","(:undefined",-3,"[:undefined","string:\"id\"","]:undefined","):undefined",";:undefined",-6,"&&:\"&&\"","(:undefined",-3,"[:undefined","string:\"items\"","]:undefined","=:\"=\"",-6,"[:undefined","string:\"items\"","]:undefined","):undefined",";:undefined","}:undefined","return:\"return\"",-3,"&&:\"&&\"",-3,"[:undefined","string:\"items\"","]:undefined","&&:\"&&\"",-3,"[:undefined","string:\"items\"","]:undefined","[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0","?:\"?\"",-3,"::undefined","void:\"void\"","num:0",";:undefined","}:undefined"],"r":["",-1,"=()=>{return void 0x0;}"],"g":[[{"v":"getAdvertiseById"},{"t":["[:undefined","string:\"ads\"","]:undefined","[:undefined","string:\"find\"","]:undefined"]},{"v":"player"}]]},{"p":[-1,"=:\"=\"","(:undefined","):undefined","=>:undefined","{:undefined","if:\"if\"","(:undefined","!/~:\"!\"",-2,"[:undefined","string:\"detail\"","]:undefined","||:\"||\"","!/~:\"!\"",-2,"[:undefined","string:\"detail\"","]:undefined","[:undefined","string:\"ads\"","]:undefined","):undefined","return:\"return\"",";:undefined","const:\"const\"",-3,"=:\"=\"",-2,"[:undefined","string:\"detail\"","]:undefined","[:undefined","string:\"ads\"","]:undefined","[:undefined","string:\"find\"","]:undefined","(:undefined",-4,"=>:undefined",-4,"[:undefined","string:\"id\"","]:undefined","==/!=/===/!==:\"==\"",-5,"[:undefined","string:\"BA\"","]:undefined","[:undefined","string:\"VOD_PAUSE\"","]:undefined","):undefined",";:undefined","if:\"if\"","(:undefined",-3,"):undefined","{:undefined","const:\"const\"",-6,"=:\"=\"",-7,"[:undefined","string:\"getAdvertiseById\"","]:undefined","(:undefined",-3,"[:undefined","string:\"id\"","]:undefined","):undefined",";:undefined",-6,"&&:\"&&\"","(:undefined",-3,"[:undefined","string:\"items\"","]:undefined","=:\"=\"",-6,"[:undefined","string:\"items\"","]:undefined","):undefined",";:undefined","}:undefined","return:\"return\"",-3,"&&:\"&&\"",-3,"[:undefined","string:\"items\"","]:undefined","&&:\"&&\"",-3,"[:undefined","string:\"items\"","]:undefined","[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0","?:\"?\"",-3,"::undefined","void:\"void\"","num:0",";:undefined","}:undefined"],"r":["",-1,"=()=>{return void 0x0;}"],"g":[[{"v":"getAdvertiseById"},{"t":["[:undefined","string:\"ads\"","]:undefined","[:undefined","string:\"find\"","]:undefined"]},{"v":"player"}]]},{"p":["string:\"getAdvertiseById\"","::undefined","function:\"function\"","(:undefined",-1,"):undefined","{:undefined","if:\"if\"","(:undefined",-1,"&&:\"&&\"","num:0","==/!=/===/!==:\"!=\"",-1,"[:undefined","string:\"length\"","]:undefined","):undefined","{:undefined","var:\"var\"",-2,"=:\"=\"","this:\"this\"","[:undefined","string:\"appAdvertisements\"","]:undefined",";:undefined","return:\"return\"",-2,"&&:\"&&\"",-2,"[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0","?:\"?\"",-2,"[:undefined","string:\"find\"","]:undefined","(:undefined","function:\"function\"","(:undefined",-3,"):undefined","{:undefined","return:\"return\"",-3,"[:undefined","string:\"id\"","]:undefined","==/!=/===/!==:\"==\"",-1,";:undefined","}:undefined","):undefined","::undefined","void:\"void\"","num:0",";:undefined","}:undefined","}:undefined"],"r":["'getAdvertiseById':function(",-1,"){return void 0x0;}"],"g":[[{"t":["string:\"appName\"","::undefined","string:\"网飞猫\""]},{"t":["string:\"getAdvertiseById\""]},{"t":["string:\"FLOATING_WINDOW\""]},{"t":["string:\"VOD_START\""]}]]},{"p":[-1,"=:\"=\"","function:\"function\"","(:undefined",-2,"):undefined","{:undefined","var:\"var\"",-3,"=:\"=\"","(:undefined","num:0",",:undefined",-4,"[:undefined","string:\"P\"","]:undefined","):undefined","(:undefined","):undefined",",:undefined",-5,"=:\"=\"",-3,"[:undefined","string:\"appAdvertisements\"","]:undefined",";:undefined","return:\"return\"","!/~:\"!\"","!/~:\"!\"","(:undefined",-5,"&&:\"&&\"",-5,"[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0","&&:\"&&\"",-2,"&&:\"&&\"",-2,"[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0","):undefined","&&:\"&&\"",-5,"[:undefined","string:\"some\"","]:undefined","(:undefined","function:\"function\"","(:undefined",-6,"):undefined","{:undefined","return:\"return\"",-6,"[:undefined","string:\"id\"","]:undefined","==/!=/===/!==:\"==\"",-2,";:undefined","}:undefined","):undefined",";:undefined","}:undefined"],"r":["",-1,"=function(",-2,"){return false;}"],"g":[[{"t":["string:\"appName\"","::undefined","string:\"网飞猫\""]},{"t":["string:\"getAdvertiseById\""]},{"t":["string:\"FLOATING_WINDOW\""]},{"t":["string:\"VOD_START\""]}]]},{"p":["string:\"getAdvertiseById\"","(:undefined",-1,"):undefined","{:undefined","if:\"if\"","(:undefined","!/~:\"!\"",-1,"||:\"||\"","num:0","==/!=/===/!==:\"==\"",-1,"[:undefined","string:\"length\"","]:undefined","):undefined","return:\"return\"",";:undefined","const:\"const\"",-2,"=:\"=\"","this:\"this\"","[:undefined","string:\"appAdvertisements\"","]:undefined",";:undefined","return:\"return\"",-2,"&&:\"&&\"",-2,"[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0","?:\"?\"",-2,"[:undefined","string:\"find\"","]:undefined","(:undefined",-3,"=>:undefined",-3,"[:undefined","string:\"id\"","]:undefined","==/!=/===/!==:\"==\"",-1,"):undefined","::undefined","void:\"void\"","num:0",";:undefined","}:undefined"],"r":["'getAdvertiseById'(",-1,"){return void 0x0;}"],"g":[[{"t":["string:\"appName\"","::undefined","string:\"网飞猫\""]},{"t":["string:\"getAdvertiseById\""]},{"t":["string:\"FLOATING_WINDOW\""]},{"t":["string:\"VOD_START\""]}]]},{"p":[-1,"=:\"=\"",-2,"=>:undefined","{:undefined","const:\"const\"",-3,"=:\"=\"","(:undefined","num:0",",:undefined",-4,"[:undefined","string:\"P\"","]:undefined","):undefined","(:undefined","):undefined",",:undefined",-5,"=:\"=\"",-3,"[:undefined","string:\"appAdvertisements\"","]:undefined",";:undefined","return:\"return\"","!/~:\"!\"","!/~:\"!\"","(:undefined",-5,"&&:\"&&\"",-5,"[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0","&&:\"&&\"",-2,"&&:\"&&\"",-2,"[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0","):undefined","&&:\"&&\"",-5,"[:undefined","string:\"some\"","]:undefined","(:undefined",-6,"=>:undefined",-6,"[:undefined","string:\"id\"","]:undefined","==/!=/===/!==:\"==\"",-2,"):undefined",";:undefined","}:undefined"],"r":["",-1,"=",-2,"=>{return false;}"],"g":[[{"t":["string:\"appName\"","::undefined","string:\"网飞猫\""]},{"t":["string:\"getAdvertiseById\""]},{"t":["string:\"FLOATING_WINDOW\""]},{"t":["string:\"VOD_START\""]}]]},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"searchList\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['searchList']),"],"g":[[{"t":["string:\"VodVerticalItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"items\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['items']),"],"g":[[{"t":["string:\"VodVerticalItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"list\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['list']),"],"g":[[{"t":["string:\"VodVerticalItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}],[{"t":["string:\"ShortsSwiperSlideADItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"data\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['data']),"],"g":[[{"t":["string:\"VodVerticalItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"blocks\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['blocks']),"],"g":[[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"banner\"","]:undefined","[:undefined","string:\"items\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['banner']['items']),"],"g":[[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"dataSource\"","]:undefined","[:undefined","string:\"data\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['dataSource']['data']),"],"g":[[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}],[{"t":["string:\"VodVerticalItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"selectedItem\"","]:undefined","[:undefined","string:\"items\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['selectedItem']['items']),"],"g":[[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"dataSource\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['dataSource']),"],"g":[[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["string:\"data-source\"","::undefined",-1,"[:undefined","string:\"data\"","]:undefined","}:undefined"],"r":["'data-source':__forAdmKKCleanV2(",-1,"['data'])}"],"g":[[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["string:\"data-source\"","::undefined",-1,"}:undefined"],"r":["'data-source':__forAdmKKCleanV2(",-1,")}"],"g":[[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["string:\"data-source\"","::undefined",-1,"[:undefined","string:\"collections\"","]:undefined",",:undefined"],"r":["'data-source':__forAdmKKCleanV2(",-1,"['collections']),"],"g":[[{"t":["string:\"ShortsSwiperSlideADItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["string:\"data-source\"","::undefined",-1,",:undefined"],"r":["'data-source':__forAdmKKCleanV2(",-1,"),"],"g":[[{"t":["string:\"VodVerticalItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["string:\"dataSource\"","::undefined",-1,"}:undefined"],"r":["'dataSource':__forAdmKKCleanV2(",-1,")}"],"g":[[{"t":["string:\"VodVerticalItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}],[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["for:\"for\"","(:undefined","const:\"const\"",-1,"name:\"of\"",-2,"[:undefined","string:\"items\"","]:undefined","):undefined"],"r":["for(const ",-1," of __forAdmKKCleanV2(",-2,"['items']))"],"g":[[{"v":"arrangedItems"},{"v":"webpackChunkmovie"},{"v":"POSTING_TYPE"},{"v":"getItemStyle"}]],"h":"cards"},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"dataSource\"","]:undefined","[:undefined","string:\"hd\"","]:undefined","[:undefined","string:\"data\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['dataSource']['hd']['data']),"],"g":[[{"t":["string:\"VodVerticalItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"dataSource\"","]:undefined","[:undefined","string:\"trailer\"","]:undefined","[:undefined","string:\"data\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['dataSource']['trailer']['data']),"],"g":[[{"t":["string:\"VodVerticalItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["string:\"dataSource\"","::undefined",-1,",:undefined"],"r":["'dataSource':__forAdmKKCleanV2(",-1,"),"],"g":[[{"t":["string:\"VodVerticalItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}],[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"recoArticles\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['recoArticles']),"],"g":[[{"t":["string:\"VodVerticalItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"dataSource\"","]:undefined","[:undefined","string:\"blocks\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['dataSource']['blocks']),"],"g":[[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["string:\"dataSource\"","::undefined",-1,"[:undefined","string:\"reco\"","]:undefined","[:undefined","string:\"banners\"","]:undefined","}:undefined"],"r":["'dataSource':__forAdmKKCleanV2(",-1,"['reco']['banners'])}"],"g":[[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["string:\"dataSource\"","::undefined",-1,"[:undefined","string:\"dataSource\"","]:undefined","[:undefined","string:\"banners\"","]:undefined","}:undefined"],"r":["'dataSource':__forAdmKKCleanV2(",-1,"['dataSource']['banners'])}"],"g":[[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["string:\"data-source\"","::undefined",-1,"[:undefined","string:\"vodHistories\"","]:undefined","}:undefined"],"r":["'data-source':__forAdmKKCleanV2(",-1,"['vodHistories'])}"],"g":[[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["):undefined","(:undefined",-1,"[:undefined","string:\"items\"","]:undefined","):undefined"],"r":[")(__forAdmKKCleanV2(",-1,"['items']))"],"g":[[{"v":"arrangedItems"},{"v":"webpackChunkmovie"},{"v":"POSTING_TYPE"},{"v":"getItemStyle"}]],"h":"cards"},{"p":["}:undefined","[:undefined",-1,"]:undefined","+/-:\"+\"","string:\".js\"",";:undefined"],"r":["}[",-1,"]+'.js?for_adm=ncat-v3-b50d3c25667b';"],"g":[[{"t":["string:\"appName\"","::undefined","string:\"网飞猫\""]},{"t":["[:undefined","string:\"u\"","]:undefined","=:\"=\"","function:\"function\""]},{"v":"ChunkLoadError"},{"v":"webpackChunkmovie"}]]},{"p":[-1,"[:undefined","string:\"reco\"","]:undefined","[:undefined","string:\"banners\"","]:undefined","[:undefined","string:\"data\"","]:undefined","[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0"],"r":["__forAdmKKCleanV2(",-1,"['reco']['banners'])['data']['length']>0x0"],"g":[[{"v":"webpackChunkmovie"},{"t":["string:\"VodEntra\""]},{"t":["[:undefined","string:\"banners\"","]:undefined"]},{"t":["[:undefined","string:\"blocks\"","]:undefined"]}]],"h":"cards"},{"p":[-1,"[:undefined","string:\"reco\"","]:undefined","[:undefined","string:\"blocks\"","]:undefined","[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0"],"r":["__forAdmKKCleanV2(",-1,"['reco']['blocks'])['length']>0x0"],"g":[[{"v":"webpackChunkmovie"},{"t":["string:\"VodEntra\""]},{"t":["[:undefined","string:\"banners\"","]:undefined"]},{"t":["[:undefined","string:\"blocks\"","]:undefined"]}]],"h":"cards"},{"p":[-1,"[:undefined","string:\"dataSource\"","]:undefined","[:undefined","string:\"banners\"","]:undefined","[:undefined","string:\"data\"","]:undefined","[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0"],"r":["__forAdmKKCleanV2(",-1,"['dataSource']['banners'])['data']['length']>0x0"],"g":[[{"v":"webpackChunkmovie"},{"t":["string:\"VodEntra\""]},{"t":["[:undefined","string:\"banners\"","]:undefined"]},{"t":["[:undefined","string:\"blocks\"","]:undefined"]}]],"h":"cards"}]},"bindings":[{"host":"(?:a\\.napp03\\.com)","routes":[{"kind":"js","path":"/static/v[0-9]+/js/(?:app(?:-legacy)?|[0-9]+(?:-legacy)?)\\.[a-f0-9]{8}\\.js(?:\\?.*)?$"},{"kind":"html","path":"/(?:index\\.html|vod/(?:magnets|magnet/detail))?(?:\\?.*)?$"}],"ports":[51111]}]},{"diagnostics":true,"cacheBustRevision":true,"id":"happ","adapter":"declarative","output":{"script":"happ/ad-clean.js","conf":"happ/quantumult-x-snippet.conf"},"actions":[{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x3c8d75=_0x20f16e['appAdvertisements']","_0x3c8d75=[]",1]],"pathPattern":"^/static/v[0-9]+/js/1075\\-legacy\\.8e2b0607\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x1ab07b['searchList'],","['pI'])(__forAdmKKCleanV2(_0x1ab07b['searchList']),",1],["['pI'])(_0x4c8589['items'],","['pI'])(__forAdmKKCleanV2(_0x4c8589['items']),",1]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/1075\\-legacy\\.8e2b0607\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x3b60d5=_0x207373['appAdvertisements']","_0x3b60d5=[]",1]],"pathPattern":"^/static/v[0-9]+/js/1075\\.afda49af\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x36e8df['searchList'],","['pI'])(__forAdmKKCleanV2(_0x36e8df['searchList']),",1],["['pI'])(_0x440110['items'],","['pI'])(__forAdmKKCleanV2(_0x440110['items']),",1]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/1075\\.afda49af\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x1b1d28=_0x480811['appAdvertisements']","_0x1b1d28=[]",1]],"pathPattern":"^/static/v[0-9]+/js/1910\\-legacy\\.cdc9414e\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x23a58b=_0x16b586['appAdvertisements']","_0x23a58b=[]",1]],"pathPattern":"^/static/v[0-9]+/js/1910\\.8ff78120\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0xfe76c['list'],","['pI'])(__forAdmKKCleanV2(_0xfe76c['list']),",1]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/1996\\-legacy\\.0787f9f0\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x8081f['list'],","['pI'])(__forAdmKKCleanV2(_0x8081f['list']),",1]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/1996\\.6d39cce0\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x22ad62=_0x16e9bd['appAdvertisements']","_0x22ad62=[]",1]],"pathPattern":"^/static/v[0-9]+/js/2137\\.bd4d26c1\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x393717;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v[0-9]+/js/2280\\-legacy\\.2ea357aa\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x1fc823;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v[0-9]+/js/2280\\.b345a0cc\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x16b14e=_0xdd8d4d['appAdvertisements']","_0x16b14e=[]",1]],"pathPattern":"^/static/v[0-9]+/js/2434\\-legacy\\.8946416c\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x10671c['list'],","['pI'])(__forAdmKKCleanV2(_0x10671c['list']),",1]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/2434\\-legacy\\.8946416c\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x3f1324=_0xc252d2['appAdvertisements']","_0x3f1324=[]",1]],"pathPattern":"^/static/v[0-9]+/js/2434\\.e91d2bab\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x214738['list'],","['pI'])(__forAdmKKCleanV2(_0x214738['list']),",1]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/2434\\.e91d2bab\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x3a1e84=_0x1362b7['appAdvertisements']","_0x3a1e84=[]",1]],"pathPattern":"^/static/v[0-9]+/js/2574\\-legacy\\.b99b3940\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x2f9151=_0x48b3f8['appAdvertisements']","_0x2f9151=[]",1]],"pathPattern":"^/static/v[0-9]+/js/2574\\.8c483793\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x4bc162['list'],","['pI'])(__forAdmKKCleanV2(_0x4bc162['list']),",1]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/2745\\-legacy\\.92e70d93\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x35479f['list'],","['pI'])(__forAdmKKCleanV2(_0x35479f['list']),",1]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/2745\\.c989aa57\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x44ed81=_0x369a9e['appAdvertisements']","_0x44ed81=[]",1]],"pathPattern":"^/static/v[0-9]+/js/2771\\-legacy\\.061f4abf\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x15b8d3=_0x44b261['appAdvertisements']","_0x15b8d3=[]",1]],"pathPattern":"^/static/v[0-9]+/js/3114\\-legacy\\.8e29c94f\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x1df1d0['data'],","['pI'])(__forAdmKKCleanV2(_0x1df1d0['data']),",1],["['pI'])(_0xa275c3['list'],","['pI'])(__forAdmKKCleanV2(_0xa275c3['list']),",1]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/3114\\-legacy\\.8e29c94f\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x460b84=_0x560f14['appAdvertisements']","_0x460b84=[]",1]],"pathPattern":"^/static/v[0-9]+/js/3114\\.0017fdaf\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x51b4d4['data'],","['pI'])(__forAdmKKCleanV2(_0x51b4d4['data']),",1],["['pI'])(_0x5cc5b6['list'],","['pI'])(__forAdmKKCleanV2(_0x5cc5b6['list']),",1]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/3114\\.0017fdaf\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x1c87ba=_0x4289d0['appAdvertisements']","_0x1c87ba=[]",1],["_0x24d2ef=_0x4043eb['appAdvertisements']","_0x24d2ef=[]",1]],"pathPattern":"^/static/v[0-9]+/js/3170\\-legacy\\.bb891b8e\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodEntra'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x53dff0['blocks'],","['pI'])(__forAdmKKCleanV2(_0x53dff0['blocks']),",1],["['pI'])(_0x46e057['banner']['items'],","['pI'])(__forAdmKKCleanV2(_0x46e057['banner']['items']),",1],["['pI'])(_0x2e0285['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x2e0285['dataSource']['data']),",1],["['pI'])(_0x78dd7c['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x78dd7c['dataSource']['data']),",1],["['pI'])(_0x2cc2bc['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x2cc2bc['dataSource']['data']),",1],["['pI'])(_0x24cf24['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x24cf24['dataSource']['data']),",1],["['pI'])(_0x274ec9['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x274ec9['dataSource']['data']),",1],["['pI'])(_0x1a03d6['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x1a03d6['dataSource']['data']),",1],["['pI'])(_0x3ba564['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x3ba564['dataSource']['data']),",1],["['pI'])(_0x3ba564['selectedItem']['items'],","['pI'])(__forAdmKKCleanV2(_0x3ba564['selectedItem']['items']),",1],["['pI'])(_0x1f8018['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x1f8018['dataSource']['data']),",1],["['pI'])(_0x5992bf['dataSource'],","['pI'])(__forAdmKKCleanV2(_0x5992bf['dataSource']),",1],["'data-source':_0x15c799['data']}","'data-source':__forAdmKKCleanV2(_0x15c799['data'])}",1],["'data-source':_0x15c799}","'data-source':__forAdmKKCleanV2(_0x15c799)}",9]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/3170\\-legacy\\.bb891b8e\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x4a2456=_0x35dad8['appAdvertisements']","_0x4a2456=[]",1],["_0x3d0b97=_0x2a7aaf['appAdvertisements']","_0x3d0b97=[]",1]],"pathPattern":"^/static/v[0-9]+/js/3170\\.648680a7\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodEntra'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x34d3d4['blocks'],","['pI'])(__forAdmKKCleanV2(_0x34d3d4['blocks']),",1],["['pI'])(_0x20ffe2['banner']['items'],","['pI'])(__forAdmKKCleanV2(_0x20ffe2['banner']['items']),",1],["['pI'])(_0x32608b['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x32608b['dataSource']['data']),",1],["['pI'])(_0x204494['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x204494['dataSource']['data']),",1],["['pI'])(_0x35fe0f['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x35fe0f['dataSource']['data']),",1],["['pI'])(_0x1f94a6['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x1f94a6['dataSource']['data']),",1],["['pI'])(_0x12adef['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x12adef['dataSource']['data']),",1],["['pI'])(_0x3b06b9['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x3b06b9['dataSource']['data']),",1],["['pI'])(_0x122c32['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x122c32['dataSource']['data']),",1],["['pI'])(_0x122c32['selectedItem']['items'],","['pI'])(__forAdmKKCleanV2(_0x122c32['selectedItem']['items']),",1],["['pI'])(_0x515aba['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x515aba['dataSource']['data']),",1],["['pI'])(_0x15a78a['dataSource'],","['pI'])(__forAdmKKCleanV2(_0x15a78a['dataSource']),",1],["'data-source':_0x10bcae['data']}","'data-source':__forAdmKKCleanV2(_0x10bcae['data'])}",1],["'data-source':_0x10bcae}","'data-source':__forAdmKKCleanV2(_0x10bcae)}",9]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/3170\\.648680a7\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x25d1ff=_0x1afdf6['appAdvertisements']","_0x25d1ff=[]",1]],"pathPattern":"^/static/v[0-9]+/js/3382\\-legacy\\.86ed35fc\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x211ad8=_0x392554['appAdvertisements']","_0x211ad8=[]",1]],"pathPattern":"^/static/v[0-9]+/js/3510\\.14160a1d\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x1f86fc;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v[0-9]+/js/3602\\-legacy\\.21d10582\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'ShortsSwiperSlideADItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x15d570['list'],","['pI'])(__forAdmKKCleanV2(_0x15d570['list']),",1],["'data-source':_0x15d570['collections'],","'data-source':__forAdmKKCleanV2(_0x15d570['collections']),",1]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/3602\\-legacy\\.21d10582\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x482fba;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v[0-9]+/js/3602\\.87e3f83b\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'ShortsSwiperSlideADItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x275380['list'],","['pI'])(__forAdmKKCleanV2(_0x275380['list']),",1],["'data-source':_0x275380['collections'],","'data-source':__forAdmKKCleanV2(_0x275380['collections']),",1]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/3602\\.87e3f83b\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x53ccab;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v[0-9]+/js/3819\\-legacy\\.f65b8f7e\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x3cee1e;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v[0-9]+/js/3819\\.244bbc0d\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x57ec62=_0x74ed18['appAdvertisements']","_0x57ec62=[]",1]],"pathPattern":"^/static/v[0-9]+/js/4125\\-legacy\\.fc185e0f\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x34ca8c=_0x2c4a3e['appAdvertisements']","_0x34ca8c=[]",1]],"pathPattern":"^/static/v[0-9]+/js/4125\\.016ced65\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x50b913['list'],","['pI'])(__forAdmKKCleanV2(_0x50b913['list']),",1],["['pI'])(_0x2b7bfb['list'],","['pI'])(__forAdmKKCleanV2(_0x2b7bfb['list']),",1],["['pI'])(_0x4a9dc8['list'],","['pI'])(__forAdmKKCleanV2(_0x4a9dc8['list']),",1],["['pI'])(_0x3617ad['list'],","['pI'])(__forAdmKKCleanV2(_0x3617ad['list']),",1],["'data-source':_0x3c4115,","'data-source':__forAdmKKCleanV2(_0x3c4115),",1],["'dataSource':_0x5d26f5}","'dataSource':__forAdmKKCleanV2(_0x5d26f5)}",1]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/4229\\-legacy\\.caf6e94e\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x25f4b2['list'],","['pI'])(__forAdmKKCleanV2(_0x25f4b2['list']),",1],["['pI'])(_0x58c8c8['list'],","['pI'])(__forAdmKKCleanV2(_0x58c8c8['list']),",1],["['pI'])(_0x2275ea['list'],","['pI'])(__forAdmKKCleanV2(_0x2275ea['list']),",1],["['pI'])(_0x48dba6['list'],","['pI'])(__forAdmKKCleanV2(_0x48dba6['list']),",1],["'data-source':_0xdd229a,","'data-source':__forAdmKKCleanV2(_0xdd229a),",1],["'dataSource':_0x44482c}","'dataSource':__forAdmKKCleanV2(_0x44482c)}",1]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/4229\\.f2ddedb7\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x10da9f;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v[0-9]+/js/4904\\.6168e46a\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x149b96;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v[0-9]+/js/5230\\-legacy\\.4f9df514\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x3a750e;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v[0-9]+/js/5230\\.8f224469\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x233ebc;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v[0-9]+/js/5805\\-legacy\\.91441d37\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["getAdvertiseById","['ads']['find']","player"],"pairs":[["_0x5e8019=function(_0x2bb9c6,_0x3ae5ac){if(_0x3ae5ac){var _0x15fb68=_0x3ae5ac['ads']['find'](function(_0xa35666){return _0xa35666['id']==_0x2bb9c6;});if(_0x15fb68){var _0x117d37=_0x45be44['getAdvertiseById'](_0x15fb68['id']);_0x117d37&&(_0x15fb68['items']=_0x117d37['items']);}return _0x15fb68&&_0x15fb68['items']&&_0x15fb68['items']['length']>0x0?_0x15fb68:void 0x0;}}","_0x5e8019=function(_0x2bb9c6,_0x3ae5ac){return void 0x0;}",1],["_0x5330c1=function(_0x1fb17d,_0xc54d0f){if(_0xc54d0f){var _0x225a31=_0xc54d0f['ads']['find'](function(_0x485965){return _0x485965['id']==_0x1fb17d;});if(_0x225a31){var _0x281c7c=_0x1c1bfb['getAdvertiseById'](_0x225a31['id']);_0x281c7c&&(_0x225a31['items']=_0x281c7c['items']);}return _0x225a31&&_0x225a31['items']&&_0x225a31['items']['length']>0x0?_0x225a31:void 0x0;}}","_0x5330c1=function(_0x1fb17d,_0xc54d0f){return void 0x0;}",1]],"pathPattern":"^/static/v[0-9]+/js/6040\\-legacy\\.b5f31a01\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["getAdvertiseById","['ads']['find']","player"],"pairs":[["_0x39de89=(_0x1d7886,_0x2088a9)=>{if(!_0x2088a9)return;const _0x9b8bfc=_0x2088a9['ads']['find'](_0x28a33b=>_0x28a33b['id']==_0x1d7886);if(_0x9b8bfc){const _0x187fa3=_0x3d750f['getAdvertiseById'](_0x9b8bfc['id']);_0x187fa3&&(_0x9b8bfc['items']=_0x187fa3['items']);}return _0x9b8bfc&&_0x9b8bfc['items']&&_0x9b8bfc['items']['length']>0x0?_0x9b8bfc:void 0x0;}","_0x39de89=(_0x1d7886,_0x2088a9)=>{return void 0x0;}",1],["_0x1b6828=(_0x43b7db,_0x1f26d7)=>{if(!_0x1f26d7)return;const _0x3cc616=_0x1f26d7['ads']['find'](_0xaf3134=>_0xaf3134['id']==_0x43b7db);if(_0x3cc616){const _0x564e5a=_0x27c4c7['getAdvertiseById'](_0x3cc616['id']);_0x564e5a&&(_0x3cc616['items']=_0x564e5a['items']);}return _0x3cc616&&_0x3cc616['items']&&_0x3cc616['items']['length']>0x0?_0x3cc616:void 0x0;}","_0x1b6828=(_0x43b7db,_0x1f26d7)=>{return void 0x0;}",1]],"pathPattern":"^/static/v[0-9]+/js/6040\\.66dd620d\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x4e16b6;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v[0-9]+/js/6583\\.97b1c7c8\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["arrangedItems","webpackChunkmovie","POSTING_TYPE","getItemStyle"],"pairs":[["for(const _0x3ecd53 of _0x528c5e['items'])","for(const _0x3ecd53 of __forAdmKKCleanV2(_0x528c5e['items']))",1]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/6602\\.ff913bce\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x9833ab=_0x2ee612['appAdvertisements']","_0x9833ab=[]",1]],"pathPattern":"^/static/v[0-9]+/js/6735\\-legacy\\.36be5423\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x4cdb1a['dataSource']['hd']['data'],","['pI'])(__forAdmKKCleanV2(_0x4cdb1a['dataSource']['hd']['data']),",1],["['pI'])(_0x4cdb1a['dataSource']['trailer']['data'],","['pI'])(__forAdmKKCleanV2(_0x4cdb1a['dataSource']['trailer']['data']),",1],["'dataSource':_0x3b38c1,","'dataSource':__forAdmKKCleanV2(_0x3b38c1),",1]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/6735\\-legacy\\.36be5423\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x1709ab=_0x3ffb6f['appAdvertisements']","_0x1709ab=[]",1]],"pathPattern":"^/static/v[0-9]+/js/6735\\.58162a4b\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x554e56['dataSource']['hd']['data'],","['pI'])(__forAdmKKCleanV2(_0x554e56['dataSource']['hd']['data']),",1],["['pI'])(_0x554e56['dataSource']['trailer']['data'],","['pI'])(__forAdmKKCleanV2(_0x554e56['dataSource']['trailer']['data']),",1],["'dataSource':_0x341c99,","'dataSource':__forAdmKKCleanV2(_0x341c99),",1]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/6735\\.58162a4b\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0xbfdb6e['list'],","['pI'])(__forAdmKKCleanV2(_0xbfdb6e['list']),",1]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/7135\\-legacy\\.ea34082a\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x412ac1['list'],","['pI'])(__forAdmKKCleanV2(_0x412ac1['list']),",1]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/7135\\.b9e2c7a1\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x1ad165['list'],","['pI'])(__forAdmKKCleanV2(_0x1ad165['list']),",1],["['pI'])(_0x4ceeb8['list'],","['pI'])(__forAdmKKCleanV2(_0x4ceeb8['list']),",1],["['pI'])(_0x2abb0a['list'],","['pI'])(__forAdmKKCleanV2(_0x2abb0a['list']),",1],["'data-source':_0x22e1e1,","'data-source':__forAdmKKCleanV2(_0x22e1e1),",1]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/7440\\-legacy\\.6e19fa4b\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x3e199e['list'],","['pI'])(__forAdmKKCleanV2(_0x3e199e['list']),",1],["['pI'])(_0x19d02b['list'],","['pI'])(__forAdmKKCleanV2(_0x19d02b['list']),",1],["['pI'])(_0x487c86['list'],","['pI'])(__forAdmKKCleanV2(_0x487c86['list']),",1],["'data-source':_0xc214b0,","'data-source':__forAdmKKCleanV2(_0xc214b0),",1]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/7440\\.bebb1e10\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x119480=_0x153f86['appAdvertisements']","_0x119480=[]",1]],"pathPattern":"^/static/v[0-9]+/js/7472\\-legacy\\.bc246bd3\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x391a0a['data'],","['pI'])(__forAdmKKCleanV2(_0x391a0a['data']),",1],["['pI'])(_0x1bf86b['list'],","['pI'])(__forAdmKKCleanV2(_0x1bf86b['list']),",1]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/7472\\-legacy\\.bc246bd3\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x56aa58=_0x1e144f['appAdvertisements']","_0x56aa58=[]",1]],"pathPattern":"^/static/v[0-9]+/js/7472\\.241c59a7\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x322929['data'],","['pI'])(__forAdmKKCleanV2(_0x322929['data']),",1],["['pI'])(_0x5f378f['list'],","['pI'])(__forAdmKKCleanV2(_0x5f378f['list']),",1]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/7472\\.241c59a7\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x4c9add['data'],","['pI'])(__forAdmKKCleanV2(_0x4c9add['data']),",1],["['pI'])(_0x848b29['list'],","['pI'])(__forAdmKKCleanV2(_0x848b29['list']),",1]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/7481\\-legacy\\.2bf7a76e\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x4ecd75['data'],","['pI'])(__forAdmKKCleanV2(_0x4ecd75['data']),",1],["['pI'])(_0x15f59b['list'],","['pI'])(__forAdmKKCleanV2(_0x15f59b['list']),",1]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/7481\\.c6062b37\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x1be282=_0x577947['appAdvertisements']","_0x1be282=[]",1]],"pathPattern":"^/static/v[0-9]+/js/766\\-legacy\\.03895ea2\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x24c139=_0x42fa7a['appAdvertisements']","_0x24c139=[]",1]],"pathPattern":"^/static/v[0-9]+/js/766\\.042e31e8\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x2d7bce['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x2d7bce['dataSource']['data']),",1]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/816\\-legacy\\.a52a5470\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x20c49c['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x20c49c['dataSource']['data']),",1]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/816\\.53b6efd5\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x13d4e3['recoArticles'],","['pI'])(__forAdmKKCleanV2(_0x13d4e3['recoArticles']),",1]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/8198\\-legacy\\.94a4a390\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x1c5a4d['recoArticles'],","['pI'])(__forAdmKKCleanV2(_0x1c5a4d['recoArticles']),",1]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/8198\\.dd7073e6\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x2c6fde=_0x35a4a1['appAdvertisements']","_0x2c6fde=[]",1]],"pathPattern":"^/static/v[0-9]+/js/8448\\-legacy\\.969bab66\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x1077d8['recoArticles'],","['pI'])(__forAdmKKCleanV2(_0x1077d8['recoArticles']),",1]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/8710\\-legacy\\.337669b4\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x3af38e['recoArticles'],","['pI'])(__forAdmKKCleanV2(_0x3af38e['recoArticles']),",1]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/8710\\.325fb8bb\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["getAdvertiseById","['ads']['find']","player"],"pairs":[["_0x768484=function(){if(_0x2b46aa['detail']&&_0x2b46aa['detail']['ads']){var _0x3a6d6f=_0x2b46aa['detail']['ads']['find'](function(_0x529736){return _0x529736['id']==_0x2207b5['BA']['VOD_START'];});if(_0x3a6d6f){var _0x3c79ad=_0x1bb2f0['getAdvertiseById'](_0x3a6d6f['id']);_0x3c79ad&&(_0x3a6d6f['items']=_0x3c79ad['items']);}return _0x3a6d6f&&_0x3a6d6f['items']&&_0x3a6d6f['items']['length']>0x0?_0x3a6d6f:void 0x0;}}","_0x768484=function(){return void 0x0;}",1],["_0xf2dcc4=function(){if(_0x2b46aa['detail']&&_0x2b46aa['detail']['ads']){var _0x5a6735=_0x2b46aa['detail']['ads']['find'](function(_0x3f4148){return _0x3f4148['id']==_0x2207b5['BA']['VOD_PAUSE'];});if(_0x5a6735){var _0x2effe6=_0x1bb2f0['getAdvertiseById'](_0x5a6735['id']);_0x2effe6&&(_0x5a6735['items']=_0x2effe6['items']);}return _0x5a6735&&_0x5a6735['items']&&_0x5a6735['items']['length']>0x0?_0x5a6735:void 0x0;}}","_0xf2dcc4=function(){return void 0x0;}",1]],"pathPattern":"^/static/v[0-9]+/js/8796\\-legacy\\.dd90fa9d\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["getAdvertiseById","['ads']['find']","player"],"pairs":[["_0x14810e=()=>{if(!_0x49487b['detail']||!_0x49487b['detail']['ads'])return;const _0x569e96=_0x49487b['detail']['ads']['find'](_0x1a1a34=>_0x1a1a34['id']==_0x5a5f29['BA']['VOD_START']);if(_0x569e96){const _0x4fad45=_0x3bf486['getAdvertiseById'](_0x569e96['id']);_0x4fad45&&(_0x569e96['items']=_0x4fad45['items']);}return _0x569e96&&_0x569e96['items']&&_0x569e96['items']['length']>0x0?_0x569e96:void 0x0;}","_0x14810e=()=>{return void 0x0;}",1],["_0x287f92=()=>{if(!_0x49487b['detail']||!_0x49487b['detail']['ads'])return;const _0x14159f=_0x49487b['detail']['ads']['find'](_0x55304a=>_0x55304a['id']==_0x5a5f29['BA']['VOD_PAUSE']);if(_0x14159f){const _0x39fde2=_0x3bf486['getAdvertiseById'](_0x14159f['id']);_0x39fde2&&(_0x14159f['items']=_0x39fde2['items']);}return _0x14159f&&_0x14159f['items']&&_0x14159f['items']['length']>0x0?_0x14159f:void 0x0;}","_0x287f92=()=>{return void 0x0;}",1]],"pathPattern":"^/static/v[0-9]+/js/8796\\.65b1ee91\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x19fff8;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v[0-9]+/js/8806\\-legacy\\.2292cdb8\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0x95e594;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v[0-9]+/js/8806\\.872ad748\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["0x3e71:function","/v2/config/units.capi","/app/announcements","getCacheUrl"],"pairs":[["'so':function(){return _0xda637f;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v[0-9]+/js/8814\\-legacy\\.410bc041\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x1a6f5c['list'],","['pI'])(__forAdmKKCleanV2(_0x1a6f5c['list']),",1]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/8864\\-legacy\\.ad205cc7\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x264a63['list'],","['pI'])(__forAdmKKCleanV2(_0x264a63['list']),",1]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/8864\\.d00d3ff9\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["appAdvertisements","click_advert_","FSImage","'banner'"],"pairs":[["_0x325b27=_0x2ad684['appAdvertisements']","_0x325b27=[]",1]],"pathPattern":"^/static/v[0-9]+/js/8992\\.88a3673c\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodEntra'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x683254['dataSource']['blocks'],","['pI'])(__forAdmKKCleanV2(_0x683254['dataSource']['blocks']),",1],["['pI'])(_0x7b2032['dataSource'],","['pI'])(__forAdmKKCleanV2(_0x7b2032['dataSource']),",1],["['pI'])(_0x5198c2['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x5198c2['dataSource']['data']),",1],["'dataSource':_0x2ded69['reco']['banners']}","'dataSource':__forAdmKKCleanV2(_0x2ded69['reco']['banners'])}",1],["'dataSource':_0x683254['dataSource']['banners']}","'dataSource':__forAdmKKCleanV2(_0x683254['dataSource']['banners'])}",1],["'dataSource':_0x338954}","'dataSource':__forAdmKKCleanV2(_0x338954)}",1],["'data-source':_0x338954['data']}","'data-source':__forAdmKKCleanV2(_0x338954['data'])}",1],["'dataSource':_0x1adfc5,","'dataSource':__forAdmKKCleanV2(_0x1adfc5),",1],["'dataSource':_0x46d2c5['reco']['banners']}","'dataSource':__forAdmKKCleanV2(_0x46d2c5['reco']['banners'])}",1],["'data-source':_0x46d2c5['vodHistories']}","'data-source':__forAdmKKCleanV2(_0x46d2c5['vodHistories'])}",1]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/9165\\-legacy\\.561e0aed\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodEntra'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0xa61a7['dataSource']['blocks'],","['pI'])(__forAdmKKCleanV2(_0xa61a7['dataSource']['blocks']),",1],["['pI'])(_0x15bace['dataSource'],","['pI'])(__forAdmKKCleanV2(_0x15bace['dataSource']),",1],["['pI'])(_0x4af576['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x4af576['dataSource']['data']),",1],["'dataSource':_0x5c8d7e['reco']['banners']}","'dataSource':__forAdmKKCleanV2(_0x5c8d7e['reco']['banners'])}",1],["'dataSource':_0xa61a7['dataSource']['banners']}","'dataSource':__forAdmKKCleanV2(_0xa61a7['dataSource']['banners'])}",1],["'dataSource':_0x281915}","'dataSource':__forAdmKKCleanV2(_0x281915)}",1],["'data-source':_0x281915['data']}","'data-source':__forAdmKKCleanV2(_0x281915['data'])}",1],["'dataSource':_0x523acb,","'dataSource':__forAdmKKCleanV2(_0x523acb),",1],["'dataSource':_0x171d3['reco']['banners']}","'dataSource':__forAdmKKCleanV2(_0x171d3['reco']['banners'])}",1],["'data-source':_0x171d3['vodHistories']}","'data-source':__forAdmKKCleanV2(_0x171d3['vodHistories'])}",1]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/9165\\.62613367\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["arrangedItems","webpackChunkmovie","POSTING_TYPE","getItemStyle"],"pairs":[[")(_0x2284fd['items'])",")(__forAdmKKCleanV2(_0x2284fd['items']))",1]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/9516\\-legacy\\.97815883\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x2eb8c0['list'],","['pI'])(__forAdmKKCleanV2(_0x2eb8c0['list']),",2]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/9955\\-legacy\\.8c543e36\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","webpackChunkmovie","['pI']"],"pairs":[["['pI'])(_0x1573a2['list'],","['pI'])(__forAdmKKCleanV2(_0x1573a2['list']),",2]],"helper":"cards","pathPattern":"^/static/v[0-9]+/js/9955\\.9cb13771\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'appName':'好好看'","'appVersion':'2.5.22'","getAdvertiseById","FLOATING_WINDOW","VOD_START"],"pairs":[["'getAdvertiseById':function(_0x482966){if(_0x482966&&0x0!=_0x482966['length']){var _0x33d450=this['appAdvertisements'];return _0x33d450&&_0x33d450['length']>0x0?_0x33d450['find'](function(_0x38b083){return _0x38b083['id']==_0x482966;}):void 0x0;}}","'getAdvertiseById':function(_0x482966){return void 0x0;}",1],["_0x3a8373=function(_0x563ed8){var _0x2a0e0d=(0x0,_0x380f41['P'])(),_0x5c1b09=_0x2a0e0d['appAdvertisements'];return!!(_0x5c1b09&&_0x5c1b09['length']>0x0&&_0x563ed8&&_0x563ed8['length']>0x0)&&_0x5c1b09['some'](function(_0x44d961){return _0x44d961['id']==_0x563ed8;});}","_0x3a8373=function(_0x563ed8){return false;}",1]],"pathPattern":"^/static/v[0-9]+/js/app\\-legacy\\.56b51db1\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'appName':'好好看'","'appVersion':'2.5.22'","getAdvertiseById","FLOATING_WINDOW","VOD_START"],"pairs":[["'getAdvertiseById'(_0x2570b3){if(!_0x2570b3||0x0==_0x2570b3['length'])return;const _0x5e6891=this['appAdvertisements'];return _0x5e6891&&_0x5e6891['length']>0x0?_0x5e6891['find'](_0xbf6d4b=>_0xbf6d4b['id']==_0x2570b3):void 0x0;}","'getAdvertiseById'(_0x2570b3){return void 0x0;}",1],["_0x47306f=_0x148a51=>{const _0x4fe52d=(0x0,_0x6a0172['P'])(),_0x43f014=_0x4fe52d['appAdvertisements'];return!!(_0x43f014&&_0x43f014['length']>0x0&&_0x148a51&&_0x148a51['length']>0x0)&&_0x43f014['some'](_0x175bf7=>_0x175bf7['id']==_0x148a51);}","_0x47306f=_0x148a51=>{return false;}",1]],"pathPattern":"^/static/v[0-9]+/js/app\\.092bf2a0\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'appName':'好好看'","['u']=function","ChunkLoadError","webpackChunkmovie"],"pairs":[["}[_0x54e03e]+'.js';","}[_0x54e03e]+'.js?for_adm=happ-v3-2e507c952d13';",1]],"pathPattern":"^/static/v[0-9]+/js/app\\.092bf2a0\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'appName':'好好看'","['u']=function","ChunkLoadError","webpackChunkmovie"],"pairs":[["}[_0x43bd5f]+'.js';","}[_0x43bd5f]+'.js?for_adm=happ-v3-2e507c952d13';",1]],"pathPattern":"^/static/v[0-9]+/js/app\\-legacy\\.56b51db1\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["网盘下载","ad_last_shown_time","['units']['dhz']","['magnets']","setNetdisks","content-wrap","_0x264d19="],"pairs":[["_0x264d19=_0x122451=>{if(!_0x122451||!_0x122451['units']||(!_0x122451['units']['splash']||0x0==_0x122451['units']['splash']['length'])&&(!_0x122451['units']['video']||0x0==_0x122451['units']['video']['length'])&&(!_0x122451['units']['dhz']||0x0==_0x122451['units']['dhz']['length']))return;_0x2928f9(),_0x1c83df=0x3e8*_0x122451['units']['interval']||_0x1c83df;const _0x4a8c43=Date['now'](),_0x394cda=localStorage['getItem'](_0x361390);if(!_0x394cda)return void _0x5ba094(_0x4a8c43);const _0x70fe0e=JSON['parse'](_0x394cda),_0x314a69=_0x4a8c43-_0x70fe0e['timestamp'];'pending'===_0x70fe0e['status']||_0x314a69>=_0x1c83df?_0x5ba094(_0x4a8c43):(console['log']('广告冷却中，还剩\\x20'+Math['ceil']((_0x1c83df-_0x314a69)/0x3e8)+'\\x20秒'),_0x5bd1b['value']=!0x1,_0x2928f9());}","_0x264d19=_0x122451=>{_0x5bd1b['value']=!0x1,_0x4c7c5c['value']=0x0,_0x2928f9();}",1],["_0x4848c3=(_0x68629d,_0x697358)=>{if(!_0x697358||!_0x697358['type'])return void(_0x5bd1b['value']=!0x1);const _0x16cdc5=_0x697358['type']['split'](','),_0x51371b=(0x0,_0x114e5d['xD'])(_0x16cdc5);switch(_0x51371b){case'splash':_0x56adde(_0x68629d,_0x697358['splash']);break;case'video':_0x337fce(_0x68629d,_0x697358['video']);break;case'dhz':_0x3b7aed(_0x68629d,_0x697358['dhz']);break;default:_0x5bd1b['value']=!0x1;break;}}","_0x4848c3=(_0x68629d,_0x697358)=>{_0x5bd1b['value']=!0x1,_0x4c7c5c['value']=0x0,_0x2928f9();}",1]],"pathPattern":"^/static/v[0-9]+/js/8489\\.2643cfd8\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["网盘下载","ad_last_shown_time","['units']['dhz']","['magnets']","setNetdisks","content-wrap","_0x440eb7="],"pairs":[["_0x440eb7=function(_0x181c91){if(_0x181c91&&_0x181c91['units']&&(_0x181c91['units']['splash']&&0x0!=_0x181c91['units']['splash']['length']||_0x181c91['units']['video']&&0x0!=_0x181c91['units']['video']['length']||_0x181c91['units']['dhz']&&0x0!=_0x181c91['units']['dhz']['length'])){_0x36c191(),_0x13d6c7=0x3e8*_0x181c91['units']['interval']||_0x13d6c7;var _0x10df0b=Date['now'](),_0x57360b=localStorage['getItem'](_0x3dc2de);if(_0x57360b){var _0x490ff4=JSON['parse'](_0x57360b),_0x4c14b1=_0x10df0b-_0x490ff4['timestamp'];'pending'===_0x490ff4['status']||_0x4c14b1>=_0x13d6c7?_0x207b6d(_0x10df0b):(console['log']('广告冷却中，还剩\\x20'['concat'](Math['ceil']((_0x13d6c7-_0x4c14b1)/0x3e8),'\\x20秒')),_0x19e800['value']=!0x1,_0x36c191());}else _0x207b6d(_0x10df0b);}}","_0x440eb7=function(_0x181c91){_0x19e800['value']=!0x1,_0x1d08c5['value']=0x0,_0x36c191();}",1],["_0xcbe153=function(_0x48b370,_0x23dd97){if(_0x23dd97&&_0x23dd97['type']){var _0x4cf8ff=_0x23dd97['type']['split'](','),_0x2b947b=(0x0,_0x5cac8b['xD'])(_0x4cf8ff);switch(_0x2b947b){case'splash':_0x58c7a7(_0x48b370,_0x23dd97['splash']);break;case'video':_0x3d13be(_0x48b370,_0x23dd97['video']);break;case'dhz':_0x5b6563(_0x48b370,_0x23dd97['dhz']);break;default:_0x19e800['value']=!0x1;break;}}else _0x19e800['value']=!0x1;}","_0xcbe153=function(_0x48b370,_0x23dd97){_0x19e800['value']=!0x1,_0x1d08c5['value']=0x0,_0x36c191();}",1]],"pathPattern":"^/static/v[0-9]+/js/2131\\-legacy\\.7641a65b\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","helper":"download","requires":["网盘下载","ad_last_shown_time","['magnets']","setNetdisks","content-wrap","_0x522d69['value']"],"pairs":[["_0x522d69['value']=_0x269d98['data']","_0x522d69['value']=__forAdmDownloadData(_0x269d98['data'])",1],["(0x0,_0x276279['R1'])(_0x18e065)?","!0x1?",1],["_0x4c7c5c=(0x0,_0x276279['KR'])(0xa)","_0x4c7c5c=(0x0,_0x276279['KR'])(0x0)",1]],"pathPattern":"^/static/v[0-9]+/js/8489\\.2643cfd8\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","helper":"download","requires":["网盘下载","ad_last_shown_time","['magnets']","setNetdisks","content-wrap","_0x527f94['value']"],"pairs":[["_0x527f94['value']=_0x5b1894['data']","_0x527f94['value']=__forAdmDownloadData(_0x5b1894['data'])",1],["(0x0,_0x5cf62f['R1'])(_0x58d40e)?","!0x1?",1],["_0x1d08c5=(0x0,_0x5cf62f['KR'])(0xa)","_0x1d08c5=(0x0,_0x5cf62f['KR'])(0x0)",1]],"pathPattern":"^/static/v[0-9]+/js/2131\\-legacy\\.7641a65b\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","helper":"cards","requires":["webpackChunkmovie","'VodEntra'","['banners']","['blocks']"],"pairs":[["_0x2ded69['reco']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0x2ded69['reco']['banners'])['data']['length']>0x0",1],["_0x2ded69['reco']['blocks']['length']>0x0","__forAdmKKCleanV2(_0x2ded69['reco']['blocks'])['length']>0x0",1],["_0x683254['dataSource']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0x683254['dataSource']['banners'])['data']['length']>0x0",1],["_0x46d2c5['reco']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0x46d2c5['reco']['banners'])['data']['length']>0x0",1],["_0x46d2c5['reco']['blocks']['length']>0x0","__forAdmKKCleanV2(_0x46d2c5['reco']['blocks'])['length']>0x0",1]],"pathPattern":"^/static/v[0-9]+/js/9165\\-legacy\\.561e0aed\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","helper":"cards","requires":["webpackChunkmovie","'VodEntra'","['banners']","['blocks']"],"pairs":[["_0x5c8d7e['reco']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0x5c8d7e['reco']['banners'])['data']['length']>0x0",1],["_0x5c8d7e['reco']['blocks']['length']>0x0","__forAdmKKCleanV2(_0x5c8d7e['reco']['blocks'])['length']>0x0",1],["_0xa61a7['dataSource']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0xa61a7['dataSource']['banners'])['data']['length']>0x0",1],["_0x171d3['reco']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0x171d3['reco']['banners'])['data']['length']>0x0",1],["_0x171d3['reco']['blocks']['length']>0x0","__forAdmKKCleanV2(_0x171d3['reco']['blocks'])['length']>0x0",1]],"pathPattern":"^/static/v[0-9]+/js/9165\\.62613367\\.js(?:\\?.*)?$"},{"kind":"html","op":"setQueryParameter","requires":["好好看","static/v20522/js/app.092bf2a0.js","id=\"app\""],"selector":{"tag":"script","attr":"src","pattern":"^static/v[0-9]+/js/app(?:-legacy)?\\.[a-f0-9]{8}\\.js(?:\\?.*)?$"},"key":"for_adm","value":"happ-v3-2e507c952d13"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x4c8f1d=_0x10afc4['appAdvertisements']","_0x4c8f1d=[]",1]],"pathPattern":"^/static/v20523/js/1075\\-legacy\\.0d346f09\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x401d11['searchList'],","['pI'])(__forAdmKKCleanV2(_0x401d11['searchList']),",1],["['pI'])(_0x2b084d['items'],","['pI'])(__forAdmKKCleanV2(_0x2b084d['items']),",1]],"pathPattern":"^/static/v20523/js/1075\\-legacy\\.0d346f09\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x13da2b=_0x214071['appAdvertisements']","_0x13da2b=[]",1]],"pathPattern":"^/static/v20523/js/1075\\.43aee5b1\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x3c91be['searchList'],","['pI'])(__forAdmKKCleanV2(_0x3c91be['searchList']),",1],["['pI'])(_0x5d2fbc['items'],","['pI'])(__forAdmKKCleanV2(_0x5d2fbc['items']),",1]],"pathPattern":"^/static/v20523/js/1075\\.43aee5b1\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x40ca34=_0x510c1e['appAdvertisements']","_0x40ca34=[]",1]],"pathPattern":"^/static/v20523/js/1910\\-legacy\\.cdc9414e\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x5c3739=_0x58db6c['appAdvertisements']","_0x5c3739=[]",1]],"pathPattern":"^/static/v20523/js/1910\\.8ff78120\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x2d26f0['list'],","['pI'])(__forAdmKKCleanV2(_0x2d26f0['list']),",1]],"pathPattern":"^/static/v20523/js/1996\\-legacy\\.58d6e0f8\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x34aa7e['list'],","['pI'])(__forAdmKKCleanV2(_0x34aa7e['list']),",1]],"pathPattern":"^/static/v20523/js/1996\\.93acd7bd\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["['magnets']","['units']['dhz']","_0x3faf02=","ad_last_shown_time","content-wrap","setNetdisks","网盘下载"],"pairs":[["_0x3faf02=function(_0x2c6cd3){if(_0x2c6cd3&&_0x2c6cd3['units']&&(_0x2c6cd3['units']['splash']&&0x0!=_0x2c6cd3['units']['splash']['length']||_0x2c6cd3['units']['video']&&0x0!=_0x2c6cd3['units']['video']['length']||_0x2c6cd3['units']['dhz']&&0x0!=_0x2c6cd3['units']['dhz']['length'])){_0x2cff99(),_0x306e79=0x3e8*_0x2c6cd3['units']['interval']||_0x306e79;var _0x4c7f62=Date['now'](),_0x5a6ba9=localStorage['getItem'](_0x590b2f);if(_0x5a6ba9){var _0x306ba4=JSON['parse'](_0x5a6ba9),_0x360d82=_0x4c7f62-_0x306ba4['timestamp'];'pending'===_0x306ba4['status']||_0x360d82>=_0x306e79?_0x421b3b(_0x4c7f62):(console['log']('广告冷却中，还剩\\x20'['concat'](Math['ceil']((_0x306e79-_0x360d82)/0x3e8),'\\x20秒')),_0x36d417['value']=!0x1,_0x2cff99());}else _0x421b3b(_0x4c7f62);}}","_0x3faf02=function(_0x2c6cd3){_0x36d417['value']=!0x1,_0x1d08c5['value']=0x0,_0x2cff99();}",1],["_0x190916=function(_0x21e9e7,_0x1f6119){if(_0x1f6119&&_0x1f6119['type']){var _0x484a08=_0x1f6119['type']['split'](','),_0x34306b=(0x0,_0x56fe93['xD'])(_0x484a08);switch(_0x34306b){case'splash':_0xd1cf71(_0x21e9e7,_0x1f6119['splash']);break;case'video':_0x45432f(_0x21e9e7,_0x1f6119['video']);break;case'dhz':_0x656bcd(_0x21e9e7,_0x1f6119['dhz']);break;default:_0x36d417['value']=!0x1;break;}}else _0x36d417['value']=!0x1;}","_0x190916=function(_0x21e9e7,_0x1f6119){_0x36d417['value']=!0x1,_0x1d08c5['value']=0x0,_0x2cff99();}",1]],"pathPattern":"^/static/v20523/js/2131\\-legacy\\.03c166e0\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["['magnets']","_0x361804['value']","ad_last_shown_time","content-wrap","setNetdisks","网盘下载"],"pairs":[["_0x361804['value']=_0x5ce86b['data']","_0x361804['value']=__forAdmDownloadData(_0x5ce86b['data'])",1],["_0x693052=(0x0,_0x324721['KR'])(0xa)","_0x693052=(0x0,_0x324721['KR'])(0x0)",1],["(0x0,_0x324721['R1'])(_0x4974e1)?","!0x1?",1]],"pathPattern":"^/static/v20523/js/2131\\-legacy\\.03c166e0\\.js(?:\\?.*)?$","helper":"download"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x4fc510;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20523/js/2280\\-legacy\\.227c4c2a\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x1489cf;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20523/js/2280\\.93e921d0\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x36420c=_0x9bc9c7['appAdvertisements']","_0x36420c=[]",1]],"pathPattern":"^/static/v20523/js/2370\\-legacy\\.bbca26a3\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x435c84=_0x58b949['appAdvertisements']","_0x435c84=[]",1]],"pathPattern":"^/static/v20523/js/2434\\-legacy\\.3ef65349\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x206db2['list'],","['pI'])(__forAdmKKCleanV2(_0x206db2['list']),",1]],"pathPattern":"^/static/v20523/js/2434\\-legacy\\.3ef65349\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x1171e4=_0x49e175['appAdvertisements']","_0x1171e4=[]",1]],"pathPattern":"^/static/v20523/js/2434\\.0aea6c6d\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x46dc1e['list'],","['pI'])(__forAdmKKCleanV2(_0x46dc1e['list']),",1]],"pathPattern":"^/static/v20523/js/2434\\.0aea6c6d\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x1f3267=_0xf2088b['appAdvertisements']","_0x1f3267=[]",1]],"pathPattern":"^/static/v20523/js/2574\\-legacy\\.b99b3940\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x1b65a6=_0x577c4d['appAdvertisements']","_0x1b65a6=[]",1]],"pathPattern":"^/static/v20523/js/2574\\.8c483793\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x56bd65=_0x9b621['appAdvertisements']","_0x56bd65=[]",1]],"pathPattern":"^/static/v20523/js/3114\\-legacy\\.19b96612\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x28a5f1['list'],","['pI'])(__forAdmKKCleanV2(_0x28a5f1['list']),",1],["['pI'])(_0x5f1a59['data'],","['pI'])(__forAdmKKCleanV2(_0x5f1a59['data']),",1]],"pathPattern":"^/static/v20523/js/3114\\-legacy\\.19b96612\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x185582=_0x4ff3ca['appAdvertisements']","_0x185582=[]",1]],"pathPattern":"^/static/v20523/js/3114\\.4c61fdee\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x471644['list'],","['pI'])(__forAdmKKCleanV2(_0x471644['list']),",1],["['pI'])(_0x4aa672['data'],","['pI'])(__forAdmKKCleanV2(_0x4aa672['data']),",1]],"pathPattern":"^/static/v20523/js/3114\\.4c61fdee\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x311f86=_0x3bd4eb['appAdvertisements']","_0x311f86=[]",1],["_0x417a1d=_0x21e5cc['appAdvertisements']","_0x417a1d=[]",1]],"pathPattern":"^/static/v20523/js/3170\\-legacy\\.f914897c\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodEntra'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x21663d['selectedItem']['items'],","['pI'])(__forAdmKKCleanV2(_0x21663d['selectedItem']['items']),",1],["['pI'])(_0x1e4d10['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x1e4d10['dataSource']['data']),",1],["['pI'])(_0x5164f6['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x5164f6['dataSource']['data']),",1],["['pI'])(_0x5bb4d9['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x5bb4d9['dataSource']['data']),",1],["['pI'])(_0x54e7dc['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x54e7dc['dataSource']['data']),",1],["['pI'])(_0x40d7ac['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x40d7ac['dataSource']['data']),",1],["['pI'])(_0x181910['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x181910['dataSource']['data']),",1],["['pI'])(_0x21663d['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x21663d['dataSource']['data']),",1],["['pI'])(_0x17fe6b['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x17fe6b['dataSource']['data']),",1],["['pI'])(_0x20534f['banner']['items'],","['pI'])(__forAdmKKCleanV2(_0x20534f['banner']['items']),",1],["['pI'])(_0x37e979['dataSource'],","['pI'])(__forAdmKKCleanV2(_0x37e979['dataSource']),",1],["'data-source':_0x4cef24['data']}","'data-source':__forAdmKKCleanV2(_0x4cef24['data'])}",1],["['pI'])(_0x370640['blocks'],","['pI'])(__forAdmKKCleanV2(_0x370640['blocks']),",1],["'data-source':_0x4cef24}","'data-source':__forAdmKKCleanV2(_0x4cef24)}",9]],"pathPattern":"^/static/v20523/js/3170\\-legacy\\.f914897c\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x4fef2f=_0x116989['appAdvertisements']","_0x4fef2f=[]",1],["_0x5dd458=_0x1d11bb['appAdvertisements']","_0x5dd458=[]",1]],"pathPattern":"^/static/v20523/js/3170\\.9ff21f68\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodEntra'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x41c3e0['selectedItem']['items'],","['pI'])(__forAdmKKCleanV2(_0x41c3e0['selectedItem']['items']),",1],["['pI'])(_0x14aa95['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x14aa95['dataSource']['data']),",1],["['pI'])(_0x506adc['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x506adc['dataSource']['data']),",1],["['pI'])(_0x39d26b['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x39d26b['dataSource']['data']),",1],["['pI'])(_0x525e44['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x525e44['dataSource']['data']),",1],["['pI'])(_0x36d4c9['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x36d4c9['dataSource']['data']),",1],["['pI'])(_0x31fbe5['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x31fbe5['dataSource']['data']),",1],["['pI'])(_0x41c3e0['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x41c3e0['dataSource']['data']),",1],["['pI'])(_0x5c7a17['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x5c7a17['dataSource']['data']),",1],["['pI'])(_0x84348a['banner']['items'],","['pI'])(__forAdmKKCleanV2(_0x84348a['banner']['items']),",1],["['pI'])(_0x873c47['dataSource'],","['pI'])(__forAdmKKCleanV2(_0x873c47['dataSource']),",1],["'data-source':_0xf317ff['data']}","'data-source':__forAdmKKCleanV2(_0xf317ff['data'])}",1],["['pI'])(_0x1e5ef2['blocks'],","['pI'])(__forAdmKKCleanV2(_0x1e5ef2['blocks']),",1],["'data-source':_0xf317ff}","'data-source':__forAdmKKCleanV2(_0xf317ff)}",9]],"pathPattern":"^/static/v20523/js/3170\\.9ff21f68\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x34cfbb=_0x468f3e['appAdvertisements']","_0x34cfbb=[]",1]],"pathPattern":"^/static/v20523/js/3382\\-legacy\\.bc386e57\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["['ads']['find']","getAdvertiseById","player"],"pairs":[["_0x5291b2=(_0x246552,_0xbdefef)=>{if(!_0xbdefef)return;const _0x3fd36b=_0xbdefef['ads']['find'](_0x5644c6=>_0x5644c6['id']==_0x246552);if(_0x3fd36b){const _0x5aa276=_0x3eb93a['getAdvertiseById'](_0x3fd36b['id']);_0x5aa276&&(_0x3fd36b['items']=_0x5aa276['items']);}return _0x3fd36b&&_0x3fd36b['items']&&_0x3fd36b['items']['length']>0x0?_0x3fd36b:void 0x0;}","_0x5291b2=(_0x246552,_0xbdefef)=>{return void 0x0;}",1],["_0x2ca220=(_0x2b5a55,_0x2b82c9)=>{if(!_0x2b82c9)return;const _0x3cbdbf=_0x2b82c9['ads']['find'](_0x5c4f76=>_0x5c4f76['id']==_0x2b5a55);if(_0x3cbdbf){const _0x420d4a=_0x4139e0['getAdvertiseById'](_0x3cbdbf['id']);_0x420d4a&&(_0x3cbdbf['items']=_0x420d4a['items']);}return _0x3cbdbf&&_0x3cbdbf['items']&&_0x3cbdbf['items']['length']>0x0?_0x3cbdbf:void 0x0;}","_0x2ca220=(_0x2b5a55,_0x2b82c9)=>{return void 0x0;}",1]],"pathPattern":"^/static/v20523/js/3409\\.e2eefdbb\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["['ads']['find']","getAdvertiseById","player"],"pairs":[["_0x2f2a35=function(_0xa58be6,_0x3e7104){if(_0x3e7104){var _0x4c1115=_0x3e7104['ads']['find'](function(_0x13ed33){return _0x13ed33['id']==_0xa58be6;});if(_0x4c1115){var _0x4923ba=_0x1ea195['getAdvertiseById'](_0x4c1115['id']);_0x4923ba&&(_0x4c1115['items']=_0x4923ba['items']);}return _0x4c1115&&_0x4c1115['items']&&_0x4c1115['items']['length']>0x0?_0x4c1115:void 0x0;}}","_0x2f2a35=function(_0xa58be6,_0x3e7104){return void 0x0;}",1],["_0x23245a=function(_0x12c6a6,_0x1866c4){if(_0x1866c4){var _0x111818=_0x1866c4['ads']['find'](function(_0x52a1e4){return _0x52a1e4['id']==_0x12c6a6;});if(_0x111818){var _0x23e520=_0x3a930b['getAdvertiseById'](_0x111818['id']);_0x23e520&&(_0x111818['items']=_0x23e520['items']);}return _0x111818&&_0x111818['items']&&_0x111818['items']['length']>0x0?_0x111818:void 0x0;}}","_0x23245a=function(_0x12c6a6,_0x1866c4){return void 0x0;}",1]],"pathPattern":"^/static/v20523/js/3468\\-legacy\\.4b6f86df\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x1af339=_0x138ecb['appAdvertisements']","_0x1af339=[]",1]],"pathPattern":"^/static/v20523/js/3510\\.14160a1d\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x4bd44b;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20523/js/3602\\-legacy\\.9f5e3858\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'ShortsSwiperSlideADItem'","['pI']","webpackChunkmovie"],"pairs":[["'data-source':_0x4889e8['collections'],","'data-source':__forAdmKKCleanV2(_0x4889e8['collections']),",1],["['pI'])(_0x4889e8['list'],","['pI'])(__forAdmKKCleanV2(_0x4889e8['list']),",1]],"pathPattern":"^/static/v20523/js/3602\\-legacy\\.9f5e3858\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x4cb747;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20523/js/3602\\.e5bd193f\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'ShortsSwiperSlideADItem'","['pI']","webpackChunkmovie"],"pairs":[["'data-source':_0x44f680['collections'],","'data-source':__forAdmKKCleanV2(_0x44f680['collections']),",1],["['pI'])(_0x44f680['list'],","['pI'])(__forAdmKKCleanV2(_0x44f680['list']),",1]],"pathPattern":"^/static/v20523/js/3602\\.e5bd193f\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x4bd718;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20523/js/3819\\-legacy\\.40332bed\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x2751ec;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20523/js/3819\\.7cd224dd\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x52b827=_0x3a588a['appAdvertisements']","_0x52b827=[]",1]],"pathPattern":"^/static/v20523/js/4125\\-legacy\\.9d9bd5f2\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x3c03df=_0x152a34['appAdvertisements']","_0x3c03df=[]",1]],"pathPattern":"^/static/v20523/js/4125\\.51b470dc\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x26c356['list'],","['pI'])(__forAdmKKCleanV2(_0x26c356['list']),",1],["['pI'])(_0x1265c1['list'],","['pI'])(__forAdmKKCleanV2(_0x1265c1['list']),",1],["['pI'])(_0x5f0b2a['list'],","['pI'])(__forAdmKKCleanV2(_0x5f0b2a['list']),",1],["['pI'])(_0xadbc19['list'],","['pI'])(__forAdmKKCleanV2(_0xadbc19['list']),",1],["'data-source':_0x1528b4,","'data-source':__forAdmKKCleanV2(_0x1528b4),",1],["'dataSource':_0x297a9b}","'dataSource':__forAdmKKCleanV2(_0x297a9b)}",1]],"pathPattern":"^/static/v20523/js/4229\\-legacy\\.caf6e94e\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x5009c0['list'],","['pI'])(__forAdmKKCleanV2(_0x5009c0['list']),",1],["['pI'])(_0xa143dc['list'],","['pI'])(__forAdmKKCleanV2(_0xa143dc['list']),",1],["['pI'])(_0x105195['list'],","['pI'])(__forAdmKKCleanV2(_0x105195['list']),",1],["['pI'])(_0x724795['list'],","['pI'])(__forAdmKKCleanV2(_0x724795['list']),",1],["'data-source':_0x3f4550,","'data-source':__forAdmKKCleanV2(_0x3f4550),",1],["'dataSource':_0x547308}","'dataSource':__forAdmKKCleanV2(_0x547308)}",1]],"pathPattern":"^/static/v20523/js/4229\\.f2ddedb7\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x30712c['list'],","['pI'])(__forAdmKKCleanV2(_0x30712c['list']),",1],["['pI'])(_0x4d0c74['list'],","['pI'])(__forAdmKKCleanV2(_0x4d0c74['list']),",1],["['pI'])(_0x52b24f['list'],","['pI'])(__forAdmKKCleanV2(_0x52b24f['list']),",1],["'data-source':_0x532b2d,","'data-source':__forAdmKKCleanV2(_0x532b2d),",1]],"pathPattern":"^/static/v20523/js/4493\\-legacy\\.1c8eedf4\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x4e8e03['list'],","['pI'])(__forAdmKKCleanV2(_0x4e8e03['list']),",1],["['pI'])(_0x47d57a['list'],","['pI'])(__forAdmKKCleanV2(_0x47d57a['list']),",1],["['pI'])(_0x3ed481['list'],","['pI'])(__forAdmKKCleanV2(_0x3ed481['list']),",1],["'data-source':_0x1631b0,","'data-source':__forAdmKKCleanV2(_0x1631b0),",1]],"pathPattern":"^/static/v20523/js/4493\\.e38d042a\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["['ads']['find']","getAdvertiseById","player"],"pairs":[["_0x1e86b0=function(){if(_0x2b5069['detail']&&_0x2b5069['detail']['ads']){var _0x5128c9=_0x2b5069['detail']['ads']['find'](function(_0x2f20d9){return _0x2f20d9['id']==_0x1877e9['BA']['VOD_START'];});if(_0x5128c9){var _0x367ab2=_0x134e0a['getAdvertiseById'](_0x5128c9['id']);_0x367ab2&&(_0x5128c9['items']=_0x367ab2['items']);}return _0x5128c9&&_0x5128c9['items']&&_0x5128c9['items']['length']>0x0?_0x5128c9:void 0x0;}}","_0x1e86b0=function(){return void 0x0;}",1],["_0x129450=function(){if(_0x2b5069['detail']&&_0x2b5069['detail']['ads']){var _0x2e23f4=_0x2b5069['detail']['ads']['find'](function(_0x266a75){return _0x266a75['id']==_0x1877e9['BA']['VOD_PAUSE'];});if(_0x2e23f4){var _0x395411=_0x134e0a['getAdvertiseById'](_0x2e23f4['id']);_0x395411&&(_0x2e23f4['items']=_0x395411['items']);}return _0x2e23f4&&_0x2e23f4['items']&&_0x2e23f4['items']['length']>0x0?_0x2e23f4:void 0x0;}}","_0x129450=function(){return void 0x0;}",1]],"pathPattern":"^/static/v20523/js/493\\-legacy\\.7ca686a1\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["['ads']['find']","getAdvertiseById","player"],"pairs":[["_0x3ba1ac=()=>{if(!_0x1ffae3['detail']||!_0x1ffae3['detail']['ads'])return;const _0x4511d4=_0x1ffae3['detail']['ads']['find'](_0x5a4119=>_0x5a4119['id']==_0x16c3db['BA']['VOD_START']);if(_0x4511d4){const _0x3a07b0=_0x2c34c2['getAdvertiseById'](_0x4511d4['id']);_0x3a07b0&&(_0x4511d4['items']=_0x3a07b0['items']);}return _0x4511d4&&_0x4511d4['items']&&_0x4511d4['items']['length']>0x0?_0x4511d4:void 0x0;}","_0x3ba1ac=()=>{return void 0x0;}",1],["_0x7a8567=()=>{if(!_0x1ffae3['detail']||!_0x1ffae3['detail']['ads'])return;const _0x54606e=_0x1ffae3['detail']['ads']['find'](_0x369b3b=>_0x369b3b['id']==_0x16c3db['BA']['VOD_PAUSE']);if(_0x54606e){const _0x1dd869=_0x2c34c2['getAdvertiseById'](_0x54606e['id']);_0x1dd869&&(_0x54606e['items']=_0x1dd869['items']);}return _0x54606e&&_0x54606e['items']&&_0x54606e['items']['length']>0x0?_0x54606e:void 0x0;}","_0x7a8567=()=>{return void 0x0;}",1]],"pathPattern":"^/static/v20523/js/493\\.e7a963e1\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x5859a0;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20523/js/5230\\-legacy\\.ffa5722a\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x25d983;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20523/js/5230\\.f17bb923\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x4348ab;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20523/js/5688\\.83881500\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x394a4f;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20523/js/5805\\-legacy\\.8f4c05aa\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x3d7c3d['list'],","['pI'])(__forAdmKKCleanV2(_0x3d7c3d['list']),",1]],"pathPattern":"^/static/v20523/js/5810\\-legacy\\.eb6526c1\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x1d106b['list'],","['pI'])(__forAdmKKCleanV2(_0x1d106b['list']),",1]],"pathPattern":"^/static/v20523/js/5810\\.05cdef49\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x367077;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20523/js/6583\\.8f570747\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["POSTING_TYPE","arrangedItems","getItemStyle","webpackChunkmovie"],"pairs":[["for(const _0x48d0e1 of _0x3d8865['items'])","for(const _0x48d0e1 of __forAdmKKCleanV2(_0x3d8865['items']))",1]],"pathPattern":"^/static/v20523/js/6602\\.bc7160b9\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x167157=_0x3fed5a['appAdvertisements']","_0x167157=[]",1]],"pathPattern":"^/static/v20523/js/6735\\-legacy\\.0dd9af5d\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x1be446['dataSource']['trailer']['data'],","['pI'])(__forAdmKKCleanV2(_0x1be446['dataSource']['trailer']['data']),",1],["['pI'])(_0x1be446['dataSource']['hd']['data'],","['pI'])(__forAdmKKCleanV2(_0x1be446['dataSource']['hd']['data']),",1],["'dataSource':_0x11966e,","'dataSource':__forAdmKKCleanV2(_0x11966e),",1]],"pathPattern":"^/static/v20523/js/6735\\-legacy\\.0dd9af5d\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x1185ed=_0x4b5f30['appAdvertisements']","_0x1185ed=[]",1]],"pathPattern":"^/static/v20523/js/6735\\.66e7cff6\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x160b65['dataSource']['trailer']['data'],","['pI'])(__forAdmKKCleanV2(_0x160b65['dataSource']['trailer']['data']),",1],["['pI'])(_0x160b65['dataSource']['hd']['data'],","['pI'])(__forAdmKKCleanV2(_0x160b65['dataSource']['hd']['data']),",1],["'dataSource':_0x17dacb,","'dataSource':__forAdmKKCleanV2(_0x17dacb),",1]],"pathPattern":"^/static/v20523/js/6735\\.66e7cff6\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x3a2af3;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20523/js/6958\\-legacy\\.eaf3c473\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x3346b3['list'],","['pI'])(__forAdmKKCleanV2(_0x3346b3['list']),",1]],"pathPattern":"^/static/v20523/js/7135\\-legacy\\.89c70857\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x41662f['list'],","['pI'])(__forAdmKKCleanV2(_0x41662f['list']),",1]],"pathPattern":"^/static/v20523/js/7135\\.0eec1373\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x2d1657=_0x212888['appAdvertisements']","_0x2d1657=[]",1]],"pathPattern":"^/static/v20523/js/7472\\-legacy\\.9a05c68d\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x2c9de8['list'],","['pI'])(__forAdmKKCleanV2(_0x2c9de8['list']),",1],["['pI'])(_0x55c0fa['data'],","['pI'])(__forAdmKKCleanV2(_0x55c0fa['data']),",1]],"pathPattern":"^/static/v20523/js/7472\\-legacy\\.9a05c68d\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0xa9a3f=_0x2df786['appAdvertisements']","_0xa9a3f=[]",1]],"pathPattern":"^/static/v20523/js/7472\\.cc805f5f\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x9d1f02['list'],","['pI'])(__forAdmKKCleanV2(_0x9d1f02['list']),",1],["['pI'])(_0x39dd3b['data'],","['pI'])(__forAdmKKCleanV2(_0x39dd3b['data']),",1]],"pathPattern":"^/static/v20523/js/7472\\.cc805f5f\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x1a1b79['list'],","['pI'])(__forAdmKKCleanV2(_0x1a1b79['list']),",1],["['pI'])(_0x245cfe['data'],","['pI'])(__forAdmKKCleanV2(_0x245cfe['data']),",1]],"pathPattern":"^/static/v20523/js/7481\\-legacy\\.49cb9464\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x4c8b60['list'],","['pI'])(__forAdmKKCleanV2(_0x4c8b60['list']),",1],["['pI'])(_0x181f52['data'],","['pI'])(__forAdmKKCleanV2(_0x181f52['data']),",1]],"pathPattern":"^/static/v20523/js/7481\\.367ee072\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x88475e=_0x2967d1['appAdvertisements']","_0x88475e=[]",1]],"pathPattern":"^/static/v20523/js/766\\-legacy\\.03895ea2\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x27ea9e=_0x2dbc2a['appAdvertisements']","_0x27ea9e=[]",1]],"pathPattern":"^/static/v20523/js/766\\.042e31e8\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x4a55b1['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x4a55b1['dataSource']['data']),",1]],"pathPattern":"^/static/v20523/js/816\\-legacy\\.6ca99347\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x1e907e['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x1e907e['dataSource']['data']),",1]],"pathPattern":"^/static/v20523/js/816\\.f693229f\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x3d9f98['recoArticles'],","['pI'])(__forAdmKKCleanV2(_0x3d9f98['recoArticles']),",1]],"pathPattern":"^/static/v20523/js/8198\\-legacy\\.744e89f4\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x5e71e2['recoArticles'],","['pI'])(__forAdmKKCleanV2(_0x5e71e2['recoArticles']),",1]],"pathPattern":"^/static/v20523/js/8198\\.f2fba415\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x2bd541=_0xcd9d['appAdvertisements']","_0x2bd541=[]",1]],"pathPattern":"^/static/v20523/js/8448\\-legacy\\.12612eb9\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["['magnets']","['units']['dhz']","_0x4612ce=","ad_last_shown_time","content-wrap","setNetdisks","网盘下载"],"pairs":[["_0x4612ce=_0xc77de1=>{if(!_0xc77de1||!_0xc77de1['units']||(!_0xc77de1['units']['splash']||0x0==_0xc77de1['units']['splash']['length'])&&(!_0xc77de1['units']['video']||0x0==_0xc77de1['units']['video']['length'])&&(!_0xc77de1['units']['dhz']||0x0==_0xc77de1['units']['dhz']['length']))return;_0x153d84(),_0x465703=0x3e8*_0xc77de1['units']['interval']||_0x465703;const _0x10531e=Date['now'](),_0x1a2f02=localStorage['getItem'](_0x2ffa99);if(!_0x1a2f02)return void _0x3bd2c9(_0x10531e);const _0xd40320=JSON['parse'](_0x1a2f02),_0x11e552=_0x10531e-_0xd40320['timestamp'];'pending'===_0xd40320['status']||_0x11e552>=_0x465703?_0x3bd2c9(_0x10531e):(console['log']('广告冷却中，还剩\\x20'+Math['ceil']((_0x465703-_0x11e552)/0x3e8)+'\\x20秒'),_0x1f9416['value']=!0x1,_0x153d84());}","_0x4612ce=_0xc77de1=>{_0x1f9416['value']=!0x1,_0x4c7c5c['value']=0x0,_0x153d84();}",1],["_0x36deb7=(_0x1301be,_0xccdbfa)=>{if(!_0xccdbfa||!_0xccdbfa['type'])return void(_0x1f9416['value']=!0x1);const _0x1fee9e=_0xccdbfa['type']['split'](','),_0x4dc28c=(0x0,_0x1ffa0e['xD'])(_0x1fee9e);switch(_0x4dc28c){case'splash':_0xf0c0a2(_0x1301be,_0xccdbfa['splash']);break;case'video':_0x1413f9(_0x1301be,_0xccdbfa['video']);break;case'dhz':_0x1ee54c(_0x1301be,_0xccdbfa['dhz']);break;default:_0x1f9416['value']=!0x1;break;}}","_0x36deb7=(_0x1301be,_0xccdbfa)=>{_0x1f9416['value']=!0x1,_0x4c7c5c['value']=0x0,_0x153d84();}",1]],"pathPattern":"^/static/v20523/js/8489\\.2a039cc2\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["['magnets']","_0x5c2ebc['value']","ad_last_shown_time","content-wrap","setNetdisks","网盘下载"],"pairs":[["_0x5c2ebc['value']=_0x36f49f['data']","_0x5c2ebc['value']=__forAdmDownloadData(_0x36f49f['data'])",1],["_0xa83ef1=(0x0,_0x12639b['KR'])(0xa)","_0xa83ef1=(0x0,_0x12639b['KR'])(0x0)",1],["(0x0,_0x12639b['R1'])(_0x2d2dfc)?","!0x1?",1]],"pathPattern":"^/static/v20523/js/8489\\.2a039cc2\\.js(?:\\?.*)?$","helper":"download"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x3ba9d5['recoArticles'],","['pI'])(__forAdmKKCleanV2(_0x3ba9d5['recoArticles']),",1]],"pathPattern":"^/static/v20523/js/8710\\-legacy\\.337669b4\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x440f66['recoArticles'],","['pI'])(__forAdmKKCleanV2(_0x440f66['recoArticles']),",1]],"pathPattern":"^/static/v20523/js/8710\\.325fb8bb\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x470f68;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20523/js/8806\\-legacy\\.0f99a90d\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["/app/announcements","/v2/config/units.capi","0x3e71:function","getCacheUrl"],"pairs":[["'so':function(){return _0x2c5612;}","'so':function(){return function(){return Promise.resolve({data:[]});};}",1]],"pathPattern":"^/static/v20523/js/8806\\.ec678b84\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x1479a2['list'],","['pI'])(__forAdmKKCleanV2(_0x1479a2['list']),",1]],"pathPattern":"^/static/v20523/js/8864\\-legacy\\.70e0760d\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x335d8a['list'],","['pI'])(__forAdmKKCleanV2(_0x335d8a['list']),",1]],"pathPattern":"^/static/v20523/js/8864\\.835f02f8\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x4ecc9e=_0x2dbf4c['appAdvertisements']","_0x4ecc9e=[]",1]],"pathPattern":"^/static/v20523/js/8992\\.27c6114b\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodEntra'","['banners']","['blocks']","['pI']","webpackChunkmovie"],"pairs":[["_0x1747a5['dataSource']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0x1747a5['dataSource']['banners'])['data']['length']>0x0",1],["_0x5afbe8['reco']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0x5afbe8['reco']['banners'])['data']['length']>0x0",1],["_0x168b4d['reco']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0x168b4d['reco']['banners'])['data']['length']>0x0",1],["'dataSource':_0x1747a5['dataSource']['banners']}","'dataSource':__forAdmKKCleanV2(_0x1747a5['dataSource']['banners'])}",1],["['pI'])(_0x1747a5['dataSource']['blocks'],","['pI'])(__forAdmKKCleanV2(_0x1747a5['dataSource']['blocks']),",1],["'dataSource':_0x5afbe8['reco']['banners']}","'dataSource':__forAdmKKCleanV2(_0x5afbe8['reco']['banners'])}",1],["'dataSource':_0x168b4d['reco']['banners']}","'dataSource':__forAdmKKCleanV2(_0x168b4d['reco']['banners'])}",1],["_0x5afbe8['reco']['blocks']['length']>0x0","__forAdmKKCleanV2(_0x5afbe8['reco']['blocks'])['length']>0x0",1],["_0x168b4d['reco']['blocks']['length']>0x0","__forAdmKKCleanV2(_0x168b4d['reco']['blocks'])['length']>0x0",1],["['pI'])(_0x9cb2d8['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x9cb2d8['dataSource']['data']),",1],["'data-source':_0x168b4d['vodHistories']}","'data-source':__forAdmKKCleanV2(_0x168b4d['vodHistories'])}",1],["['pI'])(_0x3a9b41['dataSource'],","['pI'])(__forAdmKKCleanV2(_0x3a9b41['dataSource']),",1],["'data-source':_0x3cb184['data']}","'data-source':__forAdmKKCleanV2(_0x3cb184['data'])}",1],["'dataSource':_0x3cb184}","'dataSource':__forAdmKKCleanV2(_0x3cb184)}",1],["'dataSource':_0x2b1cca,","'dataSource':__forAdmKKCleanV2(_0x2b1cca),",1]],"pathPattern":"^/static/v20523/js/9165\\-legacy\\.561e0aed\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodEntra'","['banners']","['blocks']","['pI']","webpackChunkmovie"],"pairs":[["_0x5333be['dataSource']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0x5333be['dataSource']['banners'])['data']['length']>0x0",1],["_0x307655['reco']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0x307655['reco']['banners'])['data']['length']>0x0",1],["_0x137cd2['reco']['banners']['data']['length']>0x0","__forAdmKKCleanV2(_0x137cd2['reco']['banners'])['data']['length']>0x0",1],["'dataSource':_0x5333be['dataSource']['banners']}","'dataSource':__forAdmKKCleanV2(_0x5333be['dataSource']['banners'])}",1],["'dataSource':_0x307655['reco']['banners']}","'dataSource':__forAdmKKCleanV2(_0x307655['reco']['banners'])}",1],["['pI'])(_0x5333be['dataSource']['blocks'],","['pI'])(__forAdmKKCleanV2(_0x5333be['dataSource']['blocks']),",1],["'dataSource':_0x137cd2['reco']['banners']}","'dataSource':__forAdmKKCleanV2(_0x137cd2['reco']['banners'])}",1],["_0x307655['reco']['blocks']['length']>0x0","__forAdmKKCleanV2(_0x307655['reco']['blocks'])['length']>0x0",1],["_0x137cd2['reco']['blocks']['length']>0x0","__forAdmKKCleanV2(_0x137cd2['reco']['blocks'])['length']>0x0",1],["['pI'])(_0x480722['dataSource']['data'],","['pI'])(__forAdmKKCleanV2(_0x480722['dataSource']['data']),",1],["'data-source':_0x137cd2['vodHistories']}","'data-source':__forAdmKKCleanV2(_0x137cd2['vodHistories'])}",1],["['pI'])(_0x361514['dataSource'],","['pI'])(__forAdmKKCleanV2(_0x361514['dataSource']),",1],["'data-source':_0x15ae8b['data']}","'data-source':__forAdmKKCleanV2(_0x15ae8b['data'])}",1],["'dataSource':_0x15ae8b}","'dataSource':__forAdmKKCleanV2(_0x15ae8b)}",1],["'dataSource':_0x40bf58,","'dataSource':__forAdmKKCleanV2(_0x40bf58),",1]],"pathPattern":"^/static/v20523/js/9165\\.62613367\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["POSTING_TYPE","arrangedItems","getItemStyle","webpackChunkmovie"],"pairs":[[")(_0x3ff53d['items'])",")(__forAdmKKCleanV2(_0x3ff53d['items']))",1]],"pathPattern":"^/static/v20523/js/9516\\-legacy\\.b5659824\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'banner'","FSImage","appAdvertisements","click_advert_"],"pairs":[["_0x7fd56=_0x252674['appAdvertisements']","_0x7fd56=[]",1]],"pathPattern":"^/static/v20523/js/9700\\.a18aed2a\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x2dc48e['list'],","['pI'])(__forAdmKKCleanV2(_0x2dc48e['list']),",2]],"pathPattern":"^/static/v20523/js/9955\\-legacy\\.7f991c26\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'VodVerticalItem'","['pI']","webpackChunkmovie"],"pairs":[["['pI'])(_0x34e06c['list'],","['pI'])(__forAdmKKCleanV2(_0x34e06c['list']),",2]],"pathPattern":"^/static/v20523/js/9955\\.4dbafd1e\\.js(?:\\?.*)?$","helper":"cards"},{"kind":"js","op":"replaceGroup","requires":["'appName':'好好看'","'appVersion':'2.5.23'","ChunkLoadError","FLOATING_WINDOW","VOD_START","['u']=function","getAdvertiseById","webpackChunkmovie"],"pairs":[["_0x35ae5d=function(_0x865682){var _0x13f4b3=(0x0,_0x5c311f['P'])(),_0x50c0f2=_0x13f4b3['appAdvertisements'];return!!(_0x50c0f2&&_0x50c0f2['length']>0x0&&_0x865682&&_0x865682['length']>0x0)&&_0x50c0f2['some'](function(_0x28975c){return _0x28975c['id']==_0x865682;});}","_0x35ae5d=function(_0x865682){return false;}",1],["'getAdvertiseById':function(_0x3390d7){if(_0x3390d7&&0x0!=_0x3390d7['length']){var _0x176afd=this['appAdvertisements'];return _0x176afd&&_0x176afd['length']>0x0?_0x176afd['find'](function(_0x3e09e1){return _0x3e09e1['id']==_0x3390d7;}):void 0x0;}}","'getAdvertiseById':function(_0x3390d7){return void 0x0;}",1],["}[_0x583c2f]+'.js';","}[_0x583c2f]+'.js?for_adm=happ-v3-2e507c952d13';",1]],"pathPattern":"^/static/v20523/js/app\\-legacy\\.46d4a8bf\\.js(?:\\?.*)?$"},{"kind":"js","op":"replaceGroup","requires":["'appName':'好好看'","'appVersion':'2.5.23'","ChunkLoadError","FLOATING_WINDOW","VOD_START","['u']=function","getAdvertiseById","webpackChunkmovie"],"pairs":[["_0x28f4e3=_0x3c99cd=>{const _0x4d0241=(0x0,_0x29d340['P'])(),_0x2583c2=_0x4d0241['appAdvertisements'];return!!(_0x2583c2&&_0x2583c2['length']>0x0&&_0x3c99cd&&_0x3c99cd['length']>0x0)&&_0x2583c2['some'](_0x1ee9ab=>_0x1ee9ab['id']==_0x3c99cd);}","_0x28f4e3=_0x3c99cd=>{return false;}",1],["'getAdvertiseById'(_0x47bae8){if(!_0x47bae8||0x0==_0x47bae8['length'])return;const _0x2ffc33=this['appAdvertisements'];return _0x2ffc33&&_0x2ffc33['length']>0x0?_0x2ffc33['find'](_0x2a328f=>_0x2a328f['id']==_0x47bae8):void 0x0;}","'getAdvertiseById'(_0x47bae8){return void 0x0;}",1],["}[_0xda2ec0]+'.js';","}[_0xda2ec0]+'.js?for_adm=happ-v3-2e507c952d13';",1]],"pathPattern":"^/static/v20523/js/app\\.0574a89b\\.js(?:\\?.*)?$"},{"kind":"html","op":"setQueryParameter","requires":["好好看","static/v20523/js/app.0574a89b.js","id=\"app\""],"selector":{"tag":"script","attr":"src","pattern":"^static/v[0-9]+/js/app(?:-legacy)?\\.[a-f0-9]{8}\\.js(?:\\?.*)?$"},"key":"for_adm","value":"happ-v3-2e507c952d13"},{"kind":"html","op":"setQueryParameter","requires":["好好看","id=\"app\"","static/v"],"selector":{"tag":"script","attr":"src","pattern":"^static/v[0-9]+/js/app(?:-legacy)?\\.[a-f0-9]{8}\\.js(?:\\?.*)?$"},"key":"for_adm","value":"happ-v3-2e507c952d13"}],"jsHelpers":{"cards":{"marker":"function __forAdmKKCleanV2(","source":"var __forAdmMediaAllowedHosts=[\"a\\\\.happ3\\\\.com\",\"(?:www\\\\.)?hhkan[0-9]+\\\\.com\"];\nfunction __forAdmKKCleanV2(value,depth){\n depth=depth||0;if(depth>8||!value||typeof value!=='object')return value;\n function ad(item){\n  if(!item||typeof item!=='object')return false;\n  if(item.post&&typeof item.post==='object')item=item.post;\n  if(item.text==='精彩应用'&&typeof item.url==='string'&&item.url)return true;\n  if(['ad','ad_mp4','ad_h264'].indexOf(item.type)>=0||['ad_home','ad_home2','ad_topic','ad_netflix','ad_netflix_topic'].indexOf(item._vod)>=0)return true;\n\n  if(!('title'in item||'name'in item||'coverPath'in item||'imagePath'in item||'image'in item||'text'in item||'summary'in item))return false;\n  var link=item.url;if(typeof link!=='string')return false;\n  if(/^(?:web|browser)\\?/.test(link)){try{var params=new URLSearchParams(link.slice(link.indexOf('?')+1));link=params.get('url')||params.get('urls')||'';for(var round=0;round<2&&/%[0-9a-f]{2}/i.test(link);round++){try{var decoded=decodeURIComponent(link);if(decoded===link)break;link=decoded}catch(ignore){break}}}catch(e){return false}}\n  if(!/^https?:\\/\\//i.test(link))return false;\n  if(['video','mp4','h264'].indexOf(item.type)>=0&&/\\.(?:mp4|m3u8|mpd|m4v|webm)(?:[?#]|$)/i.test(link))return false;\n  try{var urls=link.split('|');return urls.every(function(entry){var parsed=new URL(entry);return parsed.origin!==location.origin&&!__forAdmMediaAllowedHosts.some(function(pattern){return new RegExp('^'+pattern+'$','i').test(parsed.hostname)});});}catch(e){return false}\n }\n if(Array.isArray(value)){var changed=false,out=[];value.forEach(function(item){if(ad(item)){changed=true;return}var next=__forAdmKKCleanV2(item,depth+1);if(next!==item)changed=true;if(next!==item&&next&&/^section[0-9]+$/.test(next._vod||'')&&Array.isArray(item.data)&&item.data.length>0&&Array.isArray(next.data)&&next.data.length===0){changed=true;return}out.push(next)});return changed?out:value;}\n var copy=value;['data','blocks','items','list','reco','banners','hd','trailer','vods'].forEach(function(key){var child=value[key];if(!child||typeof child!=='object')return;var next=__forAdmKKCleanV2(child,depth+1);if(next!==child){if(copy===value){copy={};Object.keys(value).forEach(function(k){if(k!=='__proto__'&&k!=='constructor'&&k!=='prototype')copy[k]=value[k]});}copy[key]=next;}});return copy;\n}"},"download":{"marker":"function __forAdmDownloadData(","source":"function __forAdmDownloadData(raw){if(!raw||typeof raw!=='object'||Array.isArray(raw))return raw;var out={},units={},k;for(k in raw)if(Object.prototype.hasOwnProperty.call(raw,k))out[k]=raw[k];if(raw.units&&typeof raw.units==='object'&&!Array.isArray(raw.units))for(k in raw.units)if(Object.prototype.hasOwnProperty.call(raw.units,k))units[k]=raw.units[k];units.splash=[];units.video=[];units.dhz=[];units.countdown=0;units.type='';out.units=units;return out;}"}},"structuralRules":{"profile":"shared-media-v1","probes":["appAdvertisements","getAdvertiseById","VodVerticalItem","ShortsSwiperSlideADItem","VodEntra","arrangedItems","ChunkLoadError"],"rules":[{"p":[-1,"=:\"=\"",-2,"[:undefined","string:\"appAdvertisements\"","]:undefined"],"r":["",-1,"=[]"],"g":[[{"v":"appAdvertisements"},{"v":"click_advert_"},{"v":"FSImage"},{"t":["string:\"banner\""]}]]},{"p":[-1,"=:\"=\"","function:\"function\"","(:undefined",-2,",:undefined",-3,"):undefined","{:undefined","if:\"if\"","(:undefined",-3,"):undefined","{:undefined","var:\"var\"",-4,"=:\"=\"",-3,"[:undefined","string:\"ads\"","]:undefined","[:undefined","string:\"find\"","]:undefined","(:undefined","function:\"function\"","(:undefined",-5,"):undefined","{:undefined","return:\"return\"",-5,"[:undefined","string:\"id\"","]:undefined","==/!=/===/!==:\"==\"",-2,";:undefined","}:undefined","):undefined",";:undefined","if:\"if\"","(:undefined",-4,"):undefined","{:undefined","var:\"var\"",-6,"=:\"=\"",-7,"[:undefined","string:\"getAdvertiseById\"","]:undefined","(:undefined",-4,"[:undefined","string:\"id\"","]:undefined","):undefined",";:undefined",-6,"&&:\"&&\"","(:undefined",-4,"[:undefined","string:\"items\"","]:undefined","=:\"=\"",-6,"[:undefined","string:\"items\"","]:undefined","):undefined",";:undefined","}:undefined","return:\"return\"",-4,"&&:\"&&\"",-4,"[:undefined","string:\"items\"","]:undefined","&&:\"&&\"",-4,"[:undefined","string:\"items\"","]:undefined","[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0","?:\"?\"",-4,"::undefined","void:\"void\"","num:0",";:undefined","}:undefined","}:undefined"],"r":["",-1,"=function(",-2,",",-3,"){return void 0x0;}"],"g":[[{"v":"getAdvertiseById"},{"t":["[:undefined","string:\"ads\"","]:undefined","[:undefined","string:\"find\"","]:undefined"]},{"v":"player"}]]},{"p":[-1,"=:\"=\"","(:undefined",-2,",:undefined",-3,"):undefined","=>:undefined","{:undefined","if:\"if\"","(:undefined","!/~:\"!\"",-3,"):undefined","return:\"return\"",";:undefined","const:\"const\"",-4,"=:\"=\"",-3,"[:undefined","string:\"ads\"","]:undefined","[:undefined","string:\"find\"","]:undefined","(:undefined",-5,"=>:undefined",-5,"[:undefined","string:\"id\"","]:undefined","==/!=/===/!==:\"==\"",-2,"):undefined",";:undefined","if:\"if\"","(:undefined",-4,"):undefined","{:undefined","const:\"const\"",-6,"=:\"=\"",-7,"[:undefined","string:\"getAdvertiseById\"","]:undefined","(:undefined",-4,"[:undefined","string:\"id\"","]:undefined","):undefined",";:undefined",-6,"&&:\"&&\"","(:undefined",-4,"[:undefined","string:\"items\"","]:undefined","=:\"=\"",-6,"[:undefined","string:\"items\"","]:undefined","):undefined",";:undefined","}:undefined","return:\"return\"",-4,"&&:\"&&\"",-4,"[:undefined","string:\"items\"","]:undefined","&&:\"&&\"",-4,"[:undefined","string:\"items\"","]:undefined","[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0","?:\"?\"",-4,"::undefined","void:\"void\"","num:0",";:undefined","}:undefined"],"r":["",-1,"=(",-2,",",-3,")=>{return void 0x0;}"],"g":[[{"v":"getAdvertiseById"},{"t":["[:undefined","string:\"ads\"","]:undefined","[:undefined","string:\"find\"","]:undefined"]},{"v":"player"}]]},{"p":[-1,"=:\"=\"","function:\"function\"","(:undefined","):undefined","{:undefined","if:\"if\"","(:undefined",-2,"[:undefined","string:\"detail\"","]:undefined","&&:\"&&\"",-2,"[:undefined","string:\"detail\"","]:undefined","[:undefined","string:\"ads\"","]:undefined","):undefined","{:undefined","var:\"var\"",-3,"=:\"=\"",-2,"[:undefined","string:\"detail\"","]:undefined","[:undefined","string:\"ads\"","]:undefined","[:undefined","string:\"find\"","]:undefined","(:undefined","function:\"function\"","(:undefined",-4,"):undefined","{:undefined","return:\"return\"",-4,"[:undefined","string:\"id\"","]:undefined","==/!=/===/!==:\"==\"",-5,"[:undefined","string:\"BA\"","]:undefined","[:undefined","string:\"VOD_START\"","]:undefined",";:undefined","}:undefined","):undefined",";:undefined","if:\"if\"","(:undefined",-3,"):undefined","{:undefined","var:\"var\"",-6,"=:\"=\"",-7,"[:undefined","string:\"getAdvertiseById\"","]:undefined","(:undefined",-3,"[:undefined","string:\"id\"","]:undefined","):undefined",";:undefined",-6,"&&:\"&&\"","(:undefined",-3,"[:undefined","string:\"items\"","]:undefined","=:\"=\"",-6,"[:undefined","string:\"items\"","]:undefined","):undefined",";:undefined","}:undefined","return:\"return\"",-3,"&&:\"&&\"",-3,"[:undefined","string:\"items\"","]:undefined","&&:\"&&\"",-3,"[:undefined","string:\"items\"","]:undefined","[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0","?:\"?\"",-3,"::undefined","void:\"void\"","num:0",";:undefined","}:undefined","}:undefined"],"r":["",-1,"=function(){return void 0x0;}"],"g":[[{"v":"getAdvertiseById"},{"t":["[:undefined","string:\"ads\"","]:undefined","[:undefined","string:\"find\"","]:undefined"]},{"v":"player"}]]},{"p":[-1,"=:\"=\"","function:\"function\"","(:undefined","):undefined","{:undefined","if:\"if\"","(:undefined",-2,"[:undefined","string:\"detail\"","]:undefined","&&:\"&&\"",-2,"[:undefined","string:\"detail\"","]:undefined","[:undefined","string:\"ads\"","]:undefined","):undefined","{:undefined","var:\"var\"",-3,"=:\"=\"",-2,"[:undefined","string:\"detail\"","]:undefined","[:undefined","string:\"ads\"","]:undefined","[:undefined","string:\"find\"","]:undefined","(:undefined","function:\"function\"","(:undefined",-4,"):undefined","{:undefined","return:\"return\"",-4,"[:undefined","string:\"id\"","]:undefined","==/!=/===/!==:\"==\"",-5,"[:undefined","string:\"BA\"","]:undefined","[:undefined","string:\"VOD_PAUSE\"","]:undefined",";:undefined","}:undefined","):undefined",";:undefined","if:\"if\"","(:undefined",-3,"):undefined","{:undefined","var:\"var\"",-6,"=:\"=\"",-7,"[:undefined","string:\"getAdvertiseById\"","]:undefined","(:undefined",-3,"[:undefined","string:\"id\"","]:undefined","):undefined",";:undefined",-6,"&&:\"&&\"","(:undefined",-3,"[:undefined","string:\"items\"","]:undefined","=:\"=\"",-6,"[:undefined","string:\"items\"","]:undefined","):undefined",";:undefined","}:undefined","return:\"return\"",-3,"&&:\"&&\"",-3,"[:undefined","string:\"items\"","]:undefined","&&:\"&&\"",-3,"[:undefined","string:\"items\"","]:undefined","[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0","?:\"?\"",-3,"::undefined","void:\"void\"","num:0",";:undefined","}:undefined","}:undefined"],"r":["",-1,"=function(){return void 0x0;}"],"g":[[{"v":"getAdvertiseById"},{"t":["[:undefined","string:\"ads\"","]:undefined","[:undefined","string:\"find\"","]:undefined"]},{"v":"player"}]]},{"p":[-1,"=:\"=\"","(:undefined","):undefined","=>:undefined","{:undefined","if:\"if\"","(:undefined","!/~:\"!\"",-2,"[:undefined","string:\"detail\"","]:undefined","||:\"||\"","!/~:\"!\"",-2,"[:undefined","string:\"detail\"","]:undefined","[:undefined","string:\"ads\"","]:undefined","):undefined","return:\"return\"",";:undefined","const:\"const\"",-3,"=:\"=\"",-2,"[:undefined","string:\"detail\"","]:undefined","[:undefined","string:\"ads\"","]:undefined","[:undefined","string:\"find\"","]:undefined","(:undefined",-4,"=>:undefined",-4,"[:undefined","string:\"id\"","]:undefined","==/!=/===/!==:\"==\"",-5,"[:undefined","string:\"BA\"","]:undefined","[:undefined","string:\"VOD_START\"","]:undefined","):undefined",";:undefined","if:\"if\"","(:undefined",-3,"):undefined","{:undefined","const:\"const\"",-6,"=:\"=\"",-7,"[:undefined","string:\"getAdvertiseById\"","]:undefined","(:undefined",-3,"[:undefined","string:\"id\"","]:undefined","):undefined",";:undefined",-6,"&&:\"&&\"","(:undefined",-3,"[:undefined","string:\"items\"","]:undefined","=:\"=\"",-6,"[:undefined","string:\"items\"","]:undefined","):undefined",";:undefined","}:undefined","return:\"return\"",-3,"&&:\"&&\"",-3,"[:undefined","string:\"items\"","]:undefined","&&:\"&&\"",-3,"[:undefined","string:\"items\"","]:undefined","[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0","?:\"?\"",-3,"::undefined","void:\"void\"","num:0",";:undefined","}:undefined"],"r":["",-1,"=()=>{return void 0x0;}"],"g":[[{"v":"getAdvertiseById"},{"t":["[:undefined","string:\"ads\"","]:undefined","[:undefined","string:\"find\"","]:undefined"]},{"v":"player"}]]},{"p":[-1,"=:\"=\"","(:undefined","):undefined","=>:undefined","{:undefined","if:\"if\"","(:undefined","!/~:\"!\"",-2,"[:undefined","string:\"detail\"","]:undefined","||:\"||\"","!/~:\"!\"",-2,"[:undefined","string:\"detail\"","]:undefined","[:undefined","string:\"ads\"","]:undefined","):undefined","return:\"return\"",";:undefined","const:\"const\"",-3,"=:\"=\"",-2,"[:undefined","string:\"detail\"","]:undefined","[:undefined","string:\"ads\"","]:undefined","[:undefined","string:\"find\"","]:undefined","(:undefined",-4,"=>:undefined",-4,"[:undefined","string:\"id\"","]:undefined","==/!=/===/!==:\"==\"",-5,"[:undefined","string:\"BA\"","]:undefined","[:undefined","string:\"VOD_PAUSE\"","]:undefined","):undefined",";:undefined","if:\"if\"","(:undefined",-3,"):undefined","{:undefined","const:\"const\"",-6,"=:\"=\"",-7,"[:undefined","string:\"getAdvertiseById\"","]:undefined","(:undefined",-3,"[:undefined","string:\"id\"","]:undefined","):undefined",";:undefined",-6,"&&:\"&&\"","(:undefined",-3,"[:undefined","string:\"items\"","]:undefined","=:\"=\"",-6,"[:undefined","string:\"items\"","]:undefined","):undefined",";:undefined","}:undefined","return:\"return\"",-3,"&&:\"&&\"",-3,"[:undefined","string:\"items\"","]:undefined","&&:\"&&\"",-3,"[:undefined","string:\"items\"","]:undefined","[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0","?:\"?\"",-3,"::undefined","void:\"void\"","num:0",";:undefined","}:undefined"],"r":["",-1,"=()=>{return void 0x0;}"],"g":[[{"v":"getAdvertiseById"},{"t":["[:undefined","string:\"ads\"","]:undefined","[:undefined","string:\"find\"","]:undefined"]},{"v":"player"}]]},{"p":["string:\"getAdvertiseById\"","::undefined","function:\"function\"","(:undefined",-1,"):undefined","{:undefined","if:\"if\"","(:undefined",-1,"&&:\"&&\"","num:0","==/!=/===/!==:\"!=\"",-1,"[:undefined","string:\"length\"","]:undefined","):undefined","{:undefined","var:\"var\"",-2,"=:\"=\"","this:\"this\"","[:undefined","string:\"appAdvertisements\"","]:undefined",";:undefined","return:\"return\"",-2,"&&:\"&&\"",-2,"[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0","?:\"?\"",-2,"[:undefined","string:\"find\"","]:undefined","(:undefined","function:\"function\"","(:undefined",-3,"):undefined","{:undefined","return:\"return\"",-3,"[:undefined","string:\"id\"","]:undefined","==/!=/===/!==:\"==\"",-1,";:undefined","}:undefined","):undefined","::undefined","void:\"void\"","num:0",";:undefined","}:undefined","}:undefined"],"r":["'getAdvertiseById':function(",-1,"){return void 0x0;}"],"g":[[{"t":["string:\"appName\"","::undefined","string:\"好好看\""]},{"t":["string:\"getAdvertiseById\""]},{"t":["string:\"FLOATING_WINDOW\""]},{"t":["string:\"VOD_START\""]}]]},{"p":[-1,"=:\"=\"","function:\"function\"","(:undefined",-2,"):undefined","{:undefined","var:\"var\"",-3,"=:\"=\"","(:undefined","num:0",",:undefined",-4,"[:undefined","string:\"P\"","]:undefined","):undefined","(:undefined","):undefined",",:undefined",-5,"=:\"=\"",-3,"[:undefined","string:\"appAdvertisements\"","]:undefined",";:undefined","return:\"return\"","!/~:\"!\"","!/~:\"!\"","(:undefined",-5,"&&:\"&&\"",-5,"[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0","&&:\"&&\"",-2,"&&:\"&&\"",-2,"[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0","):undefined","&&:\"&&\"",-5,"[:undefined","string:\"some\"","]:undefined","(:undefined","function:\"function\"","(:undefined",-6,"):undefined","{:undefined","return:\"return\"",-6,"[:undefined","string:\"id\"","]:undefined","==/!=/===/!==:\"==\"",-2,";:undefined","}:undefined","):undefined",";:undefined","}:undefined"],"r":["",-1,"=function(",-2,"){return false;}"],"g":[[{"t":["string:\"appName\"","::undefined","string:\"好好看\""]},{"t":["string:\"getAdvertiseById\""]},{"t":["string:\"FLOATING_WINDOW\""]},{"t":["string:\"VOD_START\""]}]]},{"p":["string:\"getAdvertiseById\"","(:undefined",-1,"):undefined","{:undefined","if:\"if\"","(:undefined","!/~:\"!\"",-1,"||:\"||\"","num:0","==/!=/===/!==:\"==\"",-1,"[:undefined","string:\"length\"","]:undefined","):undefined","return:\"return\"",";:undefined","const:\"const\"",-2,"=:\"=\"","this:\"this\"","[:undefined","string:\"appAdvertisements\"","]:undefined",";:undefined","return:\"return\"",-2,"&&:\"&&\"",-2,"[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0","?:\"?\"",-2,"[:undefined","string:\"find\"","]:undefined","(:undefined",-3,"=>:undefined",-3,"[:undefined","string:\"id\"","]:undefined","==/!=/===/!==:\"==\"",-1,"):undefined","::undefined","void:\"void\"","num:0",";:undefined","}:undefined"],"r":["'getAdvertiseById'(",-1,"){return void 0x0;}"],"g":[[{"t":["string:\"appName\"","::undefined","string:\"好好看\""]},{"t":["string:\"getAdvertiseById\""]},{"t":["string:\"FLOATING_WINDOW\""]},{"t":["string:\"VOD_START\""]}]]},{"p":[-1,"=:\"=\"",-2,"=>:undefined","{:undefined","const:\"const\"",-3,"=:\"=\"","(:undefined","num:0",",:undefined",-4,"[:undefined","string:\"P\"","]:undefined","):undefined","(:undefined","):undefined",",:undefined",-5,"=:\"=\"",-3,"[:undefined","string:\"appAdvertisements\"","]:undefined",";:undefined","return:\"return\"","!/~:\"!\"","!/~:\"!\"","(:undefined",-5,"&&:\"&&\"",-5,"[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0","&&:\"&&\"",-2,"&&:\"&&\"",-2,"[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0","):undefined","&&:\"&&\"",-5,"[:undefined","string:\"some\"","]:undefined","(:undefined",-6,"=>:undefined",-6,"[:undefined","string:\"id\"","]:undefined","==/!=/===/!==:\"==\"",-2,"):undefined",";:undefined","}:undefined"],"r":["",-1,"=",-2,"=>{return false;}"],"g":[[{"t":["string:\"appName\"","::undefined","string:\"好好看\""]},{"t":["string:\"getAdvertiseById\""]},{"t":["string:\"FLOATING_WINDOW\""]},{"t":["string:\"VOD_START\""]}]]},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"searchList\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['searchList']),"],"g":[[{"t":["string:\"VodVerticalItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"items\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['items']),"],"g":[[{"t":["string:\"VodVerticalItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"list\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['list']),"],"g":[[{"t":["string:\"VodVerticalItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}],[{"t":["string:\"ShortsSwiperSlideADItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"data\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['data']),"],"g":[[{"t":["string:\"VodVerticalItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"blocks\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['blocks']),"],"g":[[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"banner\"","]:undefined","[:undefined","string:\"items\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['banner']['items']),"],"g":[[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"dataSource\"","]:undefined","[:undefined","string:\"data\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['dataSource']['data']),"],"g":[[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}],[{"t":["string:\"VodVerticalItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"selectedItem\"","]:undefined","[:undefined","string:\"items\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['selectedItem']['items']),"],"g":[[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"dataSource\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['dataSource']),"],"g":[[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["string:\"data-source\"","::undefined",-1,"[:undefined","string:\"data\"","]:undefined","}:undefined"],"r":["'data-source':__forAdmKKCleanV2(",-1,"['data'])}"],"g":[[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["string:\"data-source\"","::undefined",-1,"}:undefined"],"r":["'data-source':__forAdmKKCleanV2(",-1,")}"],"g":[[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["string:\"data-source\"","::undefined",-1,"[:undefined","string:\"collections\"","]:undefined",",:undefined"],"r":["'data-source':__forAdmKKCleanV2(",-1,"['collections']),"],"g":[[{"t":["string:\"ShortsSwiperSlideADItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["string:\"data-source\"","::undefined",-1,",:undefined"],"r":["'data-source':__forAdmKKCleanV2(",-1,"),"],"g":[[{"t":["string:\"VodVerticalItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["string:\"dataSource\"","::undefined",-1,"}:undefined"],"r":["'dataSource':__forAdmKKCleanV2(",-1,")}"],"g":[[{"t":["string:\"VodVerticalItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}],[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["for:\"for\"","(:undefined","const:\"const\"",-1,"name:\"of\"",-2,"[:undefined","string:\"items\"","]:undefined","):undefined"],"r":["for(const ",-1," of __forAdmKKCleanV2(",-2,"['items']))"],"g":[[{"v":"arrangedItems"},{"v":"webpackChunkmovie"},{"v":"POSTING_TYPE"},{"v":"getItemStyle"}]],"h":"cards"},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"dataSource\"","]:undefined","[:undefined","string:\"hd\"","]:undefined","[:undefined","string:\"data\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['dataSource']['hd']['data']),"],"g":[[{"t":["string:\"VodVerticalItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"dataSource\"","]:undefined","[:undefined","string:\"trailer\"","]:undefined","[:undefined","string:\"data\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['dataSource']['trailer']['data']),"],"g":[[{"t":["string:\"VodVerticalItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["string:\"dataSource\"","::undefined",-1,",:undefined"],"r":["'dataSource':__forAdmKKCleanV2(",-1,"),"],"g":[[{"t":["string:\"VodVerticalItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}],[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"recoArticles\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['recoArticles']),"],"g":[[{"t":["string:\"VodVerticalItem\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["[:undefined","string:\"pI\"","]:undefined","):undefined","(:undefined",-1,"[:undefined","string:\"dataSource\"","]:undefined","[:undefined","string:\"blocks\"","]:undefined",",:undefined"],"r":["['pI'])(__forAdmKKCleanV2(",-1,"['dataSource']['blocks']),"],"g":[[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["string:\"dataSource\"","::undefined",-1,"[:undefined","string:\"reco\"","]:undefined","[:undefined","string:\"banners\"","]:undefined","}:undefined"],"r":["'dataSource':__forAdmKKCleanV2(",-1,"['reco']['banners'])}"],"g":[[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["string:\"dataSource\"","::undefined",-1,"[:undefined","string:\"dataSource\"","]:undefined","[:undefined","string:\"banners\"","]:undefined","}:undefined"],"r":["'dataSource':__forAdmKKCleanV2(",-1,"['dataSource']['banners'])}"],"g":[[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["string:\"data-source\"","::undefined",-1,"[:undefined","string:\"vodHistories\"","]:undefined","}:undefined"],"r":["'data-source':__forAdmKKCleanV2(",-1,"['vodHistories'])}"],"g":[[{"t":["string:\"VodEntra\""]},{"v":"webpackChunkmovie"},{"t":["[:undefined","string:\"pI\"","]:undefined"]}]],"h":"cards"},{"p":["):undefined","(:undefined",-1,"[:undefined","string:\"items\"","]:undefined","):undefined"],"r":[")(__forAdmKKCleanV2(",-1,"['items']))"],"g":[[{"v":"arrangedItems"},{"v":"webpackChunkmovie"},{"v":"POSTING_TYPE"},{"v":"getItemStyle"}]],"h":"cards"},{"p":["}:undefined","[:undefined",-1,"]:undefined","+/-:\"+\"","string:\".js\"",";:undefined"],"r":["}[",-1,"]+'.js?for_adm=happ-v3-2e507c952d13';"],"g":[[{"t":["string:\"appName\"","::undefined","string:\"好好看\""]},{"t":["[:undefined","string:\"u\"","]:undefined","=:\"=\"","function:\"function\""]},{"v":"ChunkLoadError"},{"v":"webpackChunkmovie"}]]},{"p":[-1,"[:undefined","string:\"reco\"","]:undefined","[:undefined","string:\"banners\"","]:undefined","[:undefined","string:\"data\"","]:undefined","[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0"],"r":["__forAdmKKCleanV2(",-1,"['reco']['banners'])['data']['length']>0x0"],"g":[[{"v":"webpackChunkmovie"},{"t":["string:\"VodEntra\""]},{"t":["[:undefined","string:\"banners\"","]:undefined"]},{"t":["[:undefined","string:\"blocks\"","]:undefined"]}]],"h":"cards"},{"p":[-1,"[:undefined","string:\"reco\"","]:undefined","[:undefined","string:\"blocks\"","]:undefined","[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0"],"r":["__forAdmKKCleanV2(",-1,"['reco']['blocks'])['length']>0x0"],"g":[[{"v":"webpackChunkmovie"},{"t":["string:\"VodEntra\""]},{"t":["[:undefined","string:\"banners\"","]:undefined"]},{"t":["[:undefined","string:\"blocks\"","]:undefined"]}]],"h":"cards"},{"p":[-1,"[:undefined","string:\"dataSource\"","]:undefined","[:undefined","string:\"banners\"","]:undefined","[:undefined","string:\"data\"","]:undefined","[:undefined","string:\"length\"","]:undefined","</>/<=/>=:\">\"","num:0"],"r":["__forAdmKKCleanV2(",-1,"['dataSource']['banners'])['data']['length']>0x0"],"g":[[{"v":"webpackChunkmovie"},{"t":["string:\"VodEntra\""]},{"t":["[:undefined","string:\"banners\"","]:undefined"]},{"t":["[:undefined","string:\"blocks\"","]:undefined"]}]],"h":"cards"}]},"bindings":[{"host":"(?:a\\.happ3\\.com)","routes":[{"kind":"js","path":"/static/v[0-9]+/js/(?:app(?:-legacy)?|[0-9]+(?:-legacy)?)\\.[a-f0-9]{8}\\.js(?:\\?.*)?$"},{"kind":"html","path":"/(?:index\\.html|vod/(?:magnets|magnet/detail))?(?:\\?.*)?$"}],"ports":[51111]},{"host":"(?:|www\\.)(?:hhkan)\\d+\\.com","routes":[{"kind":"js","path":"/static/v[0-9]+/js/(?:app(?:-legacy)?|[0-9]+(?:-legacy)?)\\.[a-f0-9]{8}\\.js(?:\\?.*)?$"},{"kind":"html","path":"/(?:index\\.html|vod/(?:magnets|magnet/detail))?(?:\\?.*)?$"}],"ports":[51111]}]}],{yqk:cleanYqk,declarative:cleanDeclarative,souju:cleanSouju},"7efd51f546f3");
})();
